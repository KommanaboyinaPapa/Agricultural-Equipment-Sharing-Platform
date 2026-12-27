using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.Business.Mapping;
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
        return categories
            .Select(c => DtoMapper.ToCategoryDto(c, counts.GetValueOrDefault(c.Id, 0)))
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

        category.Name = cleanName;
        category.Icon = string.IsNullOrWhiteSpace(request.Icon) ? category.Icon : request.Icon.Trim();
        category.Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();
        category.IsActive = request.IsActive;

        _unitOfWork.Categories.Update(category);
        await _unitOfWork.SaveChangesAsync(cancellationToken);

        var counts = await _unitOfWork.Categories.GetApprovedEquipmentCountsAsync(cancellationToken);
        return DtoMapper.ToCategoryDto(category, counts.GetValueOrDefault(category.Id, 0));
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

        var equipment = new Equipment
        {
            Name = request.Name.Trim(),
            CategoryId = category.Id,
            OwnerId = ownerId,
            District = request.District.Trim(),
            LocationDetails = string.IsNullOrWhiteSpace(request.LocationDetails) ? null : request.LocationDetails.Trim(),
            DailyRate = request.BaseRent,
            OperatorDailyFee = request.OperatorFee,
            SecurityDeposit = request.Deposit,
            ImageUrl = NormalizeOptionalImageUrl(request.Image),
            Description = request.Description.Trim(),
            SpecificationsJson = DtoMapper.SerializeSpecs(request.Specifications),
            IsAvailable = true,
            VerificationStatus = EquipmentVerificationStatus.Pending
        };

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

        equipment.Name = request.Name.Trim();
        equipment.CategoryId = category.Id;
        equipment.District = request.District.Trim();
        equipment.LocationDetails = string.IsNullOrWhiteSpace(request.LocationDetails) ? null : request.LocationDetails.Trim();
        equipment.DailyRate = request.BaseRent;
        equipment.OperatorDailyFee = request.OperatorFee;
        equipment.SecurityDeposit = request.Deposit;
        equipment.ImageUrl = NormalizeOptionalImageUrl(request.Image);
        equipment.Description = request.Description.Trim();
        equipment.SpecificationsJson = DtoMapper.SerializeSpecs(request.Specifications);
        equipment.IsAvailable = request.Available;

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
            (b.Status == BookingStatus.Pending || b.Status == BookingStatus.Approved || b.Status == BookingStatus.InUse));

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
            var trimmed = imageUrl.Trim();
            var isRelative = trimmed.StartsWith('/');
            var isHttp = Uri.TryCreate(trimmed, UriKind.Absolute, out var uri) &&
                         (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps);
            if (!isRelative && !isHttp)
            {
                throw new ValidationException("Image URL must be an HTTP/HTTPS URL or a relative asset path.");
            }
        }
    }

    private static string? NormalizeOptionalImageUrl(string? imageUrl)
        => string.IsNullOrWhiteSpace(imageUrl) ? null : imageUrl.Trim();
}
