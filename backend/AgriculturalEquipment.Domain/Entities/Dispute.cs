using AgriculturalEquipment.Domain.Enums;

namespace AgriculturalEquipment.Domain.Entities;

public class Dispute : BaseEntity
{
    public int BookingId { get; set; }
    public int RaisedByUserId { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string EvidenceUrlsJson { get; set; } = "[]";
    public DisputeStatus Status { get; set; } = DisputeStatus.Open;
    public string? ResolutionNotes { get; set; }
    public int? ResolvedByUserId { get; set; }
    public DateTime? ResolvedAt { get; set; }

    public Booking Booking { get; set; } = null!;
    public User RaisedByUser { get; set; } = null!;
    public User? ResolvedByUser { get; set; }
}
