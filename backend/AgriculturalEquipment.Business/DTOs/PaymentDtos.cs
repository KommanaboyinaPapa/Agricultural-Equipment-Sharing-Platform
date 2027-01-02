using System.ComponentModel.DataAnnotations;

namespace AgriculturalEquipment.Business.DTOs;

public class InitiatePaymentRequestDto
{
    [Range(1, int.MaxValue)]
    public int BookingId { get; set; }

    [Required, StringLength(40)]
    public string Method { get; set; } = "UPI";

    public bool SimulateFailure { get; set; }

    [StringLength(500)]
    public string? Notes { get; set; }
}

public class DepositSettlementRequestDto
{
    [Range(1, int.MaxValue)]
    public int BookingId { get; set; }

    [Range(typeof(decimal), "0", "1000000")]
    public decimal? DeductionAmount { get; set; }

    [StringLength(500)]
    public string? Reason { get; set; }
}

public record PaymentRecordDto(
    int Id,
    int BookingId,
    string EquipmentName,
    int PayerUserId,
    decimal Amount,
    decimal DepositPortion,
    string Method,
    string PaymentType,
    string Status,
    string TransactionReference,
    string? Notes,
    DateTime PaidAt,
    bool IsMockPayment = true,
    string? PayerName = null,
    decimal BookingBaseRent = 0m,
    decimal BookingOperatorFee = 0m,
    decimal BookingDeposit = 0m);
