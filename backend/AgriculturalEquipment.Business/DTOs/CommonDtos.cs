namespace AgriculturalEquipment.Business.DTOs;

public record ApiResponse<T>(
    bool Success,
    string Message,
    T? Data = default,
    string? ErrorCode = null,
    IReadOnlyList<string>? Errors = null);

public record PagedResult<T>(
    IReadOnlyList<T> Items,
    int TotalCount,
    int Page,
    int PageSize,
    int TotalPages);
