using AgriculturalEquipment.DataAccess.Data;
using AgriculturalEquipment.Domain.Common;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace AgriculturalEquipment.DataAccess.Repositories;

public class BookingRepository : Repository<Booking>, IBookingRepository
{
    public BookingRepository(ApplicationDbContext context) : base(context) { }

    public async Task<Booking?> GetWithDetailsByIdAsync(int id, CancellationToken cancellationToken = default)
        => await Context.Bookings
            .Include(b => b.Equipment).ThenInclude(e => e.Owner)
            .Include(b => b.Equipment).ThenInclude(e => e.Category)
            .Include(b => b.Farmer)
            .Include(b => b.HandoverLogs).ThenInclude(h => h.InspectorUser)
            .Include(b => b.StatusHistories).ThenInclude(h => h.ChangedByUser)
            .Include(b => b.PaymentRecords)
            .Include(b => b.Review)
            .AsSplitQuery()
            .FirstOrDefaultAsync(b => b.Id == id, cancellationToken);

    public async Task<IReadOnlyList<Booking>> GetByFarmerIdAsync(int farmerId, CancellationToken cancellationToken = default)
        => await Context.Bookings
            .AsNoTracking()
            .Include(b => b.Equipment).ThenInclude(e => e.Owner)
            .Include(b => b.Equipment).ThenInclude(e => e.Category)
            .Include(b => b.Farmer)
            .Include(b => b.HandoverLogs)
            .Include(b => b.StatusHistories)
            .Include(b => b.PaymentRecords)
            .Include(b => b.Review)
            .AsSplitQuery()
            .Where(b => b.FarmerId == farmerId)
            .OrderByDescending(b => b.CreatedAt)
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<Booking>> GetByOwnerIdAsync(int ownerId, DateOnly? fromDate = null, DateOnly? toDate = null, CancellationToken cancellationToken = default)
    {
        var query = Context.Bookings
            .AsNoTracking()
            .Include(b => b.Equipment).ThenInclude(e => e.Owner)
            .Include(b => b.Equipment).ThenInclude(e => e.Category)
            .Include(b => b.Farmer)
            .Include(b => b.HandoverLogs)
            .Include(b => b.StatusHistories)
            .Include(b => b.PaymentRecords)
            .AsSplitQuery()
            .Where(b => b.Equipment.OwnerId == ownerId);

        if (fromDate.HasValue)
        {
            query = query.Where(b => b.EndDate >= fromDate.Value);
        }

        if (toDate.HasValue)
        {
            query = query.Where(b => b.StartDate <= toDate.Value);
        }

        return await query.OrderByDescending(b => b.CreatedAt).ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<Booking>> GetAllWithDetailsAsync(DateOnly? fromDate = null, DateOnly? toDate = null, string? district = null, CancellationToken cancellationToken = default)
    {
        var query = Context.Bookings
            .AsNoTracking()
            .Include(b => b.Equipment).ThenInclude(e => e.Owner)
            .Include(b => b.Equipment).ThenInclude(e => e.Category)
            .Include(b => b.Farmer)
            .Include(b => b.PaymentRecords)
            .AsQueryable();

        if (fromDate.HasValue)
        {
            query = query.Where(b => b.EndDate >= fromDate.Value);
        }

        if (toDate.HasValue)
        {
            query = query.Where(b => b.StartDate <= toDate.Value);
        }

        if (!string.IsNullOrWhiteSpace(district))
        {
            var dist = district.Trim().ToLowerInvariant();
            query = query.Where(b => b.Equipment.District.ToLower() == dist);
        }

        return await query.OrderByDescending(b => b.CreatedAt).ToListAsync(cancellationToken);
    }

    public async Task<(IReadOnlyList<Booking> Items, int TotalCount)> GetPagedForAdminAsync(
        BookingStatus? status,
        int page,
        int pageSize,
        CancellationToken cancellationToken = default)
    {
        var query = Context.Bookings
            .AsNoTracking()
            .Include(b => b.Equipment).ThenInclude(e => e.Owner)
            .Include(b => b.Equipment).ThenInclude(e => e.Category)
            .Include(b => b.Farmer)
            .Include(b => b.PaymentRecords)
            .AsSplitQuery()
            .AsQueryable();

        if (status.HasValue)
        {
            query = query.Where(b => b.Status == status.Value);
        }

        var total = await query.CountAsync(cancellationToken);
        var normalizedPage = Math.Max(1, page);
        var normalizedSize = Math.Clamp(pageSize, 1, 100);
        var items = await query
            .OrderByDescending(b => b.CreatedAt)
            .ThenByDescending(b => b.Id)
            .Skip((normalizedPage - 1) * normalizedSize)
            .Take(normalizedSize)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public Task<bool> HasActiveBookingOverlapAsync(int equipmentId, DateOnly startDate, DateOnly endDate, int? excludeBookingId = null, CancellationToken cancellationToken = default)
        => HasActiveBookingOverlapAsync(
            equipmentId,
            BookingOverlapRules.GetDailyStartDateTime(startDate),
            BookingOverlapRules.GetDailyEndDateTime(endDate),
            excludeBookingId,
            cancellationToken);

    public Task<bool> HasActiveBookingOverlapAsync(int equipmentId, DateTime startDateTime, DateTime endDateTime, int? excludeBookingId = null, CancellationToken cancellationToken = default)
    {
        return Context.Bookings
            .Where(b => b.EquipmentId == equipmentId && (!excludeBookingId.HasValue || b.Id != excludeBookingId.Value))
            .AnyAsync(BookingOverlapRules.OverlappingBookingPredicate(startDateTime, endDateTime, includePending: true), cancellationToken);
    }

    public Task<bool> HasApprovedOrInUseOverlapAsync(int equipmentId, DateOnly startDate, DateOnly endDate, int? excludeBookingId = null, CancellationToken cancellationToken = default)
        => HasApprovedOrInUseOverlapAsync(
            equipmentId,
            BookingOverlapRules.GetDailyStartDateTime(startDate),
            BookingOverlapRules.GetDailyEndDateTime(endDate),
            excludeBookingId,
            cancellationToken);

    public Task<bool> HasApprovedOrInUseOverlapAsync(int equipmentId, DateTime startDateTime, DateTime endDateTime, int? excludeBookingId = null, CancellationToken cancellationToken = default)
    {
        return Context.Bookings
            .Where(b => b.EquipmentId == equipmentId && (!excludeBookingId.HasValue || b.Id != excludeBookingId.Value))
            .AnyAsync(BookingOverlapRules.OverlappingBookingPredicate(startDateTime, endDateTime, includePending: false), cancellationToken);
    }

    public Task<IReadOnlyList<Booking>> GetOverlappingForAvailabilityAsync(
        int equipmentId,
        DateOnly startDate,
        DateOnly endDate,
        bool includePending = true,
        CancellationToken cancellationToken = default)
        => GetOverlappingForAvailabilityAsync(
            equipmentId,
            BookingOverlapRules.GetDailyStartDateTime(startDate),
            BookingOverlapRules.GetDailyEndDateTime(endDate),
            includePending,
            cancellationToken);

    public async Task<IReadOnlyList<Booking>> GetOverlappingForAvailabilityAsync(
        int equipmentId,
        DateTime startDateTime,
        DateTime endDateTime,
        bool includePending = true,
        CancellationToken cancellationToken = default)
    {
        return await Context.Bookings
            .AsNoTracking()
            .Where(b => b.EquipmentId == equipmentId)
            .Where(BookingOverlapRules.OverlappingBookingPredicate(startDateTime, endDateTime, includePending))
            .OrderBy(b => b.StartDateTime)
            .ToListAsync(cancellationToken);
    }

    public async Task AddStatusHistoryAsync(BookingStatusHistory history, CancellationToken cancellationToken = default)
        => await Context.BookingStatusHistories.AddAsync(history, cancellationToken);
}

public class HandoverLogRepository : Repository<HandoverLog>, IHandoverLogRepository
{
    public HandoverLogRepository(ApplicationDbContext context) : base(context) { }

    public async Task<IReadOnlyList<HandoverLog>> GetByBookingIdAsync(int bookingId, CancellationToken cancellationToken = default)
        => await Context.HandoverLogs
            .AsNoTracking()
            .Include(h => h.InspectorUser)
            .Where(h => h.BookingId == bookingId)
            .OrderBy(h => h.InspectedAt)
            .ToListAsync(cancellationToken);

    public Task<HandoverLog?> GetByBookingAndTypeAsync(int bookingId, InspectionType inspectionType, CancellationToken cancellationToken = default)
        => Context.HandoverLogs
            .Include(h => h.InspectorUser)
            .FirstOrDefaultAsync(h => h.BookingId == bookingId && h.InspectionType == inspectionType, cancellationToken);
}

public class PaymentRecordRepository : Repository<PaymentRecord>, IPaymentRecordRepository
{
    public PaymentRecordRepository(ApplicationDbContext context) : base(context) { }

    public async Task<IReadOnlyList<PaymentRecord>> GetByBookingIdAsync(int bookingId, CancellationToken cancellationToken = default)
        => await Context.PaymentRecords
            .AsNoTracking()
            .Include(p => p.Booking).ThenInclude(b => b.Equipment)
            .Include(p => p.PayerUser)
            .Where(p => p.BookingId == bookingId)
            .OrderByDescending(p => p.PaidAt)
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<PaymentRecord>> GetByUserIdAsync(int userId, CancellationToken cancellationToken = default)
        => await Context.PaymentRecords
            .AsNoTracking()
            .Include(p => p.Booking).ThenInclude(b => b.Equipment)
            .Include(p => p.PayerUser)
            .Where(p => p.Booking.FarmerId == userId || p.Booking.Equipment.OwnerId == userId)
            .OrderByDescending(p => p.PaidAt)
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<PaymentRecord>> GetAllWithDetailsAsync(DateOnly? fromDate = null, DateOnly? toDate = null, string? district = null, CancellationToken cancellationToken = default)
    {
        var query = Context.PaymentRecords
            .AsNoTracking()
            .Include(p => p.Booking).ThenInclude(b => b.Equipment)
            .Include(p => p.PayerUser)
            .AsQueryable();

        if (fromDate.HasValue)
        {
            var start = fromDate.Value.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
            query = query.Where(p => p.PaidAt >= start);
        }

        if (toDate.HasValue)
        {
            var end = toDate.Value.ToDateTime(TimeOnly.MaxValue, DateTimeKind.Utc);
            query = query.Where(p => p.PaidAt <= end);
        }

        if (!string.IsNullOrWhiteSpace(district))
        {
            var dist = district.Trim().ToLowerInvariant();
            query = query.Where(p => p.Booking.Equipment.District.ToLower() == dist);
        }

        return await query.OrderByDescending(p => p.PaidAt).ToListAsync(cancellationToken);
    }

    public async Task<(IReadOnlyList<PaymentRecord> Items, int TotalCount)> GetPagedForAdminAsync(
        PaymentType? paymentType,
        int page,
        int pageSize,
        CancellationToken cancellationToken = default)
    {
        var query = Context.PaymentRecords
            .AsNoTracking()
            .Include(p => p.Booking).ThenInclude(b => b.Equipment)
            .Include(p => p.PayerUser)
            .AsQueryable();

        if (paymentType.HasValue)
        {
            query = query.Where(p => p.PaymentType == paymentType.Value);
        }

        var total = await query.CountAsync(cancellationToken);
        var normalizedPage = Math.Max(1, page);
        var normalizedSize = Math.Clamp(pageSize, 1, 100);
        var items = await query
            .OrderByDescending(p => p.PaidAt)
            .ThenByDescending(p => p.Id)
            .Skip((normalizedPage - 1) * normalizedSize)
            .Take(normalizedSize)
            .ToListAsync(cancellationToken);

        return (items, total);
    }

    public Task<bool> HasPaidPrimaryPaymentAsync(int bookingId, CancellationToken cancellationToken = default)
        => Context.PaymentRecords.AnyAsync(
            p => p.BookingId == bookingId &&
                 p.PaymentType == PaymentType.BookingPayment &&
                 (p.Status == PaymentStatus.Paid || p.Status == PaymentStatus.Pending),
            cancellationToken);
}

public class ReviewRepository : Repository<Review>, IReviewRepository
{
    public ReviewRepository(ApplicationDbContext context) : base(context) { }

    public async Task<IReadOnlyList<Review>> GetByEquipmentIdAsync(int equipmentId, CancellationToken cancellationToken = default)
        => await Context.Reviews
            .AsNoTracking()
            .Include(r => r.Farmer)
            .Include(r => r.Equipment)
            .Where(r => r.EquipmentId == equipmentId)
            .OrderByDescending(r => r.CreatedAt)
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<Review>> GetByFarmerIdAsync(int farmerId, CancellationToken cancellationToken = default)
        => await Context.Reviews
            .AsNoTracking()
            .Include(r => r.Farmer)
            .Include(r => r.Equipment)
            .Where(r => r.FarmerId == farmerId)
            .OrderByDescending(r => r.CreatedAt)
            .ToListAsync(cancellationToken);

    public Task<bool> ExistsForBookingAsync(int bookingId, CancellationToken cancellationToken = default)
        => Context.Reviews.AnyAsync(r => r.BookingId == bookingId, cancellationToken);

    public async Task<(decimal AverageRating, int ReviewCount)> GetEquipmentRatingStatsAsync(int equipmentId, CancellationToken cancellationToken = default)
    {
        var ratings = await Context.Reviews
            .AsNoTracking()
            .Where(r => r.EquipmentId == equipmentId)
            .Select(r => r.Rating)
            .ToListAsync(cancellationToken);

        if (ratings.Count == 0)
        {
            return (0m, 0);
        }

        var avg = Math.Round((decimal)ratings.Average(), 1, MidpointRounding.AwayFromZero);
        return (avg, ratings.Count);
    }
}

public class DisputeRepository : Repository<Dispute>, IDisputeRepository
{
    public DisputeRepository(ApplicationDbContext context) : base(context) { }

    public Task<Dispute?> GetWithDetailsByIdAsync(int id, CancellationToken cancellationToken = default)
        => Context.Disputes
            .Include(d => d.Booking).ThenInclude(b => b.Equipment).ThenInclude(e => e.Owner)
            .Include(d => d.Booking).ThenInclude(b => b.Farmer)
            .Include(d => d.RaisedByUser)
            .Include(d => d.ResolvedByUser)
            .FirstOrDefaultAsync(d => d.Id == id, cancellationToken);

    public async Task<IReadOnlyList<Dispute>> GetByUserIdAsync(int userId, CancellationToken cancellationToken = default)
        => await Context.Disputes
            .AsNoTracking()
            .Include(d => d.Booking).ThenInclude(b => b.Equipment).ThenInclude(e => e.Owner)
            .Include(d => d.Booking).ThenInclude(b => b.Farmer)
            .Include(d => d.RaisedByUser)
            .Include(d => d.ResolvedByUser)
            .Where(d => d.RaisedByUserId == userId || d.Booking.Equipment.OwnerId == userId)
            .OrderByDescending(d => d.CreatedAt)
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<Dispute>> GetAllWithDetailsAsync(DisputeStatus? status = null, DateOnly? fromDate = null, DateOnly? toDate = null, string? district = null, CancellationToken cancellationToken = default)
    {
        var query = Context.Disputes
            .AsNoTracking()
            .Include(d => d.Booking).ThenInclude(b => b.Equipment).ThenInclude(e => e.Owner)
            .Include(d => d.Booking).ThenInclude(b => b.Farmer)
            .Include(d => d.RaisedByUser)
            .Include(d => d.ResolvedByUser)
            .AsQueryable();

        if (status.HasValue)
        {
            query = query.Where(d => d.Status == status.Value);
        }

        if (fromDate.HasValue)
        {
            var start = fromDate.Value.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
            query = query.Where(d => d.CreatedAt >= start);
        }

        if (toDate.HasValue)
        {
            var end = toDate.Value.ToDateTime(TimeOnly.MaxValue, DateTimeKind.Utc);
            query = query.Where(d => d.CreatedAt <= end);
        }

        if (!string.IsNullOrWhiteSpace(district))
        {
            var dist = district.Trim().ToLowerInvariant();
            query = query.Where(d => d.Booking.Equipment.District.ToLower() == dist);
        }

        return await query.OrderByDescending(d => d.CreatedAt).ToListAsync(cancellationToken);
    }
}
