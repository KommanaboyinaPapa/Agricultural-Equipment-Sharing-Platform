using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Services;
using AgriculturalEquipment.DataAccess.Data;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace AgriculturalEquipment.Tests.Unit;

public class SrsDemoSeedTests
{
    [Fact]
    public async Task DatabaseSeeder_PreservesExistingCategories_SeedsAllSrsCategories_AndRejectsWeakPlaceholderPassword()
    {
        using var db = new SqliteUnitContext();
        var hasher = new BCryptPasswordHasher();

        // Pre-populate original 4 categories and placeholder Admin with Pune district
        await db.Context.EquipmentCategories.AddRangeAsync(
            new EquipmentCategory { Name = "Tractors", Icon = "bi-truck", IsActive = true },
            new EquipmentCategory { Name = "Harvesters", Icon = "bi-grid-3x3", IsActive = true },
            new EquipmentCategory { Name = "Tillers", Icon = "bi-gear-wide-connected", IsActive = true },
            new EquipmentCategory { Name = "Sprayers", Icon = "bi-moisture", IsActive = true });
        await db.Context.Users.AddAsync(new User
        {
            FullName = "Platform Admin",
            Email = "your-admin-email@example.com",
            PasswordHash = hasher.HashPassword("12345678"),
            Role = UserRole.Admin,
            District = "Pune",
            IsActive = true
        });
        await db.Context.SaveChangesAsync();

        // Default weak "12345678" must be skipped cleanly without changing existing Admin
        await DatabaseSeeder.SeedAsync(
            db.Context,
            hasher.HashPassword,
            new AdminSeedSettings { Email = "admin.real@example.org", Password = "12345678", District = "Guntur" },
            NullLogger.Instance,
            CancellationToken.None,
            hasher.VerifyPassword);

        var unchangedAdmin = await db.Context.Users.SingleAsync(u => u.Role == UserRole.Admin);
        Assert.Equal("your-admin-email@example.com", unchangedAdmin.Email);

        // All 7 SRS Scope types + preserved Tillers exist (8 total), idempotent on repeat
        var categoryNames = (await db.Context.EquipmentCategories.Select(c => c.Name).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var required in new[] { "Tractors", "Harvesters", "Rotavators", "Tillers", "Sprayers", "Seed Drills", "Irrigation Pumps", "Threshers" })
        {
            Assert.Contains(required, categoryNames);
        }

        // Valid strong Admin seed syncs existing Admin in place with Guntur district and no duplicate Admin row
        await DatabaseSeeder.SeedAsync(
            db.Context,
            hasher.HashPassword,
            new AdminSeedSettings { Email = "admin.real@example.org", Password = "StrongAdmin#2026!", District = "Guntur" },
            NullLogger.Instance,
            CancellationToken.None,
            hasher.VerifyPassword);

        Assert.Equal(8, await db.Context.EquipmentCategories.CountAsync());
        Assert.Equal(1, await db.Context.Users.CountAsync(u => u.Role == UserRole.Admin));
        var synced = await db.Context.Users.AsNoTracking().SingleAsync(u => u.Role == UserRole.Admin);
        Assert.Equal("admin.real@example.org", synced.Email);
        Assert.Equal("Guntur", synced.District);
        Assert.True(hasher.VerifyPassword("StrongAdmin#2026!", synced.PasswordHash));
    }

    [Fact]
    public async Task DemoDataSeeder_SeedsIdempotently_KeepsListingsPendingUntilAdminVerification_AndSeedsBookingsOnlyAfterApproval()
    {
        using var db = new SqliteUnitContext();
        var hasher = new BCryptPasswordHasher();

        // Preserve a pre-existing user outside demo seeding
        var preExistingFarmer = new User
        {
            FullName = "Existing Real Farmer",
            Email = "existing.farmer@local.test",
            PasswordHash = hasher.HashPassword("KeepOriginal!99"),
            Role = UserRole.Farmer,
            District = "Guntur",
            IsActive = true
        };
        await db.Context.Users.AddAsync(preExistingFarmer);
        await db.Context.SaveChangesAsync();

        // Disabled setting must do nothing
        var disabledRes = await DemoDataSeeder.SeedAsync(
            db.Context,
            hasher.HashPassword,
            new DemoSeedSettings { Enabled = false },
            NullLogger.Instance);
        Assert.Equal(0, disabledRes.EquipmentAdded);
        Assert.Equal(0, disabledRes.OwnersAdded);

        // Missing/weak passwords must not create demo users with hardcoded defaults
        var noPassRes = await DemoDataSeeder.SeedAsync(
            db.Context,
            hasher.HashPassword,
            new DemoSeedSettings { Enabled = true, OwnerPassword = "12345678", FarmerPassword = "" },
            NullLogger.Instance);
        Assert.Equal(0, noPassRes.OwnersAdded);
        Assert.Equal(0, noPassRes.FarmersAdded);
        Assert.Equal(0, noPassRes.EquipmentAdded);

        // Enabled with valid configured passwords creates 2 AP Owners, 2 AP Farmers, 12 Pending listings, 0 sample bookings yet
        var settings = new DemoSeedSettings
        {
            Enabled = true,
            OwnerPassword = "DemoOwner#2026!",
            FarmerPassword = "DemoFarmer#2026!",
            SeedSampleBookingsAfterApproval = true
        };
        var firstRun = await DemoDataSeeder.SeedAsync(db.Context, hasher.HashPassword, settings, NullLogger.Instance);

        Assert.Equal(2, firstRun.OwnersAdded);
        Assert.Equal(2, firstRun.FarmersAdded);
        Assert.Equal(12, firstRun.EquipmentAdded);
        Assert.Equal(0, firstRun.SampleBookingsAdded); // Deferred because equipment is still Pending!

        var allEquipment = await db.Context.Equipment.ToListAsync();
        Assert.Equal(12, allEquipment.Count);
        Assert.All(allEquipment, e =>
        {
            Assert.Equal(EquipmentVerificationStatus.Pending, e.VerificationStatus);
            Assert.Equal(0m, e.AverageRating);
            Assert.Equal(0, e.ReviewCount);
        });

        // Pre-existing farmer password remains untouched
        var keptFarmer = await db.Context.Users.AsNoTracking().SingleAsync(u => u.Id == preExistingFarmer.Id);
        Assert.True(hasher.VerifyPassword("KeepOriginal!99", keptFarmer.PasswordHash));

        // Repeat run must be strictly idempotent (zero duplicates)
        var secondRun = await DemoDataSeeder.SeedAsync(db.Context, hasher.HashPassword, settings, NullLogger.Instance);
        Assert.Equal(0, secondRun.CategoriesAdded);
        Assert.Equal(0, secondRun.OwnersAdded);
        Assert.Equal(0, secondRun.FarmersAdded);
        Assert.Equal(0, secondRun.EquipmentAdded);
        Assert.Equal(0, secondRun.SampleBookingsAdded);

        // Approve 4 listings through real Admin verification workflow via EquipmentService
        var adminUser = new User
        {
            FullName = "Platform Admin",
            Email = "admin.verify@test.local",
            PasswordHash = hasher.HashPassword("AdminStrong#2026!"),
            Role = UserRole.Admin,
            District = "Guntur",
            IsActive = true
        };
        await db.Context.Users.AddAsync(adminUser);
        await db.Context.SaveChangesAsync();

        var equipmentService = new EquipmentService(db.UnitOfWork);
        foreach (var eq in allEquipment.Take(4))
        {
            await equipmentService.VerifyAsync(eq.Id, new VerifyEquipmentRequestDto
            {
                Status = "Approved",
                Notes = "Verified during test."
            });
        }

        // Now sample bookings (Pending, Approved, Completed with FR-15 handover/return/payment) are created cleanly
        var thirdRun = await DemoDataSeeder.SeedAsync(db.Context, hasher.HashPassword, settings, NullLogger.Instance);
        Assert.Equal(3, thirdRun.SampleBookingsAdded);

        var seededBookings = await db.Context.Bookings
            .Include(b => b.StatusHistories)
            .Include(b => b.HandoverLogs)
            .Include(b => b.PaymentRecords)
            .ToListAsync();
        Assert.Equal(3, seededBookings.Count);
        Assert.Contains(seededBookings, b => b.Status == BookingStatus.Pending);
        Assert.Contains(seededBookings, b => b.Status == BookingStatus.Approved);
        var completed = Assert.Single(seededBookings, b => b.Status == BookingStatus.Completed);
        Assert.Equal(5, completed.StatusHistories.Count);
        Assert.Equal(2, completed.HandoverLogs.Count);
        Assert.Contains(completed.PaymentRecords, p => p.PaymentType == PaymentType.BookingPayment && p.Status == PaymentStatus.Paid);

        // Fourth run remains idempotent
        var fourthRun = await DemoDataSeeder.SeedAsync(db.Context, hasher.HashPassword, settings, NullLogger.Instance);
        Assert.Equal(0, fourthRun.SampleBookingsAdded);
        Assert.Equal(3, await db.Context.Bookings.CountAsync());
    }
}
