using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;

namespace AgriculturalEquipment.Domain.Interfaces;

public interface IUserRepository : IRepository<User>
{
    Task<User?> GetByEmailAsync(string email, CancellationToken cancellationToken = default);
    Task<bool> EmailExistsAsync(string email, CancellationToken cancellationToken = default);
    Task<int> CountAsync(CancellationToken cancellationToken = default);
    Task<IReadOnlyList<User>> GetByRoleAsync(UserRole role, CancellationToken cancellationToken = default);
}

public interface IEquipmentCategoryRepository : IRepository<EquipmentCategory>
{
    Task<EquipmentCategory?> GetByNameAsync(string name, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<EquipmentCategory>> GetAllOrderedAsync(bool activeOnly = false, CancellationToken cancellationToken = default);
    Task<Dictionary<int, int>> GetApprovedEquipmentCountsAsync(CancellationToken cancellationToken = default);
}

public interface IEquipmentRepository : IRepository<Equipment>
{
    Task<Equipment?> GetWithDetailsByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Equipment>> GetByOwnerAsync(int ownerId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Equipment>> GetByVerificationStatusAsync(EquipmentVerificationStatus? status, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Equipment>> GetAllWithDetailsAsync(string? district = null, CancellationToken cancellationToken = default);
    Task<(IReadOnlyList<Equipment> Items, int TotalCount)> SearchPublicAsync(
        string? query,
        int? categoryId,
        string? categoryName,
        string? district,
        decimal? minPrice,
        decimal? maxPrice,
        DateOnly? availableFrom,
        DateOnly? availableTo,
        bool? availableOnly,
        bool? hasOperator,
        string sortBy,
        int page,
        int pageSize,
        CancellationToken cancellationToken = default);
}

public interface IAvailabilityBlockRepository : IRepository<AvailabilityBlock>
{
    Task<IReadOnlyList<AvailabilityBlock>> GetByEquipmentIdAsync(int equipmentId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<AvailabilityBlock>> GetByOwnerIdAsync(int ownerId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<AvailabilityBlock>> GetAllWithEquipmentAsync(CancellationToken cancellationToken = default);
    Task<bool> HasOverlapAsync(
        int equipmentId,
        DateOnly startDate,
        DateOnly endDate,
        int? excludeBlockId = null,
        CancellationToken cancellationToken = default);
}
