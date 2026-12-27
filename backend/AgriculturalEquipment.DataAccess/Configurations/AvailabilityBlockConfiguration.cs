using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AgriculturalEquipment.DataAccess.Configurations;

public class AvailabilityBlockConfiguration : IEntityTypeConfiguration<AvailabilityBlock>
{
    public void Configure(EntityTypeBuilder<AvailabilityBlock> builder)
    {
        builder.ToTable("AvailabilityBlocks");
        builder.HasKey(a => a.Id);

        builder.Property(a => a.StartDate).IsRequired();
        builder.Property(a => a.EndDate).IsRequired();
        builder.Property(a => a.BlockType)
            .HasConversion<string>()
            .IsRequired()
            .HasMaxLength(30)
            .HasDefaultValue(AvailabilityBlockType.Maintenance)
            .HasSentinel((AvailabilityBlockType)0);
        builder.Property(a => a.Reason).IsRequired().HasMaxLength(300);

        builder.HasIndex(a => new { a.EquipmentId, a.StartDate, a.EndDate });

        builder.HasOne(a => a.Equipment)
            .WithMany(e => e.AvailabilityBlocks)
            .HasForeignKey(a => a.EquipmentId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(a => a.CreatedByUser)
            .WithMany()
            .HasForeignKey(a => a.CreatedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
