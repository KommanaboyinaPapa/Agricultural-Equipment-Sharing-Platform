using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Services;
using AgriculturalEquipment.Domain.Common;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Tests.Infrastructure;

namespace AgriculturalEquipment.Tests.Unit;

public class BookingHourlyAndDailyTests
{
    [Fact]
    public async Task HourlyEquipment_SupportsSameDayAndCrossDayRentals_AdjacentSlots_AndMinOneHourValidation()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, admin, category, _) = await db.SeedCoreDataAsync();

        var equipmentService = new EquipmentService(db.UnitOfWork);
        var availabilityService = new AvailabilityService(db.UnitOfWork);
        var bookingService = new BookingService(db.UnitOfWork);

        // Invalid RentalUnit rejected
        await Assert.ThrowsAsync<ValidationException>(() =>
            equipmentService.CreateAsync(owner.Id, new CreateEquipmentRequestDto
            {
                Name = "Invalid Unit Rig",
                CategoryId = category.Id,
                District = "Guntur",
                BaseRent = 400m,
                OperatorFee = 100m,
                Deposit = 2000m,
                RentalUnit = "Weekly",
                Description = "Invalid rental unit test listing."
            }));

        // Create and approve Hourly equipment
        var createdEq = await equipmentService.CreateAsync(owner.Id, new CreateEquipmentRequestDto
        {
            Name = "Kubota Hourly Sprayer",
            CategoryId = category.Id,
            District = "Guntur",
            BaseRent = 450m,
            OperatorFee = 150m,
            Deposit = 1500m,
            RentalUnit = "Hourly",
            Description = "Precision power sprayer rented per hour."
        });
        Assert.Equal("Hourly", createdEq.RentalUnit);

        await equipmentService.VerifyAsync(createdEq.Id, new VerifyEquipmentRequestDto
        {
            Status = "Approved",
            Notes = "Verified hourly listing"
        });

        var dayAnchor = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(10));
        var s1 = dayAnchor.ToDateTime(new TimeOnly(9, 0));
        var e1 = dayAnchor.ToDateTime(new TimeOnly(12, 30)); // 3.5 hours

        // Minimum 1 hour check (< 1 hour rejected)
        await Assert.ThrowsAsync<ValidationException>(() =>
            bookingService.CalculatePriceBreakdownAsync(
                createdEq.Id,
                null,
                null,
                s1,
                s1.AddMinutes(45),
                includeOperator: false));

        await Assert.ThrowsAsync<ValidationException>(() =>
            bookingService.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
            {
                EquipmentId = createdEq.Id,
                StartDateTime = s1,
                EndDateTime = s1.AddMinutes(30),
                Operator = true
            }));

        // Hourly breakdown matches exact unit rates
        var breakdown = await bookingService.CalculatePriceBreakdownAsync(
            createdEq.Id,
            null,
            null,
            s1,
            e1,
            includeOperator: true);
        Assert.Equal("Hourly", breakdown.RentalUnit);
        Assert.Equal(3.5m, breakdown.DurationUnits);
        Assert.Equal(1575m, breakdown.BaseRent);
        Assert.Equal(525m, breakdown.OperatorFee);
        Assert.Equal(3600m, breakdown.Total);

        // Book [Day10 09:00 .. Day10 12:30)
        var b1 = await bookingService.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = createdEq.Id,
            StartDateTime = s1,
            EndDateTime = e1,
            Operator = true
        });
        Assert.Equal("Hourly", b1.RentalUnit);
        Assert.Equal(3.5m, b1.DurationUnits);
        Assert.Equal(s1, b1.StartDateTime);
        Assert.Equal(e1, b1.EndDateTime);
        Assert.Equal(dayAnchor, b1.StartDate);
        Assert.Equal(dayAnchor, b1.EndDate);
        Assert.Equal(3600m, b1.Total);
        await bookingService.ApproveAsync(b1.Id, owner.Id);

        // Overlapping same-day hourly slot [11:00 .. 14:00) rejected
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookingService.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
            {
                EquipmentId = createdEq.Id,
                StartDateTime = dayAnchor.ToDateTime(new TimeOnly(11, 0)),
                EndDateTime = dayAnchor.ToDateTime(new TimeOnly(14, 0)),
                Operator = false
            }));

        // Overlapping availability check returns hourly range
        var overlapCheck = await availabilityService.CheckAvailabilityAsync(
            createdEq.Id,
            null,
            null,
            dayAnchor.ToDateTime(new TimeOnly(12, 0)),
            dayAnchor.ToDateTime(new TimeOnly(15, 0)));
        Assert.False(overlapCheck.IsAvailable);
        Assert.Single(overlapCheck.BlockedRanges);
        Assert.Equal(s1, overlapCheck.BlockedRanges[0].StartDateTime);
        Assert.Equal(e1, overlapCheck.BlockedRanges[0].EndDateTime);

        // Adjacent same-day slot starting exactly at previous checkout [12:30 .. 15:30) allowed!
        var adjStart = e1;
        var adjEnd = dayAnchor.ToDateTime(new TimeOnly(15, 30));
        var adjCheck = await availabilityService.CheckAvailabilityAsync(createdEq.Id, null, null, adjStart, adjEnd);
        Assert.True(adjCheck.IsAvailable);

        var b2 = await bookingService.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = createdEq.Id,
            StartDateTime = adjStart,
            EndDateTime = adjEnd,
            Operator = false
        });
        Assert.Equal(3m, b2.DurationUnits);
        Assert.Equal(450m * 3m + 1500m, b2.Total);
        await bookingService.ApproveAsync(b2.Id, owner.Id);

        // Cross-day overnight hourly rental [Day12 22:00 .. Day13 04:00) = 6 hours
        var nextDay = dayAnchor.AddDays(2);
        var overnightStart = nextDay.ToDateTime(new TimeOnly(22, 0));
        var overnightEnd = nextDay.AddDays(1).ToDateTime(new TimeOnly(4, 0));
        var overnight = await bookingService.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = createdEq.Id,
            StartDateTime = overnightStart,
            EndDateTime = overnightEnd,
            Operator = false
        });
        Assert.Equal(6m, overnight.DurationUnits);
        Assert.Equal(nextDay, overnight.StartDate);
        Assert.Equal(nextDay.AddDays(1), overnight.EndDate);
        await bookingService.ApproveAsync(overnight.Id, owner.Id);

        // Overlapping next-morning slot [Day13 02:00 .. Day13 06:00) rejected
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookingService.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
            {
                EquipmentId = createdEq.Id,
                StartDateTime = nextDay.AddDays(1).ToDateTime(new TimeOnly(2, 0)),
                EndDateTime = nextDay.AddDays(1).ToDateTime(new TimeOnly(6, 0)),
                Operator = false
            }));

        // Adjacent next-morning slot [Day13 04:00 .. Day13 07:00) allowed
        var nextMorning = await bookingService.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = createdEq.Id,
            StartDateTime = overnightEnd,
            EndDateTime = nextDay.AddDays(1).ToDateTime(new TimeOnly(7, 0)),
            Operator = false
        });
        Assert.Equal(3m, nextMorning.DurationUnits);

        // Midnight checkout boundary [Day15 20:00 .. Day16 00:00) occupies Day15 only
        var day15 = dayAnchor.AddDays(5);
        var midStart = day15.ToDateTime(new TimeOnly(20, 0));
        var midEnd = day15.AddDays(1).ToDateTime(TimeOnly.MinValue);
        var midnightBooking = await bookingService.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = createdEq.Id,
            StartDateTime = midStart,
            EndDateTime = midEnd,
            Operator = false
        });
        Assert.Equal(day15, midnightBooking.StartDate);
        Assert.Equal(day15, midnightBooking.EndDate);
        Assert.Equal(4m, midnightBooking.DurationUnits);
        await bookingService.ApproveAsync(midnightBooking.Id, owner.Id);

        // Maintenance on Day16 allowed (midnight boundary checkout did not spill into Day16)
        await availabilityService.CreateBlockAsync(owner.Id, new CreateAvailabilityBlockRequestDto
        {
            EquipmentId = createdEq.Id,
            StartDate = day15.AddDays(1),
            EndDate = day15.AddDays(1),
            BlockType = "Maintenance",
            Reason = "Day 16 servicing"
        });

        // Maintenance on Day15 conflicts with [Day15 20:00 .. Day16 00:00)
        await Assert.ThrowsAsync<ConflictException>(() =>
            availabilityService.CreateBlockAsync(owner.Id, new CreateAvailabilityBlockRequestDto
            {
                EquipmentId = createdEq.Id,
                StartDate = day15,
                EndDate = day15,
                BlockType = "Maintenance",
                Reason = "Conflicts with midnight-ending booking"
            }));

        // Public catalog filter by RentalUnit returns Hourly vs Daily accurately
        var hourlyCatalog = await equipmentService.SearchPublicAsync(new EquipmentSearchQueryDto { RentalUnit = "Hourly" });
        Assert.Single(hourlyCatalog.Items);
        Assert.Equal(createdEq.Id, hourlyCatalog.Items[0].Id);

        var dailyCatalog = await equipmentService.SearchPublicAsync(new EquipmentSearchQueryDto { RentalUnit = "Daily" });
        Assert.All(dailyCatalog.Items, item => Assert.Equal("Daily", item.RentalUnit));
    }

    [Fact]
    public void BookingOverlapRules_DateTimeAndBoundaryHelpers_MatchHalfOpenContract()
    {
        var day = new DateOnly(2028, 3, 10);
        Assert.Equal(new DateTime(2028, 3, 10, 0, 0, 0), BookingOverlapRules.GetDailyStartDateTime(day));
        Assert.Equal(new DateTime(2028, 3, 11, 0, 0, 0), BookingOverlapRules.GetDailyEndDateTime(day));
        Assert.Equal(day, BookingOverlapRules.GetInclusiveEndDate(new DateTime(2028, 3, 10, 20, 0, 0), new DateTime(2028, 3, 11, 0, 0, 0)));
        Assert.Equal(new DateOnly(2028, 3, 11), BookingOverlapRules.GetInclusiveEndDate(new DateTime(2028, 3, 10, 20, 0, 0), new DateTime(2028, 3, 11, 1, 0, 0)));
        Assert.False(BookingOverlapRules.IntervalsOverlap(
            new DateTime(2028, 3, 10, 9, 0, 0),
            new DateTime(2028, 3, 10, 12, 0, 0),
            new DateTime(2028, 3, 10, 12, 0, 0),
            new DateTime(2028, 3, 10, 15, 0, 0)));
        Assert.True(BookingOverlapRules.IntervalsOverlap(
            new DateTime(2028, 3, 10, 9, 0, 0),
            new DateTime(2028, 3, 10, 12, 1, 0),
            new DateTime(2028, 3, 10, 12, 0, 0),
            new DateTime(2028, 3, 10, 15, 0, 0)));
    }
}
