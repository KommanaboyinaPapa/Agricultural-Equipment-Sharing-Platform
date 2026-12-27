using System.Data;
using AgriculturalEquipment.DataAccess.Data;
using AgriculturalEquipment.Domain.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace AgriculturalEquipment.DataAccess.Repositories;

public class Repository<T> : IRepository<T> where T : class
{
    protected readonly ApplicationDbContext Context;
    protected readonly DbSet<T> DbSet;

    public Repository(ApplicationDbContext context)
    {
        Context = context;
        DbSet = context.Set<T>();
    }

    public virtual async Task<T?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => await DbSet.FindAsync([id], cancellationToken);

    public virtual async Task<IReadOnlyList<T>> GetAllAsync(CancellationToken cancellationToken = default)
        => await DbSet.AsNoTracking().ToListAsync(cancellationToken);

    public virtual async Task AddAsync(T entity, CancellationToken cancellationToken = default)
        => await DbSet.AddAsync(entity, cancellationToken);

    public virtual void Update(T entity)
        => DbSet.Update(entity);

    public virtual void Remove(T entity)
        => DbSet.Remove(entity);
}

internal sealed class EfTransactionScope : ITransactionScope
{
    private readonly IDbContextTransaction _transaction;

    public EfTransactionScope(IDbContextTransaction transaction)
    {
        _transaction = transaction;
    }

    public Task CommitAsync(CancellationToken cancellationToken = default)
        => _transaction.CommitAsync(cancellationToken);

    public Task RollbackAsync(CancellationToken cancellationToken = default)
        => _transaction.RollbackAsync(cancellationToken);

    public ValueTask DisposeAsync()
        => _transaction.DisposeAsync();
}

public class UnitOfWork : IUnitOfWork
{
    private readonly ApplicationDbContext _context;

    public UnitOfWork(
        ApplicationDbContext context,
        IUserRepository users,
        IEquipmentCategoryRepository categories,
        IEquipmentRepository equipment,
        IAvailabilityBlockRepository availabilityBlocks,
        IBookingRepository bookings,
        IHandoverLogRepository handoverLogs,
        IPaymentRecordRepository payments,
        IReviewRepository reviews,
        IDisputeRepository disputes)
    {
        _context = context;
        Users = users;
        Categories = categories;
        Equipment = equipment;
        AvailabilityBlocks = availabilityBlocks;
        Bookings = bookings;
        HandoverLogs = handoverLogs;
        Payments = payments;
        Reviews = reviews;
        Disputes = disputes;
    }

    public IUserRepository Users { get; }
    public IEquipmentCategoryRepository Categories { get; }
    public IEquipmentRepository Equipment { get; }
    public IAvailabilityBlockRepository AvailabilityBlocks { get; }
    public IBookingRepository Bookings { get; }
    public IHandoverLogRepository HandoverLogs { get; }
    public IPaymentRecordRepository Payments { get; }
    public IReviewRepository Reviews { get; }
    public IDisputeRepository Disputes { get; }

    public Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
        => _context.SaveChangesAsync(cancellationToken);

    public async Task<ITransactionScope> BeginTransactionAsync(
        IsolationLevel isolationLevel = IsolationLevel.Serializable,
        CancellationToken cancellationToken = default)
    {
        var tx = await _context.Database.BeginTransactionAsync(isolationLevel, cancellationToken);
        return new EfTransactionScope(tx);
    }
}
