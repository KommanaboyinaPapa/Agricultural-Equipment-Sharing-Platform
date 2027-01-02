using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;

namespace AgriculturalEquipment.Business.Interfaces;

public interface IBookingCompletionService
{
    Task<bool> TryAutoCompleteInTransactionAsync(
        int bookingId,
        int actorUserId,
        string completionNotes,
        CancellationToken cancellationToken = default);

    bool IsFinalSettlementSatisfied(Booking booking, IReadOnlyList<PaymentRecord> payments);
}

public interface IBookingService
{
    Task<BookingPriceBreakdownDto> CalculatePriceBreakdownAsync(int equipmentId, DateOnly startDate, DateOnly endDate, bool includeOperator, CancellationToken cancellationToken = default);
    Task<BookingPriceBreakdownDto> CalculatePriceBreakdownAsync(int equipmentId, DateOnly? startDate, DateOnly? endDate, DateTime? startDateTime, DateTime? endDateTime, bool includeOperator, CancellationToken cancellationToken = default);
    Task<BookingDto> CreateBookingAsync(int farmerId, CreateBookingRequestDto request, CancellationToken cancellationToken = default);
    Task<BookingDto> GetByIdAsync(int bookingId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<BookingDto>> GetFarmerBookingsAsync(int farmerId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<BookingDto>> GetOwnerBookingsAsync(int ownerId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<BookingDto>> GetAllBookingsForAdminAsync(CancellationToken cancellationToken = default);
    Task<PagedResult<BookingDto>> GetPagedBookingsForAdminAsync(BookingStatus? status = null, int page = 1, int pageSize = 20, CancellationToken cancellationToken = default);
    Task<BookingDto> ApproveAsync(int bookingId, int ownerId, CancellationToken cancellationToken = default);
    Task<BookingDto> RejectAsync(int bookingId, int ownerId, string? reason, CancellationToken cancellationToken = default);
    Task<BookingDto> CancelAsync(int bookingId, int requesterId, UserRole requesterRole, string? reason, CancellationToken cancellationToken = default);
    Task<BookingDto> CompleteAsync(int bookingId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default);
}

public interface IInspectionService
{
    Task<HandoverLogDto> RecordHandoverAsync(int bookingId, int ownerId, CreateHandoverRequestDto request, CancellationToken cancellationToken = default);
    Task<HandoverLogDto> RecordReturnInspectionAsync(int bookingId, int ownerId, CreateReturnInspectionRequestDto request, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<HandoverLogDto>> GetInspectionHistoryAsync(int bookingId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default);
}

public interface IPaymentService
{
    Task<PaymentRecordDto> InitiateMockPaymentAsync(int farmerId, InitiatePaymentRequestDto request, CancellationToken cancellationToken = default);
    Task<PaymentRecordDto> SettleDepositAsync(int actorUserId, UserRole actorRole, DepositSettlementRequestDto request, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<PaymentRecordDto>> GetBookingPaymentsAsync(int bookingId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<PaymentRecordDto>> GetUserPaymentHistoryAsync(int userId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<PaymentRecordDto>> GetAllPaymentsForAdminAsync(CancellationToken cancellationToken = default);
    Task<PagedResult<PaymentRecordDto>> GetPagedPaymentsForAdminAsync(PaymentType? paymentType = null, int page = 1, int pageSize = 20, CancellationToken cancellationToken = default);
}

public interface IReviewService
{
    Task<ReviewDto> SubmitReviewAsync(int farmerId, CreateReviewRequestDto request, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ReviewDto>> GetEquipmentReviewsAsync(int equipmentId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ReviewDto>> GetFarmerReviewsAsync(int farmerId, CancellationToken cancellationToken = default);
}

public interface IDisputeService
{
    Task<DisputeDto> RaiseDisputeAsync(int userId, CreateDisputeRequestDto request, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<DisputeDto>> GetUserDisputesAsync(int userId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<DisputeDto>> GetAllDisputesAsync(DisputeStatus? status = null, CancellationToken cancellationToken = default);
    Task<DisputeDto> GetByIdAsync(int disputeId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default);
    Task<DisputeDto> UpdateDisputeAsync(int disputeId, int adminUserId, UpdateDisputeRequestDto request, CancellationToken cancellationToken = default);
}

public interface IDashboardService
{
    Task<FarmerDashboardDto> GetFarmerDashboardAsync(int farmerId, DashboardFilterDto filter, CancellationToken cancellationToken = default);
    Task<OwnerDashboardDto> GetOwnerDashboardAsync(int ownerId, DashboardFilterDto filter, CancellationToken cancellationToken = default);
    Task<AdminDashboardDto> GetAdminDashboardAsync(DashboardFilterDto filter, CancellationToken cancellationToken = default);
}
