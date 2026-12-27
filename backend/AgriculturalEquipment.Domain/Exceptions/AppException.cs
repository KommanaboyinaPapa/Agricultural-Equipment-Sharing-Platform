namespace AgriculturalEquipment.Domain.Exceptions;

public abstract class AppException : Exception
{
    public int StatusCode { get; }
    public string ErrorCode { get; }

    protected AppException(string message, int statusCode, string errorCode)
        : base(message)
    {
        StatusCode = statusCode;
        ErrorCode = errorCode;
    }
}

public sealed class ValidationException : AppException
{
    public ValidationException(string message) : base(message, 400, "VALIDATION_ERROR") { }
}

public sealed class UnauthorizedException : AppException
{
    public UnauthorizedException(string message) : base(message, 401, "UNAUTHORIZED") { }
}

public sealed class ForbiddenException : AppException
{
    public ForbiddenException(string message) : base(message, 403, "FORBIDDEN") { }
}

public sealed class NotFoundException : AppException
{
    public NotFoundException(string message) : base(message, 404, "NOT_FOUND") { }
}

public sealed class ConflictException : AppException
{
    public ConflictException(string message) : base(message, 409, "CONFLICT") { }
}
