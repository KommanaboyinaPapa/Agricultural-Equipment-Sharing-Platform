namespace AgriculturalEquipment.Domain.Entities;

public class EquipmentImplement : BaseEntity
{
    public int EquipmentId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string ImplementType { get; set; } = string.Empty;
    public string? Specification { get; set; }
    public bool IsIncludedInRate { get; set; } = true;
    public decimal AdditionalRate { get; set; }

    public Equipment Equipment { get; set; } = null!;
}
