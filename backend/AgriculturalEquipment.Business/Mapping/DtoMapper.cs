using System.Text.Json;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;

namespace AgriculturalEquipment.Business.Mapping;

internal static class DtoMapper
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public static UserProfileDto ToProfileDto(User user) =>
        new(
            user.Id,
            user.FullName,
            user.Email,
            user.Role.ToString(),
            user.PhoneNumber,
            user.District,
            user.Village,
            user.IsActive,
            user.CreatedAt);

    public static CategoryDto ToCategoryDto(
        EquipmentCategory category,
        int count = 0,
        int approvedCount = 0,
        int pendingCount = 0,
        int rejectedCount = 0,
        int archivedCount = 0) =>
        new(category.Id, category.Name, category.Icon, category.Description, category.IsActive, count, approvedCount, pendingCount, rejectedCount, archivedCount);

    public static EquipmentDto ToEquipmentDto(Equipment e)
    {
        var images = e.Images?
            .OrderBy(i => i.DisplayOrder)
            .ThenBy(i => i.Id)
            .Select(i => new EquipmentImageDto(i.Id, i.ImageUrl, i.DisplayOrder, i.IsPrimary))
            .ToList() ?? [];

        var implements = e.Implements?
            .OrderBy(m => m.Id)
            .Select(m => new EquipmentImplementDto(
                m.Id,
                m.Name,
                m.ImplementType,
                m.Specification,
                m.IsIncludedInRate,
                m.AdditionalRate))
            .ToList() ?? [];

        var primaryImage = images.FirstOrDefault(i => i.IsPrimary)?.ImageUrl
            ?? e.ImageUrl
            ?? images.FirstOrDefault()?.ImageUrl;

        return new(
            e.Id,
            e.Name,
            e.CategoryId,
            e.Category?.Name ?? string.Empty,
            e.District,
            e.LocationDetails,
            e.OwnerId,
            e.Owner?.FullName ?? string.Empty,
            e.Owner?.PhoneNumber,
            e.DailyRate,
            e.OperatorDailyFee,
            e.SecurityDeposit,
            e.AverageRating,
            e.ReviewCount,
            e.IsAvailable,
            e.VerificationStatus.ToString(),
            e.VerificationNotes,
            primaryImage,
            e.Description,
            DeserializeSpecs(e.SpecificationsJson),
            e.CreatedAt,
            e.UpdatedAt,
            e.RentalUnit.ToString(),
            images,
            implements);
    }

    public static AvailabilityBlockDto ToAvailabilityBlockDto(AvailabilityBlock b) =>
        new(
            b.Id,
            b.EquipmentId,
            b.Equipment?.Name ?? string.Empty,
            b.StartDate,
            b.EndDate,
            b.BlockType.ToString(),
            b.Reason,
            b.CreatedAt);

    public static HandoverLogDto ToHandoverLogDto(HandoverLog h) =>
        new(
            h.Id,
            h.BookingId,
            h.InspectorUserId,
            h.InspectorUser?.FullName ?? string.Empty,
            h.InspectionType.ToString(),
            h.MeterReading,
            h.Condition.ToString(),
            h.Notes,
            h.DamageReported,
            h.DamageDescription,
            h.LateFee,
            h.Adjustment,
            h.AdjustmentReason,
            h.InspectedAt);

    public static BookingDto ToBookingDto(Booking b)
    {
        var handover = b.HandoverLogs?.FirstOrDefault(h => h.InspectionType == InspectionType.Handover);
        var returnLog = b.HandoverLogs?.FirstOrDefault(h => h.InspectionType == InspectionType.Return);
        var history = b.StatusHistories?
            .OrderBy(h => h.ChangedAt)
            .Select(h => new BookingStatusHistoryDto(
                h.Id,
                h.FromStatus?.ToString(),
                h.ToStatus.ToString(),
                h.ChangedByUserId,
                h.ChangedByUser?.FullName ?? string.Empty,
                h.Notes,
                h.ChangedAt))
            .ToList() ?? [];

        return new BookingDto(
            b.Id,
            b.EquipmentId,
            b.Equipment?.Name ?? string.Empty,
            b.FarmerId,
            b.Farmer?.FullName ?? string.Empty,
            b.Equipment?.OwnerId ?? 0,
            b.Equipment?.Owner?.FullName ?? string.Empty,
            b.StartDate,
            b.EndDate,
            b.RentalDays,
            b.IncludeOperator,
            b.Status.ToString(),
            b.BaseRentAmount,
            b.OperatorFeeAmount,
            b.SecurityDepositAmount,
            b.AdditionalChargesAmount,
            b.AdjustmentAmount,
            b.TotalAmount,
            b.CancellationReason,
            b.RejectionReason,
            handover is null ? null : ToHandoverLogDto(handover),
            returnLog is null ? null : ToHandoverLogDto(returnLog),
            history,
            b.CreatedAt,
            b.RentalUnit.ToString(),
            b.DurationUnits > 0m ? b.DurationUnits : b.RentalDays,
            b.StartDateTime == default ? Domain.Common.BookingOverlapRules.GetDailyStartDateTime(b.StartDate) : b.StartDateTime,
            b.EndDateTime == default ? Domain.Common.BookingOverlapRules.GetDailyEndDateTime(b.EndDate) : b.EndDateTime,
            b.DailyRateSnapshot,
            b.OperatorDailyFeeSnapshot,
            b.Equipment?.ImageUrl,
            b.Equipment?.Category?.Name);
    }

    public static PaymentRecordDto ToPaymentDto(PaymentRecord p) =>
        new(
            p.Id,
            p.BookingId,
            p.Booking?.Equipment?.Name ?? string.Empty,
            p.PayerUserId,
            p.Amount,
            p.DepositPortion,
            p.PaymentMethod,
            p.PaymentType.ToString(),
            p.Status.ToString(),
            p.TransactionReference,
            p.Notes,
            p.PaidAt,
            IsMockPayment: true,
            PayerName: p.PayerUser?.FullName,
            BookingBaseRent: p.Booking?.BaseRentAmount ?? 0m,
            BookingOperatorFee: p.Booking?.OperatorFeeAmount ?? 0m,
            BookingDeposit: p.Booking?.SecurityDepositAmount ?? 0m);

    public static ReviewDto ToReviewDto(Review r) =>
        new(
            r.Id,
            r.BookingId,
            r.EquipmentId,
            r.Equipment?.Name ?? string.Empty,
            r.FarmerId,
            r.Farmer?.FullName ?? string.Empty,
            r.Rating,
            r.Comment,
            r.CreatedAt);

    public static DisputeDto ToDisputeDto(Dispute d) =>
        new(
            d.Id,
            d.BookingId,
            d.Booking?.Equipment?.Name ?? string.Empty,
            d.RaisedByUserId,
            d.RaisedByUser?.FullName ?? string.Empty,
            d.Reason,
            DeserializeStringList(d.EvidenceUrlsJson),
            d.Status.ToString(),
            d.ResolutionNotes,
            d.ResolvedByUserId,
            d.ResolvedByUser?.FullName,
            d.CreatedAt,
            d.ResolvedAt,
            d.Booking?.Farmer?.FullName,
            d.Booking?.Equipment?.Owner?.FullName);

    public static string SerializeSpecs(Dictionary<string, string>? specs) =>
        specs is null || specs.Count == 0 ? "{}" : JsonSerializer.Serialize(specs, JsonOptions);

    public static Dictionary<string, string> DeserializeSpecs(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return [];
        try { return JsonSerializer.Deserialize<Dictionary<string, string>>(json, JsonOptions) ?? []; }
        catch { return []; }
    }

    public static string SerializeStringList(IEnumerable<string>? items)
    {
        var list = items?.Where(s => !string.IsNullOrWhiteSpace(s)).Select(s => s.Trim()).Distinct().ToList() ?? [];
        return JsonSerializer.Serialize(list, JsonOptions);
    }

    public static IReadOnlyList<string> DeserializeStringList(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return [];
        try { return JsonSerializer.Deserialize<List<string>>(json, JsonOptions) ?? []; }
        catch { return []; }
    }
}
