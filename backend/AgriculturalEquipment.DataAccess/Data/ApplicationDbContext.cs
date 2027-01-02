using AgriculturalEquipment.Domain.Common;
using AgriculturalEquipment.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace AgriculturalEquipment.DataAccess.Data;

/// <summary>
/// Entity Framework Core database context for the Agricultural Equipment Sharing Platform.
/// </summary>
public class ApplicationDbContext : DbContext
{
    public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options)
        : base(options)
    {
    }

    public DbSet<User> Users => Set<User>();
    public DbSet<EquipmentCategory> EquipmentCategories => Set<EquipmentCategory>();
    public DbSet<Equipment> Equipment => Set<Equipment>();
    public DbSet<EquipmentImage> EquipmentImages => Set<EquipmentImage>();
    public DbSet<EquipmentImplement> EquipmentImplements => Set<EquipmentImplement>();
    public DbSet<AvailabilityBlock> AvailabilityBlocks => Set<AvailabilityBlock>();
    public DbSet<Booking> Bookings => Set<Booking>();
    public DbSet<BookingStatusHistory> BookingStatusHistories => Set<BookingStatusHistory>();
    public DbSet<HandoverLog> HandoverLogs => Set<HandoverLog>();
    public DbSet<PaymentRecord> PaymentRecords => Set<PaymentRecord>();
    public DbSet<Review> Reviews => Set<Review>();
    public DbSet<Dispute> Disputes => Set<Dispute>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(ApplicationDbContext).Assembly);
    }

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        ApplyAuditTimestamps();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        ApplyAuditTimestamps();
        return base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    private void ApplyAuditTimestamps()
    {
        var now = DateTime.UtcNow;
        foreach (var entry in ChangeTracker.Entries<BaseEntity>())
        {
            if (entry.State == EntityState.Added)
            {
                entry.Entity.CreatedAt = now;
                entry.Entity.UpdatedAt = now;
                if (entry.Entity is Booking addedBooking)
                {
                    NormalizeBookingSchedule(addedBooking);
                }
            }
            else if (entry.State == EntityState.Modified)
            {
                entry.Entity.UpdatedAt = now;
                entry.Property(x => x.CreatedAt).IsModified = false;
                if (entry.Entity is Booking modifiedBooking)
                {
                    NormalizeBookingSchedule(modifiedBooking);
                }
            }
        }
    }

    private static void NormalizeBookingSchedule(Booking booking)
    {
        if (booking.StartDateTime == default)
        {
            booking.StartDateTime = BookingOverlapRules.GetDailyStartDateTime(booking.StartDate);
        }

        if (booking.EndDateTime == default)
        {
            booking.EndDateTime = BookingOverlapRules.GetDailyEndDateTime(booking.EndDate);
        }

        if (booking.DurationUnits <= 0m)
        {
            booking.DurationUnits = booking.RentalDays > 0
                ? booking.RentalDays
                : BookingOverlapRules.CalculateInclusiveDays(booking.StartDate, booking.EndDate);
        }

        if (booking.RentalDays <= 0)
        {
            booking.RentalDays = Math.Max(1, (int)Math.Ceiling(booking.DurationUnits));
        }
    }
}
