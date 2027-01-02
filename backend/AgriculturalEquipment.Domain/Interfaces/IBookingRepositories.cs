using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;

namespace AgriculturalEquipment.Domain.Interfaces;

public interface IBookingRepository : IRepository<Booking>
{
    Task<Booking?> GetWithDetailsByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Booking>> GetByFarmerIdAsync(int farmerId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Booking>> GetByOwnerIdAsync(int ownerId, DateOnly? fromDate = null, DateOnly? toDate = null, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Booking>> GetAllWithDetailsAsync(DateOnly? fromDate = null, DateOnly? toDate = null, string? district = null, CancellationToken cancellationToken = default);
    Task<(IReadOnlyList<Booking> Items, int TotalCount)> GetPagedForAdminAsync(BookingStatus? status, int page, int pageSize, CancellationToken cancellationToken = default);
    Task<bool> HasActiveBookingOverlapAsync(int equipmentId, DateOnly startDate, DateOnly endDate, int? excludeBookingId = null, CancellationToken cancellationToken = default);
    Task<bool> HasActiveBookingOverlapAsync(int equipmentId, DateTime startDateTime, DateTime endDateTime, int? excludeBookingId = null, CancellationToken cancellationToken = default);
    Task<bool> HasApprovedOrInUseOverlapAsync(int equipmentId, DateOnly startDate, DateOnly endDate, int? excludeBookingId = null, CancellationToken cancellationToken = default);
    Task<bool> HasApprovedOrInUseOverlapAsync(int equipmentId, DateTime startDateTime, DateTime endDateTime, int? excludeBookingId = null, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Booking>> GetOverlappingForAvailabilityAsync(int equipmentId, DateOnly startDate, DateOnly endDate, bool includePending = true, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Booking>> GetOverlappingForAvailabilityAsync(int equipmentId, DateTime startDateTime, DateTime endDateTime, bool includePending = true, CancellationToken cancellationToken = default);
    Task AddStatusHistoryAsync(BookingStatusHistory history, CancellationToken cancellationToken = default);
}

public interface IHandoverLogRepository : IRepository<HandoverLog>
{
    Task<IReadOnlyList<HandoverLog>> GetByBookingIdAsync(int bookingId, CancellationToken cancellationToken = default);
    Task<HandoverLog?> GetByBookingAndTypeAsync(int bookingId, InspectionType inspectionType, CancellationToken cancellationToken = default);
}

public interface IPaymentRecordRepository : IRepository<PaymentRecord>
{
    Task<IReadOnlyList<PaymentRecord>> GetByBookingIdAsync(int bookingId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<PaymentRecord>> GetByUserIdAsync(int userId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<PaymentRecord>> GetAllWithDetailsAsync(DateOnly? fromDate = null, DateOnly? toDate = null, string? district = null, CancellationToken cancellationToken = default);
    Task<(IReadOnlyList<PaymentRecord> Items, int TotalCount)> GetPagedForAdminAsync(PaymentType? paymentType, int page, int pageSize, CancellationToken cancellationToken = default);
    Task<bool> HasPaidPrimaryPaymentAsync(int bookingId, CancellationToken cancellationToken = default);
}

public interface IReviewRepository : IRepository<Review>
{
    Task<IReadOnlyList<Review>> GetByEquipmentIdAsync(int equipmentId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Review>> GetByFarmerIdAsync(int farmerId, CancellationToken cancellationToken = default);
    Task<bool> ExistsForBookingAsync(int bookingId, CancellationToken cancellationToken = default);
    Task<(decimal AverageRating, int ReviewCount)> GetEquipmentRatingStatsAsync(int equipmentId, CancellationToken cancellationToken = default);
}

public interface IDisputeRepository : IRepository<Dispute>
{
    Task<Dispute?> GetWithDetailsByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Dispute>> GetByUserIdAsync(int userId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Dispute>> GetAllWithDetailsAsync(DisputeStatus? status = null, DateOnly? fromDate = null, DateOnly? toDate = null, string? district = null, CancellationToken cancellationToken = default);
}
