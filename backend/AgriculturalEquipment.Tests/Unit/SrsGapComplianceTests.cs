using System.Diagnostics;
using System.IdentityModel.Tokens.Jwt;
using System.Text;
using AgriculturalEquipment.API.Security;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Services;
using AgriculturalEquipment.DataAccess.Data;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Xunit.Abstractions;

namespace AgriculturalEquipment.Tests.Unit;

public class SrsGapComplianceTests
{
    private readonly ITestOutputHelper _output;

    public SrsGapComplianceTests(ITestOutputHelper output)
    {
        _output = output;
    }

    [Fact]
    public void JwtTokenGenerator_IncludesDistrictClaim_WhenPresent()
    {
        var jwtOptions = Options.Create(new JwtOptions
        {
            Issuer = "AgriculturalEquipment.API",
            Audience = "AgriculturalEquipment.Client",
            Key = "IntegrationTestSuperSecretSigningKey_AtLeast32Bytes!",
            ExpirationMinutes = 60
        });
        var generator = new JwtTokenGenerator(
            jwtOptions,
            Encoding.UTF8.GetBytes(jwtOptions.Value.Key));

        var user = new User
        {
            Id = 42,
            FullName = "Lakshmi Narayana",
            Email = "lakshmi@agrishare.test",
            Role = UserRole.Farmer,
            District = "Guntur",
            Village = "Tenali",
            TokenVersion = 3
        };

        var (token, _) = generator.GenerateToken(user);
        var parsed = new JwtSecurityTokenHandler().ReadJwtToken(token);

        Assert.Equal("Guntur", parsed.Claims.FirstOrDefault(c => c.Type == "district")?.Value);
        Assert.Equal("Tenali", parsed.Claims.FirstOrDefault(c => c.Type == "village")?.Value);
        Assert.Equal("42", parsed.Claims.FirstOrDefault(c => c.Type == JwtRegisteredClaimNames.Sub)?.Value);
    }

    [Fact]
    public async Task DatabaseSeeder_ReSyncsPlaceholderOrUpdatedAdmin_WithoutAffectingOtherUsers()
    {
        using var db = new SqliteUnitContext();
        var hasher = new BCryptPasswordHasher();

        var existingFarmer = new User
        {
            FullName = "Existing Farmer",
            Email = "farmer.keep@test.local",
            PasswordHash = hasher.HashPassword("FarmerPass!23"),
            Role = UserRole.Farmer,
            District = "Krishna",
            TokenVersion = 1,
            IsActive = true
        };
        var placeholderAdmin = new User
        {
            FullName = "Old Admin",
            Email = "your-admin-email@example.com",
            PasswordHash = hasher.HashPassword("OldPass!23"),
            Role = UserRole.Admin,
            District = "Pune",
            TokenVersion = 0,
            IsActive = true
        };

        await db.Context.Users.AddRangeAsync(existingFarmer, placeholderAdmin);
        await db.Context.SaveChangesAsync();

        var firstSync = new AdminSeedSettings
        {
            FullName = "AgriShare Admin",
            Email = "admin.sync@agrishare.local",
            Password = "SyncPassword!2026",
            District = "Guntur"
        };

        await DatabaseSeeder.SeedAsync(
            db.Context,
            hasher.HashPassword,
            firstSync,
            NullLogger.Instance,
            CancellationToken.None,
            hasher.VerifyPassword);

        var syncedAdmin = await db.Context.Users.AsNoTracking().SingleAsync(u => u.Role == UserRole.Admin);
        Assert.Equal(placeholderAdmin.Id, syncedAdmin.Id);
        Assert.Equal("admin.sync@agrishare.local", syncedAdmin.Email);
        Assert.Equal("Guntur", syncedAdmin.District);
        Assert.True(hasher.VerifyPassword("SyncPassword!2026", syncedAdmin.PasswordHash));
        Assert.Equal(1, syncedAdmin.TokenVersion);

        // Rotate password in settings and re-run seeder
        firstSync.Password = "RotatedPassword!2026";
        await DatabaseSeeder.SeedAsync(
            db.Context,
            hasher.HashPassword,
            firstSync,
            NullLogger.Instance,
            CancellationToken.None,
            hasher.VerifyPassword);

        var rotatedAdmin = await db.Context.Users.AsNoTracking().SingleAsync(u => u.Role == UserRole.Admin);
        Assert.True(hasher.VerifyPassword("RotatedPassword!2026", rotatedAdmin.PasswordHash));
        Assert.Equal(2, rotatedAdmin.TokenVersion);

        // Re-running with identical settings must be idempotent
        await DatabaseSeeder.SeedAsync(
            db.Context,
            hasher.HashPassword,
            firstSync,
            NullLogger.Instance,
            CancellationToken.None,
            hasher.VerifyPassword);

        var idempotentAdmin = await db.Context.Users.AsNoTracking().SingleAsync(u => u.Role == UserRole.Admin);
        Assert.Equal(2, idempotentAdmin.TokenVersion);

        // Farmer account remains untouched
        var keptFarmer = await db.Context.Users.AsNoTracking().SingleAsync(u => u.Id == existingFarmer.Id);
        Assert.Equal("farmer.keep@test.local", keptFarmer.Email);
        Assert.True(hasher.VerifyPassword("FarmerPass!23", keptFarmer.PasswordHash));
        Assert.Equal(1, keptFarmer.TokenVersion);
    }

    [Fact]
    public async Task EquipmentSearch_FiltersByHasOperator()
    {
        using var db = new SqliteUnitContext();
        var (_, owner, _, category, withOperator) = await db.SeedCoreDataAsync();

        var withoutOperator = new Equipment
        {
            Name = "Self-Drive Cultivator",
            CategoryId = category.Id,
            OwnerId = owner.Id,
            District = "Guntur",
            DailyRate = 1400m,
            OperatorDailyFee = 0m,
            SecurityDeposit = 3000m,
            Description = "Cultivator rented without operator.",
            IsAvailable = true,
            VerificationStatus = EquipmentVerificationStatus.Approved
        };
        await db.Context.Equipment.AddAsync(withoutOperator);
        await db.Context.SaveChangesAsync();

        var service = new EquipmentService(db.UnitOfWork);

        var allRes = await service.SearchPublicAsync(new EquipmentSearchQueryDto { PageSize = 20 });
        Assert.Equal(2, allRes.TotalCount);

        var withOpRes = await service.SearchPublicAsync(new EquipmentSearchQueryDto { HasOperator = true, PageSize = 20 });
        Assert.Equal(1, withOpRes.TotalCount);
        Assert.Equal(withOperator.Id, withOpRes.Items[0].Id);

        var withoutOpRes = await service.SearchPublicAsync(new EquipmentSearchQueryDto { HasOperator = false, PageSize = 20 });
        Assert.Equal(1, withoutOpRes.TotalCount);
        Assert.Equal(withoutOperator.Id, withoutOpRes.Items[0].Id);
    }

    [Fact]
    public async Task PaidBookingCancellationAndRejection_RecordSingleMockRefund_AndUnpaidSkipsRefund()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, _, equip) = await db.SeedCoreDataAsync();
        var bookings = new BookingService(db.UnitOfWork);
        var payments = new PaymentService(db.UnitOfWork);

        var baseStart = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(10));

        // 1. Paid booking cancelled by Farmer -> automatic DepositRefund
        var paidCancelBooking = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equip.Id,
            StartDate = baseStart,
            EndDate = baseStart.AddDays(1),
            Operator = false
        });
        await payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto
        {
            BookingId = paidCancelBooking.Id,
            Method = "UPI"
        });
        var cancelled = await bookings.CancelAsync(paidCancelBooking.Id, farmer.Id, UserRole.Farmer, "Weather delay");
        Assert.Equal("Cancelled", cancelled.Status);

        var cancelPayments = await payments.GetBookingPaymentsAsync(paidCancelBooking.Id, farmer.Id, UserRole.Farmer);
        Assert.Equal(2, cancelPayments.Count);
        Assert.Contains(cancelPayments, p => p.PaymentType == "DepositRefund" && p.Status == "Refunded" && p.Amount == paidCancelBooking.Total);

        // 2. Paid booking rejected by Owner -> automatic DepositRefund
        var paidRejectBooking = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equip.Id,
            StartDate = baseStart.AddDays(4),
            EndDate = baseStart.AddDays(5),
            Operator = true
        });
        await payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto
        {
            BookingId = paidRejectBooking.Id,
            Method = "BankTransfer"
        });
        var rejected = await bookings.RejectAsync(paidRejectBooking.Id, owner.Id, "Scheduled maintenance");
        Assert.Equal("Rejected", rejected.Status);

        var rejectPayments = await payments.GetBookingPaymentsAsync(paidRejectBooking.Id, owner.Id, UserRole.Owner);
        Assert.Equal(2, rejectPayments.Count);
        Assert.Contains(rejectPayments, p => p.PaymentType == "DepositRefund" && p.Status == "Refunded" && p.Amount == paidRejectBooking.Total);

        // 3. Unpaid booking cancelled -> no refund created
        var unpaidBooking = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equip.Id,
            StartDate = baseStart.AddDays(8),
            EndDate = baseStart.AddDays(9),
            Operator = false
        });
        var unpaidCancelled = await bookings.CancelAsync(unpaidBooking.Id, farmer.Id, UserRole.Farmer, "No longer needed");
        Assert.Equal("Cancelled", unpaidCancelled.Status);
        var unpaidPayments = await payments.GetBookingPaymentsAsync(unpaidBooking.Id, farmer.Id, UserRole.Farmer);
        Assert.Empty(unpaidPayments);
    }

    [Fact]
    public async Task SearchPublic_1050ListingsBenchmark_CompletesUnder300Ms()
    {
        using var db = new SqliteUnitContext();
        var (_, owner, _, category, _) = await db.SeedCoreDataAsync();

        var districts = new[] { "Guntur", "Krishna", "NTR", "Kurnool", "Visakhapatnam", "Prakasam" };
        var bulk = new List<Equipment>(1050);
        for (var i = 1; i <= 1050; i++)
        {
            bulk.Add(new Equipment
            {
                Name = $"AP Harvester Model {i:D4}",
                CategoryId = category.Id,
                OwnerId = owner.Id,
                District = districts[i % districts.Length],
                DailyRate = 1500m + (i % 25) * 100m,
                OperatorDailyFee = i % 3 == 0 ? 500m : 0m,
                SecurityDeposit = 5000m,
                Description = $"Isolated benchmark equipment listing #{i} for paginated search verification.",
                IsAvailable = true,
                VerificationStatus = EquipmentVerificationStatus.Approved,
                AverageRating = 3.5m + (i % 15) * 0.1m,
                ReviewCount = i % 20
            });
        }

        await db.Context.Equipment.AddRangeAsync(bulk);
        await db.Context.SaveChangesAsync();
        db.Context.ChangeTracker.Clear();

        var service = new EquipmentService(db.UnitOfWork);
        var benchmarkQuery = new EquipmentSearchQueryDto
        {
            District = "Guntur",
            HasOperator = true,
            Sort = "price_asc",
            Page = 1,
            PageSize = 12
        };

        // Warmup query
        var warmup = await service.SearchPublicAsync(benchmarkQuery);
        Assert.True(warmup.TotalCount > 0);

        var timingsMs = new List<double>(10);
        for (var i = 0; i < 10; i++)
        {
            var sw = Stopwatch.StartNew();
            var pageResult = await service.SearchPublicAsync(benchmarkQuery);
            sw.Stop();
            Assert.Equal(12, pageResult.Items.Count);
            timingsMs.Add(sw.Elapsed.TotalMilliseconds);
        }

        var avgMs = timingsMs.Average();
        var maxMs = timingsMs.Max();
        _output.WriteLine($"Benchmark dataset: 1051 approved listings, District+HasOperator+Sort+Pagination (10 iterations): avg={avgMs:F2} ms, max={maxMs:F2} ms");
        Assert.True(maxMs < 300.0, $"Expected paginated search < 300ms, observed max={maxMs:F2} ms");
    }

    [Fact]
    public async Task AdminSeed_SupportsEnvironmentVariableOverrides_AngleBracketPasswords_AndMalformedHashRecovery()
    {
        using var db = new SqliteUnitContext();
        var hasher = new BCryptPasswordHasher();

        // Simulate corrupted/legacy non-BCrypt hash on existing Admin account
        await db.Context.Users.AddAsync(new User
        {
            FullName = "Legacy Admin",
            Email = "Admin.Env@AgriShare.Test",
            PasswordHash = "not-a-valid-bcrypt-hash",
            Role = UserRole.Admin,
            District = "Pune",
            TokenVersion = 0,
            IsActive = true
        });
        await db.Context.SaveChangesAsync();

        // VerifyPassword returns false cleanly instead of throwing SaltParseException
        Assert.False(hasher.VerifyPassword("AnyPassword!1", "not-a-valid-bcrypt-hash"));

        const string emailEnvKey = "AdminSeed__Email";
        const string passEnvKey = "AdminSeed__Password";
        const string districtEnvKey = "AdminSeed__District";
        var prevEmail = Environment.GetEnvironmentVariable(emailEnvKey);
        var prevPass = Environment.GetEnvironmentVariable(passEnvKey);
        var prevDist = Environment.GetEnvironmentVariable(districtEnvKey);

        try
        {
            Environment.SetEnvironmentVariable(emailEnvKey, "admin.env@agrishare.test");
            Environment.SetEnvironmentVariable(passEnvKey, "Strong<Env>Pass#2026!");
            Environment.SetEnvironmentVariable(districtEnvKey, "Guntur");

            var config = new Microsoft.Extensions.Configuration.ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["AdminSeed:Email"] = "fallback@example.com",
                    ["AdminSeed:Password"] = "FallbackPass#999",
                    ["AdminSeed:District"] = "Krishna"
                })
                .AddEnvironmentVariables()
                .Build();

            var settings = config.GetSection("AdminSeed").Get<AdminSeedSettings>();
            Assert.NotNull(settings);
            Assert.Equal("admin.env@agrishare.test", settings!.Email);
            Assert.Equal("Strong<Env>Pass#2026!", settings.Password);
            Assert.Equal("Guntur", settings.District);

            await DatabaseSeeder.SeedAsync(
                db.Context,
                hasher.HashPassword,
                settings,
                NullLogger.Instance,
                CancellationToken.None,
                hasher.VerifyPassword);

            var synced = await db.Context.Users.AsNoTracking().SingleAsync(u => u.Role == UserRole.Admin);
            Assert.Equal("admin.env@agrishare.test", synced.Email);
            Assert.Equal("Guntur", synced.District);
            Assert.Equal(1, synced.TokenVersion);
            Assert.True(hasher.VerifyPassword("Strong<Env>Pass#2026!", synced.PasswordHash));
        }
        finally
        {
            Environment.SetEnvironmentVariable(emailEnvKey, prevEmail);
            Environment.SetEnvironmentVariable(passEnvKey, prevPass);
            Environment.SetEnvironmentVariable(districtEnvKey, prevDist);
        }
    }
}
