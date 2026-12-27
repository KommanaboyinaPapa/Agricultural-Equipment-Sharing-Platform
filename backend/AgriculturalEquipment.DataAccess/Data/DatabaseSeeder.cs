using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace AgriculturalEquipment.DataAccess.Data;

public static class DatabaseSeeder
{
    public static async Task SeedAsync(
        ApplicationDbContext context,
        Func<string, string> passwordHasher,
        AdminSeedSettings? adminSettings,
        ILogger logger,
        CancellationToken cancellationToken = default,
        Func<string, string, bool>? passwordVerifier = null)
    {
        await SeedCategoriesAsync(context, cancellationToken);
        await SeedAdminUserAsync(context, passwordHasher, passwordVerifier, adminSettings, logger, cancellationToken);
    }

    private static async Task SeedCategoriesAsync(ApplicationDbContext context, CancellationToken cancellationToken)
    {
        if (await context.EquipmentCategories.AnyAsync(cancellationToken))
        {
            return;
        }

        var defaults = new[]
        {
            new EquipmentCategory { Name = "Tractors", Icon = "bi-truck", Description = "Agricultural tractors for ploughing, sowing, and hauling", IsActive = true },
            new EquipmentCategory { Name = "Harvesters", Icon = "bi-grid-3x3", Description = "Combine and crop harvesting machinery", IsActive = true },
            new EquipmentCategory { Name = "Tillers", Icon = "bi-gear-wide-connected", Description = "Rotary power tillers for soil preparation", IsActive = true },
            new EquipmentCategory { Name = "Sprayers", Icon = "bi-moisture", Description = "Boom and mist crop protection sprayers", IsActive = true }
        };

        await context.EquipmentCategories.AddRangeAsync(defaults, cancellationToken);
        await context.SaveChangesAsync(cancellationToken);
    }

    private static bool IsPlaceholderValue(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return true;
        }

        var trimmed = value.Trim();
        return trimmed.Contains('<') ||
               trimmed.Contains('>') ||
               trimmed.Equals("your-admin-email@example.com", StringComparison.OrdinalIgnoreCase) ||
               trimmed.StartsWith("replace-", StringComparison.OrdinalIgnoreCase);
    }

    private static async Task SeedAdminUserAsync(
        ApplicationDbContext context,
        Func<string, string> passwordHasher,
        Func<string, string, bool>? passwordVerifier,
        AdminSeedSettings? adminSettings,
        ILogger logger,
        CancellationToken cancellationToken)
    {
        if (adminSettings is null ||
            IsPlaceholderValue(adminSettings.Email) ||
            IsPlaceholderValue(adminSettings.Password))
        {
            logger.LogWarning("Initial Admin seed skipped: configure AdminSeed:Email and AdminSeed:Password via user secrets or environment variables.");
            return;
        }

        var normalizedEmail = adminSettings.Email.Trim().ToLowerInvariant();
        var fullName = string.IsNullOrWhiteSpace(adminSettings.FullName) ? "Platform Admin" : adminSettings.FullName.Trim();
        var district = string.IsNullOrWhiteSpace(adminSettings.District) ? "Guntur" : adminSettings.District.Trim();

        var existingByEmail = await context.Users.FirstOrDefaultAsync(
            u => u.Email.ToLower() == normalizedEmail,
            cancellationToken);

        if (existingByEmail is not null)
        {
            if (existingByEmail.Role != UserRole.Admin)
            {
                logger.LogWarning("Initial Admin seed skipped: configured email {Email} belongs to a non-Admin account.", normalizedEmail);
                return;
            }

            var passwordChanged = passwordVerifier is not null &&
                                  !passwordVerifier(adminSettings.Password, existingByEmail.PasswordHash);
            var profileChanged = !string.Equals(existingByEmail.FullName, fullName, StringComparison.Ordinal) ||
                                 !string.Equals(existingByEmail.District, district, StringComparison.Ordinal) ||
                                 !existingByEmail.IsActive;

            if (passwordChanged || profileChanged)
            {
                existingByEmail.FullName = fullName;
                existingByEmail.District = district;
                existingByEmail.IsActive = true;
                if (passwordChanged)
                {
                    existingByEmail.PasswordHash = passwordHasher(adminSettings.Password);
                    existingByEmail.TokenVersion += 1;
                }

                await context.SaveChangesAsync(cancellationToken);
                logger.LogInformation("Synchronized configured Admin account for {Email}.", normalizedEmail);
            }

            return;
        }

        var existingAdmin = await context.Users
            .OrderBy(u => u.Id)
            .FirstOrDefaultAsync(u => u.Role == UserRole.Admin, cancellationToken);

        if (existingAdmin is not null)
        {
            var passwordChanged = passwordVerifier is null ||
                                  !passwordVerifier(adminSettings.Password, existingAdmin.PasswordHash);

            existingAdmin.Email = normalizedEmail;
            existingAdmin.FullName = fullName;
            existingAdmin.District = district;
            existingAdmin.IsActive = true;
            if (passwordChanged)
            {
                existingAdmin.PasswordHash = passwordHasher(adminSettings.Password);
            }
            existingAdmin.TokenVersion += 1;

            await context.SaveChangesAsync(cancellationToken);
            logger.LogInformation("Synchronized initial Admin account to configured email {Email}.", normalizedEmail);
            return;
        }

        var adminUser = new User
        {
            FullName = fullName,
            Email = normalizedEmail,
            PasswordHash = passwordHasher(adminSettings.Password),
            Role = UserRole.Admin,
            District = district,
            IsActive = true
        };

        await context.Users.AddAsync(adminUser, cancellationToken);
        await context.SaveChangesAsync(cancellationToken);
        logger.LogInformation("Seeded initial Admin account for {Email}.", normalizedEmail);
    }
}

public sealed class AdminSeedSettings
{
    public string FullName { get; set; } = "Platform Admin";
    public string Email { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
    public string District { get; set; } = "Guntur";
}
