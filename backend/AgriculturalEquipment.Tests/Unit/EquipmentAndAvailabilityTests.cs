using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Services;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Tests.Infrastructure;

namespace AgriculturalEquipment.Tests.Unit;

public class EquipmentAndAvailabilityTests
{
    [Fact]
    public async Task EquipmentCrud_Verification_PauseResume_Archive_And_Search_WorkProperly()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, category, _) = await db.SeedCoreDataAsync();

        var categories = new CategoryService(db.UnitOfWork);
        var equipment = new EquipmentService(db.UnitOfWork);

        // Category duplicate rejected
        await Assert.ThrowsAsync<ConflictException>(() =>
            categories.CreateAsync(new CreateCategoryRequestDto { Name = "tractors" }));

        var sprayers = await categories.CreateAsync(new CreateCategoryRequestDto { Name = "Sprayers", Icon = "bi-moisture" });
        Assert.Equal("Sprayers", sprayers.Name);

        // Create equipment -> Pending (not visible publicly yet)
        var created = await equipment.CreateAsync(owner.Id, new CreateEquipmentRequestDto
        {
            Name = "Mist Boom Sprayer",
            CategoryId = sprayers.Id,
            District = "Pune",
            BaseRent = 1400m,
            OperatorFee = 400m,
            Deposit = 5000m,
            Image = "/images/sprayer.svg",
            Description = "Wide coverage orchard boom sprayer",
            Specifications = new Dictionary<string, string> { ["Tank"] = "400L" }
        });
        Assert.Equal("Pending", created.Status);

        await Assert.ThrowsAsync<NotFoundException>(() =>
            equipment.GetByIdAsync(created.Id, farmer.Id, UserRole.Farmer));

        // Admin approves -> now publicly visible
        var approved = await equipment.VerifyAsync(created.Id, new VerifyEquipmentRequestDto { Status = "Approved", Notes = "OK" });
        Assert.Equal("Approved", approved.Status);

        var publicRes = await equipment.SearchPublicAsync(new EquipmentSearchQueryDto { Category = "Sprayers", MaxPrice = 1500m });
        Assert.Equal(1, publicRes.TotalCount);

        // Owner pauses -> hidden from public search; resumes -> visible again
        var paused = await equipment.SetAvailabilityStatusAsync(created.Id, owner.Id, false);
        Assert.False(paused.Available);
        Assert.Equal(0, (await equipment.SearchPublicAsync(new EquipmentSearchQueryDto { Category = "Sprayers" })).TotalCount);

        var resumed = await equipment.SetAvailabilityStatusAsync(created.Id, owner.Id, true);
        Assert.True(resumed.Available);
        Assert.Equal(1, (await equipment.SearchPublicAsync(new EquipmentSearchQueryDto { Category = "Sprayers" })).TotalCount);

        // Update equipment
        var updated = await equipment.UpdateAsync(created.Id, owner.Id, new UpdateEquipmentRequestDto
        {
            Name = "Mist Boom Sprayer Pro",
            CategoryId = sprayers.Id,
            District = "Nagpur",
            BaseRent = 1600m,
            OperatorFee = 450m,
            Deposit = 5500m,
            Description = "Upgraded orchard boom sprayer",
            Available = true
        });
        Assert.Equal("Mist Boom Sprayer Pro", updated.Name);
        Assert.Equal("Nagpur", updated.District);

        // Archive equipment
        var archived = await equipment.ArchiveAsync(created.Id, owner.Id, UserRole.Owner);
        Assert.Equal("Archived", archived.Status);
        Assert.False(archived.Available);
    }

    [Fact]
    public async Task AvailabilityBlocks_UpdateAndDelete_And_BookingRejectCancel_WorkProperly()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, _, equipment) = await db.SeedCoreDataAsync();

        var availability = new AvailabilityService(db.UnitOfWork);
        var bookings = new BookingService(db.UnitOfWork);

        var blockStart = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(50));
        var block = await availability.CreateBlockAsync(owner.Id, new CreateAvailabilityBlockRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = blockStart,
            EndDate = blockStart.AddDays(1),
            BlockType = "OwnerBlocked",
            Reason = "Local festival"
        });

        var updated = await availability.UpdateBlockAsync(block.Id, owner.Id, new UpdateAvailabilityBlockRequestDto
        {
            StartDate = blockStart,
            EndDate = blockStart.AddDays(2),
            BlockType = "Maintenance",
            Reason = "Extended maintenance"
        });
        Assert.Equal("Maintenance", updated.BlockType);

        await availability.DeleteBlockAsync(block.Id, owner.Id);
        Assert.Empty(await availability.GetByEquipmentAsync(equipment.Id));

        // Booking rejection and cancellation free dates for re-booking
        var b1 = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = blockStart,
            EndDate = blockStart.AddDays(1),
            Operator = false
        });
        var rejected = await bookings.RejectAsync(b1.Id, owner.Id, "Unavailable driver");
        Assert.Equal("Rejected", rejected.Status);

        var b2 = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = blockStart,
            EndDate = blockStart.AddDays(1),
            Operator = false
        });
        var cancelled = await bookings.CancelAsync(b2.Id, farmer.Id, UserRole.Farmer, "Plans changed");
        Assert.Equal("Cancelled", cancelled.Status);

        var check = await availability.CheckAvailabilityAsync(equipment.Id, blockStart, blockStart.AddDays(1));
        Assert.True(check.IsAvailable);
    }
}
