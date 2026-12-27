using AgriculturalEquipment.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AgriculturalEquipment.DataAccess.Configurations;

public class HandoverLogConfiguration : IEntityTypeConfiguration<HandoverLog>
{
    public void Configure(EntityTypeBuilder<HandoverLog> builder)
    {
        builder.ToTable("HandoverLogs");
        builder.HasKey(h => h.Id);

        builder.Property(h => h.InspectionType).HasConversion<string>().IsRequired().HasMaxLength(20);
        builder.Property(h => h.MeterReading).HasPrecision(12, 2);
        builder.Property(h => h.Condition).HasConversion<string>().IsRequired().HasMaxLength(20);
        builder.Property(h => h.Notes).HasMaxLength(1000);
        builder.Property(h => h.DamageDescription).HasMaxLength(1000);
        builder.Property(h => h.LateFee).HasPrecision(12, 2).HasDefaultValue(0m);
        builder.Property(h => h.Adjustment).HasPrecision(12, 2).HasDefaultValue(0m);
        builder.Property(h => h.AdjustmentReason).HasMaxLength(500);
        builder.Property(h => h.InspectedAt).IsRequired();

        builder.HasIndex(h => new { h.BookingId, h.InspectionType }).IsUnique();

        builder.HasOne(h => h.Booking)
            .WithMany(b => b.HandoverLogs)
            .HasForeignKey(h => h.BookingId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(h => h.InspectorUser)
            .WithMany()
            .HasForeignKey(h => h.InspectorUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
