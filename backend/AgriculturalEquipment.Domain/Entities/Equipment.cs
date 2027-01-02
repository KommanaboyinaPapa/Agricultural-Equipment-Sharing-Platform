using AgriculturalEquipment.Domain.Enums;

namespace AgriculturalEquipment.Domain.Entities;

public class Equipment : BaseEntity
{
    public string Name { get; set; } = string.Empty;
    public int CategoryId { get; set; }
    public int OwnerId { get; set; }
    public string District { get; set; } = string.Empty;
    public string? LocationDetails { get; set; }
    public RentalUnit RentalUnit { get; set; } = RentalUnit.Daily;
    public decimal DailyRate { get; set; }
    public decimal OperatorDailyFee { get; set; }
    public decimal SecurityDeposit { get; set; }
    public string Description { get; set; } = string.Empty;
    public string? ImageUrl { get; set; }
    public string SpecificationsJson { get; set; } = "{}";
    public bool IsAvailable { get; set; } = true;
    public EquipmentVerificationStatus VerificationStatus { get; set; } = EquipmentVerificationStatus.Pending;
    public string? VerificationNotes { get; set; }
    public decimal AverageRating { get; set; }
    public int ReviewCount { get; set; }

    public EquipmentCategory Category { get; set; } = null!;
    public User Owner { get; set; } = null!;
    public ICollection<AvailabilityBlock> AvailabilityBlocks { get; set; } = new List<AvailabilityBlock>();
    public ICollection<Booking> Bookings { get; set; } = new List<Booking>();
    public ICollection<Review> Reviews { get; set; } = new List<Review>();
    public ICollection<EquipmentImage> Images { get; set; } = new List<EquipmentImage>();
    public ICollection<EquipmentImplement> Implements { get; set; } = new List<EquipmentImplement>();
}
