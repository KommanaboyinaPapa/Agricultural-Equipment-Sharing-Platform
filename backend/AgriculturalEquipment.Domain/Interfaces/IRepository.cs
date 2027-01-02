using System.Data;

namespace AgriculturalEquipment.Domain.Interfaces;

public interface IRepository<T> where T : class
{
    Task<T?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<T>> GetAllAsync(CancellationToken cancellationToken = default);
    Task AddAsync(T entity, CancellationToken cancellationToken = default);
    void Update(T entity);
    void Remove(T entity);
}

public interface ITransactionScope : IAsyncDisposable
{
    Task CommitAsync(CancellationToken cancellationToken = default);
    Task RollbackAsync(CancellationToken cancellationToken = default);
}

public interface IUnitOfWork
{
    IUserRepository Users { get; }
    IEquipmentCategoryRepository Categories { get; }
    IEquipmentRepository Equipment { get; }
    IAvailabilityBlockRepository AvailabilityBlocks { get; }
    IBookingRepository Bookings { get; }
    IHandoverLogRepository HandoverLogs { get; }
    IPaymentRecordRepository Payments { get; }
    IReviewRepository Reviews { get; }
    IDisputeRepository Disputes { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
    Task<ITransactionScope> BeginTransactionAsync(
        IsolationLevel isolationLevel = IsolationLevel.Serializable,
        CancellationToken cancellationToken = default);
    Task<TResult> ExecuteSerializableAsync<TResult>(
        Func<CancellationToken, Task<TResult>> operation,
        CancellationToken cancellationToken = default);
}
