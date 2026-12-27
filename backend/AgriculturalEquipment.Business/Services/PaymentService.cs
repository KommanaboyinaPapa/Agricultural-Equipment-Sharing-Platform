using System.Data;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.Business.Mapping;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Domain.Interfaces;

namespace AgriculturalEquipment.Business.Services;

/// <summary>
/// Mock payment and refundable security deposit settlement service.
/// Does not connect to any real payment gateway or store sensitive card/banking credentials.
/// </summary>
public class PaymentService : IPaymentService
{
    private readonly IUnitOfWork _unitOfWork;

    public PaymentService(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    public async Task<PaymentRecordDto> InitiateMockPaymentAsync(int farmerId, InitiatePaymentRequestDto request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.Method))
        {
            throw new ValidationException("Payment method is required.");
        }

        await using var tx = await _unitOfWork.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);

        var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(request.BookingId, cancellationToken)
            ?? throw new NotFoundException("Booking not found.");

        if (booking.FarmerId != farmerId)
        {
            throw new ForbiddenException("You can only pay for your own bookings.");
        }

        if (booking.Status == BookingStatus.Rejected || booking.Status == BookingStatus.Cancelled)
        {
            throw new ValidationException("Rejected or cancelled bookings cannot be paid.");
        }

        if (await _unitOfWork.Payments.HasPaidPrimaryPaymentAsync(booking.Id, cancellationToken))
        {
            throw new ConflictException("A payment has already been recorded for this booking.");
        }

        var now = DateTime.UtcNow;
        var reference = $"MOCK-TXN-{Guid.NewGuid():N}"[..24].ToUpperInvariant();

        var record = new PaymentRecord
        {
            BookingId = booking.Id,
            PayerUserId = farmerId,
            Amount = booking.TotalAmount,
            DepositPortion = booking.SecurityDepositAmount,
            PaymentMethod = request.Method.Trim(),
            PaymentType = PaymentType.BookingPayment,
            Status = request.SimulateFailure ? PaymentStatus.Failed : PaymentStatus.Paid,
            TransactionReference = reference,
            // Only active/paid primary payments hold the unique slot; failed attempts remain retryable.
            IsPrimaryBookingPayment = request.SimulateFailure ? null : true,
            Notes = request.SimulateFailure
                ? "Mock payment failed (simulated failure)."
                : (string.IsNullOrWhiteSpace(request.Notes) ? "Mock payment recorded." : request.Notes.Trim()),
            PaidAt = now,
            Booking = booking
        };

        await _unitOfWork.Payments.AddAsync(record, cancellationToken);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        return DtoMapper.ToPaymentDto(record);
    }

    public async Task<PaymentRecordDto> SettleDepositAsync(int actorUserId, UserRole actorRole, DepositSettlementRequestDto request, CancellationToken cancellationToken = default)
    {
        if (request.DeductionAmount is < 0)
        {
            throw new ValidationException("Deduction amount cannot be negative.");
        }

        await using var tx = await _unitOfWork.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);

        var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(request.BookingId, cancellationToken)
            ?? throw new NotFoundException("Booking not found.");

        if (actorRole != UserRole.Admin && booking.Equipment.OwnerId != actorUserId)
        {
            throw new ForbiddenException("Only the equipment owner or an admin can settle the security deposit.");
        }

        if (booking.Status != BookingStatus.Returned && booking.Status != BookingStatus.Completed)
        {
            throw new ConflictException("Security deposit can only be settled after equipment return inspection.");
        }

        var existingPayments = await _unitOfWork.Payments.GetByBookingIdAsync(booking.Id, cancellationToken);
        var hasPaidBooking = existingPayments.Any(p => p.PaymentType == PaymentType.BookingPayment && p.Status == PaymentStatus.Paid);
        if (!hasPaidBooking)
        {
            throw new ConflictException("Cannot settle deposit because no completed booking payment was recorded.");
        }

        var alreadySettled = existingPayments.Any(p =>
            p.PaymentType == PaymentType.DepositRefund || p.PaymentType == PaymentType.DepositSettlement);
        if (alreadySettled)
        {
            throw new ConflictException("Security deposit settlement has already been recorded for this booking.");
        }

        var computedDeduction = request.DeductionAmount
            ?? Math.Max(0m, booking.AdditionalChargesAmount + Math.Max(0m, booking.AdjustmentAmount));

        if (computedDeduction > booking.SecurityDepositAmount)
        {
            throw new ValidationException("Deduction amount cannot exceed the booking security deposit.");
        }

        var refundableAmount = booking.SecurityDepositAmount - computedDeduction;
        var isFullRefund = computedDeduction == 0m;
        var reference = $"MOCK-DEP-{Guid.NewGuid():N}"[..24].ToUpperInvariant();

        var settlement = new PaymentRecord
        {
            BookingId = booking.Id,
            PayerUserId = actorUserId,
            Amount = refundableAmount,
            DepositPortion = computedDeduction,
            PaymentMethod = "MockDepositSettlement",
            PaymentType = isFullRefund ? PaymentType.DepositRefund : PaymentType.DepositSettlement,
            Status = isFullRefund ? PaymentStatus.Refunded : PaymentStatus.DepositSettled,
            TransactionReference = reference,
            IsPrimaryBookingPayment = null,
            Notes = string.IsNullOrWhiteSpace(request.Reason)
                ? (isFullRefund ? "Full security deposit refunded." : $"Deposit settled with deduction of {computedDeduction:0.00}.")
                : request.Reason.Trim(),
            PaidAt = DateTime.UtcNow,
            Booking = booking
        };

        await _unitOfWork.Payments.AddAsync(settlement, cancellationToken);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        return DtoMapper.ToPaymentDto(settlement);
    }

    public async Task<IReadOnlyList<PaymentRecordDto>> GetBookingPaymentsAsync(int bookingId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default)
    {
        var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(bookingId, cancellationToken)
            ?? throw new NotFoundException("Booking not found.");

        var isAuthorized = requesterRole == UserRole.Admin ||
                           booking.FarmerId == requesterId ||
                           booking.Equipment.OwnerId == requesterId;

        if (!isAuthorized)
        {
            throw new ForbiddenException("You are not authorized to view payments for this booking.");
        }

        var payments = await _unitOfWork.Payments.GetByBookingIdAsync(bookingId, cancellationToken);
        return payments.Select(DtoMapper.ToPaymentDto).ToList();
    }

    public async Task<IReadOnlyList<PaymentRecordDto>> GetUserPaymentHistoryAsync(int userId, CancellationToken cancellationToken = default)
    {
        var payments = await _unitOfWork.Payments.GetByUserIdAsync(userId, cancellationToken);
        return payments.Select(DtoMapper.ToPaymentDto).ToList();
    }

    public async Task<IReadOnlyList<PaymentRecordDto>> GetAllPaymentsForAdminAsync(CancellationToken cancellationToken = default)
    {
        var payments = await _unitOfWork.Payments.GetAllWithDetailsAsync(cancellationToken: cancellationToken);
        return payments.Select(DtoMapper.ToPaymentDto).ToList();
    }
}
