using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AgriculturalEquipment.DataAccess.Configurations;

public class ReviewConfiguration : IEntityTypeConfiguration<Review>
{
    public void Configure(EntityTypeBuilder<Review> builder)
    {
        builder.ToTable("Reviews");
        builder.HasKey(r => r.Id);

        builder.Property(r => r.Rating).IsRequired();
        builder.Property(r => r.Comment).IsRequired().HasMaxLength(1500);

        builder.HasIndex(r => r.BookingId).IsUnique();
        builder.HasIndex(r => r.EquipmentId);

        builder.HasOne(r => r.Booking)
            .WithOne(b => b.Review)
            .HasForeignKey<Review>(r => r.BookingId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(r => r.Equipment)
            .WithMany(e => e.Reviews)
            .HasForeignKey(r => r.EquipmentId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(r => r.Farmer)
            .WithMany(u => u.Reviews)
            .HasForeignKey(r => r.FarmerId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}

public class DisputeConfiguration : IEntityTypeConfiguration<Dispute>
{
    public void Configure(EntityTypeBuilder<Dispute> builder)
    {
        builder.ToTable("Disputes");
        builder.HasKey(d => d.Id);

        builder.Property(d => d.Reason).IsRequired().HasMaxLength(1500);
        builder.Property(d => d.EvidenceUrlsJson).IsRequired().HasMaxLength(2000).HasDefaultValue("[]");
        builder.Property(d => d.Status)
            .HasConversion<string>()
            .IsRequired()
            .HasMaxLength(20)
            .HasDefaultValue(DisputeStatus.Open)
            .HasSentinel((DisputeStatus)0);
        builder.Property(d => d.ResolutionNotes).HasMaxLength(1500);

        builder.HasIndex(d => d.BookingId);
        builder.HasIndex(d => d.Status);

        builder.HasOne(d => d.Booking)
            .WithMany(b => b.Disputes)
            .HasForeignKey(d => d.BookingId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(d => d.RaisedByUser)
            .WithMany(u => u.RaisedDisputes)
            .HasForeignKey(d => d.RaisedByUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(d => d.ResolvedByUser)
            .WithMany(u => u.ResolvedDisputes)
            .HasForeignKey(d => d.ResolvedByUserId)
            .OnDelete(DeleteBehavior.SetNull);
    }
}
