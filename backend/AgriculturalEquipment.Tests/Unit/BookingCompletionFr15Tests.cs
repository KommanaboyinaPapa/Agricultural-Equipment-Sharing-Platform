using System.Data;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Services;
using AgriculturalEquipment.DataAccess.Data;
using AgriculturalEquipment.DataAccess.Repositories;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Domain.Interfaces;
using AgriculturalEquipment.Tests.Infrastructure;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace AgriculturalEquipment.Tests.Unit;

public class BookingCompletionFr15Tests
{
    private static async Task<Equipment> CreateApprovedEquipmentAsync(
        ApplicationDbContext ctx,
        int categoryId,
        int ownerId,
        decimal baseRent = 2000m,
        decimal operatorFee = 500m,
        decimal deposit = 0m,
        string name = "Test Rotavator")
    {
        var equipment = new Equipment
        {
            Name = name,
            CategoryId = categoryId,
            OwnerId = ownerId,
            District = "Guntur",
            DailyRate = baseRent,
            OperatorDailyFee = operatorFee,
            SecurityDeposit = deposit,
            Description = $"{name} for FR-15 completion testing.",
            IsAvailable = true,
            VerificationStatus = EquipmentVerificationStatus.Approved
        };
        await ctx.Equipment.AddAsync(equipment);
        await ctx.SaveChangesAsync();
        return equipment;
    }

    private static async Task<BookingDto> CreateInUseBookingAsync(
        BookingService bookings,
        InspectionService inspections,
        int farmerId,
        int ownerId,
        int equipmentId,
        int startOffsetDays = 5,
        int rentalDays = 2)
    {
        var start = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(startOffsetDays));
        var end = start.AddDays(rentalDays - 1);

        var created = await bookings.CreateBookingAsync(farmerId, new CreateBookingRequestDto
        {
            EquipmentId = equipmentId,
            StartDate = start,
            EndDate = end
        });
        await bookings.ApproveAsync(created.Id, ownerId);
        await inspections.RecordHandoverAsync(created.Id, ownerId, new CreateHandoverRequestDto
        {
            MeterReading = 100m,
            Condition = "Good",
            Notes = "Handed over clean."
        });

        return await bookings.GetByIdAsync(created.Id, ownerId, UserRole.Owner);
    }

    // Tests 1, 2, 3, 4, 25 (Sequence A: Return -> Settlement -> Completed, no deposit)
    [Fact]
    public async Task SequenceA_ReturnBeforeSettlement_DepositZero_StaysReturnedUntilPayment_ThenAutoCompletes()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, category, _) = await db.SeedCoreDataAsync();
        var zeroDepEq = await CreateApprovedEquipmentAsync(db.Context, category.Id, owner.Id, 2000m, 0m, 0m, "Zero Deposit Harrow");

        var completion = new BookingCompletionService(db.UnitOfWork);
        var bookings = new BookingService(db.UnitOfWork, completion);
        var inspections = new InspectionService(db.UnitOfWork, completion);
        var payments = new PaymentService(db.UnitOfWork, completion);
        var reviews = new ReviewService(db.UnitOfWork);

        var booking = await CreateInUseBookingAsync(bookings, inspections, farmer.Id, owner.Id, zeroDepEq.Id);

        // 1 & 2. Return inspection alone moves InUse -> Returned (not Completed)
        await inspections.RecordReturnInspectionAsync(booking.Id, owner.Id, new CreateReturnInspectionRequestDto
        {
            MeterReading = 112m,
            Condition = "Good",
            LateFee = 250m
        });

        var afterReturn = await bookings.GetByIdAsync(booking.Id, farmer.Id, UserRole.Farmer);
        Assert.Equal("Returned", afterReturn.Status);
        Assert.Equal(4250m, afterReturn.Total);
        Assert.Equal(4, afterReturn.History.Count); // Pending, Approved, InUse, Returned
        await Assert.ThrowsAsync<ConflictException>(() =>
            reviews.SubmitReviewAsync(farmer.Id, new CreateReviewRequestDto { BookingId = booking.Id, Rating = 5, Comment = "Early review" }));

        // 3 & 4. Recording final payment automatically transitions Returned -> Completed
        var payment = await payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto
        {
            BookingId = booking.Id,
            Method = "MockUPI"
        });
        Assert.Equal("Paid", payment.Status);
        Assert.Equal(4250m, payment.Amount);

        var afterPayment = await bookings.GetByIdAsync(booking.Id, farmer.Id, UserRole.Farmer);
        Assert.Equal("Completed", afterPayment.Status);
        Assert.Equal(5, afterPayment.History.Count);
        Assert.Single(afterPayment.History, h => h.ToStatus == "Completed");
    }

    // Tests 1, 2, 3, 4 (Sequence A with refundable security deposit: Returned -> Paid [stays Returned] -> SettleDeposit -> Completed)
    [Fact]
    public async Task SequenceA_WithSecurityDeposit_RemainsReturnedAfterPayment_ThenAutoCompletesOnDepositSettlement()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, _, eqWithDeposit) = await db.SeedCoreDataAsync(); // Deposit = 8000m

        var completion = new BookingCompletionService(db.UnitOfWork);
        var bookings = new BookingService(db.UnitOfWork, completion);
        var inspections = new InspectionService(db.UnitOfWork, completion);
        var payments = new PaymentService(db.UnitOfWork, completion);

        var booking = await CreateInUseBookingAsync(bookings, inspections, farmer.Id, owner.Id, eqWithDeposit.Id);

        await inspections.RecordReturnInspectionAsync(booking.Id, owner.Id, new CreateReturnInspectionRequestDto
        {
            MeterReading = 125m,
            Condition = "Good",
            LateFee = 400m
        });

        await payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto
        {
            BookingId = booking.Id,
            Method = "MockUPI"
        });

        // Security deposit is still held; booking must remain Returned until deposit settlement
        var afterPayOnly = await bookings.GetByIdAsync(booking.Id, owner.Id, UserRole.Owner);
        Assert.Equal("Returned", afterPayOnly.Status);

        var settlement = await payments.SettleDepositAsync(owner.Id, UserRole.Owner, new DepositSettlementRequestDto
        {
            BookingId = booking.Id,
            DeductionAmount = 400m,
            Reason = "Late return charge deducted"
        });
        Assert.Equal("DepositSettled", settlement.Status);

        var afterSettlement = await bookings.GetByIdAsync(booking.Id, owner.Id, UserRole.Owner);
        Assert.Equal("Completed", afterSettlement.Status);
        Assert.Single(afterSettlement.History, h => h.ToStatus == "Completed");
    }

    // Tests 5, 6, 7, 8, 25 (Sequence B: Settlement while InUse -> stays InUse -> Return inspection -> auto Completed)
    [Fact]
    public async Task SequenceB_SettlementBeforeReturn_DepositZero_StaysInUseUntilReturnInspection_ThenAutoCompletes()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, category, _) = await db.SeedCoreDataAsync();
        var zeroDepEq = await CreateApprovedEquipmentAsync(db.Context, category.Id, owner.Id, 1800m, 0m, 0m, "Zero Deposit Cultivator");

        var completion = new BookingCompletionService(db.UnitOfWork);
        var bookings = new BookingService(db.UnitOfWork, completion);
        var inspections = new InspectionService(db.UnitOfWork, completion);
        var payments = new PaymentService(db.UnitOfWork, completion);

        var booking = await CreateInUseBookingAsync(bookings, inspections, farmer.Id, owner.Id, zeroDepEq.Id);

        // 5 & 6. Final payment while InUse must succeed as Paid and NOT complete the booking
        var payment = await payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto
        {
            BookingId = booking.Id,
            Method = "MockCard"
        });
        Assert.Equal("Paid", payment.Status);

        var afterPayment = await bookings.GetByIdAsync(booking.Id, farmer.Id, UserRole.Farmer);
        Assert.Equal("InUse", afterPayment.Status);

        // 7 & 8. Return inspection triggers automatic InUse -> Returned -> Completed transition
        await inspections.RecordReturnInspectionAsync(booking.Id, owner.Id, new CreateReturnInspectionRequestDto
        {
            MeterReading = 210m,
            Condition = "Good",
            LateFee = 0m,
            Adjustment = 0m
        });

        var afterReturn = await bookings.GetByIdAsync(booking.Id, farmer.Id, UserRole.Farmer);
        Assert.Equal("Completed", afterReturn.Status);
        Assert.Equal(5, afterReturn.History.Count);
        Assert.Equal("Returned", afterReturn.History[3].ToStatus);
        Assert.Equal("Completed", afterReturn.History[4].ToStatus);
        Assert.Single(afterReturn.History, h => h.ToStatus == "Completed");
    }

    // Tests 5, 6, 7, 8 (Sequence B with SecurityDeposit > 0: Pay in InUse -> Return -> SettleDeposit -> Completed)
    [Fact]
    public async Task SequenceB_WithSecurityDeposit_PayInInUse_ThenReturn_ThenSettleDeposit_AutoCompletes()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, _, eqWithDeposit) = await db.SeedCoreDataAsync();

        var completion = new BookingCompletionService(db.UnitOfWork);
        var bookings = new BookingService(db.UnitOfWork, completion);
        var inspections = new InspectionService(db.UnitOfWork, completion);
        var payments = new PaymentService(db.UnitOfWork, completion);

        var booking = await CreateInUseBookingAsync(bookings, inspections, farmer.Id, owner.Id, eqWithDeposit.Id);

        await payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto
        {
            BookingId = booking.Id,
            Method = "MockUPI"
        });
        Assert.Equal("InUse", (await bookings.GetByIdAsync(booking.Id, farmer.Id, UserRole.Farmer)).Status);

        // SettleDeposit cannot run while InUse
        await Assert.ThrowsAsync<ConflictException>(() =>
            payments.SettleDepositAsync(owner.Id, UserRole.Owner, new DepositSettlementRequestDto { BookingId = booking.Id }));

        await inspections.RecordReturnInspectionAsync(booking.Id, owner.Id, new CreateReturnInspectionRequestDto
        {
            MeterReading = 150m,
            Condition = "Good",
            LateFee = 200m
        });
        // Booking is Returned while refundable deposit remains held
        Assert.Equal("Returned", (await bookings.GetByIdAsync(booking.Id, owner.Id, UserRole.Owner)).Status);

        await payments.SettleDepositAsync(owner.Id, UserRole.Owner, new DepositSettlementRequestDto
        {
            BookingId = booking.Id,
            DeductionAmount = 200m,
            Reason = "Late fee settled from deposit"
        });

        var finalDto = await bookings.GetByIdAsync(booking.Id, owner.Id, UserRole.Owner);
        Assert.Equal("Completed", finalDto.Status);
        Assert.Single(finalDto.History, h => h.ToStatus == "Completed");
    }

    // Zero-balance settlement consistency without fabricated payment rows
    [Fact]
    public async Task ZeroBalance_ReturnAdjustmentWaivingFullTotal_AutoCompletesWithoutFabricatedPayment()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, category, _) = await db.SeedCoreDataAsync();
        var zeroDepEq = await CreateApprovedEquipmentAsync(db.Context, category.Id, owner.Id, 1500m, 0m, 0m, "Zero Balance Seeder");

        var completion = new BookingCompletionService(db.UnitOfWork);
        var bookings = new BookingService(db.UnitOfWork, completion);
        var inspections = new InspectionService(db.UnitOfWork, completion);
        var payments = new PaymentService(db.UnitOfWork, completion);

        var booking = await CreateInUseBookingAsync(bookings, inspections, farmer.Id, owner.Id, zeroDepEq.Id, rentalDays: 2);
        Assert.Equal(3000m, booking.Total);

        await inspections.RecordReturnInspectionAsync(booking.Id, owner.Id, new CreateReturnInspectionRequestDto
        {
            MeterReading = 110m,
            Condition = "Good",
            Adjustment = -3000m,
            AdjustmentReason = "Full promotional fee waiver"
        });

        var afterReturn = await bookings.GetByIdAsync(booking.Id, owner.Id, UserRole.Owner);
        Assert.Equal(0m, afterReturn.Total);
        Assert.Equal("Completed", afterReturn.Status);
        Assert.Empty(await payments.GetBookingPaymentsAsync(booking.Id, owner.Id, UserRole.Owner));

        // Attempting to mock-pay a zero-balance booking is rejected instead of creating a Rs.0 record
        await Assert.ThrowsAsync<ValidationException>(() =>
            payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto { BookingId = booking.Id, Method = "MockUPI" }));
    }

    // Zero-balance after farmer already paid deposit must still refund/settle deposit
    [Fact]
    public async Task ZeroBalance_WhenFarmerAlreadyPaidDeposit_StillRequiresDepositRefundBeforeCompletion()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, _, eqWithDeposit) = await db.SeedCoreDataAsync();

        var completion = new BookingCompletionService(db.UnitOfWork);
        var bookings = new BookingService(db.UnitOfWork, completion);
        var inspections = new InspectionService(db.UnitOfWork, completion);
        var payments = new PaymentService(db.UnitOfWork, completion);

        var booking = await CreateInUseBookingAsync(bookings, inspections, farmer.Id, owner.Id, eqWithDeposit.Id, rentalDays: 1);
        await payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto { BookingId = booking.Id, Method = "MockUPI" });

        // Waiver pushes TotalAmount to 0, but Rs.8000 deposit was still paid and held
        await inspections.RecordReturnInspectionAsync(booking.Id, owner.Id, new CreateReturnInspectionRequestDto
        {
            MeterReading = 110m,
            Condition = "Good",
            Adjustment = -15000m,
            AdjustmentReason = "Full waiver"
        });

        Assert.Equal("Returned", (await bookings.GetByIdAsync(booking.Id, owner.Id, UserRole.Owner)).Status);

        await payments.SettleDepositAsync(owner.Id, UserRole.Owner, new DepositSettlementRequestDto
        {
            BookingId = booking.Id,
            DeductionAmount = 0m,
            Reason = "Refund full deposit"
        });
        Assert.Equal("Completed", (await bookings.GetByIdAsync(booking.Id, owner.Id, UserRole.Owner)).Status);
    }

    // Tests 9, 10, 11, 12, 21 (Missing inspection, missing/pending/failed/deposit-only payment, manual complete rejection, retry)
    [Fact]
    public async Task NegativeCases_MissingInspection_PendingOrFailedOrDepositOnlyPayment_DoNotCompleteBooking()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, category, _) = await db.SeedCoreDataAsync();
        var eqNoDep = await CreateApprovedEquipmentAsync(db.Context, category.Id, owner.Id, 2000m, 0m, 0m, "Negative Check Plough");

        var completion = new BookingCompletionService(db.UnitOfWork);
        var bookings = new BookingService(db.UnitOfWork, completion);
        var inspections = new InspectionService(db.UnitOfWork, completion);
        var payments = new PaymentService(db.UnitOfWork, completion);

        // #9: Return inspection missing (booking paid while InUse -> manual CompleteAsync rejected)
        var bMissingInspection = await CreateInUseBookingAsync(bookings, inspections, farmer.Id, owner.Id, eqNoDep.Id, startOffsetDays: 2, rentalDays: 1);
        await payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto { BookingId = bMissingInspection.Id, Method = "MockUPI" });
        await Assert.ThrowsAsync<ConflictException>(() => bookings.CompleteAsync(bMissingInspection.Id, owner.Id, UserRole.Owner));
        Assert.Equal("InUse", (await bookings.GetByIdAsync(bMissingInspection.Id, owner.Id, UserRole.Owner)).Status);

        // Edge: Even if a booking row in DB has Status == Returned without a Return HandoverLog, CompleteAsync rejects
        var rawMissingLog = await db.Context.Bookings.FirstAsync(b => b.Id == bMissingInspection.Id);
        rawMissingLog.Status = BookingStatus.Returned;
        await db.Context.SaveChangesAsync();
        var exMissingLog = await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CompleteAsync(bMissingInspection.Id, owner.Id, UserRole.Owner));
        Assert.Contains("return inspection", exMissingLog.Message, StringComparison.OrdinalIgnoreCase);

        // #10 & #11 & #21: Returned with no settlement & Failed payment -> stays Returned, retry Paid succeeds
        var bFailedPay = await CreateInUseBookingAsync(bookings, inspections, farmer.Id, owner.Id, eqNoDep.Id, startOffsetDays: 6, rentalDays: 1);
        await inspections.RecordReturnInspectionAsync(bFailedPay.Id, owner.Id, new CreateReturnInspectionRequestDto { MeterReading = 120m, Condition = "Good" });

        // Failed payment
        var failedPay = await payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto
        {
            BookingId = bFailedPay.Id,
            Method = "MockCard",
            SimulateFailure = true
        });
        Assert.Equal("Failed", failedPay.Status);
        Assert.Equal("Returned", (await bookings.GetByIdAsync(bFailedPay.Id, farmer.Id, UserRole.Farmer)).Status);
        await Assert.ThrowsAsync<ConflictException>(() => bookings.CompleteAsync(bFailedPay.Id, owner.Id, UserRole.Owner));

        // #10 (deposit record alone cannot satisfy final rental settlement)
        var entityForDepOnly = await db.Context.Bookings.FirstAsync(b => b.Id == bFailedPay.Id);
        var depositOnlyCheck = completion.IsFinalSettlementSatisfied(entityForDepOnly, new[]
        {
            new PaymentRecord
            {
                BookingId = bFailedPay.Id,
                PayerUserId = owner.Id,
                Amount = 1000m,
                PaymentType = PaymentType.DepositRefund,
                Status = PaymentStatus.Refunded,
                TransactionReference = "MOCK-DEP-ONLY"
            }
        });
        Assert.False(depositOnlyCheck);

        // Clean retry payment after Failed succeeds and triggers automatic completion
        var paidRetry = await payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto
        {
            BookingId = bFailedPay.Id,
            Method = "MockUPI",
            SimulateFailure = false
        });
        Assert.Equal("Paid", paidRetry.Status);
        Assert.Equal("Completed", (await bookings.GetByIdAsync(bFailedPay.Id, farmer.Id, UserRole.Farmer)).Status);

        // #12: Pending payment on a Returned booking must NOT satisfy FR-15
        var bPendingPay = await CreateInUseBookingAsync(bookings, inspections, farmer.Id, owner.Id, eqNoDep.Id, startOffsetDays: 9, rentalDays: 1);
        await inspections.RecordReturnInspectionAsync(bPendingPay.Id, owner.Id, new CreateReturnInspectionRequestDto { MeterReading = 130m, Condition = "Good" });
        db.Context.PaymentRecords.Add(new PaymentRecord
        {
            BookingId = bPendingPay.Id,
            PayerUserId = farmer.Id,
            Amount = 2000m,
            DepositPortion = 0m,
            PaymentMethod = "MockUPI",
            PaymentType = PaymentType.BookingPayment,
            Status = PaymentStatus.Pending,
            TransactionReference = "MOCK-PENDING-TEST",
            IsPrimaryBookingPayment = null,
            PaidAt = DateTime.UtcNow
        });
        await db.Context.SaveChangesAsync();
        Assert.False(completion.IsFinalSettlementSatisfied(
            await db.Context.Bookings.FirstAsync(b => b.Id == bPendingPay.Id),
            await db.UnitOfWork.Payments.GetByBookingIdAsync(bPendingPay.Id)));
        await Assert.ThrowsAsync<ConflictException>(() => bookings.CompleteAsync(bPendingPay.Id, owner.Id, UserRole.Owner));
        Assert.Equal("Returned", (await bookings.GetByIdAsync(bPendingPay.Id, owner.Id, UserRole.Owner)).Status);
    }

    // Tests 13, 14, 15, 16, 17, 22 (Duplicates, invalid transitions, Cancelled, Rejected, idempotent re-evaluation)
    [Fact]
    public async Task Duplicates_InvalidTransitions_CancelledRejectedBookings_AndIdempotentEvaluation()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, _, equipment) = await db.SeedCoreDataAsync();

        var completion = new BookingCompletionService(db.UnitOfWork);
        var bookings = new BookingService(db.UnitOfWork, completion);
        var inspections = new InspectionService(db.UnitOfWork, completion);
        var payments = new PaymentService(db.UnitOfWork, completion);

        // #16: Cancelled booking cannot be paid or completed
        var sCan = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(12));
        var bCancelled = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto { EquipmentId = equipment.Id, StartDate = sCan, EndDate = sCan.AddDays(1) });
        await bookings.CancelAsync(bCancelled.Id, farmer.Id, UserRole.Farmer, "Plans changed");
        await Assert.ThrowsAsync<ConflictException>(() => bookings.CompleteAsync(bCancelled.Id, owner.Id, UserRole.Owner));
        await Assert.ThrowsAsync<ValidationException>(() => payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto { BookingId = bCancelled.Id, Method = "MockUPI" }));

        // #17: Rejected booking cannot be paid or completed
        var sRej = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(15));
        var bRejected = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto { EquipmentId = equipment.Id, StartDate = sRej, EndDate = sRej.AddDays(1) });
        await bookings.RejectAsync(bRejected.Id, owner.Id, "Unavailable");
        await Assert.ThrowsAsync<ConflictException>(() => bookings.CompleteAsync(bRejected.Id, owner.Id, UserRole.Owner));
        await Assert.ThrowsAsync<ValidationException>(() => payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto { BookingId = bRejected.Id, Method = "MockUPI" }));

        // #15: Pending / Approved cannot take return inspection or CompleteAsync
        var sActive = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(20));
        var bActive = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto { EquipmentId = equipment.Id, StartDate = sActive, EndDate = sActive.AddDays(1) });
        await Assert.ThrowsAsync<ConflictException>(() => bookings.CompleteAsync(bActive.Id, owner.Id, UserRole.Owner));
        await bookings.ApproveAsync(bActive.Id, owner.Id);
        await Assert.ThrowsAsync<ConflictException>(() => inspections.RecordReturnInspectionAsync(bActive.Id, owner.Id, new CreateReturnInspectionRequestDto { MeterReading = 100m, Condition = "Good" }));
        await Assert.ThrowsAsync<ConflictException>(() => bookings.CompleteAsync(bActive.Id, owner.Id, UserRole.Owner));

        // Handover & return -> test duplicate return (#14) and duplicate settlements (#13)
        await inspections.RecordHandoverAsync(bActive.Id, owner.Id, new CreateHandoverRequestDto { MeterReading = 50m, Condition = "Good" });
        await inspections.RecordReturnInspectionAsync(bActive.Id, owner.Id, new CreateReturnInspectionRequestDto { MeterReading = 80m, Condition = "Good" });
        await Assert.ThrowsAsync<ConflictException>(() => inspections.RecordReturnInspectionAsync(bActive.Id, owner.Id, new CreateReturnInspectionRequestDto { MeterReading = 85m, Condition = "Good" }));

        await payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto { BookingId = bActive.Id, Method = "MockUPI" });
        await Assert.ThrowsAsync<ConflictException>(() => payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto { BookingId = bActive.Id, Method = "MockUPI" }));

        await payments.SettleDepositAsync(owner.Id, UserRole.Owner, new DepositSettlementRequestDto { BookingId = bActive.Id });
        await Assert.ThrowsAsync<ConflictException>(() => payments.SettleDepositAsync(owner.Id, UserRole.Owner, new DepositSettlementRequestDto { BookingId = bActive.Id }));

        // #22: Repeated evaluation and repeated manual complete remain idempotent with 1 Completed history entry
        Assert.False(await completion.TryAutoCompleteInTransactionAsync(bActive.Id, owner.Id, "Duplicate evaluation"));
        var c1 = await bookings.CompleteAsync(bActive.Id, owner.Id, UserRole.Owner);
        var c2 = await bookings.CompleteAsync(bActive.Id, owner.Id, UserRole.Owner);
        Assert.Equal("Completed", c1.Status);
        Assert.Equal("Completed", c2.Status);
        Assert.Single(c2.History, h => h.ToStatus == "Completed");
    }

    // Tests 18, 19, 20 (Authorization & IDOR)
    [Fact]
    public async Task AuthorizationAndIdor_UnauthorizedReturnInspectionSettlementAndCompletion_AreRejected()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, _, equipment) = await db.SeedCoreDataAsync();

        var stranger = new User
        {
            FullName = "Unrelated User",
            Email = "stranger@test.local",
            PasswordHash = new BCryptPasswordHasher().HashPassword("Pass@123"),
            Role = UserRole.Owner,
            District = "Guntur"
        };
        await db.Context.Users.AddAsync(stranger);
        await db.Context.SaveChangesAsync();

        var completion = new BookingCompletionService(db.UnitOfWork);
        var bookings = new BookingService(db.UnitOfWork, completion);
        var inspections = new InspectionService(db.UnitOfWork, completion);
        var payments = new PaymentService(db.UnitOfWork, completion);

        var booking = await CreateInUseBookingAsync(bookings, inspections, farmer.Id, owner.Id, equipment.Id, startOffsetDays: 3);

        // #19: Farmer or unrelated Owner cannot record return inspection
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            inspections.RecordReturnInspectionAsync(booking.Id, farmer.Id, new CreateReturnInspectionRequestDto { MeterReading = 110m, Condition = "Good" }));
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            inspections.RecordReturnInspectionAsync(booking.Id, stranger.Id, new CreateReturnInspectionRequestDto { MeterReading = 110m, Condition = "Good" }));

        // #18: Owner or unrelated user cannot pay as farmer
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            payments.InitiateMockPaymentAsync(owner.Id, new InitiatePaymentRequestDto { BookingId = booking.Id, Method = "MockUPI" }));
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            payments.InitiateMockPaymentAsync(stranger.Id, new InitiatePaymentRequestDto { BookingId = booking.Id, Method = "MockUPI" }));

        // Record valid return + farmer payment
        await inspections.RecordReturnInspectionAsync(booking.Id, owner.Id, new CreateReturnInspectionRequestDto { MeterReading = 120m, Condition = "Good" });
        await payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto { BookingId = booking.Id, Method = "MockUPI" });

        // #18 & #20: Farmer and unrelated user cannot settle deposit or complete or view booking details
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            payments.SettleDepositAsync(farmer.Id, UserRole.Farmer, new DepositSettlementRequestDto { BookingId = booking.Id }));
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            payments.SettleDepositAsync(stranger.Id, UserRole.Owner, new DepositSettlementRequestDto { BookingId = booking.Id }));
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            bookings.CompleteAsync(booking.Id, farmer.Id, UserRole.Farmer));
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            bookings.CompleteAsync(booking.Id, stranger.Id, UserRole.Owner));
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            bookings.GetByIdAsync(booking.Id, stranger.Id, UserRole.Owner));
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            payments.GetBookingPaymentsAsync(booking.Id, stranger.Id, UserRole.Owner));
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            inspections.GetInspectionHistoryAsync(booking.Id, stranger.Id, UserRole.Owner));
    }

    // Tests 23, 24, 25 (Concurrent completion evaluation & rapid-succession return + payment)
    [Fact]
    public async Task ConcurrentCompletionEvaluation_ProducesSingleCompletedHistory_UnderParallelExecution()
    {
        var dbPath = Path.Combine(Path.GetTempPath(), $"agrishare-fr15-conc-{Guid.NewGuid():N}.db");
        var connStr = $"Data Source={dbPath};Pooling=False";

        int bookingId;
        int ownerId;

        try
        {
            await using (var setupConn = new SqliteConnection(connStr))
            {
                await setupConn.OpenAsync();
                var opts = new DbContextOptionsBuilder<ApplicationDbContext>().UseSqlite(setupConn).Options;
                await using var ctx = new ApplicationDbContext(opts);
                await ctx.Database.EnsureCreatedAsync();

                var hasher = new BCryptPasswordHasher();
                var farmer = new User { FullName = "Conc Farmer", Email = "cf@fr15.local", PasswordHash = hasher.HashPassword("Pass@123"), Role = UserRole.Farmer, District = "Guntur" };
                var owner = new User { FullName = "Conc Owner", Email = "co@fr15.local", PasswordHash = hasher.HashPassword("Pass@123"), Role = UserRole.Owner, District = "Guntur" };
                var cat = new EquipmentCategory { Name = "Tractors", IsActive = true };
                await ctx.Users.AddRangeAsync(farmer, owner);
                await ctx.EquipmentCategories.AddAsync(cat);
                await ctx.SaveChangesAsync();

                var eq = await CreateApprovedEquipmentAsync(ctx, cat.Id, owner.Id, 2000m, 0m, 0m, "Concurrent Completion Tractor");
                var uow = CreateUnitOfWork(ctx);
                var bookings = new BookingService(uow);
                var inspections = new InspectionService(uow);
                var start = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(5));

                var created = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto { EquipmentId = eq.Id, StartDate = start, EndDate = start });
                await bookings.ApproveAsync(created.Id, owner.Id);
                await inspections.RecordHandoverAsync(created.Id, owner.Id, new CreateHandoverRequestDto { MeterReading = 10m, Condition = "Good" });

                // Seed a Returned + Paid booking to directly race two parallel CompleteAsync completion evaluations
                var bEntity = await ctx.Bookings.FirstAsync(b => b.Id == created.Id);
                bEntity.Status = BookingStatus.Returned;
                await ctx.HandoverLogs.AddAsync(new HandoverLog
                {
                    BookingId = bEntity.Id,
                    InspectorUserId = owner.Id,
                    InspectionType = InspectionType.Return,
                    MeterReading = 20m,
                    Condition = EquipmentCondition.Good,
                    InspectedAt = DateTime.UtcNow
                });
                await ctx.BookingStatusHistories.AddAsync(new BookingStatusHistory
                {
                    BookingId = bEntity.Id,
                    FromStatus = BookingStatus.InUse,
                    ToStatus = BookingStatus.Returned,
                    ChangedByUserId = owner.Id,
                    Notes = "Returned in test seed.",
                    ChangedAt = DateTime.UtcNow
                });
                await ctx.PaymentRecords.AddAsync(new PaymentRecord
                {
                    BookingId = bEntity.Id,
                    PayerUserId = farmer.Id,
                    Amount = bEntity.TotalAmount,
                    DepositPortion = 0m,
                    PaymentMethod = "MockUPI",
                    PaymentType = PaymentType.BookingPayment,
                    Status = PaymentStatus.Paid,
                    TransactionReference = "MOCK-CONC-SEED-001",
                    IsPrimaryBookingPayment = true,
                    PaidAt = DateTime.UtcNow
                });
                await ctx.SaveChangesAsync();

                bookingId = bEntity.Id;
                ownerId = owner.Id;
            }

            var gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

            async Task<(BookingDto? Dto, Exception? Error)> TryCompleteAsync()
            {
                await using var conn = new SqliteConnection(connStr);
                await conn.OpenAsync();
                var opts = new DbContextOptionsBuilder<ApplicationDbContext>().UseSqlite(conn).Options;
                await using var ctx = new ApplicationDbContext(opts);
                var service = new BookingService(CreateUnitOfWork(ctx));

                await gate.Task;
                try
                {
                    return (await service.CompleteAsync(bookingId, ownerId, UserRole.Owner), null);
                }
                catch (Exception ex)
                {
                    return (null, ex);
                }
            }

            var t1 = TryCompleteAsync();
            var t2 = TryCompleteAsync();
            gate.SetResult();
            var results = await Task.WhenAll(t1, t2);

            Assert.Contains(results, r => r.Dto is { Status: "Completed" });
            Assert.All(results, r => Assert.True(r.Dto is { Status: "Completed" } || r.Error is SqliteException));

            await using var verifyConn = new SqliteConnection(connStr);
            await verifyConn.OpenAsync();
            var verifyOpts = new DbContextOptionsBuilder<ApplicationDbContext>().UseSqlite(verifyConn).Options;
            await using var verifyCtx = new ApplicationDbContext(verifyOpts);

            var finalBooking = await verifyCtx.Bookings.FirstAsync(b => b.Id == bookingId);
            Assert.Equal(BookingStatus.Completed, finalBooking.Status);
            var completedHistories = await verifyCtx.BookingStatusHistories
                .Where(h => h.BookingId == bookingId && h.ToStatus == BookingStatus.Completed)
                .ToListAsync();
            Assert.Single(completedHistories);
        }
        finally
        {
            if (File.Exists(dbPath))
            {
                File.Delete(dbPath);
            }
        }
    }

    // Test 26: Transaction rollback keeps payment records and booking status consistent after failure
    [Fact]
    public async Task TransactionRollback_WhenAutoCompletionFailsMidTransaction_RollsBackPaymentAndBookingStatusCleanly()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, category, _) = await db.SeedCoreDataAsync();
        var eqNoDep = await CreateApprovedEquipmentAsync(db.Context, category.Id, owner.Id, 2000m, 0m, 0m, "Rollback Check Seeder");

        var baseBookings = new BookingService(db.UnitOfWork);
        var baseInspections = new InspectionService(db.UnitOfWork);
        var booking = await CreateInUseBookingAsync(baseBookings, baseInspections, farmer.Id, owner.Id, eqNoDep.Id, startOffsetDays: 4, rentalDays: 1);
        await baseInspections.RecordReturnInspectionAsync(booking.Id, owner.Id, new CreateReturnInspectionRequestDto { MeterReading = 120m, Condition = "Good" });

        // Fail on the 2nd SaveChangesAsync inside the payment transaction (i.e. inside TryAutoCompleteInTransactionAsync)
        var failingUow = new FailingNthSaveUnitOfWork(db.UnitOfWork, failOnSaveCallNumber: 2);
        var failingCompletion = new BookingCompletionService(failingUow);
        var failingPayments = new PaymentService(failingUow, failingCompletion);

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            failingPayments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto
            {
                BookingId = booking.Id,
                Method = "MockUPI"
            }));

        db.Context.ChangeTracker.Clear();
        var persistedBooking = await db.Context.Bookings
            .Include(b => b.PaymentRecords)
            .Include(b => b.StatusHistories)
            .FirstAsync(b => b.Id == booking.Id);

        Assert.Equal(BookingStatus.Returned, persistedBooking.Status);
        Assert.Empty(persistedBooking.PaymentRecords);
        Assert.DoesNotContain(persistedBooking.StatusHistories, h => h.ToStatus == BookingStatus.Completed);
    }

    private static IUnitOfWork CreateUnitOfWork(ApplicationDbContext ctx) =>
        new UnitOfWork(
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

    private sealed class FailingNthSaveUnitOfWork : IUnitOfWork
    {
        private readonly IUnitOfWork _inner;
        private readonly int _failOnSaveCallNumber;
        private int _saveCount;

        public FailingNthSaveUnitOfWork(IUnitOfWork inner, int failOnSaveCallNumber)
        {
            _inner = inner;
            _failOnSaveCallNumber = failOnSaveCallNumber;
        }

        public IUserRepository Users => _inner.Users;
        public IEquipmentCategoryRepository Categories => _inner.Categories;
        public IEquipmentRepository Equipment => _inner.Equipment;
        public IAvailabilityBlockRepository AvailabilityBlocks => _inner.AvailabilityBlocks;
        public IBookingRepository Bookings => _inner.Bookings;
        public IHandoverLogRepository HandoverLogs => _inner.HandoverLogs;
        public IPaymentRecordRepository Payments => _inner.Payments;
        public IReviewRepository Reviews => _inner.Reviews;
        public IDisputeRepository Disputes => _inner.Disputes;

        public Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
        {
            _saveCount++;
            if (_saveCount == _failOnSaveCallNumber)
            {
                throw new InvalidOperationException("Simulated mid-transaction failure during auto-completion.");
            }
            return _inner.SaveChangesAsync(cancellationToken);
        }

        public Task<ITransactionScope> BeginTransactionAsync(IsolationLevel isolationLevel = IsolationLevel.Serializable, CancellationToken cancellationToken = default)
            => _inner.BeginTransactionAsync(isolationLevel, cancellationToken);

        public async Task<TResult> ExecuteSerializableAsync<TResult>(
            Func<CancellationToken, Task<TResult>> operation,
            CancellationToken cancellationToken = default)
        {
            await using var tx = await BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
            var result = await operation(cancellationToken);
            await tx.CommitAsync(cancellationToken);
            return result;
        }
    }
}
