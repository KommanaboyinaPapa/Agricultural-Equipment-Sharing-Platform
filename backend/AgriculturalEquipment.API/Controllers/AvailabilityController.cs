using AgriculturalEquipment.API.Security;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AgriculturalEquipment.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Owner")]
public class AvailabilityController : ControllerBase
{
    private readonly IAvailabilityService _availabilityService;

    public AvailabilityController(IAvailabilityService availabilityService)
    {
        _availabilityService = availabilityService;
    }

    [HttpGet("mine")]
    [ProducesResponseType(typeof(ApiResponse<IReadOnlyList<AvailabilityBlockDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<AvailabilityBlockDto>>>> GetMyBlocks(CancellationToken cancellationToken)
    {
        var blocks = await _availabilityService.GetByOwnerAsync(User.GetUserId(), cancellationToken);
        return Ok(new ApiResponse<IReadOnlyList<AvailabilityBlockDto>>(true, "Availability blocks retrieved.", blocks));
    }

    [HttpPost]
    [ProducesResponseType(typeof(ApiResponse<AvailabilityBlockDto>), StatusCodes.Status201Created)]
    public async Task<ActionResult<ApiResponse<AvailabilityBlockDto>>> Create([FromBody] CreateAvailabilityBlockRequestDto request, CancellationToken cancellationToken)
    {
        var created = await _availabilityService.CreateBlockAsync(User.GetUserId(), request, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, new ApiResponse<AvailabilityBlockDto>(true, "Availability block created.", created));
    }

    [HttpPut("{id:int}")]
    [ProducesResponseType(typeof(ApiResponse<AvailabilityBlockDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<AvailabilityBlockDto>>> Update(int id, [FromBody] UpdateAvailabilityBlockRequestDto request, CancellationToken cancellationToken)
    {
        var updated = await _availabilityService.UpdateBlockAsync(id, User.GetUserId(), request, cancellationToken);
        return Ok(new ApiResponse<AvailabilityBlockDto>(true, "Availability block updated.", updated));
    }

    [HttpDelete("{id:int}")]
    [ProducesResponseType(typeof(ApiResponse<object>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<object>>> Delete(int id, CancellationToken cancellationToken)
    {
        await _availabilityService.DeleteBlockAsync(id, User.GetUserId(), cancellationToken);
        return Ok(new ApiResponse<object>(true, "Availability block deleted."));
    }
}
