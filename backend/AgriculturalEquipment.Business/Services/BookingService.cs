using System.Data;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.Business.Mapping;
using AgriculturalEquipment.Domain.Common;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Domain.Interfaces;

namespace AgriculturalEquipment.Business.Services;

public class BookingService : IBookingService
{
    private const int MaxRentalDays = 365;
    private readonly IUnitOfWork _unitOfWork;
    private readonly IBookingCompletionService _completionService;

    public BookingService(IUnitOfWork unitOfWork, IBookingCompletionService? completionService = null)
    {
        _unitOfWork = unitOfWork;
        _completionService = completionService ?? new BookingCompletionService(unitOfWork);
    }

    public Task<BookingPriceBreakdownDto> CalculatePriceBreakdownAsync(
        int equipmentId,
        DateOnly startDate,
        DateOnly endDate,
        bool includeOperator,
        CancellationToken cancellationToken = default)
        => CalculatePriceBreakdownAsync(equipmentId, startDate, endDate, null, null, includeOperator, cancellationToken);

    public async Task<BookingPriceBreakdownDto> CalculatePriceBreakdownAsync(
        int equipmentId,
        DateOnly? startDate,
        DateOnly? endDate,
        DateTime? startDateTime,
        DateTime? endDateTime,
        bool includeOperator,
        CancellationToken cancellationToken = default)
    {
        var equipment = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        var schedule = ResolveScheduleAndPricing(equipment, startDate, endDate, startDateTime, endDateTime, includeOperator, allowPastStart: true);

        return new BookingPriceBreakdownDto(
            schedule.RentalDays,
            equipment.DailyRate,
            equipment.OperatorDailyFee,
            includeOperator,
            schedule.BaseRent,
            schedule.OperatorFee,
            schedule.Deposit,
            0m,
            0m,
            schedule.Total,
            equipment.RentalUnit.ToString(),
            schedule.DurationUnits,
            equipment.DailyRate,
            equipment.OperatorDailyFee,
            schedule.StartDateTime,
            schedule.EndDateTime);
    }

    public async Task<BookingDto> CreateBookingAsync(int farmerId, CreateBookingRequestDto request, CancellationToken cancellationToken = default)
    {
        var farmer = await _unitOfWork.Users.GetByIdAsync(farmerId, cancellationToken)
            ?? throw new NotFoundException("Farmer account not found.");

        if (farmer.Role != UserRole.Farmer)
        {
            throw new ForbiddenException("Only Farmer accounts can submit booking requests.");
        }

        var bookingId = await _unitOfWork.ExecuteSerializableAsync(async ct =>
        {
            var equipment = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(request.EquipmentId, ct)
                ?? throw new NotFoundException("Equipment listing not found.");

            if (equipment.VerificationStatus != EquipmentVerificationStatus.Approved || !equipment.IsAvailable)
            {
                throw new ConflictException("This equipment is currently unavailable for booking.");
            }

            if (equipment.OwnerId == farmerId)
            {
                throw new ForbiddenException("Owners cannot book their own equipment.");
            }

            var schedule = ResolveScheduleAndPricing(
                equipment,
                request.StartDate,
                request.EndDate,
                request.StartDateTime,
                request.EndDateTime,
                request.Operator,
                allowPastStart: false);

            if (await _unitOfWork.Bookings.HasActiveBookingOverlapAsync(
                    request.EquipmentId,
                    schedule.StartDateTime,
                    schedule.EndDateTime,
                    cancellationToken: ct))
            {
                throw new ConflictException("These dates overlap an existing active booking.");
            }

            if (await _unitOfWork.AvailabilityBlocks.HasOverlapAsync(
                    request.EquipmentId,
                    schedule.StartDateTime,
                    schedule.EndDateTime,
                    cancellationToken: ct))
            {
                throw new ConflictException("These dates overlap a maintenance blackout.");
            }

            var booking = new Booking
            {
                EquipmentId = equipment.Id,
                FarmerId = farmerId,
                RentalUnit = equipment.RentalUnit,
                StartDate = schedule.StartDate,
                EndDate = schedule.EndDate,
                StartDateTime = schedule.StartDateTime,
                EndDateTime = schedule.EndDateTime,
                RentalDays = schedule.RentalDays,
                DurationUnits = schedule.DurationUnits,
                IncludeOperator = request.Operator,
                Status = BookingStatus.Pending,
                DailyRateSnapshot = equipment.DailyRate,
                OperatorDailyFeeSnapshot = equipment.OperatorDailyFee,
                BaseRentAmount = schedule.BaseRent,
                OperatorFeeAmount = schedule.OperatorFee,
                SecurityDepositAmount = schedule.Deposit,
                AdditionalChargesAmount = 0m,
                AdjustmentAmount = 0m,
                TotalAmount = schedule.Total
            };

            await _unitOfWork.Bookings.AddAsync(booking, ct);
            await _unitOfWork.SaveChangesAsync(ct);

            await _unitOfWork.Bookings.AddStatusHistoryAsync(new BookingStatusHistory
            {
                BookingId = booking.Id,
                FromStatus = null,
                ToStatus = BookingStatus.Pending,
                ChangedByUserId = farmerId,
                Notes = "Booking request submitted.",
                ChangedAt = DateTime.UtcNow
            }, ct);

            await _unitOfWork.SaveChangesAsync(ct);
            return booking.Id;
        }, cancellationToken);

        var created = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(bookingId, cancellationToken);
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

    public async Task<PagedResult<BookingDto>> GetPagedBookingsForAdminAsync(
        BookingStatus? status = null,
        int page = 1,
        int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var safePage = Math.Max(1, page);
        var safeSize = Math.Clamp(pageSize, 1, 100);
        var (items, totalCount) = await _unitOfWork.Bookings.GetPagedForAdminAsync(status, safePage, safeSize, cancellationToken);
        var totalPages = totalCount == 0 ? 1 : (int)Math.Ceiling(totalCount / (double)safeSize);
        return new PagedResult<BookingDto>(items.Select(DtoMapper.ToBookingDto).ToList(), totalCount, safePage, safeSize, totalPages);
    }

    public async Task<BookingDto> ApproveAsync(int bookingId, int ownerId, CancellationToken cancellationToken = default)
    {
        var updatedBookingId = await _unitOfWork.ExecuteSerializableAsync(async ct =>
        {
            var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(bookingId, ct)
                ?? throw new NotFoundException("Booking not found.");

            if (booking.Equipment.OwnerId != ownerId)
            {
                throw new ForbiddenException("Only the equipment owner can approve this booking.");
            }

            if (booking.Status != BookingStatus.Pending)
            {
                throw new ConflictException($"Cannot approve a booking in '{booking.Status}' status.");
            }

            var bookingStartDT = booking.StartDateTime == default
                ? BookingOverlapRules.GetDailyStartDateTime(booking.StartDate)
                : booking.StartDateTime;
            var bookingEndDT = booking.EndDateTime == default
                ? BookingOverlapRules.GetDailyEndDateTime(booking.EndDate)
                : booking.EndDateTime;

            if (await _unitOfWork.Bookings.HasApprovedOrInUseOverlapAsync(booking.EquipmentId, bookingStartDT, bookingEndDT, booking.Id, ct))
            {
                throw new ConflictException("Cannot approve because another approved or active booking overlaps these dates.");
            }

            if (await _unitOfWork.AvailabilityBlocks.HasOverlapAsync(booking.EquipmentId, bookingStartDT, bookingEndDT, cancellationToken: ct))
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
            }, ct);

            await _unitOfWork.SaveChangesAsync(ct);
            return booking.Id;
        }, cancellationToken);

        var updated = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(updatedBookingId, cancellationToken);
        return DtoMapper.ToBookingDto(updated!);
    }

    public async Task<BookingDto> RejectAsync(int bookingId, int ownerId, string? reason, CancellationToken cancellationToken = default)
    {
        var updatedBookingId = await _unitOfWork.ExecuteSerializableAsync(async ct =>
        {
            var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(bookingId, ct)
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
            }, ct);

            await CreateCancellationRefundIfPaidAsync(
                booking,
                ownerId,
                $"Automatic mock refund upon rejection: {booking.RejectionReason}",
                ct);

            await _unitOfWork.SaveChangesAsync(ct);
            return booking.Id;
        }, cancellationToken);

        var updated = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(updatedBookingId, cancellationToken);
        return DtoMapper.ToBookingDto(updated!);
    }

    public async Task<BookingDto> CancelAsync(int bookingId, int requesterId, UserRole requesterRole, string? reason, CancellationToken cancellationToken = default)
    {
        var updatedBookingId = await _unitOfWork.ExecuteSerializableAsync(async ct =>
        {
            var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(bookingId, ct)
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

            var nowUtc = DateTime.UtcNow;
            var startBoundaryUtc = booking.StartDateTime == default
                ? BookingOverlapRules.GetDailyStartDateTime(booking.StartDate)
                : (booking.StartDateTime.Kind == DateTimeKind.Local
                    ? booking.StartDateTime.ToUniversalTime()
                    : booking.StartDateTime);

            if (nowUtc >= startBoundaryUtc)
            {
                throw new ConflictException("Bookings can only be cancelled strictly before the scheduled start date and time.");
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
            }, ct);

            await CreateCancellationRefundIfPaidAsync(
                booking,
                requesterId,
                $"Automatic mock refund upon cancellation: {booking.CancellationReason}",
                ct);

            await _unitOfWork.SaveChangesAsync(ct);
            return booking.Id;
        }, cancellationToken);

        var updated = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(updatedBookingId, cancellationToken);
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
        var completedBookingId = await _unitOfWork.ExecuteSerializableAsync(async ct =>
        {
            var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(bookingId, ct)
                ?? throw new NotFoundException("Booking not found.");

            if (requesterRole != UserRole.Admin && booking.Equipment.OwnerId != requesterId)
            {
                throw new ForbiddenException("Only the equipment owner or an admin can complete a returned booking.");
            }

            if (booking.Status == BookingStatus.Completed)
            {
                return booking.Id;
            }

            if (booking.Status != BookingStatus.Returned)
            {
                throw new ConflictException("Only returned bookings that have completed final payment settlement can be marked as completed.");
            }

            var completed = await _completionService.TryAutoCompleteInTransactionAsync(
                bookingId,
                requesterId,
                "Booking completed after return inspection and final payment settlement verification.",
                ct);

            if (!completed)
            {
                var returnInspection = await _unitOfWork.HandoverLogs.GetByBookingAndTypeAsync(
                    bookingId,
                    InspectionType.Return,
                    ct);

                if (returnInspection is null)
                {
                    throw new ConflictException("Cannot complete booking before a return inspection is recorded.");
                }

                throw new ConflictException("Cannot complete booking before final payment settlement is recorded.");
            }

            return booking.Id;
        }, cancellationToken);

        var updated = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(completedBookingId, cancellationToken);
        return DtoMapper.ToBookingDto(updated!);
    }

    private sealed record ScheduleAndPricing(
        DateOnly StartDate,
        DateOnly EndDate,
        DateTime StartDateTime,
        DateTime EndDateTime,
        int RentalDays,
        decimal DurationUnits,
        decimal BaseRent,
        decimal OperatorFee,
        decimal Deposit,
        decimal Total);

    private static ScheduleAndPricing ResolveScheduleAndPricing(
        Equipment equipment,
        DateOnly? startDate,
        DateOnly? endDate,
        DateTime? startDateTime,
        DateTime? endDateTime,
        bool includeOperator,
        bool allowPastStart)
    {
        if (equipment.RentalUnit == RentalUnit.Hourly)
        {
            DateTime startDT;
            DateTime endDT;

            if (startDateTime.HasValue && endDateTime.HasValue)
            {
                startDT = startDateTime.Value;
                endDT = endDateTime.Value;
            }
            else if (startDate.HasValue && endDate.HasValue && !startDateTime.HasValue && !endDateTime.HasValue)
            {
                throw new ValidationException("Hourly equipment bookings require startDateTime and endDateTime.");
            }
            else
            {
                throw new ValidationException("Both startDateTime and endDateTime are required for hourly rentals.");
            }

            if (endDT <= startDT)
            {
                throw new ValidationException("End date/time must be after the start date/time.");
            }

            if (!allowPastStart)
            {
                var now = startDT.Kind == DateTimeKind.Utc ? DateTime.UtcNow : DateTime.Now;
                if (startDT < now)
                {
                    throw new ValidationException("Start date/time cannot be in the past.");
                }
            }

            var durationHours = BookingOverlapRules.CalculateHours(startDT, endDT);
            if (durationHours < 1m)
            {
                throw new ValidationException("Minimum hourly rental duration is 1 hour.");
            }

            var maxHours = MaxRentalDays * 24m;
            if (durationHours > maxHours)
            {
                throw new ValidationException($"Hourly rental duration cannot exceed {maxHours} hours.");
            }

            var resolvedStartDate = DateOnly.FromDateTime(startDT);
            var resolvedEndDate = BookingOverlapRules.GetInclusiveEndDate(startDT, endDT);
            var rentalDays = Math.Max(1, (int)Math.Ceiling(durationHours / 24m));
            var baseRent = Math.Round(equipment.DailyRate * durationHours, 2, MidpointRounding.AwayFromZero);
            var operatorFee = includeOperator
                ? Math.Round(equipment.OperatorDailyFee * durationHours, 2, MidpointRounding.AwayFromZero)
                : 0m;
            var deposit = equipment.SecurityDeposit;
            var total = baseRent + operatorFee + deposit;

            return new ScheduleAndPricing(
                resolvedStartDate,
                resolvedEndDate,
                startDT,
                endDT,
                rentalDays,
                durationHours,
                baseRent,
                operatorFee,
                deposit,
                total);
        }

        DateOnly dailyStart = startDate
            ?? (startDateTime.HasValue
                ? DateOnly.FromDateTime(startDateTime.Value)
                : throw new ValidationException("Start date and end date are required."));

        DateOnly dailyEnd = endDate
            ?? (endDateTime.HasValue
                ? BookingOverlapRules.GetInclusiveEndDate(
                    dailyStart.ToDateTime(TimeOnly.MinValue),
                    endDateTime.Value)
                : throw new ValidationException("Start date and end date are required."));

        var days = ValidateDatesAndComputeDays(dailyStart, dailyEnd, allowPastStart);
        var slotStart = BookingOverlapRules.GetDailyStartDateTime(dailyStart);
        var slotEnd = BookingOverlapRules.GetDailyEndDateTime(dailyEnd);
        var dailyBaseRent = Math.Round(equipment.DailyRate * days, 2, MidpointRounding.AwayFromZero);
        var dailyOperatorFee = includeOperator
            ? Math.Round(equipment.OperatorDailyFee * days, 2, MidpointRounding.AwayFromZero)
            : 0m;
        var dailyDeposit = equipment.SecurityDeposit;

        return new ScheduleAndPricing(
            dailyStart,
            dailyEnd,
            slotStart,
            slotEnd,
            days,
            days,
            dailyBaseRent,
            dailyOperatorFee,
            dailyDeposit,
            dailyBaseRent + dailyOperatorFee + dailyDeposit);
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

        var days = BookingOverlapRules.CalculateInclusiveDays(startDate, endDate);
        if (days > MaxRentalDays)
        {
            throw new ValidationException($"Rental duration cannot exceed {MaxRentalDays} days.");
        }

        return days;
    }
}
