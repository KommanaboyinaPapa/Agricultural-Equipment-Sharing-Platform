using System.ComponentModel.DataAnnotations;

namespace AgriculturalEquipment.Business.DTOs;

public record AvailabilityBlockDto(
    int Id,
    int EquipmentId,
    string EquipmentName,
    DateOnly StartDate,
    DateOnly EndDate,
    string BlockType,
    string Reason,
    DateTime CreatedAt);

public class CreateAvailabilityBlockRequestDto
{
    [Range(1, int.MaxValue)]
    public int EquipmentId { get; set; }

    [Required]
    public DateOnly StartDate { get; set; }

    [Required]
    public DateOnly EndDate { get; set; }

    [RegularExpression("^(Maintenance|OwnerBlocked)$", ErrorMessage = "BlockType must be Maintenance or OwnerBlocked.")]
    public string BlockType { get; set; } = "Maintenance";

    [Required, StringLength(300, MinimumLength = 2)]
    public string Reason { get; set; } = string.Empty;
}

public class UpdateAvailabilityBlockRequestDto
{
    [Required]
    public DateOnly StartDate { get; set; }

    [Required]
    public DateOnly EndDate { get; set; }

    [RegularExpression("^(Maintenance|OwnerBlocked)$", ErrorMessage = "BlockType must be Maintenance or OwnerBlocked.")]
    public string BlockType { get; set; } = "Maintenance";

    [Required, StringLength(300, MinimumLength = 2)]
    public string Reason { get; set; } = string.Empty;
}

public record DateRangeDto(
    DateOnly StartDate,
    DateOnly EndDate,
    string Source,
    string? Reason,
    DateTime? StartDateTime = null,
    DateTime? EndDateTime = null);

public record AvailabilityCheckResultDto(
    bool IsAvailable,
    string? Reason,
    IReadOnlyList<DateRangeDto> BlockedRanges);
