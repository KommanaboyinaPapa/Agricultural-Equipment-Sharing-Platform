using System.ComponentModel.DataAnnotations;

namespace AgriculturalEquipment.Business.DTOs;

public class CreateReviewRequestDto
{
    [Range(1, int.MaxValue)]
    public int BookingId { get; set; }

    [Range(1, 5)]
    public int Rating { get; set; }

    [Required, StringLength(1500, MinimumLength = 3)]
    public string Comment { get; set; } = string.Empty;
}

public record ReviewDto(
    int Id,
    int BookingId,
    int EquipmentId,
    string EquipmentName,
    int FarmerId,
    string FarmerName,
    int Rating,
    string Comment,
    DateTime CreatedAt);

public class CreateDisputeRequestDto
{
    [Range(1, int.MaxValue)]
    public int BookingId { get; set; }

    [Required, StringLength(1500, MinimumLength = 5)]
    public string Reason { get; set; } = string.Empty;

    public List<string>? EvidenceUrls { get; set; }
}

public class UpdateDisputeRequestDto
{
    [Required, RegularExpression("^(Open|UnderReview|Resolved|Dismissed)$", ErrorMessage = "Status must be Open, UnderReview, Resolved, or Dismissed.")]
    public string Status { get; set; } = string.Empty;

    [StringLength(1500)]
    public string? ResolutionNotes { get; set; }
}

public record DisputeDto(
    int Id,
    int BookingId,
    string EquipmentName,
    int RaisedByUserId,
    string RaisedByName,
    string Reason,
    IReadOnlyList<string> EvidenceUrls,
    string Status,
    string? ResolutionNotes,
    int? ResolvedByUserId,
    string? ResolvedByName,
    DateTime CreatedAt,
    DateTime? ResolvedAt,
    string? FarmerName = null,
    string? OwnerName = null);
