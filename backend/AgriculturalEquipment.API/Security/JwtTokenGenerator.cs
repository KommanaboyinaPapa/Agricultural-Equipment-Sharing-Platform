using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace AgriculturalEquipment.API.Security;

public sealed class JwtOptions
{
    public const string SectionName = "Jwt";
    public string Issuer { get; set; } = "AgriculturalEquipment.API";
    public string Audience { get; set; } = "AgriculturalEquipment.Client";
    public string Key { get; set; } = string.Empty;
    public int ExpirationMinutes { get; set; } = 120;
}

public sealed class JwtTokenGenerator : IJwtTokenGenerator
{
    private readonly JwtOptions _options;
    private readonly byte[] _signingKeyBytes;

    public JwtTokenGenerator(IOptions<JwtOptions> options, byte[] signingKeyBytes)
    {
        _options = options.Value;
        _signingKeyBytes = signingKeyBytes;
    }

    public (string Token, DateTime ExpiresAt) GenerateToken(User user)
    {
        var now = DateTime.UtcNow;
        var expiresAt = now.AddMinutes(Math.Max(5, _options.ExpirationMinutes));

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email),
            new(ClaimTypes.Email, user.Email),
            new(ClaimTypes.Name, user.FullName),
            new(ClaimTypes.Role, user.Role.ToString()),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N")),
            new("token_version", user.TokenVersion.ToString())
        };

        if (!string.IsNullOrWhiteSpace(user.District))
        {
            claims.Add(new Claim("district", user.District.Trim()));
        }

        if (!string.IsNullOrWhiteSpace(user.Village))
        {
            claims.Add(new Claim("village", user.Village.Trim()));
        }

        var credentials = new SigningCredentials(new SymmetricSecurityKey(_signingKeyBytes), SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(
            issuer: _options.Issuer,
            audience: _options.Audience,
            claims: claims,
            notBefore: now,
            expires: expiresAt,
            signingCredentials: credentials);

        return (new JwtSecurityTokenHandler().WriteToken(token), expiresAt);
    }
}

public static class ClaimsPrincipalExtensions
{
    public static int GetUserId(this ClaimsPrincipal user)
        => TryGetUserId(user) ?? throw new UnauthorizedException("Invalid authentication token.");

    public static int? TryGetUserId(this ClaimsPrincipal? user)
    {
        var raw = user?.FindFirstValue(ClaimTypes.NameIdentifier)
                  ?? user?.FindFirstValue(JwtRegisteredClaimNames.Sub);
        return int.TryParse(raw, out var id) ? id : null;
    }

    public static UserRole? TryGetUserRole(this ClaimsPrincipal? user)
    {
        var raw = user?.FindFirstValue(ClaimTypes.Role);
        return Enum.TryParse<UserRole>(raw, ignoreCase: true, out var role) ? role : null;
    }

    public static UserRole GetUserRole(this ClaimsPrincipal user)
        => TryGetUserRole(user) ?? throw new UnauthorizedException("Invalid user role claim.");
}
