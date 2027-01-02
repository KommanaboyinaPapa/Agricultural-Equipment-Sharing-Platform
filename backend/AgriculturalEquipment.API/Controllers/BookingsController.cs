using AgriculturalEquipment.API.Security;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AgriculturalEquipment.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class BookingsController : ControllerBase
{
    private readonly IBookingService _bookingService;
    private readonly IInspectionService _inspectionService;
    private readonly IPaymentService _paymentService;

    public BookingsController(
        IBookingService bookingService,
        IInspectionService inspectionService,
        IPaymentService paymentService)
    {
        _bookingService = bookingService;
        _inspectionService = inspectionService;
        _paymentService = paymentService;
    }

    [HttpGet("price-breakdown")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(ApiResponse<BookingPriceBreakdownDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<BookingPriceBreakdownDto>>> PriceBreakdown(
        [FromQuery] int equipmentId,
        [FromQuery] DateOnly? startDate = null,
        [FromQuery] DateOnly? endDate = null,
        [FromQuery] DateTime? startDateTime = null,
        [FromQuery] DateTime? endDateTime = null,
        [FromQuery] bool includeOperator = false,
        CancellationToken cancellationToken = default)
    {
        var breakdown = await _bookingService.CalculatePriceBreakdownAsync(
            equipmentId,
            startDate,
            endDate,
            startDateTime,
            endDateTime,
            includeOperator,
            cancellationToken);
        return Ok(new ApiResponse<BookingPriceBreakdownDto>(true, "Price breakdown calculated.", breakdown));
    }

    [HttpPost]
    [Authorize(Roles = "Farmer")]
    [ProducesResponseType(typeof(ApiResponse<BookingDto>), StatusCodes.Status201Created)]
    public async Task<ActionResult<ApiResponse<BookingDto>>> Create([FromBody] CreateBookingRequestDto request, CancellationToken cancellationToken)
    {
        var created = await _bookingService.CreateBookingAsync(User.GetUserId(), request, cancellationToken);
        return CreatedAtAction(nameof(GetById), new { id = created.Id }, new ApiResponse<BookingDto>(true, "Booking request submitted successfully.", created));
    }

    [HttpGet("{id:int}")]
    [Authorize]
    [ProducesResponseType(typeof(ApiResponse<BookingDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<BookingDto>>> GetById(int id, CancellationToken cancellationToken)
    {
        var booking = await _bookingService.GetByIdAsync(id, User.GetUserId(), User.GetUserRole(), cancellationToken);
        return Ok(new ApiResponse<BookingDto>(true, "Booking retrieved.", booking));
    }

    [HttpGet("farmer")]
    [Authorize(Roles = "Farmer")]
    [ProducesResponseType(typeof(ApiResponse<IReadOnlyList<BookingDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<BookingDto>>>> GetFarmerBookings(CancellationToken cancellationToken)
    {
        var bookings = await _bookingService.GetFarmerBookingsAsync(User.GetUserId(), cancellationToken);
        return Ok(new ApiResponse<IReadOnlyList<BookingDto>>(true, "Farmer bookings retrieved.", bookings));
    }

    [HttpGet("owner")]
    [Authorize(Roles = "Owner")]
    [ProducesResponseType(typeof(ApiResponse<IReadOnlyList<BookingDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<BookingDto>>>> GetOwnerBookings(CancellationToken cancellationToken)
    {
        var bookings = await _bookingService.GetOwnerBookingsAsync(User.GetUserId(), cancellationToken);
        return Ok(new ApiResponse<IReadOnlyList<BookingDto>>(true, "Owner booking requests retrieved.", bookings));
    }

    [HttpGet("admin")]
    [Authorize(Roles = "Admin")]
    [ProducesResponseType(typeof(ApiResponse<IReadOnlyList<BookingDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<BookingDto>>>> GetAllForAdmin(CancellationToken cancellationToken)
    {
        var bookings = await _bookingService.GetAllBookingsForAdminAsync(cancellationToken);
        return Ok(new ApiResponse<IReadOnlyList<BookingDto>>(true, "All bookings retrieved.", bookings));
    }

    [HttpGet("admin/paged")]
    [Authorize(Roles = "Admin")]
    [ProducesResponseType(typeof(ApiResponse<PagedResult<BookingDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<PagedResult<BookingDto>>>> GetPagedForAdmin(
        [FromQuery] BookingStatus? status = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var result = await _bookingService.GetPagedBookingsForAdminAsync(status, page, pageSize, cancellationToken);
        return Ok(new ApiResponse<PagedResult<BookingDto>>(true, "Paged bookings retrieved for admin.", result));
    }

    [HttpPost("{id:int}/approve")]
    [Authorize(Roles = "Owner")]
    [ProducesResponseType(typeof(ApiResponse<BookingDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<BookingDto>>> Approve(int id, CancellationToken cancellationToken)
    {
        var updated = await _bookingService.ApproveAsync(id, User.GetUserId(), cancellationToken);
        return Ok(new ApiResponse<BookingDto>(true, "Booking approved.", updated));
    }

    [HttpPost("{id:int}/reject")]
    [Authorize(Roles = "Owner")]
    [ProducesResponseType(typeof(ApiResponse<BookingDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<BookingDto>>> Reject(int id, [FromBody] BookingDecisionRequestDto? request, CancellationToken cancellationToken)
    {
        var updated = await _bookingService.RejectAsync(id, User.GetUserId(), request?.Reason, cancellationToken);
        return Ok(new ApiResponse<BookingDto>(true, "Booking rejected.", updated));
    }

    [HttpPost("{id:int}/cancel")]
    [Authorize(Roles = "Farmer,Owner,Admin")]
    [ProducesResponseType(typeof(ApiResponse<BookingDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<BookingDto>>> Cancel(int id, [FromBody] BookingDecisionRequestDto? request, CancellationToken cancellationToken)
    {
        var updated = await _bookingService.CancelAsync(id, User.GetUserId(), User.GetUserRole(), request?.Reason, cancellationToken);
        return Ok(new ApiResponse<BookingDto>(true, "Booking cancelled.", updated));
    }

    [HttpPost("{id:int}/complete")]
    [Authorize(Roles = "Owner,Admin")]
    [ProducesResponseType(typeof(ApiResponse<BookingDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<BookingDto>>> Complete(int id, CancellationToken cancellationToken)
    {
        var updated = await _bookingService.CompleteAsync(id, User.GetUserId(), User.GetUserRole(), cancellationToken);
        return Ok(new ApiResponse<BookingDto>(true, "Booking completed.", updated));
    }

    [HttpPost("{id:int}/handover")]
    [Authorize(Roles = "Owner")]
    [ProducesResponseType(typeof(ApiResponse<HandoverLogDto>), StatusCodes.Status201Created)]
    public async Task<ActionResult<ApiResponse<HandoverLogDto>>> Handover(int id, [FromBody] CreateHandoverRequestDto request, CancellationToken cancellationToken)
    {
        var log = await _inspectionService.RecordHandoverAsync(id, User.GetUserId(), request, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, new ApiResponse<HandoverLogDto>(true, "Handover inspection completed.", log));
    }

    [HttpPost("{id:int}/return-inspection")]
    [Authorize(Roles = "Owner")]
    [ProducesResponseType(typeof(ApiResponse<HandoverLogDto>), StatusCodes.Status201Created)]
    public async Task<ActionResult<ApiResponse<HandoverLogDto>>> ReturnInspection(int id, [FromBody] CreateReturnInspectionRequestDto request, CancellationToken cancellationToken)
    {
        var log = await _inspectionService.RecordReturnInspectionAsync(id, User.GetUserId(), request, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, new ApiResponse<HandoverLogDto>(true, "Return inspection saved.", log));
    }

    [HttpGet("{id:int}/inspections")]
    [Authorize]
    [ProducesResponseType(typeof(ApiResponse<IReadOnlyList<HandoverLogDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<HandoverLogDto>>>> Inspections(int id, CancellationToken cancellationToken)
    {
        var logs = await _inspectionService.GetInspectionHistoryAsync(id, User.GetUserId(), User.GetUserRole(), cancellationToken);
        return Ok(new ApiResponse<IReadOnlyList<HandoverLogDto>>(true, "Inspection logs retrieved.", logs));
    }

    [HttpGet("{id:int}/payments")]
    [Authorize]
    [ProducesResponseType(typeof(ApiResponse<IReadOnlyList<PaymentRecordDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<PaymentRecordDto>>>> Payments(int id, CancellationToken cancellationToken)
    {
        var payments = await _paymentService.GetBookingPaymentsAsync(id, User.GetUserId(), User.GetUserRole(), cancellationToken);
        return Ok(new ApiResponse<IReadOnlyList<PaymentRecordDto>>(true, "Booking payment records retrieved.", payments));
    }
}
