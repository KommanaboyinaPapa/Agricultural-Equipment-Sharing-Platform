namespace AgriculturalEquipment.Business.DTOs;

public class DashboardFilterDto
{
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public string? District { get; set; }
}

public record FarmerDashboardDto(
    int TotalBookings,
    int PendingBookings,
    int ActiveBookings,
    int CompletedBookings,
    decimal TotalSpent,
    decimal RefundableDepositsHeld,
    IReadOnlyList<BookingDto> RecentBookings,
    IReadOnlyList<PaymentRecordDto> PaymentHistory,
    IReadOnlyList<ReviewDto> Reviews,
    IReadOnlyList<DisputeDto> Disputes);

public record OwnerEquipmentUtilizationDto(
    int EquipmentId,
    string EquipmentName,
    string District,
    int BookedDays,
    decimal Earnings,
    int TotalBookings);

public record OwnerDashboardDto(
    int EquipmentCount,
    int ActiveListingsCount,
    int PendingRequests,
    int ApprovedBookings,
    int ActiveRentals,
    int CompletedRentals,
    decimal TotalEarnings,
    decimal PendingSettlements,
    IReadOnlyList<OwnerEquipmentUtilizationDto> EquipmentUtilization,
    IReadOnlyList<AvailabilityBlockDto> MaintenanceSchedules);

public record DistrictUtilizationDto(
    string District,
    int EquipmentCount,
    int BookingCount,
    decimal UtilizationPercentage,
    decimal Revenue);

public record AdminDashboardDto(
    int TotalUsers,
    int TotalFarmers,
    int TotalOwners,
    int TotalEquipment,
    int PendingEquipmentVerifications,
    int TotalBookings,
    int PendingBookings,
    int ActiveBookings,
    int CompletedBookings,
    decimal GrossPaymentVolume,
    decimal RentalRevenue,
    int OpenDisputes,
    int ResolvedDisputes,
    IReadOnlyList<DistrictUtilizationDto> DistrictUtilization,
    int ApprovedEquipment = 0,
    int ActiveListings = 0,
    int RejectedEquipment = 0,
    int ArchivedEquipment = 0,
    int RejectedBookings = 0,
    int CancelledBookings = 0,
    int UtilizationWindowDays = 30);
