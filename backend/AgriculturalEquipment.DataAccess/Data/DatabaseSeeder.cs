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

    private static Task SeedCategoriesAsync(ApplicationDbContext context, CancellationToken cancellationToken)
        => EnsureSrsCategoriesAsync(context, cancellationToken);

    internal static async Task<int> EnsureSrsCategoriesAsync(ApplicationDbContext context, CancellationToken cancellationToken)
    {
        var existingNames = (await context.EquipmentCategories
            .Select(c => c.Name)
            .ToListAsync(cancellationToken))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var expectedCategories = new (string Name, string Alias, string Icon, string Description)[]
        {
            ("Tractors", "Tractor", "bi-truck", "Agricultural tractors for ploughing, sowing, and hauling"),
            ("Harvesters", "Harvester", "bi-grid-3x3", "Combine and crop harvesting machinery"),
            ("Rotavators", "Rotavator", "bi-disc", "Tractor-mounted rotary tillers and seedbed rotavators"),
            ("Tillers", "Tiller", "bi-gear-wide-connected", "Rotary power tillers for soil preparation"),
            ("Sprayers", "Sprayer", "bi-moisture", "Boom and mist crop protection sprayers"),
            ("Seed Drills", "Seed Drill", "bi-ui-checks-grid", "Precision row-crop seed drills and planters"),
            ("Irrigation Pumps", "Irrigation Pump", "bi-droplet", "Diesel and solar agricultural irrigation pump sets"),
            ("Threshers", "Thresher", "bi-cpu", "Multi-crop grain threshers and winnowers")
        };

        var toAdd = new List<EquipmentCategory>();
        foreach (var (name, alias, icon, description) in expectedCategories)
        {
            if (existingNames.Contains(name) || existingNames.Contains(alias))
            {
                continue;
            }

            toAdd.Add(new EquipmentCategory
            {
                Name = name,
                Icon = icon,
                Description = description,
                IsActive = true
            });
            existingNames.Add(name);
        }

        if (toAdd.Count > 0)
        {
            await context.EquipmentCategories.AddRangeAsync(toAdd, cancellationToken);
            await context.SaveChangesAsync(cancellationToken);
        }

        return toAdd.Count;
    }

    internal static bool IsPlaceholderValue(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return true;
        }

        var trimmed = value.Trim();
        return (trimmed.StartsWith('<') && trimmed.EndsWith('>')) ||
               trimmed.Contains("<set-via-", StringComparison.OrdinalIgnoreCase) ||
               trimmed.Contains("<your-", StringComparison.OrdinalIgnoreCase) ||
               trimmed.Contains("<strong", StringComparison.OrdinalIgnoreCase) ||
               trimmed.Equals("your-admin-email@example.com", StringComparison.OrdinalIgnoreCase) ||
               trimmed.StartsWith("replace-", StringComparison.OrdinalIgnoreCase);
    }

    internal static bool IsWeakOrPlaceholderPassword(string? password)
    {
        if (IsPlaceholderValue(password))
        {
            return true;
        }

        var trimmed = password!.Trim();
        return trimmed.Length < 8 ||
               trimmed.Equals("12345678", StringComparison.Ordinal) ||
               trimmed.Equals("password", StringComparison.OrdinalIgnoreCase) ||
               trimmed.Equals("admin123", StringComparison.OrdinalIgnoreCase) ||
               trimmed.Equals("changeme", StringComparison.OrdinalIgnoreCase);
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
            IsWeakOrPlaceholderPassword(adminSettings.Password))
        {
            logger.LogWarning("Initial Admin seed skipped: configure a non-placeholder AdminSeed:Email and strong AdminSeed:Password (>= 8 chars, not a default/placeholder) via user secrets or environment variables.");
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
            var profileChanged = !string.Equals(existingByEmail.Email, normalizedEmail, StringComparison.Ordinal) ||
                                 !string.Equals(existingByEmail.FullName, fullName, StringComparison.Ordinal) ||
                                 !string.Equals(existingByEmail.District, district, StringComparison.Ordinal) ||
                                 !existingByEmail.IsActive;

            if (passwordChanged || profileChanged)
            {
                existingByEmail.Email = normalizedEmail;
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
