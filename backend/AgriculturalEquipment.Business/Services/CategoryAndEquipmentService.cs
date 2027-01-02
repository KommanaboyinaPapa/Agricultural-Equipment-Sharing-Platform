using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.Business.Mapping;
using AgriculturalEquipment.Domain.Common;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Domain.Interfaces;

namespace AgriculturalEquipment.Business.Services;

public class CategoryService : ICategoryService
{
    private readonly IUnitOfWork _unitOfWork;

    public CategoryService(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    public async Task<IReadOnlyList<CategoryDto>> GetAllAsync(bool activeOnly = true, CancellationToken cancellationToken = default)
    {
        var categories = await _unitOfWork.Categories.GetAllOrderedAsync(activeOnly, cancellationToken);
        var counts = await _unitOfWork.Categories.GetApprovedEquipmentCountsAsync(cancellationToken);
        var statusCounts = await _unitOfWork.Categories.GetEquipmentStatusCountsByCategoryAsync(cancellationToken);
        return categories
            .Select(c =>
            {
                var sc = statusCounts.GetValueOrDefault(c.Id);
                return DtoMapper.ToCategoryDto(c, counts.GetValueOrDefault(c.Id, 0), sc.Approved, sc.Pending, sc.Rejected, sc.Archived);
            })
            .ToList();
    }

    public async Task<CategoryDto> CreateAsync(CreateCategoryRequestDto request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
        {
            throw new ValidationException("Category name is required.");
        }

        var cleanName = request.Name.Trim();
        var existing = await _unitOfWork.Categories.GetByNameAsync(cleanName, cancellationToken);
        if (existing is not null)
        {
            throw new ConflictException($"Category '{cleanName}' already exists.");
        }

        var category = new EquipmentCategory
        {
            Name = cleanName,
            Icon = string.IsNullOrWhiteSpace(request.Icon) ? "bi-grid" : request.Icon.Trim(),
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            IsActive = true
        };

        await _unitOfWork.Categories.AddAsync(category, cancellationToken);
        await _unitOfWork.SaveChangesAsync(cancellationToken);

        return DtoMapper.ToCategoryDto(category, 0);
    }

    public async Task<CategoryDto> UpdateAsync(int categoryId, UpdateCategoryRequestDto request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
        {
            throw new ValidationException("Category name is required.");
        }

        var category = await _unitOfWork.Categories.GetByIdAsync(categoryId, cancellationToken)
            ?? throw new NotFoundException("Equipment category not found.");

        var cleanName = request.Name.Trim();
        var duplicate = await _unitOfWork.Categories.GetByNameAsync(cleanName, cancellationToken);
        if (duplicate is not null && duplicate.Id != categoryId)
        {
            throw new ConflictException($"Category '{cleanName}' already exists.");
        }

        if (category.IsActive && !request.IsActive)
        {
            var statusCounts = await _unitOfWork.Categories.GetEquipmentStatusCountsByCategoryAsync(cancellationToken);
            var sc = statusCounts.GetValueOrDefault(categoryId);
            var activeDependents = sc.Approved + sc.Pending + sc.Rejected;
            if (activeDependents > 0)
            {
                throw new ConflictException(
                    $"Cannot deactivate category '{category.Name}' because {activeDependents} non-archived equipment listing(s) depend on it.");
            }
        }

        category.Name = cleanName;
        category.Icon = string.IsNullOrWhiteSpace(request.Icon) ? category.Icon : request.Icon.Trim();
        category.Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();
        category.IsActive = request.IsActive;

        _unitOfWork.Categories.Update(category);
        await _unitOfWork.SaveChangesAsync(cancellationToken);

        var counts = await _unitOfWork.Categories.GetApprovedEquipmentCountsAsync(cancellationToken);
        var refreshedStatusCounts = await _unitOfWork.Categories.GetEquipmentStatusCountsByCategoryAsync(cancellationToken);
        var updatedSc = refreshedStatusCounts.GetValueOrDefault(category.Id);
        return DtoMapper.ToCategoryDto(category, counts.GetValueOrDefault(category.Id, 0), updatedSc.Approved, updatedSc.Pending, updatedSc.Rejected, updatedSc.Archived);
    }
}

public class EquipmentService : IEquipmentService
{
    private readonly IUnitOfWork _unitOfWork;

    public EquipmentService(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    public async Task<PagedResult<EquipmentDto>> SearchPublicAsync(EquipmentSearchQueryDto query, CancellationToken cancellationToken = default)
    {
        if (query.MinPrice.HasValue && query.MaxPrice.HasValue && query.MaxPrice < query.MinPrice)
        {
            throw new ValidationException("Max price must be greater than or equal to min price.");
        }

        if (query.StartDate.HasValue ^ query.EndDate.HasValue)
        {
            throw new ValidationException("Both start date and end date are required when filtering by availability dates.");
        }

        if (query.StartDate.HasValue && query.EndDate.HasValue && query.EndDate < query.StartDate)
        {
            throw new ValidationException("End date must be on or after start date.");
        }

        RentalUnit? parsedUnit = null;
        if (!string.IsNullOrWhiteSpace(query.RentalUnit))
        {
            parsedUnit = ParseRentalUnit(query.RentalUnit);
        }

        var page = Math.Max(1, query.Page);
        var pageSize = Math.Clamp(query.PageSize, 1, 50);

        var (items, total) = await _unitOfWork.Equipment.SearchPublicAsync(
            query.Query,
            query.CategoryId,
            query.Category,
            query.District,
            query.MinPrice,
            query.MaxPrice,
            query.StartDate,
            query.EndDate,
            query.AvailableOnly,
            query.HasOperator,
            query.Sort,
            page,
            pageSize,
            parsedUnit,
            cancellationToken);

        var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)pageSize));
        return new PagedResult<EquipmentDto>(items.Select(DtoMapper.ToEquipmentDto).ToList(), total, page, pageSize, totalPages);
    }

    public async Task<EquipmentDto> GetByIdAsync(int equipmentId, int? requesterUserId, UserRole? requesterRole, CancellationToken cancellationToken = default)
    {
        var equipment = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        var isPubliclyVisible = equipment.VerificationStatus == EquipmentVerificationStatus.Approved && equipment.IsAvailable;
        var isAuthorizedViewer = requesterRole == UserRole.Admin || (requesterUserId.HasValue && equipment.OwnerId == requesterUserId.Value);

        if (!isPubliclyVisible && !isAuthorizedViewer)
        {
            throw new NotFoundException("Equipment listing not found.");
        }

        return DtoMapper.ToEquipmentDto(equipment);
    }

    public async Task<IReadOnlyList<EquipmentDto>> GetOwnedAsync(int ownerId, CancellationToken cancellationToken = default)
    {
        var items = await _unitOfWork.Equipment.GetByOwnerAsync(ownerId, cancellationToken);
        return items.Select(DtoMapper.ToEquipmentDto).ToList();
    }

    public async Task<IReadOnlyList<EquipmentDto>> GetAllForAdminAsync(EquipmentVerificationStatus? status = null, CancellationToken cancellationToken = default)
    {
        var items = await _unitOfWork.Equipment.GetByVerificationStatusAsync(status, cancellationToken);
        return items.Select(DtoMapper.ToEquipmentDto).ToList();
    }

    public async Task<PagedResult<EquipmentDto>> GetPagedForAdminAsync(
        EquipmentVerificationStatus? status = null,
        int page = 1,
        int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var safePage = Math.Max(1, page);
        var safeSize = Math.Clamp(pageSize, 1, 100);
        var (items, totalCount) = await _unitOfWork.Equipment.GetPagedForAdminAsync(status, safePage, safeSize, cancellationToken);
        var totalPages = totalCount == 0 ? 1 : (int)Math.Ceiling(totalCount / (double)safeSize);
        return new PagedResult<EquipmentDto>(items.Select(DtoMapper.ToEquipmentDto).ToList(), totalCount, safePage, safeSize, totalPages);
    }

    public async Task<EquipmentDto> CreateAsync(int ownerId, CreateEquipmentRequestDto request, CancellationToken cancellationToken = default)
    {
        var owner = await _unitOfWork.Users.GetByIdAsync(ownerId, cancellationToken)
            ?? throw new NotFoundException("Owner account not found.");

        if (owner.Role != UserRole.Owner && owner.Role != UserRole.Admin)
        {
            throw new ForbiddenException("Only Owner accounts can create equipment listings.");
        }

        var category = await _unitOfWork.Categories.GetByIdAsync(request.CategoryId, cancellationToken)
            ?? throw new NotFoundException("Selected equipment category was not found.");

        if (!category.IsActive)
        {
            throw new ValidationException("Selected equipment category is inactive.");
        }

        ValidateEquipmentInput(request.Name, request.District, request.BaseRent, request.OperatorFee, request.Deposit, request.Image);
        var rentalUnit = ParseRentalUnit(request.RentalUnit);
        var normalizedPrimary = NormalizeOptionalImageUrl(request.Image);
        var extraUrls = NormalizeGalleryUrls(request.GalleryImageUrls, normalizedPrimary);
        var builtImplements = BuildImplements(0, request.Implements);

        var equipment = new Equipment
        {
            Name = request.Name.Trim(),
            CategoryId = category.Id,
            OwnerId = ownerId,
            District = request.District.Trim(),
            LocationDetails = string.IsNullOrWhiteSpace(request.LocationDetails) ? null : request.LocationDetails.Trim(),
            RentalUnit = rentalUnit,
            DailyRate = request.BaseRent,
            OperatorDailyFee = request.OperatorFee,
            SecurityDeposit = request.Deposit,
            ImageUrl = normalizedPrimary ?? extraUrls.FirstOrDefault(),
            Description = request.Description.Trim(),
            SpecificationsJson = DtoMapper.SerializeSpecs(request.Specifications),
            IsAvailable = true,
            VerificationStatus = EquipmentVerificationStatus.Pending
        };

        var displayOrder = 0;
        if (!string.IsNullOrWhiteSpace(normalizedPrimary))
        {
            equipment.Images.Add(new EquipmentImage
            {
                ImageUrl = normalizedPrimary,
                DisplayOrder = displayOrder++,
                IsPrimary = true
            });
        }
        foreach (var extraUrl in extraUrls)
        {
            equipment.Images.Add(new EquipmentImage
            {
                ImageUrl = extraUrl,
                DisplayOrder = displayOrder++,
                IsPrimary = equipment.Images.Count == 0
            });
        }

        foreach (var imp in builtImplements)
        {
            equipment.Implements.Add(imp);
        }

        await _unitOfWork.Equipment.AddAsync(equipment, cancellationToken);
        await _unitOfWork.SaveChangesAsync(cancellationToken);

        var saved = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipment.Id, cancellationToken);
        return DtoMapper.ToEquipmentDto(saved!);
    }

    public async Task<EquipmentDto> UpdateAsync(int equipmentId, int ownerId, UpdateEquipmentRequestDto request, CancellationToken cancellationToken = default)
    {
        var equipment = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        if (equipment.OwnerId != ownerId)
        {
            throw new ForbiddenException("You can only modify your own equipment listings.");
        }

        if (equipment.VerificationStatus == EquipmentVerificationStatus.Archived)
        {
            throw new ConflictException("Archived equipment listings cannot be edited.");
        }

        var category = await _unitOfWork.Categories.GetByIdAsync(request.CategoryId, cancellationToken)
            ?? throw new NotFoundException("Selected equipment category was not found.");

        if (!category.IsActive)
        {
            throw new ValidationException("Selected equipment category is inactive.");
        }

        ValidateEquipmentInput(request.Name, request.District, request.BaseRent, request.OperatorFee, request.Deposit, request.Image);
        var rentalUnit = ParseRentalUnit(request.RentalUnit);
        var normalizedImage = NormalizeOptionalImageUrl(request.Image);

        equipment.Name = request.Name.Trim();
        equipment.CategoryId = category.Id;
        equipment.District = request.District.Trim();
        equipment.LocationDetails = string.IsNullOrWhiteSpace(request.LocationDetails) ? null : request.LocationDetails.Trim();
        equipment.RentalUnit = rentalUnit;
        equipment.DailyRate = request.BaseRent;
        equipment.OperatorDailyFee = request.OperatorFee;
        equipment.SecurityDeposit = request.Deposit;
        equipment.Description = request.Description.Trim();
        equipment.SpecificationsJson = DtoMapper.SerializeSpecs(request.Specifications);
        equipment.IsAvailable = request.Available;

        if (!string.IsNullOrWhiteSpace(normalizedImage))
        {
            equipment.ImageUrl = normalizedImage;
            var matching = equipment.Images.FirstOrDefault(i => string.Equals(i.ImageUrl, normalizedImage, StringComparison.OrdinalIgnoreCase));
            if (matching is not null)
            {
                foreach (var img in equipment.Images)
                {
                    img.IsPrimary = img.Id == matching.Id;
                }
            }
            else if (equipment.Images.Count < MaxImagesPerEquipment)
            {
                foreach (var img in equipment.Images)
                {
                    img.IsPrimary = false;
                }
                await _unitOfWork.Equipment.AddImageAsync(new EquipmentImage
                {
                    EquipmentId = equipment.Id,
                    ImageUrl = normalizedImage,
                    DisplayOrder = equipment.Images.Count == 0 ? 0 : equipment.Images.Max(i => i.DisplayOrder) + 1,
                    IsPrimary = true
                }, cancellationToken);
            }
        }
        else if (equipment.Images.Count == 0)
        {
            equipment.ImageUrl = null;
        }

        if (request.Implements is not null)
        {
            var builtImplements = BuildImplements(equipment.Id, request.Implements);
            await _unitOfWork.Equipment.ReplaceImplementsAsync(equipment.Id, builtImplements, cancellationToken);
        }

        _unitOfWork.Equipment.Update(equipment);
        await _unitOfWork.SaveChangesAsync(cancellationToken);

        var updated = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipment.Id, cancellationToken);
        return DtoMapper.ToEquipmentDto(updated!);
    }

    public async Task<EquipmentDto> SetAvailabilityStatusAsync(int equipmentId, int ownerId, bool available, CancellationToken cancellationToken = default)
    {
        var equipment = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        if (equipment.OwnerId != ownerId)
        {
            throw new ForbiddenException("You can only pause or resume your own equipment listings.");
        }

        if (equipment.VerificationStatus == EquipmentVerificationStatus.Archived)
        {
            throw new ConflictException("Archived equipment cannot be resumed.");
        }

        equipment.IsAvailable = available;
        _unitOfWork.Equipment.Update(equipment);
        await _unitOfWork.SaveChangesAsync(cancellationToken);

        return DtoMapper.ToEquipmentDto(equipment);
    }

    public async Task<EquipmentDto> ArchiveAsync(int equipmentId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default)
    {
        var equipment = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        if (requesterRole != UserRole.Admin && equipment.OwnerId != requesterId)
        {
            throw new ForbiddenException("You are not authorized to archive this equipment listing.");
        }

        var bookings = await _unitOfWork.Bookings.GetAllWithDetailsAsync(cancellationToken: cancellationToken);
        var hasActiveBookings = bookings.Any(b =>
            b.EquipmentId == equipmentId &&
            BookingOverlapRules.IsActiveBookingStatus(b.Status));

        if (hasActiveBookings)
        {
            throw new ConflictException("Cannot archive equipment that has pending, approved, or active bookings.");
        }

        equipment.IsAvailable = false;
        equipment.VerificationStatus = EquipmentVerificationStatus.Archived;
        _unitOfWork.Equipment.Update(equipment);
        await _unitOfWork.SaveChangesAsync(cancellationToken);

        return DtoMapper.ToEquipmentDto(equipment);
    }

    public async Task<EquipmentDto> VerifyAsync(int equipmentId, VerifyEquipmentRequestDto request, CancellationToken cancellationToken = default)
    {
        var equipment = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        if (equipment.VerificationStatus == EquipmentVerificationStatus.Archived)
        {
            throw new ConflictException("Archived equipment listings cannot be verified.");
        }

        if (!Enum.TryParse<EquipmentVerificationStatus>(request.Status.Trim(), ignoreCase: true, out var status) ||
            (status != EquipmentVerificationStatus.Approved && status != EquipmentVerificationStatus.Rejected))
        {
            throw new ValidationException("Verification status must be Approved or Rejected.");
        }

        equipment.VerificationStatus = status;
        equipment.VerificationNotes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim();

        _unitOfWork.Equipment.Update(equipment);
        await _unitOfWork.SaveChangesAsync(cancellationToken);

        return DtoMapper.ToEquipmentDto(equipment);
    }

    private const int MaxImagesPerEquipment = 10;

    public async Task EnsureCanManageImagesAsync(int equipmentId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default)
    {
        var equipment = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        ValidateImageManagementAuthorization(equipment, requesterId, requesterRole);
    }

    public async Task<EquipmentDto> AddImageAsync(int equipmentId, int requesterId, UserRole requesterRole, AddEquipmentImageRequestDto request, CancellationToken cancellationToken = default)
    {
        var equipment = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        ValidateImageManagementAuthorization(equipment, requesterId, requesterRole);

        if (string.IsNullOrWhiteSpace(request.ImageUrl))
        {
            throw new ValidationException("Image URL is required.");
        }

        ValidateImageUrl(request.ImageUrl);
        var normalizedUrl = request.ImageUrl.Trim();

        if (equipment.Images.Any(i => string.Equals(i.ImageUrl, normalizedUrl, StringComparison.OrdinalIgnoreCase)))
        {
            throw new ConflictException("This image is already attached to the equipment listing.");
        }

        if (equipment.Images.Count >= MaxImagesPerEquipment)
        {
            throw new ValidationException($"An equipment listing can have at most {MaxImagesPerEquipment} gallery images.");
        }

        var shouldBePrimary = request.IsPrimary || equipment.Images.Count == 0;
        if (shouldBePrimary)
        {
            foreach (var existing in equipment.Images)
            {
                existing.IsPrimary = false;
            }
            equipment.ImageUrl = normalizedUrl;
        }

        var nextOrder = equipment.Images.Count == 0 ? 0 : equipment.Images.Max(i => i.DisplayOrder) + 1;
        await _unitOfWork.Equipment.AddImageAsync(new EquipmentImage
        {
            EquipmentId = equipmentId,
            ImageUrl = normalizedUrl,
            DisplayOrder = nextOrder,
            IsPrimary = shouldBePrimary
        }, cancellationToken);

        _unitOfWork.Equipment.Update(equipment);
        await _unitOfWork.SaveChangesAsync(cancellationToken);

        var saved = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipmentId, cancellationToken);
        return DtoMapper.ToEquipmentDto(saved!);
    }

    public async Task<EquipmentDto> SetPrimaryImageAsync(int equipmentId, int imageId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default)
    {
        var equipment = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        ValidateImageManagementAuthorization(equipment, requesterId, requesterRole);

        var target = equipment.Images.FirstOrDefault(i => i.Id == imageId)
            ?? throw new NotFoundException("Equipment image not found.");

        foreach (var img in equipment.Images)
        {
            img.IsPrimary = img.Id == imageId;
        }

        equipment.ImageUrl = target.ImageUrl;
        _unitOfWork.Equipment.Update(equipment);
        await _unitOfWork.SaveChangesAsync(cancellationToken);

        var saved = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipmentId, cancellationToken);
        return DtoMapper.ToEquipmentDto(saved!);
    }

    public async Task<EquipmentDto> ReorderImagesAsync(int equipmentId, int requesterId, UserRole requesterRole, ReorderEquipmentImagesRequestDto request, CancellationToken cancellationToken = default)
    {
        var equipment = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        ValidateImageManagementAuthorization(equipment, requesterId, requesterRole);

        if (request.ImageIds is null || request.ImageIds.Count == 0)
        {
            throw new ValidationException("ImageIds list is required.");
        }

        var existingIds = equipment.Images.Select(i => i.Id).OrderBy(id => id).ToList();
        var requestedIds = request.ImageIds.Distinct().OrderBy(id => id).ToList();
        if (request.ImageIds.Count != existingIds.Count || !existingIds.SequenceEqual(requestedIds))
        {
            throw new ValidationException("ImageIds must match the equipment gallery images exactly without duplicates.");
        }

        for (var i = 0; i < request.ImageIds.Count; i++)
        {
            var img = equipment.Images.First(x => x.Id == request.ImageIds[i]);
            img.DisplayOrder = i;
        }

        _unitOfWork.Equipment.Update(equipment);
        await _unitOfWork.SaveChangesAsync(cancellationToken);

        var saved = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipmentId, cancellationToken);
        return DtoMapper.ToEquipmentDto(saved!);
    }

    public async Task<(EquipmentDto Updated, string? OrphanedUploadPath)> DeleteImageAsync(int equipmentId, int imageId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default)
    {
        var equipment = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipmentId, cancellationToken)
            ?? throw new NotFoundException("Equipment listing not found.");

        ValidateImageManagementAuthorization(equipment, requesterId, requesterRole);

        var target = equipment.Images.FirstOrDefault(i => i.Id == imageId)
            ?? throw new NotFoundException("Equipment image not found.");

        var removedUrl = target.ImageUrl;
        var wasPrimary = target.IsPrimary;

        _unitOfWork.Equipment.RemoveImage(target);
        var remaining = equipment.Images
            .Where(i => i.Id != imageId)
            .OrderBy(i => i.DisplayOrder)
            .ThenBy(i => i.Id)
            .ToList();

        for (var i = 0; i < remaining.Count; i++)
        {
            remaining[i].DisplayOrder = i;
            if (wasPrimary)
            {
                remaining[i].IsPrimary = i == 0;
            }
        }

        if (wasPrimary || string.Equals(equipment.ImageUrl, removedUrl, StringComparison.OrdinalIgnoreCase))
        {
            equipment.ImageUrl = remaining.FirstOrDefault(i => i.IsPrimary)?.ImageUrl ?? remaining.FirstOrDefault()?.ImageUrl;
        }

        _unitOfWork.Equipment.Update(equipment);

        var stillReferenced = await _unitOfWork.Equipment.IsImageReferencedElsewhereAsync(removedUrl, imageId, cancellationToken);
        string? orphanToDelete = !stillReferenced && removedUrl.StartsWith("/uploads/equipment/", StringComparison.OrdinalIgnoreCase)
            ? removedUrl
            : null;

        await _unitOfWork.SaveChangesAsync(cancellationToken);

        var saved = await _unitOfWork.Equipment.GetWithDetailsByIdAsync(equipmentId, cancellationToken);
        return (DtoMapper.ToEquipmentDto(saved!), orphanToDelete);
    }

    private static void ValidateImageManagementAuthorization(Equipment equipment, int requesterId, UserRole requesterRole)
    {
        if (requesterRole != UserRole.Admin && equipment.OwnerId != requesterId)
        {
            throw new ForbiddenException("You are not authorized to modify images for this equipment listing.");
        }

        if (equipment.VerificationStatus == EquipmentVerificationStatus.Archived)
        {
            throw new ConflictException("Cannot modify images of an archived equipment listing.");
        }
    }

    private static void ValidateEquipmentInput(string name, string district, decimal baseRent, decimal operatorFee, decimal deposit, string? imageUrl)
    {
        if (string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(district))
        {
            throw new ValidationException("Equipment name and district are required.");
        }

        if (baseRent <= 0 || operatorFee < 0 || deposit < 0)
        {
            throw new ValidationException("Daily rent must be positive and fees/deposit cannot be negative.");
        }

        if (!string.IsNullOrWhiteSpace(imageUrl))
        {
            ValidateImageUrl(imageUrl);
        }
    }

    private static void ValidateImageUrl(string imageUrl)
    {
        var trimmed = imageUrl.Trim();
        var isRelative = trimmed.StartsWith('/');
        var isHttp = Uri.TryCreate(trimmed, UriKind.Absolute, out var uri) &&
                     (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps);
        if (!isRelative && !isHttp)
        {
            throw new ValidationException("Image URL must be an HTTP/HTTPS URL or a relative asset path.");
        }
    }

    private static List<string> NormalizeGalleryUrls(IReadOnlyList<string>? urls, string? excludeUrl)
    {
        var result = new List<string>();
        if (urls is null || urls.Count == 0)
        {
            return result;
        }

        foreach (var raw in urls)
        {
            if (string.IsNullOrWhiteSpace(raw)) continue;
            ValidateImageUrl(raw);
            var trimmed = raw.Trim();
            if (!string.IsNullOrWhiteSpace(excludeUrl) && string.Equals(trimmed, excludeUrl, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }
            if (!result.Contains(trimmed, StringComparer.OrdinalIgnoreCase))
            {
                result.Add(trimmed);
            }
        }

        if (result.Count + (string.IsNullOrWhiteSpace(excludeUrl) ? 0 : 1) > MaxImagesPerEquipment)
        {
            throw new ValidationException($"An equipment listing can have at most {MaxImagesPerEquipment} gallery images.");
        }

        return result;
    }

    private static List<EquipmentImplement> BuildImplements(int equipmentId, IReadOnlyList<EquipmentImplementInputDto>? inputs)
    {
        var result = new List<EquipmentImplement>();
        if (inputs is null || inputs.Count == 0)
        {
            return result;
        }

        foreach (var input in inputs)
        {
            if (string.IsNullOrWhiteSpace(input.Name) || input.Name.Trim().Length < 2)
            {
                throw new ValidationException("Each compatible implement name must be at least 2 characters.");
            }
            if (string.IsNullOrWhiteSpace(input.ImplementType) || input.ImplementType.Trim().Length < 2)
            {
                throw new ValidationException("Each compatible implement type must be at least 2 characters.");
            }
            if (input.AdditionalRate < 0)
            {
                throw new ValidationException("Implement additional rate cannot be negative.");
            }

            result.Add(new EquipmentImplement
            {
                EquipmentId = equipmentId,
                Name = input.Name.Trim(),
                ImplementType = input.ImplementType.Trim(),
                Specification = string.IsNullOrWhiteSpace(input.Specification) ? null : input.Specification.Trim(),
                IsIncludedInRate = input.IsIncludedInRate,
                AdditionalRate = input.IsIncludedInRate ? 0m : input.AdditionalRate
            });
        }

        return result;
    }

    private static RentalUnit ParseRentalUnit(string? rentalUnit)
    {
        if (string.IsNullOrWhiteSpace(rentalUnit))
        {
            return RentalUnit.Daily;
        }

        if (!Enum.TryParse<RentalUnit>(rentalUnit.Trim(), ignoreCase: true, out var parsed) ||
            !Enum.IsDefined(parsed))
        {
            throw new ValidationException("RentalUnit must be Daily or Hourly.");
        }

        return parsed;
    }

    private static string? NormalizeOptionalImageUrl(string? imageUrl)
        => string.IsNullOrWhiteSpace(imageUrl) ? null : imageUrl.Trim();
}
