using AgriculturalEquipment.Domain.Enums;

namespace AgriculturalEquipment.Domain.Entities;

public class HandoverLog : BaseEntity
{
    public int BookingId { get; set; }
    public int InspectorUserId { get; set; }
    public InspectionType InspectionType { get; set; }
    public decimal MeterReading { get; set; }
    public EquipmentCondition Condition { get; set; }
    public string? Notes { get; set; }
    public bool DamageReported { get; set; }
    public string? DamageDescription { get; set; }
    public decimal LateFee { get; set; }
    public decimal Adjustment { get; set; }
    public string? AdjustmentReason { get; set; }
    public DateTime InspectedAt { get; set; } = DateTime.UtcNow;

    public Booking Booking { get; set; } = null!;
    public User InspectorUser { get; set; } = null!;
}
