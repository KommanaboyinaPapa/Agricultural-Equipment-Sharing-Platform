using AgriculturalEquipment.Domain.Enums;

namespace AgriculturalEquipment.Domain.Entities;

public class Booking : BaseEntity
{
    public int EquipmentId { get; set; }
    public int FarmerId { get; set; }
    public RentalUnit RentalUnit { get; set; } = RentalUnit.Daily;
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public DateTime StartDateTime { get; set; }
    public DateTime EndDateTime { get; set; }
    public int RentalDays { get; set; }
    public decimal DurationUnits { get; set; }
    public bool IncludeOperator { get; set; }
    public BookingStatus Status { get; set; } = BookingStatus.Pending;

    public decimal DailyRateSnapshot { get; set; }
    public decimal OperatorDailyFeeSnapshot { get; set; }
    public decimal BaseRentAmount { get; set; }
    public decimal OperatorFeeAmount { get; set; }
    public decimal SecurityDepositAmount { get; set; }
    public decimal AdditionalChargesAmount { get; set; }
    public decimal AdjustmentAmount { get; set; }
    public decimal TotalAmount { get; set; }

    public string? CancellationReason { get; set; }
    public string? RejectionReason { get; set; }

    public Equipment Equipment { get; set; } = null!;
    public User Farmer { get; set; } = null!;
    public ICollection<HandoverLog> HandoverLogs { get; set; } = new List<HandoverLog>();
    public ICollection<BookingStatusHistory> StatusHistories { get; set; } = new List<BookingStatusHistory>();
    public ICollection<PaymentRecord> PaymentRecords { get; set; } = new List<PaymentRecord>();
    public Review? Review { get; set; }
    public ICollection<Dispute> Disputes { get; set; } = new List<Dispute>();
}
