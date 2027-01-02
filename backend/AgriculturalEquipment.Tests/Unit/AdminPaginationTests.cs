using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Services;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Tests.Infrastructure;

namespace AgriculturalEquipment.Tests.Unit;

public class AdminPaginationTests
{
    [Fact]
    public async Task Equipment_GetPagedForAdmin_ClampsBounds_FiltersByStatus_AndOrdersStably()
    {
        using var db = new SqliteUnitContext();
        var (_, owner, _, category, approvedSeed) = await db.SeedCoreDataAsync();

        var baseTime = new DateTime(2026, 12, 1, 10, 0, 0, DateTimeKind.Utc);
        approvedSeed.CreatedAt = baseTime;
        db.Context.Equipment.Update(approvedSeed);

        var added = new List<Equipment>();
        for (var i = 1; i <= 5; i++)
        {
            added.Add(new Equipment
            {
                Name = $"Unit {i}",
                CategoryId = category.Id,
                OwnerId = owner.Id,
                District = "Guntur",
                DailyRate = 1000m + i * 100m,
                OperatorDailyFee = 200m,
                SecurityDeposit = 2000m,
                Description = $"Test equipment {i}",
                IsAvailable = true,
                VerificationStatus = i <= 3 ? EquipmentVerificationStatus.Pending : EquipmentVerificationStatus.Rejected,
                CreatedAt = baseTime.AddHours(i)
            });
        }
        await db.Context.Equipment.AddRangeAsync(added);
        await db.Context.SaveChangesAsync();

        var service = new EquipmentService(db.UnitOfWork);

        // Total = 6 (1 Approved + 3 Pending + 2 Rejected)
        var page1 = await service.GetPagedForAdminAsync(null, page: 1, pageSize: 2);
        Assert.Equal(6, page1.TotalCount);
        Assert.Equal(3, page1.TotalPages);
        Assert.Equal(1, page1.Page);
        Assert.Equal(2, page1.PageSize);
        Assert.Equal(["Unit 5", "Unit 4"], page1.Items.Select(x => x.Name).ToArray());

        // Out-of-range page and pageSize clamp cleanly
        var clampedLow = await service.GetPagedForAdminAsync(null, page: 0, pageSize: 0);
        Assert.Equal(1, clampedLow.Page);
        Assert.Equal(1, clampedLow.PageSize);
        Assert.Single(clampedLow.Items);

        var clampedHigh = await service.GetPagedForAdminAsync(null, page: 1, pageSize: 500);
        Assert.Equal(100, clampedHigh.PageSize);
        Assert.Equal(6, clampedHigh.Items.Count);

        // Status filter returns exact subset and pages cleanly
        var pendingPage = await service.GetPagedForAdminAsync(EquipmentVerificationStatus.Pending, page: 1, pageSize: 2);
        Assert.Equal(3, pendingPage.TotalCount);
        Assert.Equal(2, pendingPage.TotalPages);
        Assert.All(pendingPage.Items, item => Assert.Equal("Pending", item.Status));
        Assert.Equal(["Unit 3", "Unit 2"], pendingPage.Items.Select(x => x.Name).ToArray());

        // Empty filter result keeps TotalPages == 1
        var archivedPage = await service.GetPagedForAdminAsync(EquipmentVerificationStatus.Archived, page: 1, pageSize: 20);
        Assert.Equal(0, archivedPage.TotalCount);
        Assert.Equal(1, archivedPage.TotalPages);
        Assert.Empty(archivedPage.Items);
    }

    [Fact]
    public async Task Bookings_GetPagedForAdmin_ClampsBounds_FiltersByStatus_AndOrdersStably()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, _, equipment) = await db.SeedCoreDataAsync();

        var baseTime = new DateTime(2026, 12, 10, 8, 0, 0, DateTimeKind.Utc);
        var start = new DateOnly(2027, 2, 1);
        var list = new[]
        {
            new Booking { EquipmentId = equipment.Id, FarmerId = farmer.Id, StartDate = start, EndDate = start, StartDateTime = start.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc), EndDateTime = start.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc), RentalDays = 1, DurationUnits = 1m, BaseRentAmount = 2200m, SecurityDepositAmount = 8000m, TotalAmount = 10200m, Status = BookingStatus.Pending, CreatedAt = baseTime.AddHours(1) },
            new Booking { EquipmentId = equipment.Id, FarmerId = farmer.Id, StartDate = start.AddDays(2), EndDate = start.AddDays(2), StartDateTime = start.AddDays(2).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc), EndDateTime = start.AddDays(3).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc), RentalDays = 1, DurationUnits = 1m, BaseRentAmount = 2200m, SecurityDepositAmount = 8000m, TotalAmount = 10200m, Status = BookingStatus.Approved, CreatedAt = baseTime.AddHours(2) },
            new Booking { EquipmentId = equipment.Id, FarmerId = farmer.Id, StartDate = start.AddDays(4), EndDate = start.AddDays(4), StartDateTime = start.AddDays(4).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc), EndDateTime = start.AddDays(5).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc), RentalDays = 1, DurationUnits = 1m, BaseRentAmount = 2200m, SecurityDepositAmount = 8000m, TotalAmount = 10200m, Status = BookingStatus.Pending, CreatedAt = baseTime.AddHours(3) }
        };
        await db.Context.Bookings.AddRangeAsync(list);
        await db.Context.SaveChangesAsync();

        var service = new BookingService(db.UnitOfWork);

        var allPage1 = await service.GetPagedBookingsForAdminAsync(null, page: 1, pageSize: 2);
        Assert.Equal(3, allPage1.TotalCount);
        Assert.Equal(2, allPage1.TotalPages);
        Assert.Equal(2, allPage1.Items.Count);
        Assert.True(allPage1.Items[0].Id > allPage1.Items[1].Id);

        var pendingOnly = await service.GetPagedBookingsForAdminAsync(BookingStatus.Pending, page: 1, pageSize: 10);
        Assert.Equal(2, pendingOnly.TotalCount);
        Assert.Equal(1, pendingOnly.TotalPages);
        Assert.All(pendingOnly.Items, b => Assert.Equal("Pending", b.Status));

        var clamped = await service.GetPagedBookingsForAdminAsync(null, page: -3, pageSize: 999);
        Assert.Equal(1, clamped.Page);
        Assert.Equal(100, clamped.PageSize);
    }

    [Fact]
    public async Task Payments_GetPagedForAdmin_ClampsBounds_FiltersByType_AndOrdersStably()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, _, equipment) = await db.SeedCoreDataAsync();

        var start = new DateOnly(2027, 2, 10);
        var booking = new Booking
        {
            EquipmentId = equipment.Id,
            FarmerId = farmer.Id,
            StartDate = start,
            EndDate = start,
            StartDateTime = start.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc),
            EndDateTime = start.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc),
            RentalDays = 1,
            DurationUnits = 1m,
            BaseRentAmount = 2200m,
            SecurityDepositAmount = 8000m,
            TotalAmount = 10200m,
            Status = BookingStatus.Completed
        };
        await db.Context.Bookings.AddAsync(booking);
        await db.Context.SaveChangesAsync();

        var t0 = new DateTime(2026, 12, 15, 9, 0, 0, DateTimeKind.Utc);
        await db.Context.PaymentRecords.AddRangeAsync(
            new PaymentRecord { BookingId = booking.Id, PayerUserId = farmer.Id, Amount = 10200m, DepositPortion = 8000m, PaymentMethod = "UPI", PaymentType = PaymentType.BookingPayment, Status = PaymentStatus.Paid, TransactionReference = "REF-1", PaidAt = t0.AddMinutes(1) },
            new PaymentRecord { BookingId = booking.Id, PayerUserId = owner.Id, Amount = 8000m, DepositPortion = 0m, PaymentMethod = "MockDepositSettlement", PaymentType = PaymentType.DepositRefund, Status = PaymentStatus.Refunded, TransactionReference = "REF-2", PaidAt = t0.AddMinutes(2) },
            new PaymentRecord { BookingId = booking.Id, PayerUserId = owner.Id, Amount = 500m, DepositPortion = 500m, PaymentMethod = "MockDepositSettlement", PaymentType = PaymentType.DepositSettlement, Status = PaymentStatus.Refunded, TransactionReference = "REF-3", PaidAt = t0.AddMinutes(3) }
        );
        await db.Context.SaveChangesAsync();

        var service = new PaymentService(db.UnitOfWork);

        var page1 = await service.GetPagedPaymentsForAdminAsync(null, page: 1, pageSize: 2);
        Assert.Equal(3, page1.TotalCount);
        Assert.Equal(2, page1.TotalPages);
        Assert.Equal(["REF-3", "REF-2"], page1.Items.Select(p => p.TransactionReference).ToArray());

        var refundOnly = await service.GetPagedPaymentsForAdminAsync(PaymentType.DepositRefund, page: 1, pageSize: 20);
        Assert.Equal(1, refundOnly.TotalCount);
        Assert.Equal("REF-2", refundOnly.Items[0].TransactionReference);

        var clamped = await service.GetPagedPaymentsForAdminAsync(null, page: 0, pageSize: 250);
        Assert.Equal(1, clamped.Page);
        Assert.Equal(100, clamped.PageSize);
    }
}
