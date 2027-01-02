using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Domain.Enums;

namespace AgriculturalEquipment.Business.Interfaces;

public interface ICategoryService
{
    Task<IReadOnlyList<CategoryDto>> GetAllAsync(bool activeOnly = true, CancellationToken cancellationToken = default);
    Task<CategoryDto> CreateAsync(CreateCategoryRequestDto request, CancellationToken cancellationToken = default);
    Task<CategoryDto> UpdateAsync(int categoryId, UpdateCategoryRequestDto request, CancellationToken cancellationToken = default);
}

public interface IEquipmentService
{
    Task<PagedResult<EquipmentDto>> SearchPublicAsync(EquipmentSearchQueryDto query, CancellationToken cancellationToken = default);
    Task<EquipmentDto> GetByIdAsync(int equipmentId, int? requesterUserId, UserRole? requesterRole, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<EquipmentDto>> GetOwnedAsync(int ownerId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<EquipmentDto>> GetAllForAdminAsync(EquipmentVerificationStatus? status = null, CancellationToken cancellationToken = default);
    Task<PagedResult<EquipmentDto>> GetPagedForAdminAsync(EquipmentVerificationStatus? status = null, int page = 1, int pageSize = 20, CancellationToken cancellationToken = default);
    Task<EquipmentDto> CreateAsync(int ownerId, CreateEquipmentRequestDto request, CancellationToken cancellationToken = default);
    Task<EquipmentDto> UpdateAsync(int equipmentId, int ownerId, UpdateEquipmentRequestDto request, CancellationToken cancellationToken = default);
    Task<EquipmentDto> SetAvailabilityStatusAsync(int equipmentId, int ownerId, bool available, CancellationToken cancellationToken = default);
    Task<EquipmentDto> ArchiveAsync(int equipmentId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default);
    Task<EquipmentDto> VerifyAsync(int equipmentId, VerifyEquipmentRequestDto request, CancellationToken cancellationToken = default);
    Task EnsureCanManageImagesAsync(int equipmentId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default);
    Task<EquipmentDto> AddImageAsync(int equipmentId, int requesterId, UserRole requesterRole, AddEquipmentImageRequestDto request, CancellationToken cancellationToken = default);
    Task<EquipmentDto> SetPrimaryImageAsync(int equipmentId, int imageId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default);
    Task<EquipmentDto> ReorderImagesAsync(int equipmentId, int requesterId, UserRole requesterRole, ReorderEquipmentImagesRequestDto request, CancellationToken cancellationToken = default);
    Task<(EquipmentDto Updated, string? OrphanedUploadPath)> DeleteImageAsync(int equipmentId, int imageId, int requesterId, UserRole requesterRole, CancellationToken cancellationToken = default);
}

public interface IAvailabilityService
{
    Task<AvailabilityCheckResultDto> CheckAvailabilityAsync(int equipmentId, DateOnly startDate, DateOnly endDate, CancellationToken cancellationToken = default);
    Task<AvailabilityCheckResultDto> CheckAvailabilityAsync(int equipmentId, DateOnly? startDate, DateOnly? endDate, DateTime? startDateTime, DateTime? endDateTime, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<AvailabilityBlockDto>> GetByEquipmentAsync(int equipmentId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<AvailabilityBlockDto>> GetByOwnerAsync(int ownerId, CancellationToken cancellationToken = default);
    Task<AvailabilityBlockDto> CreateBlockAsync(int ownerId, CreateAvailabilityBlockRequestDto request, CancellationToken cancellationToken = default);
    Task<AvailabilityBlockDto> UpdateBlockAsync(int blockId, int ownerId, UpdateAvailabilityBlockRequestDto request, CancellationToken cancellationToken = default);
    Task DeleteBlockAsync(int blockId, int ownerId, CancellationToken cancellationToken = default);
}
