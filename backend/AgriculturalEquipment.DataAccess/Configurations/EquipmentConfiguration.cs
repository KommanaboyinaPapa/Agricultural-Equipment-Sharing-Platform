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
        builder.Property(e => e.RentalUnit)
            .HasConversion<string>()
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(RentalUnit.Daily)
            .HasSentinel((RentalUnit)0);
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
        builder.HasIndex(e => e.RentalUnit);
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

public class EquipmentImageConfiguration : IEntityTypeConfiguration<EquipmentImage>
{
    public void Configure(EntityTypeBuilder<EquipmentImage> builder)
    {
        builder.ToTable("EquipmentImages");
        builder.HasKey(i => i.Id);

        builder.Property(i => i.ImageUrl).IsRequired().HasMaxLength(500);
        builder.Property(i => i.DisplayOrder).HasDefaultValue(0);
        builder.Property(i => i.IsPrimary).HasDefaultValue(false);

        builder.HasIndex(i => new { i.EquipmentId, i.DisplayOrder });

        builder.HasOne(i => i.Equipment)
            .WithMany(e => e.Images)
            .HasForeignKey(i => i.EquipmentId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public class EquipmentImplementConfiguration : IEntityTypeConfiguration<EquipmentImplement>
{
    public void Configure(EntityTypeBuilder<EquipmentImplement> builder)
    {
        builder.ToTable("EquipmentImplements");
        builder.HasKey(m => m.Id);

        builder.Property(m => m.Name).IsRequired().HasMaxLength(120);
        builder.Property(m => m.ImplementType).IsRequired().HasMaxLength(80);
        builder.Property(m => m.Specification).HasMaxLength(300);
        builder.Property(m => m.IsIncludedInRate).HasDefaultValue(true);
        builder.Property(m => m.AdditionalRate).HasPrecision(12, 2).HasDefaultValue(0m);

        builder.HasIndex(m => m.EquipmentId);

        builder.HasOne(m => m.Equipment)
            .WithMany(e => e.Implements)
            .HasForeignKey(m => m.EquipmentId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
