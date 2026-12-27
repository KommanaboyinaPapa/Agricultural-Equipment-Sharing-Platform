using AgriculturalEquipment.Business.Services;
using AgriculturalEquipment.DataAccess.Data;
using AgriculturalEquipment.DataAccess.Repositories;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Interfaces;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace AgriculturalEquipment.Tests.Infrastructure;

public sealed class SqliteUnitContext : IDisposable
{
    private readonly SqliteConnection _connection;
    public ApplicationDbContext Context { get; }
    public IUnitOfWork UnitOfWork { get; }

    public SqliteUnitContext()
    {
        _connection = new SqliteConnection("DataSource=:memory:");
        _connection.Open();

        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseSqlite(_connection)
            .Options;

        Context = new ApplicationDbContext(options);
        Context.Database.EnsureCreated();

        UnitOfWork = new UnitOfWork(
            Context,
            new UserRepository(Context),
            new EquipmentCategoryRepository(Context),
            new EquipmentRepository(Context),
            new AvailabilityBlockRepository(Context),
            new BookingRepository(Context),
            new HandoverLogRepository(Context),
            new PaymentRecordRepository(Context),
            new ReviewRepository(Context),
            new DisputeRepository(Context));
    }

    public async Task<(User Farmer, User Owner, User Admin, EquipmentCategory Category, Equipment Equipment)> SeedCoreDataAsync()
    {
        var hasher = new BCryptPasswordHasher();
        var farmer = new User { FullName = "Ravi Kumar", Email = "farmer@test.local", PasswordHash = hasher.HashPassword("Pass@123"), Role = UserRole.Farmer, District = "Nashik" };
        var owner = new User { FullName = "Suresh Patil", Email = "owner@test.local", PasswordHash = hasher.HashPassword("Pass@123"), Role = UserRole.Owner, District = "Pune", PhoneNumber = "+91 9876543210" };
        var admin = new User { FullName = "Admin User", Email = "admin@test.local", PasswordHash = hasher.HashPassword("Admin@123"), Role = UserRole.Admin, District = "Pune" };
        await Context.Users.AddRangeAsync(farmer, owner, admin);

        var category = new EquipmentCategory { Name = "Tractors", Icon = "bi-truck", IsActive = true };
        await Context.EquipmentCategories.AddAsync(category);
        await Context.SaveChangesAsync();

        var equipment = new Equipment
        {
            Name = "Mahindra 575 DI Tractor",
            CategoryId = category.Id,
            OwnerId = owner.Id,
            District = "Nashik",
            DailyRate = 2200m,
            OperatorDailyFee = 600m,
            SecurityDeposit = 8000m,
            Description = "Reliable 45 HP tractor for ploughing.",
            IsAvailable = true,
            VerificationStatus = EquipmentVerificationStatus.Approved
        };
        await Context.Equipment.AddAsync(equipment);
        await Context.SaveChangesAsync();

        return (farmer, owner, admin, category, equipment);
    }

    public void Dispose()
    {
        Context.Dispose();
        _connection.Dispose();
    }
}

public sealed class CustomWebApplicationFactory : WebApplicationFactory<Program>
{
    private readonly SqliteConnection _connection;

    public CustomWebApplicationFactory()
    {
        _connection = new SqliteConnection("DataSource=:memory:");
        _connection.Open();
    }

    public string SeededAdminEmail => "admin@agrishare.test";
    public string SeededAdminPassword => "TestAdmin!2026";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("Jwt:Issuer", "AgriculturalEquipment.API");
        builder.UseSetting("Jwt:Audience", "AgriculturalEquipment.Client");
        builder.UseSetting("Jwt:Key", "IntegrationTestSuperSecretSigningKey_AtLeast32Bytes!");
        builder.UseSetting("Jwt:ExpirationMinutes", "60");
        builder.UseSetting("Database:SeedOnStartup", "false");
        builder.UseSetting("Swagger:Enabled", "true");

        builder.ConfigureServices(services =>
        {
            services.AddDbContext<ApplicationDbContext>(options =>
                options.UseSqlite(_connection));

            using var sp = services.BuildServiceProvider();
            using var scope = sp.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            db.Database.EnsureCreated();

            var hasher = new BCryptPasswordHasher();
            DatabaseSeeder.SeedAsync(
                db,
                hasher.HashPassword,
                new AdminSeedSettings
                {
                    FullName = "Platform Admin",
                    Email = SeededAdminEmail,
                    Password = SeededAdminPassword,
                    District = "Pune"
                },
                NullLogger.Instance,
                CancellationToken.None,
                hasher.VerifyPassword).GetAwaiter().GetResult();
        });
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing)
        {
            _connection.Dispose();
        }
    }
}
