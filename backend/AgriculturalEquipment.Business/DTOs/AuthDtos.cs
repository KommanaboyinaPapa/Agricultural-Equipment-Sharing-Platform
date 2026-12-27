using System.ComponentModel.DataAnnotations;

namespace AgriculturalEquipment.Business.DTOs;

public class RegisterRequestDto
{
    [Required, StringLength(120, MinimumLength = 2)]
    public string FullName { get; set; } = string.Empty;

    [Required, EmailAddress, StringLength(256)]
    public string Email { get; set; } = string.Empty;

    [Required, StringLength(100, MinimumLength = 6)]
    public string Password { get; set; } = string.Empty;

    [Required, RegularExpression("^(Farmer|Owner)$", ErrorMessage = "Role must be Farmer or Owner.")]
    public string Role { get; set; } = "Farmer";

    [StringLength(30)]
    public string? PhoneNumber { get; set; }

    [StringLength(100)]
    public string? District { get; set; }
}

public class LoginRequestDto
{
    [Required, EmailAddress, StringLength(256)]
    public string Email { get; set; } = string.Empty;

    [Required]
    public string Password { get; set; } = string.Empty;

    [RegularExpression("^(Farmer|Owner|Admin)$", ErrorMessage = "Role must be Farmer, Owner, or Admin.")]
    public string? Role { get; set; }
}

public class UpdateProfileRequestDto
{
    [Required, StringLength(120, MinimumLength = 2)]
    public string FullName { get; set; } = string.Empty;

    [StringLength(30)]
    public string? PhoneNumber { get; set; }

    [StringLength(100)]
    public string? District { get; set; }
}

public class ChangePasswordRequestDto
{
    [Required]
    public string CurrentPassword { get; set; } = string.Empty;

    [Required, StringLength(100, MinimumLength = 6)]
    public string NewPassword { get; set; } = string.Empty;
}

public record UserProfileDto(
    int Id,
    string FullName,
    string Email,
    string Role,
    string? PhoneNumber,
    string? District,
    bool IsActive,
    DateTime CreatedAt);

public record AuthResponseDto(
    string Token,
    DateTime ExpiresAt,
    UserProfileDto User);
