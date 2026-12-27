using AgriculturalEquipment.Domain.Enums;

namespace AgriculturalEquipment.Domain.Entities;

public class BookingStatusHistory : BaseEntity
{
    public int BookingId { get; set; }
    public BookingStatus? FromStatus { get; set; }
    public BookingStatus ToStatus { get; set; }
    public int ChangedByUserId { get; set; }
    public string? Notes { get; set; }
    public DateTime ChangedAt { get; set; } = DateTime.UtcNow;

    public Booking Booking { get; set; } = null!;
    public User ChangedByUser { get; set; } = null!;
}
