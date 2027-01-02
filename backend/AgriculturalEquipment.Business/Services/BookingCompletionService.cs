using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Interfaces;

namespace AgriculturalEquipment.Business.Services;

public class BookingCompletionService : IBookingCompletionService
{
    private readonly IUnitOfWork _unitOfWork;

    public BookingCompletionService(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    public async Task<bool> TryAutoCompleteInTransactionAsync(
        int bookingId,
        int actorUserId,
        string completionNotes,
        CancellationToken cancellationToken = default)
    {
        var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(bookingId, cancellationToken);
        if (booking is null || booking.Status != BookingStatus.Returned)
        {
            return false;
        }

        // Prevent duplicate completion history entries during concurrent evaluations or retries.
        if (booking.StatusHistories.Any(h => h.ToStatus == BookingStatus.Completed))
        {
            return false;
        }

        var returnInspection = await _unitOfWork.HandoverLogs.GetByBookingAndTypeAsync(
            bookingId,
            InspectionType.Return,
            cancellationToken);

        if (returnInspection is null)
        {
            return false;
        }

        var payments = await _unitOfWork.Payments.GetByBookingIdAsync(bookingId, cancellationToken);
        if (!IsFinalSettlementSatisfied(booking, payments))
        {
            return false;
        }

        var utcNow = DateTime.UtcNow;
        var latestHistoryAt = booking.StatusHistories.Count > 0
            ? booking.StatusHistories.Max(h => h.ChangedAt)
            : DateTime.MinValue;
        var changedAt = utcNow > latestHistoryAt ? utcNow : latestHistoryAt.AddMilliseconds(1);

        booking.Status = BookingStatus.Completed;
        _unitOfWork.Bookings.Update(booking);

        await _unitOfWork.Bookings.AddStatusHistoryAsync(new BookingStatusHistory
        {
            BookingId = booking.Id,
            FromStatus = BookingStatus.Returned,
            ToStatus = BookingStatus.Completed,
            ChangedByUserId = actorUserId,
            Notes = completionNotes,
            ChangedAt = changedAt
        }, cancellationToken);

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        return true;
    }

    public bool IsFinalSettlementSatisfied(Booking booking, IReadOnlyList<PaymentRecord> payments)
    {
        var paidPrimary = payments.FirstOrDefault(p =>
            p.PaymentType == PaymentType.BookingPayment &&
            p.Status == PaymentStatus.Paid);

        var hasDepositSettlement = payments.Any(p =>
            (p.PaymentType == PaymentType.DepositRefund && p.Status == PaymentStatus.Refunded) ||
            (p.PaymentType == PaymentType.DepositSettlement && p.Status == PaymentStatus.DepositSettled));

        // Zero-balance bookings require no fabricated payment record; only an already-held deposit needs settlement.
        if (booking.TotalAmount <= 0m)
        {
            return paidPrimary is null || booking.SecurityDepositAmount <= 0m || hasDepositSettlement;
        }

        if (paidPrimary is null)
        {
            return false;
        }

        if (booking.SecurityDepositAmount > 0m)
        {
            return hasDepositSettlement;
        }

        var totalPaidTowardCharges = payments
            .Where(p =>
                (p.PaymentType == PaymentType.BookingPayment || p.PaymentType == PaymentType.AdditionalCharge) &&
                p.Status == PaymentStatus.Paid)
            .Sum(p => p.Amount);

        return totalPaidTowardCharges >= booking.TotalAmount;
    }
}
