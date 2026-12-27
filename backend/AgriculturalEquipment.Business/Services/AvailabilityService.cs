using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.Business.Mapping;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Domain.Interfaces;

namespace AgriculturalEquipment.Business.Services;

public class AvailabilityService : IAvailabilityService
{
    private readonly IUnitOfWork _unitOfWork;

    public AvailabilityService(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    public async Task<AvailabilityCheckResultDto> CheckAvailabilityAsync(int equipmentId, DateOnly startDate, DateOnly endDate, CancellationToken cancellationToken = default)
    {
        if (endDate < startDate)
        {
            throw new ValidationException("End date must be on or after the start date.");
        }

        var equipment = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        var blockedRanges = new List<DateRangeDto>();

        var blocks = await _unitOfWork.AvailabilityBlocks.GetByEquipmentIdAsync(equipmentId, cancellationToken);
        blockedRanges.AddRange(blocks
            .Where(b => b.StartDate <= endDate && b.EndDate >= startDate)
            .Select(b => new DateRangeDto(b.StartDate, b.EndDate, b.BlockType.ToString(), b.Reason)));

        var allBookings = await _unitOfWork.Bookings.GetByOwnerIdAsync(equipment.OwnerId, startDate, endDate, cancellationToken);
        blockedRanges.AddRange(allBookings
            .Where(b => b.EquipmentId == equipmentId &&
                        (b.Status == BookingStatus.Pending || b.Status == BookingStatus.Approved || b.Status == BookingStatus.InUse))
            .Select(b => new DateRangeDto(b.StartDate, b.EndDate, $"Booking ({b.Status})", null)));

        if (equipment.VerificationStatus != EquipmentVerificationStatus.Approved || !equipment.IsAvailable)
        {
            return new AvailabilityCheckResultDto(false, "Equipment is currently unavailable for booking.", blockedRanges);
        }

        if (startDate < DateOnly.FromDateTime(DateTime.UtcNow))
        {
            return new AvailabilityCheckResultDto(false, "Start date cannot be in the past.", blockedRanges);
        }

        if (blockedRanges.Any(r => r.Source.StartsWith("Booking", StringComparison.Ordinal)))
        {
            return new AvailabilityCheckResultDto(false, "These dates overlap an existing active booking.", blockedRanges);
        }

        if (blockedRanges.Count > 0)
        {
            return new AvailabilityCheckResultDto(false, "These dates overlap a maintenance blackout.", blockedRanges);
        }

        return new AvailabilityCheckResultDto(true, null, blockedRanges);
    }

    public async Task<IReadOnlyList<AvailabilityBlockDto>> GetByEquipmentAsync(int equipmentId, CancellationToken cancellationToken = default)
    {
        var exists = await _unitOfWork.Equipment.GetByIdAsync(equipmentId, cancellationToken);
        if (exists is null)
        {
            throw new NotFoundException("Equipment listing not found.");
        }

        var blocks = await _unitOfWork.AvailabilityBlocks.GetByEquipmentIdAsync(equipmentId, cancellationToken);
        return blocks.Select(DtoMapper.ToAvailabilityBlockDto).ToList();
    }

    public async Task<IReadOnlyList<AvailabilityBlockDto>> GetByOwnerAsync(int ownerId, CancellationToken cancellationToken = default)
    {
        var blocks = await _unitOfWork.AvailabilityBlocks.GetByOwnerIdAsync(ownerId, cancellationToken);
        return blocks.Select(DtoMapper.ToAvailabilityBlockDto).ToList();
    }

    public async Task<AvailabilityBlockDto> CreateBlockAsync(int ownerId, CreateAvailabilityBlockRequestDto request, CancellationToken cancellationToken = default)
    {
        ValidateRangeAndReason(request.StartDate, request.EndDate, request.Reason);
        var blockType = ParseBlockType(request.BlockType);

        await using var tx = await _unitOfWork.BeginTransactionAsync(cancellationToken: cancellationToken);

        var equipment = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(request.EquipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        if (equipment.OwnerId != ownerId)
        {
            throw new ForbiddenException("You can only manage availability blocks for your own equipment.");
        }

        if (await _unitOfWork.AvailabilityBlocks.HasOverlapAsync(request.EquipmentId, request.StartDate, request.EndDate, cancellationToken: cancellationToken))
        {
            throw new ConflictException("The selected range overlaps an existing maintenance or availability block.");
        }

        if (await _unitOfWork.Bookings.HasApprovedOrInUseOverlapAsync(request.EquipmentId, request.StartDate, request.EndDate, cancellationToken: cancellationToken))
        {
            throw new ConflictException("Cannot block dates that overlap an approved or active booking.");
        }

        var block = new AvailabilityBlock
        {
            EquipmentId = request.EquipmentId,
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            BlockType = blockType,
            Reason = request.Reason.Trim(),
            CreatedByUserId = ownerId
        };

        await _unitOfWork.AvailabilityBlocks.AddAsync(block, cancellationToken);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        block.Equipment = equipment;
        return DtoMapper.ToAvailabilityBlockDto(block);
    }

    public async Task<AvailabilityBlockDto> UpdateBlockAsync(int blockId, int ownerId, UpdateAvailabilityBlockRequestDto request, CancellationToken cancellationToken = default)
    {
        ValidateRangeAndReason(request.StartDate, request.EndDate, request.Reason);
        var blockType = ParseBlockType(request.BlockType);

        await using var tx = await _unitOfWork.BeginTransactionAsync(cancellationToken: cancellationToken);

        var block = await _unitOfWork.AvailabilityBlocks.GetByIdAsync(blockId, cancellationToken)
            ?? throw new NotFoundException("Availability block not found.");

        var equipment = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(block.EquipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        if (equipment.OwnerId != ownerId)
        {
            throw new ForbiddenException("You can only update availability blocks for your own equipment.");
        }

        if (await _unitOfWork.AvailabilityBlocks.HasOverlapAsync(block.EquipmentId, request.StartDate, request.EndDate, blockId, cancellationToken))
        {
            throw new ConflictException("The selected range overlaps an existing maintenance or availability block.");
        }

        if (await _unitOfWork.Bookings.HasApprovedOrInUseOverlapAsync(block.EquipmentId, request.StartDate, request.EndDate, cancellationToken: cancellationToken))
        {
            throw new ConflictException("Cannot block dates that overlap an approved or active booking.");
        }

        block.StartDate = request.StartDate;
        block.EndDate = request.EndDate;
        block.BlockType = blockType;
        block.Reason = request.Reason.Trim();

        _unitOfWork.AvailabilityBlocks.Update(block);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        block.Equipment = equipment;
        return DtoMapper.ToAvailabilityBlockDto(block);
    }

    public async Task DeleteBlockAsync(int blockId, int ownerId, CancellationToken cancellationToken = default)
    {
        var block = await _unitOfWork.AvailabilityBlocks.GetByIdAsync(blockId, cancellationToken)
            ?? throw new NotFoundException("Availability block not found.");

        var equipment = await _unitOfWork.Equipment.GetByIdAsync(block.EquipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        if (equipment.OwnerId != ownerId)
        {
            throw new ForbiddenException("You can only delete availability blocks for your own equipment.");
        }

        _unitOfWork.AvailabilityBlocks.Remove(block);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
    }

    private static void ValidateRangeAndReason(DateOnly startDate, DateOnly endDate, string reason)
    {
        if (endDate < startDate)
        {
            throw new ValidationException("End date must be on or after the start date.");
        }

        if (string.IsNullOrWhiteSpace(reason))
        {
            throw new ValidationException("Reason is required for an availability or maintenance block.");
        }
    }

    private static AvailabilityBlockType ParseBlockType(string blockType)
    {
        if (!Enum.TryParse<AvailabilityBlockType>(blockType.Trim(), ignoreCase: true, out var parsed))
        {
            throw new ValidationException("BlockType must be Maintenance or OwnerBlocked.");
        }
        return parsed;
    }
}
