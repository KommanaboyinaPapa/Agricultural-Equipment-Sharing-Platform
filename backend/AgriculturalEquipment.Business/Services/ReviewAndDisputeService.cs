using System.Data;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.Business.Mapping;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Domain.Interfaces;

namespace AgriculturalEquipment.Business.Services;

public class ReviewService : IReviewService
{
    private readonly IUnitOfWork _unitOfWork;

    public ReviewService(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    public async Task<ReviewDto> SubmitReviewAsync(int farmerId, CreateReviewRequestDto request, CancellationToken cancellationToken = default)
    {
        if (request.Rating < 1 || request.Rating > 5)
        {
            throw new ValidationException("Rating must be between 1 and 5.");
        }

        if (string.IsNullOrWhiteSpace(request.Comment))
        {
            throw new ValidationException("Review comment is required.");
        }

        return await _unitOfWork.ExecuteSerializableAsync(async ct =>
        {
            var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(request.BookingId, ct)
                ?? throw new NotFoundException("Booking not found.");

            if (booking.FarmerId != farmerId)
            {
                throw new ForbiddenException("You can only review your own completed bookings.");
            }

            if (booking.Status != BookingStatus.Completed)
            {
                throw new ConflictException("Only completed bookings are eligible for review.");
            }

            if (await _unitOfWork.Reviews.ExistsForBookingAsync(booking.Id, ct))
            {
                throw new ConflictException("A review has already been submitted for this booking.");
            }

            var review = new Review
            {
                BookingId = booking.Id,
                EquipmentId = booking.EquipmentId,
                FarmerId = farmerId,
                Rating = request.Rating,
                Comment = request.Comment.Trim()
            };

            await _unitOfWork.Reviews.AddAsync(review, ct);
            await _unitOfWork.SaveChangesAsync(ct);

            var (average, count) = await _unitOfWork.Reviews.GetEquipmentRatingStatsAsync(booking.EquipmentId, ct);
            var equipment = await _unitOfWork.Equipment.GetByIdAsync(booking.EquipmentId, ct);
            if (equipment is not null)
            {
                equipment.AverageRating = average;
                equipment.ReviewCount = count;
                _unitOfWork.Equipment.Update(equipment);
                await _unitOfWork.SaveChangesAsync(ct);
            }

            review.Equipment = booking.Equipment;
            review.Farmer = booking.Farmer;
            return DtoMapper.ToReviewDto(review);
        }, cancellationToken);
    }

    public async Task<IReadOnlyList<ReviewDto>> GetEquipmentReviewsAsync(int equipmentId, CancellationToken cancellationToken = default)
    {
        var equipment = await _unitOfWork.Equipment.GetByIdAsync(equipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        var reviews = await _unitOfWork.Reviews.GetByEquipmentIdAsync(equipment.Id, cancellationToken);
        return reviews.Select(DtoMapper.ToReviewDto).ToList();
    }

    public async Task<IReadOnlyList<ReviewDto>> GetFarmerReviewsAsync(int farmerId, CancellationToken cancellationToken = default)
    {
        var reviews = await _unitOfWork.Reviews.GetByFarmerIdAsync(farmerId, cancellationToken);
        return reviews.Select(DtoMapper.ToReviewDto).ToList();
    }
}

public class DisputeService : IDisputeService
{
    private readonly IUnitOfWork _unitOfWork;

    public DisputeService(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    public async Task<DisputeDto> RaiseDisputeAsync(int userId, CreateDisputeRequestDto request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.Reason))
        {
            throw new ValidationException("Dispute reason is required.");
        }

        ValidateEvidenceUrls(request.EvidenceUrls);

        var booking = await _unitOfWork.Bookings.GetWithDetailsByIdAsync(request.BookingId, cancellationToken)
            ?? throw new NotFoundException("Booking not found.");

        var isParticipant = booking.FarmerId == userId || booking.Equipment.OwnerId == userId;
        if (!isParticipant)
        {
            throw new ForbiddenException("You can only raise disputes for your own bookings.");
        }

        var dispute = new Dispute
        {
            BookingId = booking.Id,
            RaisedByUserId = userId,
            Reason = request.Reason.Trim(),
            EvidenceUrlsJson = DtoMapper.SerializeStringList(request.EvidenceUrls),
            Status = DisputeStatus.Open
        };

        await _unitOfWork.Disputes.AddAsync(dispute, cancellationToken);
        await _unitOfWork.SaveChangesAsync(cancellationToken);

        var saved = await _unitOfWork.Disputes.GetWithDetailsByIdAsync(dispute.Id, cancellationToken);
        return DtoMapper.ToDisputeDto(saved!);
    }

    public async Task<IReadOnlyList<DisputeDto>> GetUserDisputesAsync(int userId, CancellationToken cancellationToken = default)
    {
        var disputes = await _unitOfWork.Disputes.GetByUserIdAsync(userId, cancellationToken);
        return disputes.Select(DtoMapper.ToDisputeDto).ToList();
    }

    public async Task<IReadOnlyList<DisputeDto>> GetAllDisputesAsync(DisputeStatus? status = null, CancellationToken cancellationToken = default)
    {
        var disputes = await _unitOfWork.Disputes.GetAllWithDetailsAsync(status, cancellationToken: cancellationToken);
        return disputes.Select(DtoMapper.ToDisputeDto).ToList();
    }

    public async Task<DisputeDto> GetByIdAsync(int disputeId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default)
    {
        var dispute = await _unitOfWork.Disputes.GetWithDetailsByIdAsync(disputeId, cancellationToken)
            ?? throw new NotFoundException("Dispute not found.");

        var isAuthorized = requesterRole == UserRole.Admin ||
                           dispute.RaisedByUserId == requesterId ||
                           dispute.Booking.Equipment.OwnerId == requesterId;

        if (!isAuthorized)
        {
            throw new ForbiddenException("You are not authorized to access this dispute.");
        }

        return DtoMapper.ToDisputeDto(dispute);
    }

    public async Task<DisputeDto> UpdateDisputeAsync(int disputeId, int adminUserId, UpdateDisputeRequestDto request, CancellationToken cancellationToken = default)
    {
        if (!Enum.TryParse<DisputeStatus>(request.Status.Trim(), ignoreCase: true, out var status))
        {
            throw new ValidationException("Invalid dispute status.");
        }

        var dispute = await _unitOfWork.Disputes.GetWithDetailsByIdAsync(disputeId, cancellationToken)
            ?? throw new NotFoundException("Dispute not found.");

        dispute.Status = status;
        dispute.ResolutionNotes = string.IsNullOrWhiteSpace(request.ResolutionNotes)
            ? dispute.ResolutionNotes
            : request.ResolutionNotes.Trim();

        if (status == DisputeStatus.Resolved || status == DisputeStatus.Dismissed)
        {
            if (string.IsNullOrWhiteSpace(dispute.ResolutionNotes))
            {
                dispute.ResolutionNotes = $"Marked as {status} by platform admin.";
            }
            dispute.ResolvedByUserId = adminUserId;
            dispute.ResolvedAt = DateTime.UtcNow;
        }

        _unitOfWork.Disputes.Update(dispute);
        await _unitOfWork.SaveChangesAsync(cancellationToken);

        var updated = await _unitOfWork.Disputes.GetWithDetailsByIdAsync(dispute.Id, cancellationToken);
        return DtoMapper.ToDisputeDto(updated!);
    }

    private static void ValidateEvidenceUrls(IEnumerable<string>? urls)
    {
        if (urls is null) return;

        foreach (var url in urls.Where(u => !string.IsNullOrWhiteSpace(u)))
        {
            var trimmed = url.Trim();
            var isRelative = trimmed.StartsWith('/') && !trimmed.StartsWith("//") && !trimmed.StartsWith("/\\");
            var isHttp = Uri.TryCreate(trimmed, UriKind.Absolute, out var parsed) &&
                         (parsed.Scheme == Uri.UriSchemeHttp || parsed.Scheme == Uri.UriSchemeHttps);
            if (!isRelative && !isHttp)
            {
                throw new ValidationException($"Invalid evidence URL: '{trimmed}'.");
            }
        }
    }
}
