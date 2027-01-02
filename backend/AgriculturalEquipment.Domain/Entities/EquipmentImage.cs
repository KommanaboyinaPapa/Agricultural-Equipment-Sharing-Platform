namespace AgriculturalEquipment.Domain.Entities;

public class EquipmentImage : BaseEntity
{
    public int EquipmentId { get; set; }
    public string ImageUrl { get; set; } = string.Empty;
    public int DisplayOrder { get; set; }
    public bool IsPrimary { get; set; }

    public Equipment Equipment { get; set; } = null!;
}
