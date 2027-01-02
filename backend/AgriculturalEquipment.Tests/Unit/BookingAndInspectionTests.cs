using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Services;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Tests.Infrastructure;

namespace AgriculturalEquipment.Tests.Unit;

public class BookingAndInspectionTests
{
    [Fact]
    public async Task PricingCalculation_And_OverlapAndBlackoutPrevention_WorkAccurately()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, _, equipment) = await db.SeedCoreDataAsync();

        var availability = new AvailabilityService(db.UnitOfWork);
        var bookings = new BookingService(db.UnitOfWork);

        var start = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(10));
        var end = start.AddDays(2); // 3 inclusive days

        var price = await bookings.CalculatePriceBreakdownAsync(equipment.Id, start, end, includeOperator: true);
        Assert.Equal(3, price.Days);
        Assert.Equal(6600m, price.BaseRent);
        Assert.Equal(1800m, price.OperatorFee);
        Assert.Equal(8000m, price.Deposit);
        Assert.Equal(16400m, price.Total);

        // Create booking
        var created = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = start,
            EndDate = end,
            Operator = true
        });
        Assert.Equal("Pending", created.Status);
        Assert.Equal(16400m, created.Total);

        // Overlapping booking rejected
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
            {
                EquipmentId = equipment.Id,
                StartDate = start.AddDays(1),
                EndDate = end.AddDays(2),
                Operator = false
            }));

        // Maintenance blackout creation and overlap rejection
        var blockStart = end.AddDays(5);
        var blockEnd = blockStart.AddDays(2);
        await availability.CreateBlockAsync(owner.Id, new CreateAvailabilityBlockRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = blockStart,
            EndDate = blockEnd,
            BlockType = "Maintenance",
            Reason = "Engine servicing"
        });

        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
            {
                EquipmentId = equipment.Id,
                StartDate = blockStart.AddDays(1),
                EndDate = blockEnd,
                Operator = false
            }));

        // Owner cannot create a maintenance block over an approved booking
        await bookings.ApproveAsync(created.Id, owner.Id);
        await Assert.ThrowsAsync<ConflictException>(() =>
            availability.CreateBlockAsync(owner.Id, new CreateAvailabilityBlockRequestDto
            {
                EquipmentId = equipment.Id,
                StartDate = start,
                EndDate = end,
                BlockType = "Maintenance",
                Reason = "Conflicting block"
            }));
    }

    [Fact]
    public async Task Lifecycle_Handover_ReturnInspection_And_CancellationRules_EnforceTransitions()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, _, equipment) = await db.SeedCoreDataAsync();

        var bookings = new BookingService(db.UnitOfWork);
        var inspections = new InspectionService(db.UnitOfWork);

        var start = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(20));
        var end = start.AddDays(1); // 2 days

        var booking = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = start,
            EndDate = end,
            Operator = false
        });

        // Cannot handover before approval
        await Assert.ThrowsAsync<ConflictException>(() =>
            inspections.RecordHandoverAsync(booking.Id, owner.Id, new CreateHandoverRequestDto
            {
                MeterReading = 100m,
                Condition = "Good"
            }));

        await bookings.ApproveAsync(booking.Id, owner.Id);
        var handover = await inspections.RecordHandoverAsync(booking.Id, owner.Id, new CreateHandoverRequestDto
        {
            MeterReading = 120m,
            Condition = "Good",
            Notes = "Full fuel tank"
        });
        Assert.Equal("Handover", handover.InspectionType);

        // Cannot cancel once InUse
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CancelAsync(booking.Id, farmer.Id, UserRole.Farmer, "Too late"));

        // Return meter cannot be less than handover meter
        await Assert.ThrowsAsync<ValidationException>(() =>
            inspections.RecordReturnInspectionAsync(booking.Id, owner.Id, new CreateReturnInspectionRequestDto
            {
                MeterReading = 110m,
                Condition = "Good"
            }));

        // Damage reported requires description
        await Assert.ThrowsAsync<ValidationException>(() =>
            inspections.RecordReturnInspectionAsync(booking.Id, owner.Id, new CreateReturnInspectionRequestDto
            {
                MeterReading = 150m,
                Condition = "Damaged",
                DamageReported = true
            }));

        // Valid return inspection adds late fee and adjustment to booking total
        var returnLog = await inspections.RecordReturnInspectionAsync(booking.Id, owner.Id, new CreateReturnInspectionRequestDto
        {
            MeterReading = 165m,
            Condition = "Fair",
            DamageReported = true,
            DamageDescription = "Minor fender scratch",
            LateFee = 500m,
            Adjustment = 200m,
            AdjustmentReason = "Scratch repair"
        });
        Assert.Equal("Return", returnLog.InspectionType);

        // Cannot manually complete before final payment settlement (FR-15)
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CompleteAsync(booking.Id, owner.Id, UserRole.Owner));

        var payments = new PaymentService(db.UnitOfWork);
        await payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto { BookingId = booking.Id, Method = "MockUPI" });
        await payments.SettleDepositAsync(owner.Id, UserRole.Owner, new DepositSettlementRequestDto { BookingId = booking.Id });

        var completed = await bookings.GetByIdAsync(booking.Id, owner.Id, UserRole.Owner);
        Assert.Equal("Completed", completed.Status);
        Assert.Equal(500m, completed.AdditionalCharges);
        Assert.Equal(200m, completed.Adjustment);
        Assert.Equal(4400m + 8000m + 700m, completed.Total);
        Assert.Equal(5, completed.History.Count); // Pending, Approved, InUse, Returned, Completed

        // Repeated manual complete call is idempotent without duplicate Completed history
        var idempotent = await bookings.CompleteAsync(booking.Id, owner.Id, UserRole.Owner);
        Assert.Equal("Completed", idempotent.Status);
        Assert.Equal(5, idempotent.History.Count);
    }
}
