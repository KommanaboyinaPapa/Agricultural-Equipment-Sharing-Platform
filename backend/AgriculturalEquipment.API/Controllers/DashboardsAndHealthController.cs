using AgriculturalEquipment.API.Security;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.DataAccess.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AgriculturalEquipment.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class DashboardsController : ControllerBase
{
    private readonly IDashboardService _dashboardService;

    public DashboardsController(IDashboardService dashboardService)
    {
        _dashboardService = dashboardService;
    }

    [HttpGet("farmer")]
    [Authorize(Roles = "Farmer")]
    [ProducesResponseType(typeof(ApiResponse<FarmerDashboardDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<FarmerDashboardDto>>> Farmer([FromQuery] DashboardFilterDto filter, CancellationToken cancellationToken)
    {
        var data = await _dashboardService.GetFarmerDashboardAsync(User.GetUserId(), filter, cancellationToken);
        return Ok(new ApiResponse<FarmerDashboardDto>(true, "Farmer dashboard retrieved.", data));
    }

    [HttpGet("owner")]
    [Authorize(Roles = "Owner")]
    [ProducesResponseType(typeof(ApiResponse<OwnerDashboardDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<OwnerDashboardDto>>> Owner([FromQuery] DashboardFilterDto filter, CancellationToken cancellationToken)
    {
        var data = await _dashboardService.GetOwnerDashboardAsync(User.GetUserId(), filter, cancellationToken);
        return Ok(new ApiResponse<OwnerDashboardDto>(true, "Owner dashboard retrieved.", data));
    }

    [HttpGet("admin")]
    [Authorize(Roles = "Admin")]
    [ProducesResponseType(typeof(ApiResponse<AdminDashboardDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<AdminDashboardDto>>> Admin([FromQuery] DashboardFilterDto filter, CancellationToken cancellationToken)
    {
        var data = await _dashboardService.GetAdminDashboardAsync(filter, cancellationToken);
        return Ok(new ApiResponse<AdminDashboardDto>(true, "Admin dashboard retrieved.", data));
    }
}

[ApiController]
[Route("api/[controller]")]
public class HealthController : ControllerBase
{
    private readonly ApplicationDbContext _dbContext;
    private readonly IConfiguration _configuration;

    public HealthController(ApplicationDbContext dbContext, IConfiguration configuration)
    {
        _dbContext = dbContext;
        _configuration = configuration;
    }

    [HttpGet]
    [AllowAnonymous]
    public async Task<IActionResult> Get(CancellationToken cancellationToken)
    {
        bool canConnect;
        var conn = _configuration.GetConnectionString("DefaultConnection") ?? string.Empty;
        if (conn.Contains('<'))
        {
            canConnect = false;
        }
        else
        {
            try
            {
                using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
                cts.CancelAfter(TimeSpan.FromSeconds(2));
                canConnect = await _dbContext.Database.CanConnectAsync(cts.Token);
            }
            catch
            {
                canConnect = false;
            }
        }

        return Ok(new ApiResponse<object>(true, "Service is healthy.", new
        {
            status = "Healthy",
            databaseConnected = canConnect,
            timestampUtc = DateTime.UtcNow
        }));
    }
}
