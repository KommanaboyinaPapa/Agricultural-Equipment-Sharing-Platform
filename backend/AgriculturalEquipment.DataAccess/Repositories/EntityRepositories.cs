using AgriculturalEquipment.DataAccess.Data;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace AgriculturalEquipment.DataAccess.Repositories;

public class UserRepository : Repository<User>, IUserRepository
{
    public UserRepository(ApplicationDbContext context) : base(context) { }

    public async Task<User?> GetByEmailAsync(string email, CancellationToken cancellationToken = default)
    {
        var normalized = email.Trim().ToLowerInvariant();
        return await Context.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == normalized, cancellationToken);
    }

    public async Task<bool> EmailExistsAsync(string email, CancellationToken cancellationToken = default)
    {
        var normalized = email.Trim().ToLowerInvariant();
        return await Context.Users.AnyAsync(u => u.Email.ToLower() == normalized, cancellationToken);
    }

    public Task<int> CountAsync(CancellationToken cancellationToken = default)
        => Context.Users.CountAsync(cancellationToken);

    public async Task<IReadOnlyList<User>> GetByRoleAsync(UserRole role, CancellationToken cancellationToken = default)
        => await Context.Users.AsNoTracking().Where(u => u.Role == role).OrderBy(u => u.FullName).ToListAsync(cancellationToken);
}

public class EquipmentCategoryRepository : Repository<EquipmentCategory>, IEquipmentCategoryRepository
{
    public EquipmentCategoryRepository(ApplicationDbContext context) : base(context) { }

    public async Task<EquipmentCategory?> GetByNameAsync(string name, CancellationToken cancellationToken = default)
    {
        var normalized = name.Trim().ToLowerInvariant();
        return await Context.EquipmentCategories.FirstOrDefaultAsync(c => c.Name.ToLower() == normalized, cancellationToken);
    }

    public async Task<IReadOnlyList<EquipmentCategory>> GetAllOrderedAsync(bool activeOnly = false, CancellationToken cancellationToken = default)
    {
        var query = Context.EquipmentCategories.AsNoTracking();
        if (activeOnly)
        {
            query = query.Where(c => c.IsActive);
        }

        return await query.OrderBy(c => c.Name).ToListAsync(cancellationToken);
    }

    public async Task<Dictionary<int, int>> GetApprovedEquipmentCountsAsync(CancellationToken cancellationToken = default)
    {
        return await Context.Equipment
            .AsNoTracking()
            .Where(e => e.VerificationStatus == EquipmentVerificationStatus.Approved && e.IsAvailable)
            .GroupBy(e => e.CategoryId)
            .Select(g => new { CategoryId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.CategoryId, x => x.Count, cancellationToken);
    }
}

public class EquipmentRepository : Repository<Equipment>, IEquipmentRepository
{
    public EquipmentRepository(ApplicationDbContext context) : base(context) { }

    public async Task<Equipment?> GetWithDetailsByIdAsync(int id, CancellationToken cancellationToken = default)
        => await Context.Equipment
            .Include(e => e.Category)
            .Include(e => e.Owner)
            .FirstOrDefaultAsync(e => e.Id == id, cancellationToken);

    public async Task<IReadOnlyList<Equipment>> GetByOwnerAsync(int ownerId, CancellationToken cancellationToken = default)
        => await Context.Equipment
            .AsNoTracking()
            .Include(e => e.Category)
            .Include(e => e.Owner)
            .Where(e => e.OwnerId == ownerId)
            .OrderByDescending(e => e.CreatedAt)
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<Equipment>> GetByVerificationStatusAsync(EquipmentVerificationStatus? status, CancellationToken cancellationToken = default)
    {
        var query = Context.Equipment
            .AsNoTracking()
            .Include(e => e.Category)
            .Include(e => e.Owner)
            .AsQueryable();

        if (status.HasValue)
        {
            query = query.Where(e => e.VerificationStatus == status.Value);
        }

        return await query.OrderByDescending(e => e.CreatedAt).ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<Equipment>> GetAllWithDetailsAsync(string? district = null, CancellationToken cancellationToken = default)
    {
        var query = Context.Equipment
            .AsNoTracking()
            .Include(e => e.Category)
            .Include(e => e.Owner)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(district))
        {
            var normalizedDistrict = district.Trim().ToLowerInvariant();
            query = query.Where(e => e.District.ToLower() == normalizedDistrict);
        }

        return await query.OrderByDescending(e => e.CreatedAt).ToListAsync(cancellationToken);
    }

    public async Task<(IReadOnlyList<Equipment> Items, int TotalCount)> SearchPublicAsync(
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
        CancellationToken cancellationToken = default)
    {
        var q = Context.Equipment
            .AsNoTracking()
            .Include(e => e.Category)
            .Include(e => e.Owner)
            .Where(e => e.VerificationStatus == EquipmentVerificationStatus.Approved && e.IsAvailable);

        if (availableOnly == false)
        {
            return ([], 0);
        }

        if (!string.IsNullOrWhiteSpace(query))
        {
            var term = query.Trim().ToLowerInvariant();
            q = q.Where(e => e.Name.ToLower().Contains(term) || e.Description.ToLower().Contains(term));
        }

        if (categoryId.HasValue)
        {
            q = q.Where(e => e.CategoryId == categoryId.Value);
        }

        if (!string.IsNullOrWhiteSpace(categoryName))
        {
            var cat = categoryName.Trim().ToLowerInvariant();
            q = q.Where(e => e.Category.Name.ToLower() == cat);
        }

        if (!string.IsNullOrWhiteSpace(district))
        {
            var dist = district.Trim().ToLowerInvariant();
            q = q.Where(e => e.District.ToLower() == dist);
        }

        if (minPrice.HasValue)
        {
            q = q.Where(e => e.DailyRate >= minPrice.Value);
        }

        if (maxPrice.HasValue)
        {
            q = q.Where(e => e.DailyRate <= maxPrice.Value);
        }

        if (hasOperator.HasValue)
        {
            q = hasOperator.Value
                ? q.Where(e => e.OperatorDailyFee > 0)
                : q.Where(e => e.OperatorDailyFee == 0);
        }

        if (availableFrom.HasValue && availableTo.HasValue)
        {
            var from = availableFrom.Value;
            var to = availableTo.Value;
            q = q.Where(e =>
                !Context.Bookings.Any(b =>
                    b.EquipmentId == e.Id &&
                    (b.Status == BookingStatus.Pending || b.Status == BookingStatus.Approved || b.Status == BookingStatus.InUse) &&
                    b.StartDate <= to &&
                    b.EndDate >= from) &&
                !Context.AvailabilityBlocks.Any(a =>
                    a.EquipmentId == e.Id &&
                    a.StartDate <= to &&
                    a.EndDate >= from));
        }

        q = sortBy.Trim().ToLowerInvariant() switch
        {
            "price" or "price_asc" => q.OrderBy(e => (double)e.DailyRate).ThenByDescending(e => (double)e.AverageRating),
            "price_desc" => q.OrderByDescending(e => (double)e.DailyRate).ThenByDescending(e => (double)e.AverageRating),
            "name" => q.OrderBy(e => e.Name),
            "newest" => q.OrderByDescending(e => e.CreatedAt),
            _ => q.OrderByDescending(e => (double)e.AverageRating).ThenByDescending(e => e.ReviewCount)
        };

        var total = await q.CountAsync(cancellationToken);
        var normalizedPage = Math.Max(1, page);
        var normalizedPageSize = Math.Clamp(pageSize, 1, 50);
        var items = await q
            .Skip((normalizedPage - 1) * normalizedPageSize)
            .Take(normalizedPageSize)
            .ToListAsync(cancellationToken);

        return (items, total);
    }
}

public class AvailabilityBlockRepository : Repository<AvailabilityBlock>, IAvailabilityBlockRepository
{
    public AvailabilityBlockRepository(ApplicationDbContext context) : base(context) { }

    public async Task<IReadOnlyList<AvailabilityBlock>> GetByEquipmentIdAsync(int equipmentId, CancellationToken cancellationToken = default)
        => await Context.AvailabilityBlocks
            .AsNoTracking()
            .Include(a => a.Equipment)
            .Where(a => a.EquipmentId == equipmentId)
            .OrderBy(a => a.StartDate)
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<AvailabilityBlock>> GetByOwnerIdAsync(int ownerId, CancellationToken cancellationToken = default)
        => await Context.AvailabilityBlocks
            .AsNoTracking()
            .Include(a => a.Equipment)
            .Where(a => a.Equipment.OwnerId == ownerId)
            .OrderBy(a => a.StartDate)
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<AvailabilityBlock>> GetAllWithEquipmentAsync(CancellationToken cancellationToken = default)
        => await Context.AvailabilityBlocks
            .AsNoTracking()
            .Include(a => a.Equipment)
            .OrderBy(a => a.StartDate)
            .ToListAsync(cancellationToken);

    public Task<bool> HasOverlapAsync(
        int equipmentId,
        DateOnly startDate,
        DateOnly endDate,
        int? excludeBlockId = null,
        CancellationToken cancellationToken = default)
    {
        return Context.AvailabilityBlocks.AnyAsync(a =>
            a.EquipmentId == equipmentId &&
            (!excludeBlockId.HasValue || a.Id != excludeBlockId.Value) &&
            a.StartDate <= endDate &&
            a.EndDate >= startDate,
            cancellationToken);
    }
}
