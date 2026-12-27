using System.ComponentModel.DataAnnotations;

namespace AgriculturalEquipment.Business.DTOs;

public class CreateBookingRequestDto
{
    [Range(1, int.MaxValue)]
    public int EquipmentId { get; set; }

    [Required]
    public DateOnly StartDate { get; set; }

    [Required]
    public DateOnly EndDate { get; set; }

    public bool Operator { get; set; }
}

public class BookingDecisionRequestDto
{
    [StringLength(500)]
    public string? Reason { get; set; }
}

public record BookingPriceBreakdownDto(
    int Days,
    decimal DailyRate,
    decimal OperatorDailyFee,
    bool Operator,
    decimal BaseRent,
    decimal OperatorFee,
    decimal Deposit,
    decimal AdditionalCharges,
    decimal Adjustment,
    decimal Total);

public record BookingStatusHistoryDto(
    int Id,
    string? FromStatus,
    string ToStatus,
    int ChangedByUserId,
    string ChangedByName,
    string? Notes,
    DateTime ChangedAt);

public record BookingDto(
    int Id,
    int EquipmentId,
    string EquipmentName,
    int FarmerId,
    string FarmerName,
    int OwnerId,
    string OwnerName,
    DateOnly StartDate,
    DateOnly EndDate,
    int Days,
    bool Operator,
    string Status,
    decimal BaseRent,
    decimal OperatorFee,
    decimal Deposit,
    decimal AdditionalCharges,
    decimal Adjustment,
    decimal Total,
    string? CancellationReason,
    string? RejectionReason,
    HandoverLogDto? Handover,
    HandoverLogDto? ReturnInspection,
    IReadOnlyList<BookingStatusHistoryDto> History,
    DateTime CreatedAt);
