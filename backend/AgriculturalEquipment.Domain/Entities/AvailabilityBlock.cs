using AgriculturalEquipment.Domain.Enums;

namespace AgriculturalEquipment.Domain.Entities;

public class AvailabilityBlock : BaseEntity
{
    public int EquipmentId { get; set; }
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public AvailabilityBlockType BlockType { get; set; } = AvailabilityBlockType.Maintenance;
    public string Reason { get; set; } = string.Empty;
    public int CreatedByUserId { get; set; }

    public Equipment Equipment { get; set; } = null!;
    public User CreatedByUser { get; set; } = null!;
}
