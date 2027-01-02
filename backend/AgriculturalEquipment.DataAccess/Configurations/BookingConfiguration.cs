using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AgriculturalEquipment.DataAccess.Configurations;

public class BookingConfiguration : IEntityTypeConfiguration<Booking>
{
    public void Configure(EntityTypeBuilder<Booking> builder)
    {
        builder.ToTable("Bookings");
        builder.HasKey(b => b.Id);

        builder.Property(b => b.RentalUnit)
            .HasConversion<string>()
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(RentalUnit.Daily)
            .HasSentinel((RentalUnit)0);
        builder.Property(b => b.StartDate).IsRequired();
        builder.Property(b => b.EndDate).IsRequired();
        builder.Property(b => b.StartDateTime).IsRequired();
        builder.Property(b => b.EndDateTime).IsRequired();
        builder.Property(b => b.RentalDays).IsRequired();
        builder.Property(b => b.DurationUnits).HasPrecision(10, 2).IsRequired();
        builder.Property(b => b.Status)
            .HasConversion<string>()
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(BookingStatus.Pending)
            .HasSentinel((BookingStatus)0);

        builder.Property(b => b.DailyRateSnapshot).HasPrecision(12, 2);
        builder.Property(b => b.OperatorDailyFeeSnapshot).HasPrecision(12, 2);
        builder.Property(b => b.BaseRentAmount).HasPrecision(12, 2);
        builder.Property(b => b.OperatorFeeAmount).HasPrecision(12, 2);
        builder.Property(b => b.SecurityDepositAmount).HasPrecision(12, 2);
        builder.Property(b => b.AdditionalChargesAmount).HasPrecision(12, 2).HasDefaultValue(0m);
        builder.Property(b => b.AdjustmentAmount).HasPrecision(12, 2).HasDefaultValue(0m);
        builder.Property(b => b.TotalAmount).HasPrecision(12, 2);
        builder.Property(b => b.CancellationReason).HasMaxLength(500);
        builder.Property(b => b.RejectionReason).HasMaxLength(500);

        builder.HasIndex(b => new { b.EquipmentId, b.StartDate, b.EndDate, b.Status });
        builder.HasIndex(b => new { b.EquipmentId, b.StartDateTime, b.EndDateTime, b.Status });
        builder.HasIndex(b => b.FarmerId);
        builder.HasIndex(b => b.Status);

        builder.HasOne(b => b.Equipment)
            .WithMany(e => e.Bookings)
            .HasForeignKey(b => b.EquipmentId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(b => b.Farmer)
            .WithMany(u => u.FarmerBookings)
            .HasForeignKey(b => b.FarmerId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}

public class BookingStatusHistoryConfiguration : IEntityTypeConfiguration<BookingStatusHistory>
{
    public void Configure(EntityTypeBuilder<BookingStatusHistory> builder)
    {
        builder.ToTable("BookingStatusHistories");
        builder.HasKey(h => h.Id);

        builder.Property(h => h.FromStatus).HasConversion<string>().HasMaxLength(20);
        builder.Property(h => h.ToStatus).HasConversion<string>().IsRequired().HasMaxLength(20);
        builder.Property(h => h.Notes).HasMaxLength(500);
        builder.Property(h => h.ChangedAt).IsRequired();

        builder.HasIndex(h => h.BookingId);

        builder.HasOne(h => h.Booking)
            .WithMany(b => b.StatusHistories)
            .HasForeignKey(h => h.BookingId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(h => h.ChangedByUser)
            .WithMany()
            .HasForeignKey(h => h.ChangedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
