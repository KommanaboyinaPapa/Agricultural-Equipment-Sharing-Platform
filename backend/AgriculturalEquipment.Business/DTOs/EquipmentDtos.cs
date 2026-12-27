using System.ComponentModel.DataAnnotations;

namespace AgriculturalEquipment.Business.DTOs;

public record CategoryDto(
    int Id,
    string Name,
    string Icon,
    string? Description,
    bool IsActive,
    int Count);

public class CreateCategoryRequestDto
{
    [Required, StringLength(80, MinimumLength = 2)]
    public string Name { get; set; } = string.Empty;

    [StringLength(60)]
    public string? Icon { get; set; }

    [StringLength(300)]
    public string? Description { get; set; }
}

public class UpdateCategoryRequestDto
{
    [Required, StringLength(80, MinimumLength = 2)]
    public string Name { get; set; } = string.Empty;

    [StringLength(60)]
    public string? Icon { get; set; }

    [StringLength(300)]
    public string? Description { get; set; }

    public bool IsActive { get; set; } = true;
}

public record EquipmentDto(
    int Id,
    string Name,
    int CategoryId,
    string Category,
    string District,
    string? LocationDetails,
    int OwnerId,
    string OwnerName,
    string? OwnerPhone,
    decimal BaseRent,
    decimal OperatorFee,
    decimal Deposit,
    decimal Rating,
    int Reviews,
    bool Available,
    string Status,
    string? VerificationNotes,
    string? Image,
    string Description,
    Dictionary<string, string> Specifications,
    DateTime CreatedAt,
    DateTime UpdatedAt);

public class CreateEquipmentRequestDto
{
    [Required, StringLength(150, MinimumLength = 2)]
    public string Name { get; set; } = string.Empty;

    [Range(1, int.MaxValue)]
    public int CategoryId { get; set; }

    [Required, StringLength(100, MinimumLength = 2)]
    public string District { get; set; } = string.Empty;

    [StringLength(250)]
    public string? LocationDetails { get; set; }

    [Range(typeof(decimal), "1", "1000000")]
    public decimal BaseRent { get; set; }

    [Range(typeof(decimal), "0", "100000")]
    public decimal OperatorFee { get; set; }

    [Range(typeof(decimal), "0", "1000000")]
    public decimal Deposit { get; set; }

    [StringLength(500)]
    public string? Image { get; set; }

    [Required, StringLength(2000, MinimumLength = 5)]
    public string Description { get; set; } = string.Empty;

    public Dictionary<string, string>? Specifications { get; set; }
}

public class UpdateEquipmentRequestDto : CreateEquipmentRequestDto
{
    public bool Available { get; set; } = true;
}

public class UpdateEquipmentAvailabilityStatusDto
{
    public bool Available { get; set; }
}

public class VerifyEquipmentRequestDto
{
    [Required, RegularExpression("^(Approved|Rejected)$", ErrorMessage = "Verification status must be Approved or Rejected.")]
    public string Status { get; set; } = string.Empty;

    [StringLength(500)]
    public string? Notes { get; set; }
}

public record EquipmentImageUploadDto(
    string ImageUrl,
    string FileName,
    long SizeBytes,
    string ContentType);

public class EquipmentSearchQueryDto
{
    public string? Query { get; set; }
    public int? CategoryId { get; set; }
    public string? Category { get; set; }
    public string? District { get; set; }
    public decimal? MinPrice { get; set; }
    public decimal? MaxPrice { get; set; }
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public bool? AvailableOnly { get; set; }
    public bool? HasOperator { get; set; }
    public string Sort { get; set; } = "rating";
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 6;
}
