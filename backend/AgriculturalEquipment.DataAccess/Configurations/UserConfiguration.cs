using AgriculturalEquipment.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AgriculturalEquipment.DataAccess.Configurations;

public class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> builder)
    {
        builder.ToTable("Users");
        builder.HasKey(u => u.Id);

        builder.Property(u => u.FullName).IsRequired().HasMaxLength(120);
        builder.Property(u => u.Email).IsRequired().HasMaxLength(256);
        builder.Property(u => u.PasswordHash).IsRequired().HasMaxLength(256);
        builder.Property(u => u.Role).HasConversion<string>().IsRequired().HasMaxLength(20);
        builder.Property(u => u.PhoneNumber).HasMaxLength(30);
        builder.Property(u => u.District).HasMaxLength(100);
        builder.Property(u => u.Village).HasMaxLength(120);
        builder.Property(u => u.IsActive).HasDefaultValue(true);
        builder.Property(u => u.TokenVersion).HasDefaultValue(0);

        builder.HasIndex(u => u.Email).IsUnique();
        builder.HasIndex(u => u.Role);
    }
}
