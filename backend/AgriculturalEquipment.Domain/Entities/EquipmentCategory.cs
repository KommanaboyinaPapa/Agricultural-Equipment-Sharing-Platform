namespace AgriculturalEquipment.Domain.Entities;

public class EquipmentCategory : BaseEntity
{
    public string Name { get; set; } = string.Empty;
    public string Icon { get; set; } = "bi-grid";
    public string? Description { get; set; }
    public bool IsActive { get; set; } = true;

    public ICollection<Equipment> Equipment { get; set; } = new List<Equipment>();
}
