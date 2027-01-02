using AgriculturalEquipment.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AgriculturalEquipment.DataAccess.Configurations;

public class PaymentRecordConfiguration : IEntityTypeConfiguration<PaymentRecord>
{
    public void Configure(EntityTypeBuilder<PaymentRecord> builder)
    {
        builder.ToTable("PaymentRecords");
        builder.HasKey(p => p.Id);

        builder.Property(p => p.Amount).HasPrecision(12, 2);
        builder.Property(p => p.DepositPortion).HasPrecision(12, 2).HasDefaultValue(0m);
        builder.Property(p => p.PaymentMethod).IsRequired().HasMaxLength(40);
        builder.Property(p => p.PaymentType).HasConversion<string>().IsRequired().HasMaxLength(30);
        builder.Property(p => p.Status).HasConversion<string>().IsRequired().HasMaxLength(30);
        builder.Property(p => p.TransactionReference).IsRequired().HasMaxLength(100);
        builder.Property(p => p.Notes).HasMaxLength(500);
        builder.Property(p => p.PaidAt).IsRequired();

        builder.HasIndex(p => p.TransactionReference).IsUnique();
        // SQL Server treats NULL values as equal in standard unique indexes; filter so multiple non-primary
        // (failed/refund/settlement) payment records remain allowed per booking.
        builder.HasIndex(p => new { p.BookingId, p.IsPrimaryBookingPayment })
            .IsUnique()
            .HasFilter("[IsPrimaryBookingPayment] IS NOT NULL");
        builder.HasIndex(p => p.PayerUserId);

        builder.HasOne(p => p.Booking)
            .WithMany(b => b.PaymentRecords)
            .HasForeignKey(p => p.BookingId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(p => p.PayerUser)
            .WithMany()
            .HasForeignKey(p => p.PayerUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
