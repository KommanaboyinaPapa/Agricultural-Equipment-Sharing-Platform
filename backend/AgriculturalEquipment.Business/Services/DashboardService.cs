using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.Business.Mapping;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Domain.Interfaces;

namespace AgriculturalEquipment.Business.Services;

public class DashboardService : IDashboardService
{
    private readonly IUnitOfWork _unitOfWork;

    public DashboardService(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    public async Task<FarmerDashboardDto> GetFarmerDashboardAsync(int farmerId, DashboardFilterDto filter, CancellationToken cancellationToken = default)
    {
        ValidateDateRange(filter.StartDate, filter.EndDate);

        var bookings = await _unitOfWork.Bookings.GetByFarmerIdAsync(farmerId, cancellationToken);
        var filteredBookings = bookings.Where(b =>
            (!filter.StartDate.HasValue || b.EndDate >= filter.StartDate.Value) &&
            (!filter.EndDate.HasValue || b.StartDate <= filter.EndDate.Value) &&
            (string.IsNullOrWhiteSpace(filter.District) || string.Equals(b.Equipment.District, filter.District.Trim(), StringComparison.OrdinalIgnoreCase)))
            .ToList();

        var payments = await _unitOfWork.Payments.GetByUserIdAsync(farmerId, cancellationToken);
        var filteredBookingIds = filteredBookings.Select(b => b.Id).ToHashSet();
        var filteredPayments = payments.Where(p => filteredBookingIds.Contains(p.BookingId)).ToList();

        var totalSpent = filteredPayments
            .Where(p => p.PaymentType == PaymentType.BookingPayment && p.Status == PaymentStatus.Paid)
            .Sum(p => p.Amount)
            - filteredPayments
            .Where(p => p.PaymentType == PaymentType.DepositRefund || p.PaymentType == PaymentType.DepositSettlement)
            .Sum(p => p.Amount);

        var depositsHeld = filteredBookings
            .Where(b => b.Status == BookingStatus.Pending || b.Status == BookingStatus.Approved || b.Status == BookingStatus.InUse || b.Status == BookingStatus.Returned)
            .Where(b => b.PaymentRecords.Any(p => p.PaymentType == PaymentType.BookingPayment && p.Status == PaymentStatus.Paid))
            .Where(b => !b.PaymentRecords.Any(p => p.PaymentType == PaymentType.DepositRefund || p.PaymentType == PaymentType.DepositSettlement))
            .Sum(b => b.SecurityDepositAmount);

        var reviews = await _unitOfWork.Reviews.GetByFarmerIdAsync(farmerId, cancellationToken);
        var disputes = await _unitOfWork.Disputes.GetByUserIdAsync(farmerId, cancellationToken);

        return new FarmerDashboardDto(
            filteredBookings.Count,
            filteredBookings.Count(b => b.Status == BookingStatus.Pending),
            filteredBookings.Count(b => b.Status == BookingStatus.Approved || b.Status == BookingStatus.InUse || b.Status == BookingStatus.Returned),
            filteredBookings.Count(b => b.Status == BookingStatus.Completed),
            totalSpent,
            depositsHeld,
            filteredBookings.Take(10).Select(DtoMapper.ToBookingDto).ToList(),
            filteredPayments.Select(DtoMapper.ToPaymentDto).ToList(),
            reviews.Select(DtoMapper.ToReviewDto).ToList(),
            disputes.Select(DtoMapper.ToDisputeDto).ToList());
    }

    public async Task<OwnerDashboardDto> GetOwnerDashboardAsync(int ownerId, DashboardFilterDto filter, CancellationToken cancellationToken = default)
    {
        ValidateDateRange(filter.StartDate, filter.EndDate);

        var equipment = (await _unitOfWork.Equipment.GetByOwnerAsync(ownerId, cancellationToken))
            .Where(e => e.VerificationStatus != EquipmentVerificationStatus.Archived)
            .Where(e => string.IsNullOrWhiteSpace(filter.District) || string.Equals(e.District, filter.District.Trim(), StringComparison.OrdinalIgnoreCase))
            .ToList();

        var bookings = (await _unitOfWork.Bookings.GetByOwnerIdAsync(ownerId, filter.StartDate, filter.EndDate, cancellationToken))
            .Where(b => string.IsNullOrWhiteSpace(filter.District) || string.Equals(b.Equipment.District, filter.District.Trim(), StringComparison.OrdinalIgnoreCase))
            .ToList();

        var blocks = await _unitOfWork.AvailabilityBlocks.GetByOwnerIdAsync(ownerId, cancellationToken);
        var filteredEquipmentIds = equipment.Select(e => e.Id).ToHashSet();
        var filteredBlocks = blocks.Where(b =>
            filteredEquipmentIds.Contains(b.EquipmentId) &&
            (!filter.StartDate.HasValue || b.EndDate >= filter.StartDate.Value) &&
            (!filter.EndDate.HasValue || b.StartDate <= filter.EndDate.Value))
            .ToList();

        var earningStatuses = new[] { BookingStatus.InUse, BookingStatus.Returned, BookingStatus.Completed };
        var totalEarnings = bookings
            .Where(b => earningStatuses.Contains(b.Status))
            .Sum(b => b.BaseRentAmount + b.OperatorFeeAmount + b.AdditionalChargesAmount + b.AdjustmentAmount);

        var pendingSettlements = bookings
            .Where(b => b.Status == BookingStatus.Returned)
            .Count(b => !b.PaymentRecords.Any(p => p.PaymentType == PaymentType.DepositRefund || p.PaymentType == PaymentType.DepositSettlement));

        var utilization = equipment.Select(e =>
        {
            var eqBookings = bookings.Where(b => b.EquipmentId == e.Id).ToList();
            var earnedBookings = eqBookings.Where(b => earningStatuses.Contains(b.Status)).ToList();
            return new OwnerEquipmentUtilizationDto(
                e.Id,
                e.Name,
                e.District,
                earnedBookings.Sum(b => b.RentalDays),
                earnedBookings.Sum(b => b.BaseRentAmount + b.OperatorFeeAmount + b.AdditionalChargesAmount + b.AdjustmentAmount),
                eqBookings.Count);
        }).ToList();

        return new OwnerDashboardDto(
            equipment.Count,
            equipment.Count(e => e.VerificationStatus == EquipmentVerificationStatus.Approved && e.IsAvailable),
            bookings.Count(b => b.Status == BookingStatus.Pending),
            bookings.Count(b => b.Status == BookingStatus.Approved),
            bookings.Count(b => b.Status == BookingStatus.InUse),
            bookings.Count(b => b.Status == BookingStatus.Completed),
            totalEarnings,
            pendingSettlements,
            utilization,
            filteredBlocks.Select(DtoMapper.ToAvailabilityBlockDto).ToList());
    }

    public async Task<AdminDashboardDto> GetAdminDashboardAsync(DashboardFilterDto filter, CancellationToken cancellationToken = default)
    {
        ValidateDateRange(filter.StartDate, filter.EndDate);

        var allUsers = await _unitOfWork.Users.GetAllAsync(cancellationToken);
        var allDistrictEquipment = await _unitOfWork.Equipment.GetAllWithDetailsAsync(filter.District, cancellationToken);
        var equipment = allDistrictEquipment
            .Where(e => e.VerificationStatus != EquipmentVerificationStatus.Archived)
            .ToList();
        var archivedEquipmentCount = allDistrictEquipment.Count(e => e.VerificationStatus == EquipmentVerificationStatus.Archived);

        var bookings = await _unitOfWork.Bookings.GetAllWithDetailsAsync(filter.StartDate, filter.EndDate, filter.District, cancellationToken);
        var payments = await _unitOfWork.Payments.GetAllWithDetailsAsync(filter.StartDate, filter.EndDate, filter.District, cancellationToken);
        var disputes = await _unitOfWork.Disputes.GetAllWithDetailsAsync(fromDate: filter.StartDate, toDate: filter.EndDate, district: filter.District, cancellationToken: cancellationToken);

        var grossVolume = payments
            .Where(p => p.PaymentType == PaymentType.BookingPayment && p.Status == PaymentStatus.Paid)
            .Sum(p => p.Amount);

        var rentalRevenue = bookings
            .Where(b => b.Status == BookingStatus.InUse || b.Status == BookingStatus.Returned || b.Status == BookingStatus.Completed)
            .Sum(b => b.BaseRentAmount + b.OperatorFeeAmount + b.AdditionalChargesAmount + b.AdjustmentAmount);

        var windowDays = filter.StartDate.HasValue && filter.EndDate.HasValue
            ? Math.Max(1, filter.EndDate.Value.DayNumber - filter.StartDate.Value.DayNumber + 1)
            : 30;

        var districts = equipment
            .Select(e => e.District)
            .Concat(bookings.Select(b => b.Equipment.District))
            .Where(d => !string.IsNullOrWhiteSpace(d))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(d => d)
            .ToList();

        var districtStats = districts.Select(dist =>
        {
            var distEquip = equipment.Where(e => string.Equals(e.District, dist, StringComparison.OrdinalIgnoreCase)).ToList();
            var distBookings = bookings.Where(b => string.Equals(b.Equipment.District, dist, StringComparison.OrdinalIgnoreCase)).ToList();
            var bookedDays = distBookings
                .Where(b => b.Status == BookingStatus.Approved || b.Status == BookingStatus.InUse || b.Status == BookingStatus.Returned || b.Status == BookingStatus.Completed)
                .Sum(b => b.RentalDays);
            var utilizationPct = distEquip.Count == 0
                ? 0m
                : Math.Min(100m, Math.Round((decimal)bookedDays / (distEquip.Count * windowDays) * 100m, 1, MidpointRounding.AwayFromZero));
            var revenue = distBookings
                .Where(b => b.Status == BookingStatus.InUse || b.Status == BookingStatus.Returned || b.Status == BookingStatus.Completed)
                .Sum(b => b.BaseRentAmount + b.OperatorFeeAmount + b.AdditionalChargesAmount + b.AdjustmentAmount);

            return new DistrictUtilizationDto(dist, distEquip.Count, distBookings.Count, utilizationPct, revenue);
        }).ToList();

        return new AdminDashboardDto(
            allUsers.Count,
            allUsers.Count(u => u.Role == UserRole.Farmer),
            allUsers.Count(u => u.Role == UserRole.Owner),
            equipment.Count,
            equipment.Count(e => e.VerificationStatus == EquipmentVerificationStatus.Pending),
            bookings.Count,
            bookings.Count(b => b.Status == BookingStatus.Pending),
            bookings.Count(b => b.Status == BookingStatus.Approved || b.Status == BookingStatus.InUse || b.Status == BookingStatus.Returned),
            bookings.Count(b => b.Status == BookingStatus.Completed),
            grossVolume,
            rentalRevenue,
            disputes.Count(d => d.Status == DisputeStatus.Open || d.Status == DisputeStatus.UnderReview),
            disputes.Count(d => d.Status == DisputeStatus.Resolved || d.Status == DisputeStatus.Dismissed),
            districtStats,
            equipment.Count(e => e.VerificationStatus == EquipmentVerificationStatus.Approved),
            equipment.Count(e => e.VerificationStatus == EquipmentVerificationStatus.Approved && e.IsAvailable),
            equipment.Count(e => e.VerificationStatus == EquipmentVerificationStatus.Rejected),
            archivedEquipmentCount,
            bookings.Count(b => b.Status == BookingStatus.Rejected),
            bookings.Count(b => b.Status == BookingStatus.Cancelled),
            windowDays);
    }

    private static void ValidateDateRange(DateOnly? startDate, DateOnly? endDate)
    {
        if (startDate.HasValue && endDate.HasValue && endDate < startDate)
        {
            throw new ValidationException("Filter end date must be on or after start date.");
        }
    }
}
