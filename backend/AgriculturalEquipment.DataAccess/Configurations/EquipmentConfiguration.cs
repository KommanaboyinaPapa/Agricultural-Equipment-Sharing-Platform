using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AgriculturalEquipment.DataAccess.Configurations;

public class EquipmentConfiguration : IEntityTypeConfiguration<Equipment>
{
    public void Configure(EntityTypeBuilder<Equipment> builder)
    {
        builder.ToTable("Equipment");
        builder.HasKey(e => e.Id);

        builder.Property(e => e.Name).IsRequired().HasMaxLength(150);
        builder.Property(e => e.District).IsRequired().HasMaxLength(100);
        builder.Property(e => e.LocationDetails).HasMaxLength(250);
        builder.Property(e => e.DailyRate).HasPrecision(12, 2);
        builder.Property(e => e.OperatorDailyFee).HasPrecision(12, 2);
        builder.Property(e => e.SecurityDeposit).HasPrecision(12, 2);
        builder.Property(e => e.Description).IsRequired().HasMaxLength(2000);
        builder.Property(e => e.ImageUrl).HasMaxLength(500);
        builder.Property(e => e.SpecificationsJson).IsRequired().HasMaxLength(2000).HasDefaultValue("{}");
        builder.Property(e => e.IsAvailable).HasDefaultValue(true);
        builder.Property(e => e.VerificationStatus)
            .HasConversion<string>()
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(EquipmentVerificationStatus.Pending)
            .HasSentinel((EquipmentVerificationStatus)0);
        builder.Property(e => e.VerificationNotes).HasMaxLength(500);
        builder.Property(e => e.AverageRating).HasPrecision(3, 2).HasDefaultValue(0m);
        builder.Property(e => e.ReviewCount).HasDefaultValue(0);

        builder.HasIndex(e => e.District);
        builder.HasIndex(e => new { e.VerificationStatus, e.IsAvailable });
        builder.HasIndex(e => e.OwnerId);

        builder.HasOne(e => e.Category)
            .WithMany(c => c.Equipment)
            .HasForeignKey(e => e.CategoryId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(e => e.Owner)
            .WithMany(u => u.OwnedEquipment)
            .HasForeignKey(e => e.OwnerId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
