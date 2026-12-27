using AgriculturalEquipment.API.Security;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AgriculturalEquipment.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class ReviewsController : ControllerBase
{
    private readonly IReviewService _reviewService;

    public ReviewsController(IReviewService reviewService)
    {
        _reviewService = reviewService;
    }

    [HttpPost]
    [Authorize(Roles = "Farmer")]
    [ProducesResponseType(typeof(ApiResponse<ReviewDto>), StatusCodes.Status201Created)]
    public async Task<ActionResult<ApiResponse<ReviewDto>>> Submit([FromBody] CreateReviewRequestDto request, CancellationToken cancellationToken)
    {
        var review = await _reviewService.SubmitReviewAsync(User.GetUserId(), request, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, new ApiResponse<ReviewDto>(true, "Review submitted and rating updated.", review));
    }

    [HttpGet("my")]
    [Authorize(Roles = "Farmer")]
    [ProducesResponseType(typeof(ApiResponse<IReadOnlyList<ReviewDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<ReviewDto>>>> MyReviews(CancellationToken cancellationToken)
    {
        var reviews = await _reviewService.GetFarmerReviewsAsync(User.GetUserId(), cancellationToken);
        return Ok(new ApiResponse<IReadOnlyList<ReviewDto>>(true, "Farmer reviews retrieved.", reviews));
    }
}

[ApiController]
[Route("api/[controller]")]
public class DisputesController : ControllerBase
{
    private readonly IDisputeService _disputeService;

    public DisputesController(IDisputeService disputeService)
    {
        _disputeService = disputeService;
    }

    [HttpPost]
    [Authorize(Roles = "Farmer,Owner")]
    [ProducesResponseType(typeof(ApiResponse<DisputeDto>), StatusCodes.Status201Created)]
    public async Task<ActionResult<ApiResponse<DisputeDto>>> Create([FromBody] CreateDisputeRequestDto request, CancellationToken cancellationToken)
    {
        var dispute = await _disputeService.RaiseDisputeAsync(User.GetUserId(), request, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, new ApiResponse<DisputeDto>(true, "Dispute submitted for admin review.", dispute));
    }

    [HttpGet("my")]
    [Authorize(Roles = "Farmer,Owner")]
    [ProducesResponseType(typeof(ApiResponse<IReadOnlyList<DisputeDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<DisputeDto>>>> MyDisputes(CancellationToken cancellationToken)
    {
        var disputes = await _disputeService.GetUserDisputesAsync(User.GetUserId(), cancellationToken);
        return Ok(new ApiResponse<IReadOnlyList<DisputeDto>>(true, "User disputes retrieved.", disputes));
    }

    [HttpGet("{id:int}")]
    [Authorize]
    [ProducesResponseType(typeof(ApiResponse<DisputeDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<DisputeDto>>> GetById(int id, CancellationToken cancellationToken)
    {
        var dispute = await _disputeService.GetByIdAsync(id, User.GetUserId(), User.GetUserRole(), cancellationToken);
        return Ok(new ApiResponse<DisputeDto>(true, "Dispute retrieved.", dispute));
    }

    [HttpGet]
    [Authorize(Roles = "Admin")]
    [ProducesResponseType(typeof(ApiResponse<IReadOnlyList<DisputeDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<DisputeDto>>>> GetAll([FromQuery] DisputeStatus? status = null, CancellationToken cancellationToken = default)
    {
        var disputes = await _disputeService.GetAllDisputesAsync(status, cancellationToken);
        return Ok(new ApiResponse<IReadOnlyList<DisputeDto>>(true, "Disputes retrieved.", disputes));
    }

    [HttpPatch("{id:int}")]
    [Authorize(Roles = "Admin")]
    [ProducesResponseType(typeof(ApiResponse<DisputeDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<DisputeDto>>> Update(int id, [FromBody] UpdateDisputeRequestDto request, CancellationToken cancellationToken)
    {
        var updated = await _disputeService.UpdateDisputeAsync(id, User.GetUserId(), request, cancellationToken);
        return Ok(new ApiResponse<DisputeDto>(true, "Dispute updated.", updated));
    }
}
