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
        // Before payment settlement, booking stays Returned and manual completion is rejected
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CompleteAsync(booking.Id, owner.Id, UserRole.Owner));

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
        Assert.Equal(1, adminDash.ApprovedEquipment);
        Assert.Equal(1, adminDash.ActiveListings);
        Assert.Equal(0, adminDash.RejectedEquipment);
        Assert.Equal(0, adminDash.ArchivedEquipment);
        Assert.Equal(0, adminDash.RejectedBookings);
        Assert.Equal(0, adminDash.CancelledBookings);
        Assert.Equal(30, adminDash.UtilizationWindowDays);
        Assert.Equal(12900m, adminDash.GrossPaymentVolume);
        Assert.Equal(1, adminDash.ResolvedDisputes);

        // Verify enriched DTO mappings on PaymentRecordDto and DisputeDto
        var allPayments = await payments.GetAllPaymentsForAdminAsync();
        var paidEntry = Assert.Single(allPayments, p => p.PaymentType == "BookingPayment" && p.Status == "Paid");
        Assert.Equal(farmer.FullName, paidEntry.PayerName);
        Assert.Equal(4400m, paidEntry.BookingBaseRent);
        Assert.Equal(0m, paidEntry.BookingOperatorFee);
        Assert.Equal(8000m, paidEntry.BookingDeposit);

        var allDisputes = await disputes.GetAllDisputesAsync();
        var disputeEntry = Assert.Single(allDisputes);
        Assert.Equal(farmer.FullName, disputeEntry.FarmerName);
        Assert.Equal(owner.FullName, disputeEntry.OwnerName);
    }

    [Fact]
    public async Task CategoryCounts_And_DeactivationGuard_And_ArchivedDashboardBreakdown_WorkAccurately()
    {
        using var db = new SqliteUnitContext();
        var (_, owner, _, category, equipment) = await db.SeedCoreDataAsync();

        var categories = new CategoryService(db.UnitOfWork);
        var equipmentService = new EquipmentService(db.UnitOfWork);
        var dashboards = new DashboardService(db.UnitOfWork);

        // Create one pending, one rejected, and one archived listing in the same category
        var pendingEq = await equipmentService.CreateAsync(owner.Id, new CreateEquipmentRequestDto
        {
            Name = "Pending Sprayer",
            CategoryId = category.Id,
            District = "Guntur",
            BaseRent = 800m,
            OperatorFee = 0m,
            Deposit = 1500m,
            Description = "Pending sprayer listing"
        });
        var rejectedEq = await equipmentService.CreateAsync(owner.Id, new CreateEquipmentRequestDto
        {
            Name = "Rejected Sprayer",
            CategoryId = category.Id,
            District = "Guntur",
            BaseRent = 900m,
            OperatorFee = 0m,
            Deposit = 1500m,
            Description = "Rejected sprayer listing"
        });
        await equipmentService.VerifyAsync(rejectedEq.Id, new VerifyEquipmentRequestDto { Status = "Rejected", Notes = "Incomplete" });

        var archivedEq = await equipmentService.CreateAsync(owner.Id, new CreateEquipmentRequestDto
        {
            Name = "Archived Sprayer",
            CategoryId = category.Id,
            District = "Krishna",
            BaseRent = 700m,
            OperatorFee = 0m,
            Deposit = 1000m,
            Description = "Archived sprayer listing"
        });
        await equipmentService.ArchiveAsync(archivedEq.Id, owner.Id, UserRole.Owner);

        // Category status breakdown reflects all four verification states accurately
        var catList = await categories.GetAllAsync(activeOnly: false);
        var targetCat = Assert.Single(catList, c => c.Id == category.Id);
        Assert.Equal(1, targetCat.Count);
        Assert.Equal(1, targetCat.ApprovedCount);
        Assert.Equal(1, targetCat.PendingCount);
        Assert.Equal(1, targetCat.RejectedCount);
        Assert.Equal(1, targetCat.ArchivedCount);

        // Deactivating a category with non-archived dependents is blocked
        await Assert.ThrowsAsync<ConflictException>(() =>
            categories.UpdateAsync(category.Id, new UpdateCategoryRequestDto
            {
                Name = category.Name,
                Icon = category.Icon,
                Description = category.Description,
                IsActive = false
            }));

        // Creating a new empty category allows safe deactivation
        var emptyCat = await categories.CreateAsync(new CreateCategoryRequestDto { Name = "Drones", Icon = "bi-airplane" });
        var deactivated = await categories.UpdateAsync(emptyCat.Id, new UpdateCategoryRequestDto
        {
            Name = "Drones",
            Icon = "bi-airplane",
            IsActive = false
        });
        Assert.False(deactivated.IsActive);

        // Dashboard breakdown distinguishes active/approved, pending, rejected, archived, and custom date window
        var start = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(1));
        var end = start.AddDays(13); // 14-day window
        var adminDash = await dashboards.GetAdminDashboardAsync(new DashboardFilterDto { StartDate = start, EndDate = end });
        Assert.Equal(3, adminDash.TotalEquipment);
        Assert.Equal(1, adminDash.ApprovedEquipment);
        Assert.Equal(1, adminDash.ActiveListings);
        Assert.Equal(1, adminDash.PendingEquipmentVerifications);
        Assert.Equal(1, adminDash.RejectedEquipment);
        Assert.Equal(1, adminDash.ArchivedEquipment);
        Assert.Equal(14, adminDash.UtilizationWindowDays);
        Assert.All(adminDash.DistrictUtilization, d => Assert.InRange(d.UtilizationPercentage, 0m, 100m));
        Assert.True(pendingEq.Id > 0);
        Assert.True(equipment.Id > 0);
    }

    [Fact]
    public async Task Dispute_EvidenceUrls_RejectsProtocolRelativeAndUnsafeSchemes_WhileAllowingRelativeAndHttpHttps()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, _, _, equipment) = await db.SeedCoreDataAsync();

        var bookings = new BookingService(db.UnitOfWork);
        var disputes = new DisputeService(db.UnitOfWork);
        var start = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(12));
        var booking = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = start,
            EndDate = start,
            Operator = false
        });

        foreach (var unsafeUrl in new[] { "//evil.example.com/x.png", "/\\evil.example.com/x.png", "javascript:alert(1)", "ftp://example.com/a.png" })
        {
            await Assert.ThrowsAsync<ValidationException>(() =>
                disputes.RaiseDisputeAsync(farmer.Id, new CreateDisputeRequestDto
                {
                    BookingId = booking.Id,
                    Reason = "Checking URL validation",
                    EvidenceUrls = [unsafeUrl]
                }));
        }

        var created = await disputes.RaiseDisputeAsync(farmer.Id, new CreateDisputeRequestDto
        {
            BookingId = booking.Id,
            Reason = "Valid evidence URLs",
            EvidenceUrls = ["/uploads/evidence.png", "https://example.com/receipt.png", "http://example.com/photo.jpg"]
        });
        Assert.Equal(3, created.EvidenceUrls.Count);
        Assert.True(owner.Id > 0);
    }
}
