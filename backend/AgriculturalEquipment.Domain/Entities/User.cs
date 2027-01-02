using AgriculturalEquipment.Domain.Enums;

namespace AgriculturalEquipment.Domain.Entities;

public class User : BaseEntity
{
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public UserRole Role { get; set; } = UserRole.Farmer;
    public string? PhoneNumber { get; set; }
    public string? District { get; set; }
    public string? Village { get; set; }
    public bool IsActive { get; set; } = true;
    public int TokenVersion { get; set; }

    public ICollection<Equipment> OwnedEquipment { get; set; } = new List<Equipment>();
    public ICollection<Booking> FarmerBookings { get; set; } = new List<Booking>();
    public ICollection<Review> Reviews { get; set; } = new List<Review>();
    public ICollection<Dispute> RaisedDisputes { get; set; } = new List<Dispute>();
    public ICollection<Dispute> ResolvedDisputes { get; set; } = new List<Dispute>();
}
