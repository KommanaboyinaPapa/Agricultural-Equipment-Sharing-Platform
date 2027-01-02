using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Services;
using AgriculturalEquipment.DataAccess.Data;
using AgriculturalEquipment.DataAccess.Repositories;
using AgriculturalEquipment.Domain.Common;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Tests.Infrastructure;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace AgriculturalEquipment.Tests.Unit;

public class BookingOverlapAndAvailabilityTests
{
    [Theory]
    // Completely overlapping multi-day & same-day intervals
    [InlineData(10, 12, 10, 12, true)]
    [InlineData(10, 10, 10, 10, true)]
    // Partial overlaps including shared final occupied calendar date (EndDate == other.StartDate)
    [InlineData(10, 13, 8, 11, true)]
    [InlineData(10, 13, 12, 15, true)]
    [InlineData(10, 11, 11, 12, true)]   // Both occupy day 11
    [InlineData(10, 12, 12, 12, true)]   // Both occupy day 12
    // Containment (same-day and multi-day)
    [InlineData(10, 16, 12, 14, true)]
    [InlineData(12, 14, 10, 16, true)]
    [InlineData(10, 13, 10, 10, true)]
    [InlineData(10, 13, 11, 11, true)]
    [InlineData(10, 10, 10, 13, true)]
    // Adjacent boundary handoffs where B.StartDate == A.CheckoutBoundary (A.EndDate + 1 day) -> ALLOWED
    [InlineData(10, 11, 12, 13, false)]
    [InlineData(12, 13, 10, 11, false)]
    [InlineData(10, 12, 13, 13, false)]
    [InlineData(10, 10, 11, 11, false)]
    // Disjoint with gap
    [InlineData(10, 12, 15, 17, false)]
    public void IntervalsOverlap_ReconcilesCheckoutBoundaryAndOccupiedCalendarDays(
        int aStartDay, int aEndDay, int bStartDay, int bEndDay, bool expected)
    {
        var anchor = new DateOnly(2028, 1, 1);
        var aStart = anchor.AddDays(aStartDay);
        var aEnd = anchor.AddDays(aEndDay);
        var bStart = anchor.AddDays(bStartDay);
        var bEnd = anchor.AddDays(bEndDay);

        Assert.Equal(expected, BookingOverlapRules.IntervalsOverlap(aStart, aEnd, bStart, bEnd));
        Assert.Equal(expected, BookingOverlapRules.IntervalsOverlap(bStart, bEnd, aStart, aEnd));
        Assert.Equal(aEnd.AddDays(1), BookingOverlapRules.GetCheckoutBoundary(aEnd));
    }

    [Fact]
    public async Task DailyPricing_And_ReconciledOverlapRules_WorkConsistentlyAcrossSameDayMultiDayAndAdjacentBookings()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, _, equipment) = await db.SeedCoreDataAsync();

        var bookings = new BookingService(db.UnitOfWork);
        var availability = new AvailabilityService(db.UnitOfWork);

        // Multi-day rental: Day+20 .. Day+22 = 3 occupied days (checkout boundary = Day+23)
        var baseStart = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(20));
        var baseEnd = baseStart.AddDays(2);

        var primaryBreakdown = await bookings.CalculatePriceBreakdownAsync(equipment.Id, baseStart, baseEnd, includeOperator: true);
        Assert.Equal(3, primaryBreakdown.Days);
        Assert.Equal(3 * equipment.DailyRate, primaryBreakdown.BaseRent);
        Assert.Equal(3 * equipment.OperatorDailyFee, primaryBreakdown.OperatorFee);
        Assert.Equal(3 * (equipment.DailyRate + equipment.OperatorDailyFee) + equipment.SecurityDeposit, primaryBreakdown.Total);

        var primary = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = baseStart,
            EndDate = baseEnd,
            Operator = false
        });
        await bookings.ApproveAsync(primary.Id, owner.Id);
        Assert.Equal(3, primary.Days);
        Assert.Equal(3 * equipment.DailyRate + equipment.SecurityDeposit, primary.Total);

        // 1. Equal boundaries [baseStart .. baseEnd] -> REJECTED
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
            {
                EquipmentId = equipment.Id,
                StartDate = baseStart,
                EndDate = baseEnd
            }));

        // 2. Partial overlap at beginning ([baseStart-2 .. baseStart+1]) -> REJECTED
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
            {
                EquipmentId = equipment.Id,
                StartDate = baseStart.AddDays(-2),
                EndDate = baseStart.AddDays(1)
            }));

        // 3. Partial overlap at end ([baseStart+1 .. baseEnd+2]) -> REJECTED
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
            {
                EquipmentId = equipment.Id,
                StartDate = baseStart.AddDays(1),
                EndDate = baseEnd.AddDays(2)
            }));

        // 4. Booking starting on final occupied calendar date (baseEnd .. baseEnd+2) MUST be REJECTED (both charge for baseEnd!)
        Assert.False((await availability.CheckAvailabilityAsync(equipment.Id, baseEnd, baseEnd.AddDays(2))).IsAvailable);
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
            {
                EquipmentId = equipment.Id,
                StartDate = baseEnd,
                EndDate = baseEnd.AddDays(2)
            }));

        // 5. Same-day booking on final occupied calendar date ([baseEnd .. baseEnd]) MUST also be REJECTED
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
            {
                EquipmentId = equipment.Id,
                StartDate = baseEnd,
                EndDate = baseEnd
            }));

        // 6. Inner containment & outer containment -> REJECTED
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
            {
                EquipmentId = equipment.Id,
                StartDate = baseStart.AddDays(1),
                EndDate = baseStart.AddDays(1)
            }));
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
            {
                EquipmentId = equipment.Id,
                StartDate = baseStart.AddDays(-1),
                EndDate = baseEnd.AddDays(1)
            }));

        // 7. Adjacent multi-day bookings starting exactly at checkout boundary (baseEnd + 1 day) & ending before baseStart (baseStart - 1 day) -> ALLOWED
        var adjAfterStart = BookingOverlapRules.GetCheckoutBoundary(baseEnd);
        var adjAfterEnd = adjAfterStart.AddDays(1); // 2 days
        var adjBeforeEnd = baseStart.AddDays(-1);
        var adjBeforeStart = adjBeforeEnd.AddDays(-1); // 2 days

        Assert.True((await availability.CheckAvailabilityAsync(equipment.Id, adjAfterStart, adjAfterEnd)).IsAvailable);
        Assert.True((await availability.CheckAvailabilityAsync(equipment.Id, adjBeforeStart, adjBeforeEnd)).IsAvailable);

        var adjAfter = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = adjAfterStart,
            EndDate = adjAfterEnd,
            Operator = true
        });
        var adjBefore = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = adjBeforeStart,
            EndDate = adjBeforeEnd,
            Operator = false
        });

        var approvedAfter = await bookings.ApproveAsync(adjAfter.Id, owner.Id);
        var approvedBefore = await bookings.ApproveAsync(adjBefore.Id, owner.Id);
        Assert.Equal("Approved", approvedAfter.Status);
        Assert.Equal("Approved", approvedBefore.Status);
        Assert.Equal(2, approvedAfter.Days);
        Assert.Equal(2 * (equipment.DailyRate + equipment.OperatorDailyFee) + equipment.SecurityDeposit, approvedAfter.Total);
        Assert.Equal(2, approvedBefore.Days);
        Assert.Equal(2 * equipment.DailyRate + equipment.SecurityDeposit, approvedBefore.Total);

        // 8. Same-day 1-day rental behavior & pricing + consecutive next-day 1-day rental
        var oneDay = adjAfterEnd.AddDays(5);
        var oneDayPrice = await bookings.CalculatePriceBreakdownAsync(equipment.Id, oneDay, oneDay, includeOperator: true);
        Assert.Equal(1, oneDayPrice.Days);
        Assert.Equal(equipment.DailyRate + equipment.OperatorDailyFee + equipment.SecurityDeposit, oneDayPrice.Total);

        var oneDayBooking = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = oneDay,
            EndDate = oneDay,
            Operator = false
        });
        await bookings.ApproveAsync(oneDayBooking.Id, owner.Id);
        Assert.Equal(1, oneDayBooking.Days);
        Assert.Equal(equipment.DailyRate + equipment.SecurityDeposit, oneDayBooking.Total);

        // Identical same-day [oneDay .. oneDay] -> REJECTED
        Assert.False((await availability.CheckAvailabilityAsync(equipment.Id, oneDay, oneDay)).IsAvailable);
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
            {
                EquipmentId = equipment.Id,
                StartDate = oneDay,
                EndDate = oneDay
            }));

        // Consecutive same-day rental on oneDay's checkout boundary (oneDay + 1 day) -> ALLOWED
        var nextSingleDay = BookingOverlapRules.GetCheckoutBoundary(oneDay);
        Assert.True((await availability.CheckAvailabilityAsync(equipment.Id, nextSingleDay, nextSingleDay)).IsAvailable);
        var nextSingleBooking = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = nextSingleDay,
            EndDate = nextSingleDay
        });
        Assert.Equal(1, nextSingleBooking.Days);
    }

    [Fact]
    public async Task MaintenanceBlackout_CreateUpdate_And_AdjacentBoundaries_FollowReconciledRule()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, _, equipment) = await db.SeedCoreDataAsync();

        var availability = new AvailabilityService(db.UnitOfWork);
        var bookings = new BookingService(db.UnitOfWork);

        var mStart = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(15));
        var mEnd = mStart.AddDays(2); // mStart, mStart+1, mEnd all blocked

        var block = await availability.CreateBlockAsync(owner.Id, new CreateAvailabilityBlockRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = mStart,
            EndDate = mEnd,
            BlockType = "Maintenance",
            Reason = "Transmission overhaul"
        });

        // Overlapping block on mEnd (final blocked date) -> REJECTED
        await Assert.ThrowsAsync<ConflictException>(() =>
            availability.CreateBlockAsync(owner.Id, new CreateAvailabilityBlockRequestDto
            {
                EquipmentId = equipment.Id,
                StartDate = mEnd,
                EndDate = mEnd.AddDays(1),
                BlockType = "OwnerBlocked",
                Reason = "Shares mEnd"
            }));

        // Adjacent maintenance block starting on checkout boundary (mEnd + 1 day) -> ALLOWED
        var adjBlock = await availability.CreateBlockAsync(owner.Id, new CreateAvailabilityBlockRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = BookingOverlapRules.GetCheckoutBoundary(mEnd),
            EndDate = mEnd.AddDays(3),
            BlockType = "OwnerBlocked",
            Reason = "Field transfer"
        });
        Assert.NotEqual(block.Id, adjBlock.Id);

        // Booking adjacent immediately before maintenance block ([mStart-2 .. mStart-1]) -> ALLOWED
        var adjBookingStart = mStart.AddDays(-2);
        var adjBookingEnd = mStart.AddDays(-1);
        Assert.True((await availability.CheckAvailabilityAsync(equipment.Id, adjBookingStart, adjBookingEnd)).IsAvailable);
        var adjBooking = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = adjBookingStart,
            EndDate = adjBookingEnd
        });
        await bookings.ApproveAsync(adjBooking.Id, owner.Id);

        // Same-day booking on mEnd (blocked in Owner calendar) -> REJECTED
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
            {
                EquipmentId = equipment.Id,
                StartDate = mEnd,
                EndDate = mEnd
            }));

        // Updating maintenance block cannot overlap adjBooking ([mStart-2 .. mStart-1]) or adjBlock ([mEnd+1 .. mEnd+3])
        await Assert.ThrowsAsync<ConflictException>(() =>
            availability.UpdateBlockAsync(block.Id, owner.Id, new UpdateAvailabilityBlockRequestDto
            {
                StartDate = adjBookingEnd,
                EndDate = mEnd,
                BlockType = "Maintenance",
                Reason = "Overlaps approved booking"
            }));

        await Assert.ThrowsAsync<ConflictException>(() =>
            availability.UpdateBlockAsync(block.Id, owner.Id, new UpdateAvailabilityBlockRequestDto
            {
                StartDate = mStart,
                EndDate = mEnd.AddDays(1),
                BlockType = "Maintenance",
                Reason = "Overlaps adjacent block"
            }));

        // Updating block within its non-overlapping span succeeds (excludes self)
        var updated = await availability.UpdateBlockAsync(block.Id, owner.Id, new UpdateAvailabilityBlockRequestDto
        {
            StartDate = mStart.AddDays(1),
            EndDate = mEnd,
            BlockType = "Maintenance",
            Reason = "Shortened service window"
        });
        Assert.Equal(mStart.AddDays(1), updated.StartDate);
    }

    [Fact]
    public async Task BookingStatuses_ApprovedInUseBlock_WhileRejectedCancelledReturnedCompletedDoNot()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, _, equipment) = await db.SeedCoreDataAsync();

        var bookings = new BookingService(db.UnitOfWork);
        var inspections = new InspectionService(db.UnitOfWork);
        var availability = new AvailabilityService(db.UnitOfWork);
        var equipmentSvc = new EquipmentService(db.UnitOfWork);

        // 1. Rejected booking does NOT block
        var rejStart = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(10));
        var rejEnd = rejStart.AddDays(2);
        var bRej = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto { EquipmentId = equipment.Id, StartDate = rejStart, EndDate = rejEnd });
        await bookings.RejectAsync(bRej.Id, owner.Id, "Declined");
        Assert.True((await availability.CheckAvailabilityAsync(equipment.Id, rejStart, rejEnd)).IsAvailable);
        Assert.Equal(1, (await equipmentSvc.SearchPublicAsync(new EquipmentSearchQueryDto { StartDate = rejStart, EndDate = rejEnd })).TotalCount);

        // 2. Cancelled (both Pending->Cancelled and Approved->Cancelled) do NOT block
        var bCanPending = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto { EquipmentId = equipment.Id, StartDate = rejStart, EndDate = rejEnd });
        await bookings.CancelAsync(bCanPending.Id, farmer.Id, UserRole.Farmer, "Cancel pending");
        Assert.True((await availability.CheckAvailabilityAsync(equipment.Id, rejStart, rejEnd)).IsAvailable);

        var bCanApproved = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto { EquipmentId = equipment.Id, StartDate = rejStart, EndDate = rejEnd });
        await bookings.ApproveAsync(bCanApproved.Id, owner.Id);
        Assert.False((await availability.CheckAvailabilityAsync(equipment.Id, rejStart, rejEnd)).IsAvailable);
        await bookings.CancelAsync(bCanApproved.Id, farmer.Id, UserRole.Farmer, "Cancel approved");
        Assert.True((await availability.CheckAvailabilityAsync(equipment.Id, rejStart, rejEnd)).IsAvailable);

        // 3. InUse booking blocks creation, approval, search, availability check, and maintenance blocks
        var useStart = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(20));
        var useEnd = useStart.AddDays(2);
        var bInUse = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto { EquipmentId = equipment.Id, StartDate = useStart, EndDate = useEnd });
        await bookings.ApproveAsync(bInUse.Id, owner.Id);
        await inspections.RecordHandoverAsync(bInUse.Id, owner.Id, new CreateHandoverRequestDto { MeterReading = 100m, Condition = "Good" });

        var checkInUse = await availability.CheckAvailabilityAsync(equipment.Id, useStart, useEnd);
        Assert.False(checkInUse.IsAvailable);
        Assert.Contains(checkInUse.BlockedRanges, r => r.Source == "Booking (InUse)");
        Assert.Equal(0, (await equipmentSvc.SearchPublicAsync(new EquipmentSearchQueryDto { StartDate = useStart, EndDate = useEnd })).TotalCount);
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto { EquipmentId = equipment.Id, StartDate = useStart, EndDate = useEnd }));
        await Assert.ThrowsAsync<ConflictException>(() =>
            availability.CreateBlockAsync(owner.Id, new CreateAvailabilityBlockRequestDto
            {
                EquipmentId = equipment.Id,
                StartDate = useStart,
                EndDate = useEnd,
                BlockType = "Maintenance",
                Reason = "Blocked during InUse"
            }));

        // 4. Returned & Completed do NOT block
        await inspections.RecordReturnInspectionAsync(bInUse.Id, owner.Id, new CreateReturnInspectionRequestDto { MeterReading = 115m, Condition = "Good" });
        Assert.True((await availability.CheckAvailabilityAsync(equipment.Id, useStart, useEnd)).IsAvailable);

        var payments = new PaymentService(db.UnitOfWork);
        await payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto { BookingId = bInUse.Id, Method = "MockUPI" });
        await payments.SettleDepositAsync(owner.Id, UserRole.Owner, new DepositSettlementRequestDto { BookingId = bInUse.Id });
        var completedInUse = await bookings.CompleteAsync(bInUse.Id, owner.Id, UserRole.Owner);
        Assert.Equal("Completed", completedInUse.Status);
        Assert.True((await availability.CheckAvailabilityAsync(equipment.Id, useStart, useEnd)).IsAvailable);
        Assert.Equal(1, (await equipmentSvc.SearchPublicAsync(new EquipmentSearchQueryDto { StartDate = useStart, EndDate = useEnd })).TotalCount);

        var rebookedAfterCompleted = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = useStart,
            EndDate = useEnd
        });
        Assert.Equal("Pending", rebookedAfterCompleted.Status);
    }

    [Fact]
    public async Task PendingBookingPolicy_BlocksCompetingCreationAndSearch_WhileApprovalRechecksMaintenance()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, _, equipment) = await db.SeedCoreDataAsync();

        var bookings = new BookingService(db.UnitOfWork);
        var availability = new AvailabilityService(db.UnitOfWork);
        var equipmentSvc = new EquipmentService(db.UnitOfWork);

        var pStart = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(30));
        var pEnd = pStart.AddDays(2);

        // Farmer submits Pending request
        var pending = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = pStart,
            EndDate = pEnd
        });
        Assert.Equal("Pending", pending.Status);

        // Competing booking overlapping [pStart..pEnd] rejected
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
            {
                EquipmentId = equipment.Id,
                StartDate = pEnd,
                EndDate = pEnd.AddDays(1)
            }));

        var availDuringPending = await availability.CheckAvailabilityAsync(equipment.Id, pStart, pEnd);
        Assert.False(availDuringPending.IsAvailable);
        Assert.Contains(availDuringPending.BlockedRanges, r => r.Source == "Booking (Pending)");
        Assert.Equal(0, (await equipmentSvc.SearchPublicAsync(new EquipmentSearchQueryDto { StartDate = pStart, EndDate = pEnd })).TotalCount);

        // Adjacent dates starting on checkout boundary (pEnd + 1 day) remain available during Pending
        var checkoutDay = BookingOverlapRules.GetCheckoutBoundary(pEnd);
        Assert.True((await availability.CheckAvailabilityAsync(equipment.Id, checkoutDay, checkoutDay.AddDays(2))).IsAvailable);
        Assert.Equal(1, (await equipmentSvc.SearchPublicAsync(new EquipmentSearchQueryDto { StartDate = checkoutDay, EndDate = checkoutDay.AddDays(2) })).TotalCount);

        // Owner can schedule emergency Maintenance over unapproved Pending dates, and ApproveAsync must then reject
        await availability.CreateBlockAsync(owner.Id, new CreateAvailabilityBlockRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = pStart,
            EndDate = pStart.AddDays(1),
            BlockType = "Maintenance",
            Reason = "Urgent hydraulic repair"
        });

        await Assert.ThrowsAsync<ConflictException>(() => bookings.ApproveAsync(pending.Id, owner.Id));

        // Transaction rolled back cleanly: booking remains Pending and status history was not appended
        var reloaded = await bookings.GetByIdAsync(pending.Id, owner.Id, UserRole.Owner);
        Assert.Equal("Pending", reloaded.Status);
        Assert.Single(reloaded.History);
    }

    [Fact]
    public async Task ApproveAsync_RejectsOverlappingConfirmedBooking_WhenSecondPendingExistsInDatabase()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, _, equipment) = await db.SeedCoreDataAsync();

        var bookings = new BookingService(db.UnitOfWork);
        var b1Start = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(35));
        var b1End = b1Start.AddDays(3);

        var b1 = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = b1Start,
            EndDate = b1End
        });

        // Simulate legacy or concurrent overlapping Pending row in DB
        var b2Entity = new Booking
        {
            EquipmentId = equipment.Id,
            FarmerId = farmer.Id,
            StartDate = b1Start.AddDays(1),
            EndDate = b1End.AddDays(1),
            RentalDays = 4,
            Status = BookingStatus.Pending,
            DailyRateSnapshot = equipment.DailyRate,
            BaseRentAmount = equipment.DailyRate * 4,
            TotalAmount = equipment.DailyRate * 4
        };
        await db.Context.Bookings.AddAsync(b2Entity);
        await db.Context.SaveChangesAsync();

        // Approve first booking
        await bookings.ApproveAsync(b1.Id, owner.Id);

        // Approval of second overlapping booking must re-check availability and throw ConflictException
        await Assert.ThrowsAsync<ConflictException>(() => bookings.ApproveAsync(b2Entity.Id, owner.Id));
        var reloadedB2 = await db.Context.Bookings.AsNoTracking().SingleAsync(b => b.Id == b2Entity.Id);
        Assert.Equal(BookingStatus.Pending, reloadedB2.Status);
    }

    [Fact]
    public async Task SearchPublicAsync_ExcludesUnavailableStatusesAndBlackouts_AndIncludesAdjacentAndTerminal()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, category, eqApproved) = await db.SeedCoreDataAsync();

        Equipment MakeEquipment(string name) => new()
        {
            Name = name,
            CategoryId = category.Id,
            OwnerId = owner.Id,
            District = "Guntur",
            DailyRate = 2000m,
            OperatorDailyFee = 500m,
            SecurityDeposit = 5000m,
            Description = $"{name} description.",
            IsAvailable = true,
            VerificationStatus = EquipmentVerificationStatus.Approved
        };

        var eqInUse = MakeEquipment("Harvester InUse");
        var eqBlackout = MakeEquipment("Tiller Blackout");
        var eqTerminalOnly = MakeEquipment("Sprayer Terminal Free");
        await db.Context.Equipment.AddRangeAsync(eqInUse, eqBlackout, eqTerminalOnly);
        await db.Context.SaveChangesAsync();

        var bookings = new BookingService(db.UnitOfWork);
        var inspections = new InspectionService(db.UnitOfWork);
        var availability = new AvailabilityService(db.UnitOfWork);
        var search = new EquipmentService(db.UnitOfWork);

        var start = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(40));
        var end = start.AddDays(3);

        // eqApproved: Approved on [start..end]
        var bApproved = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto { EquipmentId = eqApproved.Id, StartDate = start, EndDate = end });
        await bookings.ApproveAsync(bApproved.Id, owner.Id);

        // eqInUse: InUse on [start..end]
        var bInUse = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto { EquipmentId = eqInUse.Id, StartDate = start, EndDate = end });
        await bookings.ApproveAsync(bInUse.Id, owner.Id);
        await inspections.RecordHandoverAsync(bInUse.Id, owner.Id, new CreateHandoverRequestDto { MeterReading = 10m, Condition = "Good" });

        // eqBlackout: Maintenance blackout on [start..end]
        await availability.CreateBlockAsync(owner.Id, new CreateAvailabilityBlockRequestDto
        {
            EquipmentId = eqBlackout.Id,
            StartDate = start,
            EndDate = end,
            BlockType = "Maintenance",
            Reason = "Blade sharpening"
        });

        // eqTerminalOnly: has Rejected, Cancelled, and Completed bookings on [start..end] -> must STILL appear!
        var tRej = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto { EquipmentId = eqTerminalOnly.Id, StartDate = start, EndDate = end });
        await bookings.RejectAsync(tRej.Id, owner.Id, "No");
        var tCan = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto { EquipmentId = eqTerminalOnly.Id, StartDate = start, EndDate = end });
        await bookings.CancelAsync(tCan.Id, farmer.Id, UserRole.Farmer, "Cancel");
        var tComp = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto { EquipmentId = eqTerminalOnly.Id, StartDate = start, EndDate = end });
        await bookings.ApproveAsync(tComp.Id, owner.Id);
        await inspections.RecordHandoverAsync(tComp.Id, owner.Id, new CreateHandoverRequestDto { MeterReading = 5m, Condition = "Good" });
        await inspections.RecordReturnInspectionAsync(tComp.Id, owner.Id, new CreateReturnInspectionRequestDto { MeterReading = 8m, Condition = "Good" });
        var paymentSvc = new PaymentService(db.UnitOfWork);
        await paymentSvc.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto { BookingId = tComp.Id, Method = "MockUPI" });
        await paymentSvc.SettleDepositAsync(owner.Id, UserRole.Owner, new DepositSettlementRequestDto { BookingId = tComp.Id });
        var tCompDone = await bookings.GetByIdAsync(tComp.Id, owner.Id, UserRole.Owner);
        Assert.Equal("Completed", tCompDone.Status);

        // Overlapping window [start..end] -> only eqTerminalOnly is available
        var overlapSearch = await search.SearchPublicAsync(new EquipmentSearchQueryDto { StartDate = start, EndDate = end, PageSize = 20 });
        Assert.Single(overlapSearch.Items);
        Assert.Equal(eqTerminalOnly.Id, overlapSearch.Items[0].Id);

        // Search touching final occupied day [end..end+2] -> STILL excludes eqApproved, eqInUse, eqBlackout
        var touchingEndSearch = await search.SearchPublicAsync(new EquipmentSearchQueryDto { StartDate = end, EndDate = end.AddDays(2), PageSize = 20 });
        Assert.Single(touchingEndSearch.Items);
        Assert.Equal(eqTerminalOnly.Id, touchingEndSearch.Items[0].Id);

        // Adjacent window starting on checkout boundary [end+1..end+2] -> ALL 4 equipment are available!
        var checkoutDay = BookingOverlapRules.GetCheckoutBoundary(end);
        var adjacentSearch = await search.SearchPublicAsync(new EquipmentSearchQueryDto { StartDate = checkoutDay, EndDate = checkoutDay.AddDays(1), PageSize = 20 });
        Assert.Equal(4, adjacentSearch.TotalCount);
    }

    [Fact]
    public async Task ConcurrentBookingAttempts_DoNotCreateDoubleBooking_AndRollBackCleanly()
    {
        var dbPath = Path.Combine(Path.GetTempPath(), $"agrishare-concurrency-{Guid.NewGuid():N}.db");
        var connStr = $"Data Source={dbPath};Pooling=False";

        int equipmentId;
        int farmer1Id;
        int farmer2Id;

        try
        {
            await using (var setupConn = new SqliteConnection(connStr))
            {
                await setupConn.OpenAsync();
                var opts = new DbContextOptionsBuilder<ApplicationDbContext>().UseSqlite(setupConn).Options;
                await using var ctx = new ApplicationDbContext(opts);
                await ctx.Database.EnsureCreatedAsync();

                var hasher = new BCryptPasswordHasher();
                var farmer1 = new User { FullName = "Farmer One", Email = "f1@conc.local", PasswordHash = hasher.HashPassword("Pass@123"), Role = UserRole.Farmer, District = "Guntur" };
                var farmer2 = new User { FullName = "Farmer Two", Email = "f2@conc.local", PasswordHash = hasher.HashPassword("Pass@123"), Role = UserRole.Farmer, District = "Guntur" };
                var owner = new User { FullName = "Owner Conc", Email = "own@conc.local", PasswordHash = hasher.HashPassword("Pass@123"), Role = UserRole.Owner, District = "Guntur" };
                var cat = new EquipmentCategory { Name = "Tractors", IsActive = true };
                await ctx.Users.AddRangeAsync(farmer1, farmer2, owner);
                await ctx.EquipmentCategories.AddAsync(cat);
                await ctx.SaveChangesAsync();

                var eq = new Equipment
                {
                    Name = "Concurrent Tractor",
                    CategoryId = cat.Id,
                    OwnerId = owner.Id,
                    District = "Guntur",
                    DailyRate = 2000m,
                    SecurityDeposit = 5000m,
                    Description = "Concurrency verification equipment.",
                    IsAvailable = true,
                    VerificationStatus = EquipmentVerificationStatus.Approved
                };
                await ctx.Equipment.AddAsync(eq);
                await ctx.SaveChangesAsync();

                equipmentId = eq.Id;
                farmer1Id = farmer1.Id;
                farmer2Id = farmer2.Id;
            }

            var reqStart = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(25));
            var reqEnd = reqStart.AddDays(2);
            var startGate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

            async Task<(BookingDto? Booking, Exception? Error)> TryBookAsync(int farmerId)
            {
                await using var conn = new SqliteConnection(connStr);
                await conn.OpenAsync();
                var opts = new DbContextOptionsBuilder<ApplicationDbContext>().UseSqlite(conn).Options;
                await using var ctx = new ApplicationDbContext(opts);
                var uow = new UnitOfWork(
                    ctx,
                    new UserRepository(ctx),
                    new EquipmentCategoryRepository(ctx),
                    new EquipmentRepository(ctx),
                    new AvailabilityBlockRepository(ctx),
                    new BookingRepository(ctx),
                    new HandoverLogRepository(ctx),
                    new PaymentRecordRepository(ctx),
                    new ReviewRepository(ctx),
                    new DisputeRepository(ctx));

                var service = new BookingService(uow);
                await startGate.Task;

                try
                {
                    var created = await service.CreateBookingAsync(farmerId, new CreateBookingRequestDto
                    {
                        EquipmentId = equipmentId,
                        StartDate = reqStart,
                        EndDate = reqEnd
                    });
                    return (created, null);
                }
                catch (Exception ex)
                {
                    return (null, ex);
                }
            }

            var t1 = TryBookAsync(farmer1Id);
            var t2 = TryBookAsync(farmer2Id);
            startGate.SetResult();
            var results = await Task.WhenAll(t1, t2);

            var succeeded = results.Count(r => r.Booking is not null);
            var failed = results.Count(r => r.Error is ConflictException or SqliteException);
            Assert.Equal(2, succeeded + failed);
            Assert.Equal(1, succeeded);
            Assert.Equal(1, failed);

            // Verify exactly 1 booking and 1 status history persisted (no dirty/partial transaction commit)
            await using var verifyConn = new SqliteConnection(connStr);
            await verifyConn.OpenAsync();
            var verifyOpts = new DbContextOptionsBuilder<ApplicationDbContext>().UseSqlite(verifyConn).Options;
            await using var verifyCtx = new ApplicationDbContext(verifyOpts);

            Assert.Equal(1, await verifyCtx.Bookings.CountAsync(b => b.EquipmentId == equipmentId));
            Assert.Equal(1, await verifyCtx.BookingStatusHistories.CountAsync());
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            if (File.Exists(dbPath))
            {
                File.Delete(dbPath);
            }
        }
    }
}
