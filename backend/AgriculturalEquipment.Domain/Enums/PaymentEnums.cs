namespace AgriculturalEquipment.Domain.Enums;

public enum PaymentStatus
{
    Pending = 1,
    Paid = 2,
    Failed = 3,
    Refunded = 4,
    DepositSettled = 5
}

public enum PaymentType
{
    BookingPayment = 1,
    DepositRefund = 2,
    DepositSettlement = 3,
    AdditionalCharge = 4
}
