using System.Text.Json;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Domain.Exceptions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace AgriculturalEquipment.API.Middleware;

public sealed class GlobalExceptionMiddleware
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private readonly RequestDelegate _next;
    private readonly ILogger<GlobalExceptionMiddleware> _logger;

    public GlobalExceptionMiddleware(RequestDelegate next, ILogger<GlobalExceptionMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (AppException ex)
        {
            _logger.LogWarning("Application error {ErrorCode} ({StatusCode}) on {Method} {Path}: {Message}",
                ex.ErrorCode, ex.StatusCode, context.Request.Method, context.Request.Path, ex.Message);

            await WriteErrorResponseAsync(context, ex.StatusCode, ex.Message, ex.ErrorCode);
        }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
        {
            context.Response.StatusCode = StatusCodes.Status499ClientClosedRequest;
        }
        catch (SqlException) when (context.RequestAborted.IsCancellationRequested)
        {
            context.Response.StatusCode = StatusCodes.Status499ClientClosedRequest;
        }
        catch (Exception ex) when (IsDatabaseConflict(ex))
        {
            _logger.LogWarning(ex, "Database concurrency or uniqueness conflict on {Method} {Path}", context.Request.Method, context.Request.Path);
            await WriteErrorResponseAsync(
                context,
                StatusCodes.Status409Conflict,
                "The operation conflicted with an existing record or concurrent update. Please retry.",
                "CONFLICT");
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unhandled exception on {Method} {Path}", context.Request.Method, context.Request.Path);
            await WriteErrorResponseAsync(
                context,
                StatusCodes.Status500InternalServerError,
                "An unexpected internal error occurred.",
                "INTERNAL_ERROR");
        }
    }

    private static bool IsDatabaseConflict(Exception ex)
    {
        for (Exception? current = ex; current is not null; current = current.InnerException)
        {
            if (current is SqlException sqlEx && sqlEx.Number is 1205 or 2601 or 2627)
            {
                return true;
            }
        }
        return false;
    }

    private static async Task WriteErrorResponseAsync(HttpContext context, int statusCode, string message, string errorCode)
    {
        if (context.Response.HasStarted) return;

        context.Response.StatusCode = statusCode;
        context.Response.ContentType = "application/json";

        var payload = new ApiResponse<object>(false, message, null, errorCode);
        await context.Response.WriteAsync(JsonSerializer.Serialize(payload, JsonOptions));
    }
}
