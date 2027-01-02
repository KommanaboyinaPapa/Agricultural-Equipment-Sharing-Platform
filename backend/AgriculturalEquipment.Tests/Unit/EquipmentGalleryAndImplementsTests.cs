using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Services;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Tests.Infrastructure;

namespace AgriculturalEquipment.Tests.Unit;

public class EquipmentGalleryAndImplementsTests
{
    [Fact]
    public async Task GalleryImages_And_Implements_SupportCrud_PrimaryPromotion_Reordering_And_OwnershipAuthorization()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, admin, category, _) = await db.SeedCoreDataAsync();

        var unrelatedOwner = new Domain.Entities.User
        {
            FullName = "Unrelated Owner",
            Email = "unrelated.owner@gallery.local",
            PasswordHash = new BCryptPasswordHasher().HashPassword("Pass@123"),
            Role = UserRole.Owner,
            District = "Krishna",
            IsActive = true
        };
        await db.Context.Users.AddAsync(unrelatedOwner);
        await db.Context.SaveChangesAsync();

        var equipmentService = new EquipmentService(db.UnitOfWork);

        // Create equipment with primary image, extra gallery URLs, Specifications, and Implements (kept separate!)
        var created = await equipmentService.CreateAsync(owner.Id, new CreateEquipmentRequestDto
        {
            Name = "John Deere 5310 Multi-Attachment",
            CategoryId = category.Id,
            District = "Guntur",
            BaseRent = 2500m,
            OperatorFee = 500m,
            Deposit = 7000m,
            Image = "/images/jd-front.png",
            GalleryImageUrls = ["/images/jd-side.png", "/images/jd-rear.png"],
            Description = "Heavy utility tractor with multi-photo gallery and implements.",
            Specifications = new Dictionary<string, string> { ["Power"] = "55 HP" },
            Implements =
            [
                new EquipmentImplementInputDto { Name = "6-ft Rotavator", ImplementType = "Tillage", Specification = "42 blades", IsIncludedInRate = true },
                new EquipmentImplementInputDto { Name = "Seed Drill Attachment", ImplementType = "Sowing", Specification = "9-row", IsIncludedInRate = false, AdditionalRate = 400m }
            ]
        });

        Assert.Equal("/images/jd-front.png", created.Image);
        Assert.NotNull(created.Images);
        Assert.Equal(3, created.Images!.Count);
        Assert.True(created.Images[0].IsPrimary);
        Assert.Equal(0, created.Images[0].DisplayOrder);
        Assert.NotNull(created.Implements);
        Assert.Equal(2, created.Implements!.Count);
        Assert.Single(created.Specifications); // Implements stored separately from SpecificationsJson

        // Duplicate gallery image rejected
        await Assert.ThrowsAsync<ConflictException>(() =>
            equipmentService.AddImageAsync(created.Id, owner.Id, UserRole.Owner, new AddEquipmentImageRequestDto
            {
                ImageUrl = "/images/jd-side.png"
            }));

        // IDOR check: farmer and unrelated owner cannot modify gallery
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            equipmentService.AddImageAsync(created.Id, farmer.Id, UserRole.Farmer, new AddEquipmentImageRequestDto { ImageUrl = "/images/hack.png" }));
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            equipmentService.SetPrimaryImageAsync(created.Id, created.Images[1].Id, unrelatedOwner.Id, UserRole.Owner));
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            equipmentService.ReorderImagesAsync(created.Id, unrelatedOwner.Id, UserRole.Owner, new ReorderEquipmentImagesRequestDto { ImageIds = created.Images.Select(i => i.Id).ToList() }));
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            equipmentService.DeleteImageAsync(created.Id, created.Images[1].Id, unrelatedOwner.Id, UserRole.Owner));

        // Set 2nd photo as primary -> Equipment.Image stays synchronized
        var secondId = created.Images[1].Id;
        var thirdId = created.Images[2].Id;
        var firstId = created.Images[0].Id;

        var afterPrimary = await equipmentService.SetPrimaryImageAsync(created.Id, secondId, owner.Id, UserRole.Owner);
        Assert.Equal("/images/jd-side.png", afterPrimary.Image);
        Assert.True(afterPrimary.Images!.Single(i => i.Id == secondId).IsPrimary);
        Assert.False(afterPrimary.Images!.Single(i => i.Id == firstId).IsPrimary);

        // Reorder images: [third, second, first]
        var reordered = await equipmentService.ReorderImagesAsync(created.Id, owner.Id, UserRole.Owner, new ReorderEquipmentImagesRequestDto
        {
            ImageIds = [thirdId, secondId, firstId]
        });
        Assert.Equal([thirdId, secondId, firstId], reordered.Images!.Select(i => i.Id).ToList());
        Assert.Equal([0, 1, 2], reordered.Images!.Select(i => i.DisplayOrder).ToList());

        // Delete current primary -> promotes remaining first image cleanly
        var (afterDeletePrimary, _) = await equipmentService.DeleteImageAsync(created.Id, secondId, owner.Id, UserRole.Owner);
        Assert.Equal(2, afterDeletePrimary.Images!.Count);
        Assert.Equal("/images/jd-rear.png", afterDeletePrimary.Image);
        Assert.True(afterDeletePrimary.Images[0].IsPrimary);

        // Update implements separately via UpdateAsync
        var updated = await equipmentService.UpdateAsync(created.Id, owner.Id, new UpdateEquipmentRequestDto
        {
            Name = created.Name,
            CategoryId = created.CategoryId,
            District = created.District,
            BaseRent = created.BaseRent,
            OperatorFee = created.OperatorFee,
            Deposit = created.Deposit,
            Image = afterDeletePrimary.Image,
            Description = created.Description,
            Specifications = created.Specifications,
            Available = true,
            Implements =
            [
                new EquipmentImplementInputDto { Name = "Hydraulic Trailer", ImplementType = "Haulage", IsIncludedInRate = false, AdditionalRate = 650m }
            ]
        });
        Assert.Single(updated.Implements!);
        Assert.Equal("Hydraulic Trailer", updated.Implements![0].Name);
        Assert.Equal(650m, updated.Implements[0].AdditionalRate);

        // Archived equipment rejects gallery mutations
        await equipmentService.ArchiveAsync(created.Id, admin.Id, UserRole.Admin);
        await Assert.ThrowsAsync<ConflictException>(() =>
            equipmentService.AddImageAsync(created.Id, owner.Id, UserRole.Owner, new AddEquipmentImageRequestDto { ImageUrl = "/images/new.png" }));
    }
}
