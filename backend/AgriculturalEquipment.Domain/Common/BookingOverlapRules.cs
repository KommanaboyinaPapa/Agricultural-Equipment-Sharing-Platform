using System.Linq.Expressions;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;

namespace AgriculturalEquipment.Domain.Common;

/// <summary>
/// Single authoritative source of truth for daily rental duration, half-open occupancy interval overlap
/// (SRS FR-07 / FR-09), and booking-status availability rules shared across Domain, DataAccess, and Business.
///
/// Date semantics:
/// <para>
/// <c>StartDate</c> is the first occupied calendar day and <c>EndDate</c> is the final occupied calendar day
/// (matching Angular UI date pickers, Owner blackout calendars, and daily pricing <c>End - Start + 1</c>).
/// Each range <c>[StartDate, EndDate]</c> corresponds to the half-open occupancy interval
/// <c>[StartDate, CheckoutBoundary)</c>, where <c>CheckoutBoundary = EndDate.AddDays(1)</c>.
/// Two intervals conflict iff <c>A.StartDate &lt; B.CheckoutBoundary &amp;&amp; A.CheckoutBoundary &gt; B.StartDate</c>,
/// so consecutive rentals where <c>B.StartDate == A.CheckoutBoundary</c> (<c>A.EndDate.AddDays(1)</c>)
/// remain valid adjacent bookings while no calendar day can ever be double-occupied or double-charged.
/// </para>
/// </summary>
public static class BookingOverlapRules
{
    private sealed record QueryInterval(DateOnly StartDate, DateOnly EndDate, DateOnly CheckoutBoundary);
    private sealed record QueryDateTimeInterval(DateTime StartDateTime, DateTime EndDateTime);

    /// <summary>
    /// Converts a calendar StartDate to the inclusive DateTime start boundary (<c>00:00:00</c>).
    /// </summary>
    public static DateTime GetDailyStartDateTime(DateOnly startDate)
        => startDate.ToDateTime(TimeOnly.MinValue);

    /// <summary>
    /// Converts an inclusive final calendar EndDate to the exclusive DateTime checkout boundary (<c>(EndDate + 1) 00:00:00</c>).
    /// </summary>
    public static DateTime GetDailyEndDateTime(DateOnly endDate)
        => GetCheckoutBoundary(endDate).ToDateTime(TimeOnly.MinValue);

    /// <summary>
    /// Returns the inclusive final occupied calendar date touched by a half-open <c>[startDateTime, endDateTime)</c> interval.
    /// An hourly booking ending cleanly at midnight (<c>May 11 00:00</c>) occupies through <c>May 10</c>, not <c>May 11</c>.
    /// </summary>
    public static DateOnly GetInclusiveEndDate(DateTime startDateTime, DateTime endDateTime)
        => DateOnly.FromDateTime(endDateTime > startDateTime ? endDateTime.AddTicks(-1) : endDateTime);

    /// <summary>
    /// Computes exact hourly duration rounded to 2 decimals.
    /// </summary>
    public static decimal CalculateHours(DateTime startDateTime, DateTime endDateTime)
        => Math.Round((decimal)(endDateTime - startDateTime).TotalHours, 2, MidpointRounding.AwayFromZero);

    /// <summary>
    /// Evaluates half-open occupancy overlap (<c>A.StartDateTime &lt; B.EndDateTime &amp;&amp; A.EndDateTime &gt; B.StartDateTime</c>)
    /// uniformly for hourly, cross-day hourly, and daily intervals.
    /// </summary>
    public static bool IntervalsOverlap(DateTime aStart, DateTime aEnd, DateTime bStart, DateTime bEnd)
        => aStart < bEnd && aEnd > bStart;

    /// <summary>
    /// Confirmed booking statuses that strictly occupy equipment dates and conflict with approvals,
    /// new bookings, availability checks, public search, and maintenance/owner blocks.
    /// </summary>
    public static bool IsConfirmedOccupancyStatus(BookingStatus status)
        => status == BookingStatus.Approved || status == BookingStatus.InUse;

    /// <summary>
    /// Active booking lifecycle statuses that reserve requested dates under the platform's
    /// single-active-request double-booking protection policy (Pending holds requested dates
    /// against competing requests and public availability until approved, rejected, or cancelled).
    /// Returned, Completed, Rejected, and Cancelled bookings never block availability.
    /// </summary>
    public static bool IsActiveBookingStatus(BookingStatus status)
        => status == BookingStatus.Pending || status == BookingStatus.Approved || status == BookingStatus.InUse;

    /// <summary>
    /// Computes the exclusive checkout boundary (<c>EndDate + 1 day</c>) for an occupied calendar range.
    /// Guards against <see cref="DateOnly.MaxValue"/> overflow.
    /// </summary>
    public static DateOnly GetCheckoutBoundary(DateOnly endDate)
        => endDate == DateOnly.MaxValue ? DateOnly.MaxValue : endDate.AddDays(1);

    /// <summary>
    /// Computes rental days as the exact length of the half-open occupancy interval
    /// <c>[StartDate, CheckoutBoundary)</c>, yielding <c>1</c> day for same-day rentals (<c>StartDate == EndDate</c>).
    /// </summary>
    public static int CalculateInclusiveDays(DateOnly startDate, DateOnly endDate)
        => (endDate.DayNumber - startDate.DayNumber) + 1;

    /// <summary>
    /// Evaluates half-open occupancy overlap (<c>A.StartDate &lt; B.CheckoutBoundary &amp;&amp; A.CheckoutBoundary &gt; B.StartDate</c>)
    /// uniformly for both same-day (<c>Start == End</c>) and multi-day (<c>Start &lt; End</c>) bookings/blocks.
    /// </summary>
    public static bool IntervalsOverlap(DateOnly aStart, DateOnly aEnd, DateOnly bStart, DateOnly bEnd)
    {
        if (aEnd < DateOnly.MaxValue && bEnd < DateOnly.MaxValue)
        {
            var aCheckout = GetCheckoutBoundary(aEnd);
            var bCheckout = GetCheckoutBoundary(bEnd);
            return aStart < bCheckout && aCheckout > bStart;
        }

        return aStart <= bEnd && aEnd >= bStart;
    }

    /// <summary>
    /// Builds an EF Core LINQ-translatable predicate matching bookings whose status blocks availability
    /// and whose half-open interval <c>[StartDateTime, EndDateTime)</c> overlaps <c>[startDateTime, endDateTime)</c>.
    /// </summary>
    public static Expression<Func<Booking, bool>> OverlappingBookingPredicate(
        DateTime startDateTime,
        DateTime endDateTime,
        bool includePending)
    {
        Expression<Func<Booking, bool>> statusPredicate = includePending
            ? b => b.Status == BookingStatus.Pending || b.Status == BookingStatus.Approved || b.Status == BookingStatus.InUse
            : b => b.Status == BookingStatus.Approved || b.Status == BookingStatus.InUse;

        var param = Expression.Parameter(typeof(Booking), "b");
        var bStart = Expression.Property(param, nameof(Booking.StartDateTime));
        var bEnd = Expression.Property(param, nameof(Booking.EndDateTime));
        var q = Expression.Constant(new QueryDateTimeInterval(startDateTime, endDateTime));
        var qStart = Expression.Property(q, nameof(QueryDateTimeInterval.StartDateTime));
        var qEnd = Expression.Property(q, nameof(QueryDateTimeInterval.EndDateTime));

        var intervalPredicate = Expression.Lambda<Func<Booking, bool>>(
            Expression.AndAlso(Expression.LessThan(bStart, qEnd), Expression.GreaterThan(bEnd, qStart)),
            param);

        return CombineAnd(statusPredicate, intervalPredicate);
    }

    /// <summary>
    /// Builds an EF Core LINQ-translatable predicate matching bookings whose status blocks availability
    /// and whose half-open interval overlaps <c>[startDate 00:00, (endDate + 1) 00:00)</c>.
    /// </summary>
    public static Expression<Func<Booking, bool>> OverlappingBookingPredicate(
        DateOnly startDate,
        DateOnly endDate,
        bool includePending)
        => OverlappingBookingPredicate(
            GetDailyStartDateTime(startDate),
            GetDailyEndDateTime(endDate),
            includePending);

    /// <summary>
    /// Builds an EF Core LINQ-translatable predicate matching availability/maintenance blocks
    /// overlapping a half-open <c>[startDateTime, endDateTime)</c> rental interval.
    /// </summary>
    public static Expression<Func<AvailabilityBlock, bool>> OverlappingBlockPredicate(
        DateTime startDateTime,
        DateTime endDateTime)
    {
        var startDate = DateOnly.FromDateTime(startDateTime);
        var endDate = GetInclusiveEndDate(startDateTime, endDateTime);
        return OverlappingBlockPredicate(startDate, endDate);
    }

    /// <summary>
    /// Builds an EF Core LINQ-translatable predicate matching availability/maintenance blocks
    /// whose occupied interval <c>[StartDate, EndDate + 1)</c> overlaps <c>[startDate, endDate + 1)</c>.
    /// </summary>
    public static Expression<Func<AvailabilityBlock, bool>> OverlappingBlockPredicate(
        DateOnly startDate,
        DateOnly endDate)
    {
        return CreateOverlapExpression<AvailabilityBlock>(
            a => a.StartDate,
            a => a.EndDate,
            startDate,
            endDate);
    }

    private static Expression<Func<T, bool>> CreateOverlapExpression<T>(
        Expression<Func<T, DateOnly>> startSelector,
        Expression<Func<T, DateOnly>> endSelector,
        DateOnly startDate,
        DateOnly endDate)
    {
        var param = startSelector.Parameters[0];
        var eStart = startSelector.Body;
        var eEnd = new ParameterReplaceVisitor(endSelector.Parameters[0], param).Visit(endSelector.Body);

        var interval = Expression.Constant(new QueryInterval(startDate, endDate, GetCheckoutBoundary(endDate)));
        var qStart = Expression.Property(interval, nameof(QueryInterval.StartDate));
        var qEnd = Expression.Property(interval, nameof(QueryInterval.EndDate));
        var qCheckout = Expression.Property(interval, nameof(QueryInterval.CheckoutBoundary));

        // For calendar-date intervals [eStart, eEnd + 1) and [qStart, qCheckout):
        //   eStart < qCheckout && (eEnd + 1) > qStart
        // Over integers, (eEnd + 1) > qStart <=> eEnd >= qStart (index-friendly on eEnd without DATE_ADD on column).
        var startCondition = endDate < DateOnly.MaxValue
            ? Expression.LessThan(eStart, qCheckout)
            : Expression.LessThanOrEqual(eStart, qEnd);

        var endCondition = Expression.GreaterThanOrEqual(eEnd, qStart);

        return Expression.Lambda<Func<T, bool>>(Expression.AndAlso(startCondition, endCondition), param);
    }

    private static Expression<Func<T, bool>> CombineAnd<T>(
        Expression<Func<T, bool>> left,
        Expression<Func<T, bool>> right)
    {
        var param = left.Parameters[0];
        var replacedRight = new ParameterReplaceVisitor(right.Parameters[0], param).Visit(right.Body);
        return Expression.Lambda<Func<T, bool>>(Expression.AndAlso(left.Body, replacedRight), param);
    }

    private sealed class ParameterReplaceVisitor : ExpressionVisitor
    {
        private readonly ParameterExpression _from;
        private readonly ParameterExpression _to;

        public ParameterReplaceVisitor(ParameterExpression from, ParameterExpression to)
        {
            _from = from;
            _to = to;
        }

        protected override Expression VisitParameter(ParameterExpression node)
            => node == _from ? _to : base.VisitParameter(node);
    }
}
