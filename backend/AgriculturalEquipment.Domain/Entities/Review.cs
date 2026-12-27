namespace AgriculturalEquipment.Domain.Entities;

public class Review : BaseEntity
{
    public int BookingId { get; set; }
    public int EquipmentId { get; set; }
    public int FarmerId { get; set; }
    public int Rating { get; set; }
    public string Comment { get; set; } = string.Empty;

    public Booking Booking { get; set; } = null!;
    public Equipment Equipment { get; set; } = null!;
    public User Farmer { get; set; } = null!;
}
