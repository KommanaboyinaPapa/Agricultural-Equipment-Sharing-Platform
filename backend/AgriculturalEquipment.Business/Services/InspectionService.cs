using System.Data;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.Business.Mapping;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Domain.Interfaces;

namespace AgriculturalEquipment.Business.Services;

public class InspectionService : IInspectionService
{
    private readonly IUnitOfWork _unitOfWork;
    private readonly IBookingCompletionService _completionService;

    public InspectionService(IUnitOfWork unitOfWork, IBookingCompletionService? completionService = null)
    {
        _unitOfWork = unitOfWork;
        _completionService = completionService ?? new BookingCompletionService(unitOfWork);
    }

    public async Task<HandoverLogDto> RecordHandoverAsync(int bookingId, int ownerId, CreateHandoverRequestDto request, CancellationToken cancellationToken = default)
    {
        if (request.MeterReading < 0)
        {
            throw new ValidationException("Meter reading cannot be negative.");
        }

        if (!Enum.TryParse<EquipmentCondition>(request.Condition.Trim(), ignoreCase: true, out var condition) ||
            condition == EquipmentCondition.Damaged)
        {
            throw new ValidationException("Handover condition must be Good, Fair, or Poor.");
        }

        await _unitOfWork.ExecuteSerializableAsync(async ct =>
        {
            var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(bookingId, ct)
                ?? throw new NotFoundException("Booking not found.");

            if (booking.Equipment.OwnerId != ownerId)
            {
                throw new ForbiddenException("Only the equipment owner can record handover inspection.");
            }

            if (booking.Status != BookingStatus.Approved)
            {
                throw new ConflictException("Handover requires an approved booking.");
            }

            var existingHandover = await _unitOfWork.HandoverLogs.GetByBookingAndTypeAsync(bookingId, InspectionType.Handover, ct);
            if (existingHandover is not null)
            {
                throw new ConflictException("Handover inspection has already been recorded for this booking.");
            }

            var now = DateTime.UtcNow;
            var log = new HandoverLog
            {
                BookingId = bookingId,
                InspectorUserId = ownerId,
                InspectionType = InspectionType.Handover,
                MeterReading = request.MeterReading,
                Condition = condition,
                Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim(),
                InspectedAt = now
            };

            await _unitOfWork.HandoverLogs.AddAsync(log, ct);

            booking.Status = BookingStatus.InUse;
            _unitOfWork.Bookings.Update(booking);

            await _unitOfWork.Bookings.AddStatusHistoryAsync(new BookingStatusHistory
            {
                BookingId = bookingId,
                FromStatus = BookingStatus.Approved,
                ToStatus = BookingStatus.InUse,
                ChangedByUserId = ownerId,
                Notes = $"Handover recorded at meter reading {request.MeterReading}.",
                ChangedAt = now
            }, ct);

            await _unitOfWork.SaveChangesAsync(ct);
            return log.Id;
        }, cancellationToken);

        var saved = await _unitOfWork.HandoverLogs.GetByBookingAndTypeAsync(bookingId, InspectionType.Handover, cancellationToken);
        return DtoMapper.ToHandoverLogDto(saved!);
    }

    public async Task<HandoverLogDto> RecordReturnInspectionAsync(int bookingId, int ownerId, CreateReturnInspectionRequestDto request, CancellationToken cancellationToken = default)
    {
        if (request.MeterReading < 0)
        {
            throw new ValidationException("Return meter reading cannot be negative.");
        }

        if (request.LateFee < 0)
        {
            throw new ValidationException("Late fee cannot be negative.");
        }

        if (request.DamageReported && string.IsNullOrWhiteSpace(request.DamageDescription))
        {
            throw new ValidationException("Enter damage details when damage is reported.");
        }

        if (!Enum.TryParse<EquipmentCondition>(request.Condition.Trim(), ignoreCase: true, out var condition))
        {
            throw new ValidationException("Return condition must be Good, Fair, Poor, or Damaged.");
        }

        await _unitOfWork.ExecuteSerializableAsync(async ct =>
        {
            var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(bookingId, ct)
                ?? throw new NotFoundException("Booking not found.");

            if (booking.Equipment.OwnerId != ownerId)
            {
                throw new ForbiddenException("Only the equipment owner can record return inspection.");
            }

            if (booking.Status != BookingStatus.InUse)
            {
                throw new ConflictException("Return inspection requires an in-use booking.");
            }

            var existingReturn = await _unitOfWork.HandoverLogs.GetByBookingAndTypeAsync(bookingId, InspectionType.Return, ct);
            if (existingReturn is not null)
            {
                throw new ConflictException("Return inspection has already been recorded for this booking.");
            }

            var handover = await _unitOfWork.HandoverLogs.GetByBookingAndTypeAsync(bookingId, InspectionType.Handover, ct);
            if (handover is not null && request.MeterReading < handover.MeterReading)
            {
                throw new ValidationException("Return meter reading cannot be less than handover reading.");
            }

            var now = DateTime.UtcNow;
            var log = new HandoverLog
            {
                BookingId = bookingId,
                InspectorUserId = ownerId,
                InspectionType = InspectionType.Return,
                MeterReading = request.MeterReading,
                Condition = condition,
                DamageReported = request.DamageReported,
                DamageDescription = string.IsNullOrWhiteSpace(request.DamageDescription) ? null : request.DamageDescription.Trim(),
                LateFee = request.LateFee,
                Adjustment = request.Adjustment,
                AdjustmentReason = string.IsNullOrWhiteSpace(request.AdjustmentReason) ? null : request.AdjustmentReason.Trim(),
                InspectedAt = now
            };

            await _unitOfWork.HandoverLogs.AddAsync(log, ct);

            booking.AdditionalChargesAmount = request.LateFee;
            booking.AdjustmentAmount = request.Adjustment;
            booking.TotalAmount = Math.Max(0m,
                booking.BaseRentAmount +
                booking.OperatorFeeAmount +
                booking.SecurityDepositAmount +
                request.LateFee +
                request.Adjustment);
            booking.Status = BookingStatus.Returned;
            _unitOfWork.Bookings.Update(booking);

            await _unitOfWork.Bookings.AddStatusHistoryAsync(new BookingStatusHistory
            {
                BookingId = bookingId,
                FromStatus = BookingStatus.InUse,
                ToStatus = BookingStatus.Returned,
                ChangedByUserId = ownerId,
                Notes = $"Return inspection recorded at meter reading {request.MeterReading}.",
                ChangedAt = now
            }, ct);

            await _unitOfWork.SaveChangesAsync(ct);
            await _completionService.TryAutoCompleteInTransactionAsync(
                bookingId,
                ownerId,
                "Booking automatically completed after return inspection and final payment settlement.",
                ct);
            return log.Id;
        }, cancellationToken);

        var saved = await _unitOfWork.HandoverLogs.GetByBookingAndTypeAsync(bookingId, InspectionType.Return, cancellationToken);
        return DtoMapper.ToHandoverLogDto(saved!);
    }

    public async Task<IReadOnlyList<HandoverLogDto>> GetInspectionHistoryAsync(int bookingId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default)
    {
        var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(bookingId, cancellationToken)
            ?? throw new NotFoundException("Booking not found.");

        var isAuthorized = requesterRole == UserRole.Admin ||
                           booking.FarmerId == requesterId ||
                           booking.Equipment.OwnerId == requesterId;

        if (!isAuthorized)
        {
            throw new ForbiddenException("You are not authorized to view inspection logs for this booking.");
        }

        var logs = await _unitOfWork.HandoverLogs.GetByBookingIdAsync(bookingId, cancellationToken);
        return logs.Select(DtoMapper.ToHandoverLogDto).ToList();
    }
}
