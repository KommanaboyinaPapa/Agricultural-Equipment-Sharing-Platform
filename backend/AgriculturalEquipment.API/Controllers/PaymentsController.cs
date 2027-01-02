using AgriculturalEquipment.API.Security;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AgriculturalEquipment.API.Controllers;

/// <summary>
/// Mock payment and refundable deposit settlement endpoints (no real payment gateway integration).
/// </summary>
[ApiController]
[Route("api/[controller]")]
public class PaymentsController : ControllerBase
{
    private readonly IPaymentService _paymentService;

    public PaymentsController(IPaymentService paymentService)
    {
        _paymentService = paymentService;
    }

    [HttpPost("mock")]
    [Authorize(Roles = "Farmer")]
    [ProducesResponseType(typeof(ApiResponse<PaymentRecordDto>), StatusCodes.Status201Created)]
    public async Task<ActionResult<ApiResponse<PaymentRecordDto>>> InitiateMockPayment([FromBody] InitiatePaymentRequestDto request, CancellationToken cancellationToken)
    {
        var payment = await _paymentService.InitiateMockPaymentAsync(User.GetUserId(), request, cancellationToken);
        var message = payment.Status == "Failed" ? "Mock payment failure recorded." : "Mock payment recorded.";
        return StatusCode(StatusCodes.Status201Created, new ApiResponse<PaymentRecordDto>(true, message, payment));
    }

    [HttpPost("deposit-settlement")]
    [Authorize(Roles = "Owner,Admin")]
    [ProducesResponseType(typeof(ApiResponse<PaymentRecordDto>), StatusCodes.Status201Created)]
    public async Task<ActionResult<ApiResponse<PaymentRecordDto>>> SettleDeposit([FromBody] DepositSettlementRequestDto request, CancellationToken cancellationToken)
    {
        var settlement = await _paymentService.SettleDepositAsync(User.GetUserId(), User.GetUserRole(), request, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, new ApiResponse<PaymentRecordDto>(true, "Security deposit settlement recorded.", settlement));
    }

    [HttpGet("my")]
    [Authorize]
    [ProducesResponseType(typeof(ApiResponse<IReadOnlyList<PaymentRecordDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<PaymentRecordDto>>>> MyPayments(CancellationToken cancellationToken)
    {
        var payments = await _paymentService.GetUserPaymentHistoryAsync(User.GetUserId(), cancellationToken);
        return Ok(new ApiResponse<IReadOnlyList<PaymentRecordDto>>(true, "Payment history retrieved.", payments));
    }

    [HttpGet("admin")]
    [Authorize(Roles = "Admin")]
    [ProducesResponseType(typeof(ApiResponse<IReadOnlyList<PaymentRecordDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<PaymentRecordDto>>>> AllPayments(CancellationToken cancellationToken)
    {
        var payments = await _paymentService.GetAllPaymentsForAdminAsync(cancellationToken);
        return Ok(new ApiResponse<IReadOnlyList<PaymentRecordDto>>(true, "All payment records retrieved.", payments));
    }

    [HttpGet("admin/paged")]
    [Authorize(Roles = "Admin")]
    [ProducesResponseType(typeof(ApiResponse<PagedResult<PaymentRecordDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<PagedResult<PaymentRecordDto>>>> AllPaymentsPaged(
        [FromQuery] PaymentType? paymentType = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var result = await _paymentService.GetPagedPaymentsForAdminAsync(paymentType, page, pageSize, cancellationToken);
        return Ok(new ApiResponse<PagedResult<PaymentRecordDto>>(true, "Paged payment records retrieved for admin.", result));
    }
}
