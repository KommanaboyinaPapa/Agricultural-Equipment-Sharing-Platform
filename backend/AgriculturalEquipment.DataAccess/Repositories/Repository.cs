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
    private readonly ApplicationDbContext _context;
    private readonly IDbContextTransaction _transaction;
    private bool _isolationReset;

    public EfTransactionScope(ApplicationDbContext context, IDbContextTransaction transaction)
    {
        _context = context;
        _transaction = transaction;
    }

    public async Task CommitAsync(CancellationToken cancellationToken = default)
    {
        await _transaction.CommitAsync(cancellationToken);
        await ResetSqlServerIsolationAsync(cancellationToken);
    }

    public async Task RollbackAsync(CancellationToken cancellationToken = default)
    {
        await _transaction.RollbackAsync(cancellationToken);
        await ResetSqlServerIsolationAsync(cancellationToken);
    }

    public async ValueTask DisposeAsync()
    {
        try
        {
            await _transaction.DisposeAsync();
        }
        finally
        {
            if (!_isolationReset)
            {
                try
                {
                    await ResetSqlServerIsolationAsync(CancellationToken.None);
                }
                catch
                {
                    var conn = _context.Database.GetDbConnection();
                    if (conn is Microsoft.Data.SqlClient.SqlConnection sqlConn)
                    {
                        try { Microsoft.Data.SqlClient.SqlConnection.ClearPool(sqlConn); } catch { }
                    }
                }
            }
        }
    }

    private async Task ResetSqlServerIsolationAsync(CancellationToken cancellationToken)
    {
        if (_isolationReset || !_context.Database.IsSqlServer() || _context.Database.CurrentTransaction is not null)
        {
            return;
        }

        var connection = _context.Database.GetDbConnection();
        if (connection.State != ConnectionState.Open)
        {
            _isolationReset = true;
            return;
        }

        // SQL Server keeps session-level SET TRANSACTION ISOLATION LEVEL sticky across commits and sp_reset_connection.
        await using var command = connection.CreateCommand();
        command.CommandText = "SET TRANSACTION ISOLATION LEVEL READ COMMITTED;";
        await command.ExecuteNonQueryAsync(cancellationToken);
        _isolationReset = true;
    }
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
        return new EfTransactionScope(_context, tx);
    }

    public async Task<TResult> ExecuteSerializableAsync<TResult>(
        Func<CancellationToken, Task<TResult>> operation,
        CancellationToken cancellationToken = default)
    {
        const int maxAttempts = 5;
        for (var attempt = 1; ; attempt++)
        {
            await using var tx = await BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
            try
            {
                var result = await operation(cancellationToken);
                await tx.CommitAsync(cancellationToken);
                return result;
            }
            catch (Exception ex) when (attempt < maxAttempts && IsSqlServerDeadlock(ex))
            {
                try
                {
                    await tx.RollbackAsync(CancellationToken.None);
                }
                catch
                {
                    // Connection may already be terminated by SQL Server deadlock handling.
                }

                _context.ChangeTracker.Clear();
                await Task.Delay(Random.Shared.Next(15, 65) * attempt, cancellationToken);
            }
        }
    }

    private static bool IsSqlServerDeadlock(Exception exception)
    {
        for (var current = exception; current is not null; current = current.InnerException)
        {
            if (current is Microsoft.Data.SqlClient.SqlException sqlEx && sqlEx.Number == 1205)
            {
                return true;
            }
        }

        return false;
    }
}
