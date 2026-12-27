using System.ComponentModel.DataAnnotations;

namespace AgriculturalEquipment.Business.DTOs;

public class CreateHandoverRequestDto
{
    [Range(typeof(decimal), "0", "9999999")]
    public decimal MeterReading { get; set; }

    [Required, RegularExpression("^(Good|Fair|Poor)$", ErrorMessage = "Condition must be Good, Fair, or Poor.")]
    public string Condition { get; set; } = "Good";

    [StringLength(1000)]
    public string? Notes { get; set; }
}

public class CreateReturnInspectionRequestDto
{
    [Range(typeof(decimal), "0", "9999999")]
    public decimal MeterReading { get; set; }

    [Required, RegularExpression("^(Good|Fair|Poor|Damaged)$", ErrorMessage = "Condition must be Good, Fair, Poor, or Damaged.")]
    public string Condition { get; set; } = "Good";

    public bool DamageReported { get; set; }

    [StringLength(1000)]
    public string? DamageDescription { get; set; }

    [Range(typeof(decimal), "0", "1000000")]
    public decimal LateFee { get; set; }

    [Range(typeof(decimal), "-1000000", "1000000")]
    public decimal Adjustment { get; set; }

    [StringLength(500)]
    public string? AdjustmentReason { get; set; }
}

public record HandoverLogDto(
    int Id,
    int BookingId,
    int InspectorUserId,
    string InspectorName,
    string InspectionType,
    decimal MeterReading,
    string Condition,
    string? Notes,
    bool DamageReported,
    string? DamageDescription,
    decimal LateFee,
    decimal Adjustment,
    string? AdjustmentReason,
    DateTime InspectedAt);
