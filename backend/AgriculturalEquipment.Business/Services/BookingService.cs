using System.Data;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.Business.Mapping;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Domain.Interfaces;

namespace AgriculturalEquipment.Business.Services;

public class BookingService : IBookingService
{
    private const int MaxRentalDays = 365;
    private readonly IUnitOfWork _unitOfWork;

    public BookingService(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    public async Task<BookingPriceBreakdownDto> CalculatePriceBreakdownAsync(
        int equipmentId,
        DateOnly startDate,
        DateOnly endDate,
        bool includeOperator,
        CancellationToken cancellationToken = default)
    {
        var days = ValidateDatesAndComputeDays(startDate, endDate, allowPastStart: true);
        var equipment = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        var baseRent = equipment.DailyRate * days;
        var operatorFee = includeOperator ? equipment.OperatorDailyFee * days : 0m;
        var deposit = equipment.SecurityDeposit;
        var total = baseRent + operatorFee + deposit;

        return new BookingPriceBreakdownDto(
            days,
            equipment.DailyRate,
            equipment.OperatorDailyFee,
            includeOperator,
            baseRent,
            operatorFee,
            deposit,
            0m,
            0m,
            total);
    }

    public async Task<BookingDto> CreateBookingAsync(int farmerId, CreateBookingRequestDto request, CancellationToken cancellationToken = default)
    {
        var days = ValidateDatesAndComputeDays(request.StartDate, request.EndDate, allowPastStart: false);

        var farmer = await _unitOfWork.Users.GetByIdAsync(farmerId, cancellationToken)
            ?? throw new NotFoundException("Farmer account not found.");

        if (farmer.Role != UserRole.Farmer)
        {
            throw new ForbiddenException("Only Farmer accounts can submit booking requests.");
        }

        await using var tx = await _unitOfWork.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);

        var equipment = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(request.EquipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        if (equipment.VerificationStatus != EquipmentVerificationStatus.Approved || !equipment.IsAvailable)
        {
            throw new ConflictException("This equipment is currently unavailable for booking.");
        }

        if (equipment.OwnerId == farmerId)
        {
            throw new ForbiddenException("Owners cannot book their own equipment.");
        }

        if (await _unitOfWork.Bookings.HasActiveBookingOverlapAsync(request.EquipmentId, request.StartDate, request.EndDate, cancellationToken: cancellationToken))
        {
            throw new ConflictException("These dates overlap an existing active booking.");
        }

        if (await _unitOfWork.AvailabilityBlocks.HasOverlapAsync(request.EquipmentId, request.StartDate, request.EndDate, cancellationToken: cancellationToken))
        {
            throw new ConflictException("These dates overlap a maintenance blackout.");
        }

        var baseRent = equipment.DailyRate * days;
        var operatorFee = request.Operator ? equipment.OperatorDailyFee * days : 0m;
        var deposit = equipment.SecurityDeposit;
        var total = baseRent + operatorFee + deposit;

        var booking = new Booking
        {
            EquipmentId = equipment.Id,
            FarmerId = farmerId,
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            RentalDays = days,
            IncludeOperator = request.Operator,
            Status = BookingStatus.Pending,
            DailyRateSnapshot = equipment.DailyRate,
            OperatorDailyFeeSnapshot = equipment.OperatorDailyFee,
            BaseRentAmount = baseRent,
            OperatorFeeAmount = operatorFee,
            SecurityDepositAmount = deposit,
            AdditionalChargesAmount = 0m,
            AdjustmentAmount = 0m,
            TotalAmount = total
        };

        await _unitOfWork.Bookings.AddAsync(booking, cancellationToken);
        await _unitOfWork.SaveChangesAsync(cancellationToken);

        await _unitOfWork.Bookings.AddStatusHistoryAsync(new BookingStatusHistory
        {
            BookingId = booking.Id,
            FromStatus = null,
            ToStatus = BookingStatus.Pending,
            ChangedByUserId = farmerId,
            Notes = "Booking request submitted.",
            ChangedAt = DateTime.UtcNow
        }, cancellationToken);

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        var created = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(booking.Id, cancellationToken);
        return DtoMapper.ToBookingDto(created!);
    }

    public async Task<BookingDto> GetByIdAsync(int bookingId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default)
    {
        var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(bookingId, cancellationToken)
            ?? throw new NotFoundException("Booking not found.");

        var isAllowed = requesterRole == UserRole.Admin ||
                        booking.FarmerId == requesterId ||
                        booking.Equipment.OwnerId == requesterId;

        if (!isAllowed)
        {
            throw new ForbiddenException("You are not authorized to access this booking.");
        }

        return DtoMapper.ToBookingDto(booking);
    }

    public async Task<IReadOnlyList<BookingDto>> GetFarmerBookingsAsync(int farmerId, CancellationToken cancellationToken = default)
    {
        var bookings = await _unitOfWork.Bookings.GetByFarmerIdAsync(farmerId, cancellationToken);
        return bookings.Select(DtoMapper.ToBookingDto).ToList();
    }

    public async Task<IReadOnlyList<BookingDto>> GetOwnerBookingsAsync(int ownerId, CancellationToken cancellationToken = default)
    {
        var bookings = await _unitOfWork.Bookings.GetByOwnerIdAsync(ownerId, cancellationToken: cancellationToken);
        return bookings.Select(DtoMapper.ToBookingDto).ToList();
    }

    public async Task<IReadOnlyList<BookingDto>> GetAllBookingsForAdminAsync(CancellationToken cancellationToken = default)
    {
        var bookings = await _unitOfWork.Bookings.GetAllWithDetailsAsync(cancellationToken: cancellationToken);
        return bookings.Select(DtoMapper.ToBookingDto).ToList();
    }

    public async Task<BookingDto> ApproveAsync(int bookingId, int ownerId, CancellationToken cancellationToken = default)
    {
        await using var tx = await _unitOfWork.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);

        var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(bookingId, cancellationToken)
            ?? throw new NotFoundException("Booking not found.");

        if (booking.Equipment.OwnerId != ownerId)
        {
            throw new ForbiddenException("Only the equipment owner can approve this booking.");
        }

        if (booking.Status != BookingStatus.Pending)
        {
            throw new ConflictException($"Cannot approve a booking in '{booking.Status}' status.");
        }

        if (await _unitOfWork.Bookings.HasApprovedOrInUseOverlapAsync(booking.EquipmentId, booking.StartDate, booking.EndDate, booking.Id, cancellationToken))
        {
            throw new ConflictException("Cannot approve because another approved or active booking overlaps these dates.");
        }

        if (await _unitOfWork.AvailabilityBlocks.HasOverlapAsync(booking.EquipmentId, booking.StartDate, booking.EndDate, cancellationToken: cancellationToken))
        {
            throw new ConflictException("Cannot approve because a maintenance blackout overlaps these dates.");
        }

        var previousStatus = booking.Status;
        booking.Status = BookingStatus.Approved;
        _unitOfWork.Bookings.Update(booking);

        await _unitOfWork.Bookings.AddStatusHistoryAsync(new BookingStatusHistory
        {
            BookingId = booking.Id,
            FromStatus = previousStatus,
            ToStatus = BookingStatus.Approved,
            ChangedByUserId = ownerId,
            Notes = "Booking approved by owner.",
            ChangedAt = DateTime.UtcNow
        }, cancellationToken);

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        var updated = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(booking.Id, cancellationToken);
        return DtoMapper.ToBookingDto(updated!);
    }

    public async Task<BookingDto> RejectAsync(int bookingId, int ownerId, string? reason, CancellationToken cancellationToken = default)
    {
        await using var tx = await _unitOfWork.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);

        var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(bookingId, cancellationToken)
            ?? throw new NotFoundException("Booking not found.");

        if (booking.Equipment.OwnerId != ownerId)
        {
            throw new ForbiddenException("Only the equipment owner can reject this booking.");
        }

        if (booking.Status != BookingStatus.Pending)
        {
            throw new ConflictException($"Cannot reject a booking in '{booking.Status}' status.");
        }

        var previousStatus = booking.Status;
        booking.Status = BookingStatus.Rejected;
        booking.RejectionReason = string.IsNullOrWhiteSpace(reason) ? "Rejected by equipment owner." : reason.Trim();
        _unitOfWork.Bookings.Update(booking);

        await _unitOfWork.Bookings.AddStatusHistoryAsync(new BookingStatusHistory
        {
            BookingId = booking.Id,
            FromStatus = previousStatus,
            ToStatus = BookingStatus.Rejected,
            ChangedByUserId = ownerId,
            Notes = booking.RejectionReason,
            ChangedAt = DateTime.UtcNow
        }, cancellationToken);

        await CreateCancellationRefundIfPaidAsync(
            booking,
            ownerId,
            $"Automatic mock refund upon rejection: {booking.RejectionReason}",
            cancellationToken);

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        var updated = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(booking.Id, cancellationToken);
        return DtoMapper.ToBookingDto(updated!);
    }

    public async Task<BookingDto> CancelAsync(int bookingId, int requesterId, UserRole requesterRole, string? reason, CancellationToken cancellationToken = default)
    {
        await using var tx = await _unitOfWork.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);

        var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(bookingId, cancellationToken)
            ?? throw new NotFoundException("Booking not found.");

        var isAuthorized = requesterRole == UserRole.Admin ||
                           booking.FarmerId == requesterId ||
                           booking.Equipment.OwnerId == requesterId;

        if (!isAuthorized)
        {
            throw new ForbiddenException("You are not authorized to cancel this booking.");
        }

        if (booking.Status != BookingStatus.Pending && booking.Status != BookingStatus.Approved)
        {
            throw new ConflictException($"Bookings in '{booking.Status}' status cannot be cancelled.");
        }

        var previousStatus = booking.Status;
        booking.Status = BookingStatus.Cancelled;
        booking.CancellationReason = string.IsNullOrWhiteSpace(reason) ? $"Cancelled by {requesterRole}." : reason.Trim();
        _unitOfWork.Bookings.Update(booking);

        await _unitOfWork.Bookings.AddStatusHistoryAsync(new BookingStatusHistory
        {
            BookingId = booking.Id,
            FromStatus = previousStatus,
            ToStatus = BookingStatus.Cancelled,
            ChangedByUserId = requesterId,
            Notes = booking.CancellationReason,
            ChangedAt = DateTime.UtcNow
        }, cancellationToken);

        await CreateCancellationRefundIfPaidAsync(
            booking,
            requesterId,
            $"Automatic mock refund upon cancellation: {booking.CancellationReason}",
            cancellationToken);

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        var updated = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(booking.Id, cancellationToken);
        return DtoMapper.ToBookingDto(updated!);
    }

    private async Task CreateCancellationRefundIfPaidAsync(
        Booking booking,
        int actorUserId,
        string note,
        CancellationToken cancellationToken)
    {
        var payments = await _unitOfWork.Payments.GetByBookingIdAsync(booking.Id, cancellationToken);
        var paidPrimary = payments.FirstOrDefault(p => p.IsPrimaryBookingPayment == true && p.Status == PaymentStatus.Paid);
        var hasRefundOrSettlement = payments.Any(p =>
            p.PaymentType == PaymentType.DepositRefund || p.PaymentType == PaymentType.DepositSettlement);

        if (paidPrimary is null || hasRefundOrSettlement)
        {
            return;
        }

        var reference = $"MOCK-REF-{Guid.NewGuid():N}"[..24].ToUpperInvariant();
        var refund = new PaymentRecord
        {
            BookingId = booking.Id,
            PayerUserId = actorUserId,
            Amount = paidPrimary.Amount,
            DepositPortion = paidPrimary.DepositPortion,
            PaymentMethod = "MockBookingRefund",
            PaymentType = PaymentType.DepositRefund,
            Status = PaymentStatus.Refunded,
            TransactionReference = reference,
            IsPrimaryBookingPayment = null,
            Notes = note,
            PaidAt = DateTime.UtcNow
        };

        await _unitOfWork.Payments.AddAsync(refund, cancellationToken);
    }

    public async Task<BookingDto> CompleteAsync(int bookingId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default)
    {
        var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(bookingId, cancellationToken)
            ?? throw new NotFoundException("Booking not found.");

        if (requesterRole != UserRole.Admin && booking.Equipment.OwnerId != requesterId)
        {
            throw new ForbiddenException("Only the equipment owner or an admin can complete a returned booking.");
        }

        if (booking.Status != BookingStatus.Returned)
        {
            throw new ConflictException("Only returned bookings can be marked as completed.");
        }

        booking.Status = BookingStatus.Completed;
        _unitOfWork.Bookings.Update(booking);

        await _unitOfWork.Bookings.AddStatusHistoryAsync(new BookingStatusHistory
        {
            BookingId = booking.Id,
            FromStatus = BookingStatus.Returned,
            ToStatus = BookingStatus.Completed,
            ChangedByUserId = requesterId,
            Notes = "Booking marked as completed.",
            ChangedAt = DateTime.UtcNow
        }, cancellationToken);

        await _unitOfWork.SaveChangesAsync(cancellationToken);

        var updated = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(booking.Id, cancellationToken);
        return DtoMapper.ToBookingDto(updated!);
    }

    private static int ValidateDatesAndComputeDays(DateOnly startDate, DateOnly endDate, bool allowPastStart)
    {
        if (endDate < startDate)
        {
            throw new ValidationException("End date must be on or after the start date.");
        }

        if (!allowPastStart && startDate < DateOnly.FromDateTime(DateTime.UtcNow))
        {
            throw new ValidationException("Start date cannot be in the past.");
        }

        var days = endDate.DayNumber - startDate.DayNumber + 1;
        if (days > MaxRentalDays)
        {
            throw new ValidationException($"Rental duration cannot exceed {MaxRentalDays} days.");
        }

        return days;
    }
}
