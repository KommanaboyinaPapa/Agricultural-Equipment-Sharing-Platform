using AgriculturalEquipment.Domain.Enums;

namespace AgriculturalEquipment.Domain.Entities;

public class PaymentRecord : BaseEntity
{
    public int BookingId { get; set; }
    public int PayerUserId { get; set; }
    public decimal Amount { get; set; }
    public decimal DepositPortion { get; set; }
    public string PaymentMethod { get; set; } = "UPI";
    public PaymentType PaymentType { get; set; } = PaymentType.BookingPayment;
    public PaymentStatus Status { get; set; } = PaymentStatus.Paid;
    public string TransactionReference { get; set; } = string.Empty;
    public bool? IsPrimaryBookingPayment { get; set; }
    public string? Notes { get; set; }
    public DateTime PaidAt { get; set; } = DateTime.UtcNow;

    public Booking Booking { get; set; } = null!;
    public User PayerUser { get; set; } = null!;
}
