using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Services;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Tests.Infrastructure;

namespace AgriculturalEquipment.Tests.Unit;

public class PaymentReviewDisputeDashboardTests
{
    [Fact]
    public async Task Payments_Reviews_Disputes_And_Dashboards_WorkEndToEnd()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, admin, _, equipment) = await db.SeedCoreDataAsync();

        var bookings = new BookingService(db.UnitOfWork);
        var inspections = new InspectionService(db.UnitOfWork);
        var payments = new PaymentService(db.UnitOfWork);
        var reviews = new ReviewService(db.UnitOfWork);
        var disputes = new DisputeService(db.UnitOfWork);
        var dashboards = new DashboardService(db.UnitOfWork);

        var start = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(30));
        var end = start.AddDays(1); // 2 days: Base=4400, Deposit=8000, Total=12400

        var booking = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = start,
            EndDate = end,
            Operator = false
        });

        // Review rejected before completion
        await Assert.ThrowsAsync<ConflictException>(() =>
            reviews.SubmitReviewAsync(farmer.Id, new CreateReviewRequestDto
            {
                BookingId = booking.Id,
                Rating = 5,
                Comment = "Not completed yet"
            }));

        await bookings.ApproveAsync(booking.Id, owner.Id);
        await inspections.RecordHandoverAsync(booking.Id, owner.Id, new CreateHandoverRequestDto { MeterReading = 10m, Condition = "Good" });
        await inspections.RecordReturnInspectionAsync(booking.Id, owner.Id, new CreateReturnInspectionRequestDto
        {
            MeterReading = 25m,
            Condition = "Good",
            LateFee = 500m
        });
        await bookings.CompleteAsync(booking.Id, owner.Id, UserRole.Owner);

        // Simulated failure can still be retried
        var failedPay = await payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto
        {
            BookingId = booking.Id,
            Method = "UPI",
            SimulateFailure = true
        });
        Assert.Equal("Failed", failedPay.Status);

        // Successful payment & duplicate prevention
        var paid = await payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto
        {
            BookingId = booking.Id,
            Method = "UPI"
        });
        Assert.Equal("Paid", paid.Status);
        Assert.Equal(12900m, paid.Amount);

        await Assert.ThrowsAsync<ConflictException>(() =>
            payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto
            {
                BookingId = booking.Id,
                Method = "UPI"
            }));

        // Deposit settlement deducts 500 late fee -> refunds 7500
        var settlement = await payments.SettleDepositAsync(owner.Id, UserRole.Owner, new DepositSettlementRequestDto
        {
            BookingId = booking.Id
        });
        Assert.Equal("DepositSettled", settlement.Status);
        Assert.Equal(7500m, settlement.Amount);
        Assert.Equal(500m, settlement.DepositPortion);

        // Duplicate settlement prevented
        await Assert.ThrowsAsync<ConflictException>(() =>
            payments.SettleDepositAsync(owner.Id, UserRole.Owner, new DepositSettlementRequestDto
            {
                BookingId = booking.Id
            }));

        // Eligible review submission updates equipment rating & prevents duplicate
        var review = await reviews.SubmitReviewAsync(farmer.Id, new CreateReviewRequestDto
        {
            BookingId = booking.Id,
            Rating = 4,
            Comment = "Very reliable machine"
        });
        Assert.Equal(4, review.Rating);

        await Assert.ThrowsAsync<ConflictException>(() =>
            reviews.SubmitReviewAsync(farmer.Id, new CreateReviewRequestDto
            {
                BookingId = booking.Id,
                Rating = 5,
                Comment = "Duplicate"
            }));

        var refreshedEquipment = await db.UnitOfWork.Equipment.GetByIdAsync(equipment.Id);
        Assert.Equal(4.0m, refreshedEquipment!.AverageRating);
        Assert.Equal(1, refreshedEquipment.ReviewCount);

        // Dispute lifecycle
        var dispute = await disputes.RaiseDisputeAsync(farmer.Id, new CreateDisputeRequestDto
        {
            BookingId = booking.Id,
            Reason = "Disputing late fee charge",
            EvidenceUrls = ["https://example.com/evidence/1.jpg"]
        });
        Assert.Equal("Open", dispute.Status);

        var resolved = await disputes.UpdateDisputeAsync(dispute.Id, admin.Id, new UpdateDisputeRequestDto
        {
            Status = "Resolved",
            ResolutionNotes = "Verified return timestamp with owner."
        });
        Assert.Equal("Resolved", resolved.Status);

        // Dashboards reflect actual DB records
        var farmerDash = await dashboards.GetFarmerDashboardAsync(farmer.Id, new DashboardFilterDto());
        Assert.Equal(1, farmerDash.TotalBookings);
        Assert.Equal(1, farmerDash.CompletedBookings);
        Assert.Equal(5400m, farmerDash.TotalSpent); // 12900 paid - 7500 deposit refunded

        var ownerDash = await dashboards.GetOwnerDashboardAsync(owner.Id, new DashboardFilterDto());
        Assert.Equal(1, ownerDash.EquipmentCount);
        Assert.Equal(1, ownerDash.CompletedRentals);
        Assert.Equal(4900m, ownerDash.TotalEarnings); // 4400 rent + 500 late fee

        var adminDash = await dashboards.GetAdminDashboardAsync(new DashboardFilterDto());
        Assert.Equal(3, adminDash.TotalUsers);
        Assert.Equal(1, adminDash.TotalEquipment);
        Assert.Equal(12900m, adminDash.GrossPaymentVolume);
        Assert.Equal(1, adminDash.ResolvedDisputes);
    }
}
