using AgriculturalEquipment.API.Security;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AgriculturalEquipment.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class EquipmentController : ControllerBase
{
    private const long MaxImageBytes = 5 * 1024 * 1024;
    private static readonly Dictionary<string, string> AllowedImageExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".png"] = "image/png",
        [".webp"] = "image/webp"
    };

    private readonly IEquipmentService _equipmentService;
    private readonly IAvailabilityService _availabilityService;
    private readonly IReviewService _reviewService;
    private readonly IWebHostEnvironment _environment;

    public EquipmentController(
        IEquipmentService equipmentService,
        IAvailabilityService availabilityService,
        IReviewService reviewService,
        IWebHostEnvironment environment)
    {
        _equipmentService = equipmentService;
        _availabilityService = availabilityService;
        _reviewService = reviewService;
        _environment = environment;
    }

    [HttpGet]
    [AllowAnonymous]
    [ProducesResponseType(typeof(ApiResponse<PagedResult<EquipmentDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<PagedResult<EquipmentDto>>>> Search([FromQuery(Name = "")] EquipmentSearchQueryDto request, CancellationToken cancellationToken)
    {
        var result = await _equipmentService.SearchPublicAsync(request, cancellationToken);
        return Ok(new ApiResponse<PagedResult<EquipmentDto>>(true, "Equipment listings retrieved.", result));
    }

    [HttpGet("{id:int}")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(ApiResponse<EquipmentDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<EquipmentDto>>> GetById(int id, CancellationToken cancellationToken)
    {
        var item = await _equipmentService.GetByIdAsync(id, User.TryGetUserId(), User.TryGetUserRole(), cancellationToken);
        return Ok(new ApiResponse<EquipmentDto>(true, "Equipment details retrieved.", item));
    }

    [HttpGet("mine")]
    [Authorize(Roles = "Owner,Admin")]
    [ProducesResponseType(typeof(ApiResponse<IReadOnlyList<EquipmentDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<EquipmentDto>>>> GetOwned(CancellationToken cancellationToken)
    {
        var items = await _equipmentService.GetOwnedAsync(User.GetUserId(), cancellationToken);
        return Ok(new ApiResponse<IReadOnlyList<EquipmentDto>>(true, "Owned equipment listings retrieved.", items));
    }

    [HttpGet("admin")]
    [Authorize(Roles = "Admin")]
    [ProducesResponseType(typeof(ApiResponse<IReadOnlyList<EquipmentDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<EquipmentDto>>>> GetAllForAdmin([FromQuery] EquipmentVerificationStatus? status = null, CancellationToken cancellationToken = default)
    {
        var items = await _equipmentService.GetAllForAdminAsync(status, cancellationToken);
        return Ok(new ApiResponse<IReadOnlyList<EquipmentDto>>(true, "Equipment listings retrieved for admin.", items));
    }

    [HttpGet("admin/paged")]
    [Authorize(Roles = "Admin")]
    [ProducesResponseType(typeof(ApiResponse<PagedResult<EquipmentDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<PagedResult<EquipmentDto>>>> GetPagedForAdmin(
        [FromQuery] EquipmentVerificationStatus? status = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var result = await _equipmentService.GetPagedForAdminAsync(status, page, pageSize, cancellationToken);
        return Ok(new ApiResponse<PagedResult<EquipmentDto>>(true, "Paged equipment listings retrieved for admin.", result));
    }

    [HttpPost]
    [Authorize(Roles = "Owner,Admin")]
    [ProducesResponseType(typeof(ApiResponse<EquipmentDto>), StatusCodes.Status201Created)]
    public async Task<ActionResult<ApiResponse<EquipmentDto>>> Create([FromBody] CreateEquipmentRequestDto request, CancellationToken cancellationToken)
    {
        var created = await _equipmentService.CreateAsync(User.GetUserId(), request, cancellationToken);
        return CreatedAtAction(nameof(GetById), new { id = created.Id }, new ApiResponse<EquipmentDto>(true, "Equipment listing created.", created));
    }

    [HttpPost("upload-image")]
    [Authorize(Roles = "Owner,Admin")]
    [RequestSizeLimit(MaxImageBytes + 65536)]
    [ProducesResponseType(typeof(ApiResponse<EquipmentImageUploadDto>), StatusCodes.Status201Created)]
    public async Task<ActionResult<ApiResponse<EquipmentImageUploadDto>>> UploadImage(IFormFile? file, CancellationToken cancellationToken)
    {
        var dto = await SaveValidatedImageFileAsync(file, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, new ApiResponse<EquipmentImageUploadDto>(true, "Equipment image uploaded.", dto));
    }

    [HttpPost("{id:int}/images/upload")]
    [Authorize(Roles = "Owner,Admin")]
    [RequestSizeLimit(MaxImageBytes + 65536)]
    [ProducesResponseType(typeof(ApiResponse<EquipmentDto>), StatusCodes.Status201Created)]
    public async Task<ActionResult<ApiResponse<EquipmentDto>>> UploadGalleryImage(
        int id,
        IFormFile? file,
        [FromForm] bool isPrimary = false,
        CancellationToken cancellationToken = default)
    {
        var userId = User.GetUserId();
        var userRole = User.GetUserRole();
        await _equipmentService.EnsureCanManageImagesAsync(id, userId, userRole, cancellationToken);

        var uploaded = await SaveValidatedImageFileAsync(file, cancellationToken);
        try
        {
            var updated = await _equipmentService.AddImageAsync(
                id,
                userId,
                userRole,
                new AddEquipmentImageRequestDto { ImageUrl = uploaded.ImageUrl, IsPrimary = isPrimary },
                cancellationToken);
            return StatusCode(StatusCodes.Status201Created, new ApiResponse<EquipmentDto>(true, "Gallery image uploaded.", updated));
        }
        catch
        {
            TryDeleteUploadedFile(uploaded.ImageUrl);
            throw;
        }
    }

    [HttpPost("{id:int}/images")]
    [Authorize(Roles = "Owner,Admin")]
    [ProducesResponseType(typeof(ApiResponse<EquipmentDto>), StatusCodes.Status201Created)]
    public async Task<ActionResult<ApiResponse<EquipmentDto>>> AddImage(
        int id,
        [FromBody] AddEquipmentImageRequestDto request,
        CancellationToken cancellationToken)
    {
        var updated = await _equipmentService.AddImageAsync(id, User.GetUserId(), User.GetUserRole(), request, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, new ApiResponse<EquipmentDto>(true, "Equipment image added.", updated));
    }

    [HttpPatch("{id:int}/images/{imageId:int}/primary")]
    [Authorize(Roles = "Owner,Admin")]
    [ProducesResponseType(typeof(ApiResponse<EquipmentDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<EquipmentDto>>> SetPrimaryImage(int id, int imageId, CancellationToken cancellationToken)
    {
        var updated = await _equipmentService.SetPrimaryImageAsync(id, imageId, User.GetUserId(), User.GetUserRole(), cancellationToken);
        return Ok(new ApiResponse<EquipmentDto>(true, "Primary image updated.", updated));
    }

    [HttpPatch("{id:int}/images/reorder")]
    [Authorize(Roles = "Owner,Admin")]
    [ProducesResponseType(typeof(ApiResponse<EquipmentDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<EquipmentDto>>> ReorderImages(
        int id,
        [FromBody] ReorderEquipmentImagesRequestDto request,
        CancellationToken cancellationToken)
    {
        var updated = await _equipmentService.ReorderImagesAsync(id, User.GetUserId(), User.GetUserRole(), request, cancellationToken);
        return Ok(new ApiResponse<EquipmentDto>(true, "Gallery order updated.", updated));
    }

    [HttpDelete("{id:int}/images/{imageId:int}")]
    [Authorize(Roles = "Owner,Admin")]
    [ProducesResponseType(typeof(ApiResponse<EquipmentDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<EquipmentDto>>> DeleteImage(int id, int imageId, CancellationToken cancellationToken)
    {
        var (updated, orphanRelativePath) = await _equipmentService.DeleteImageAsync(id, imageId, User.GetUserId(), User.GetUserRole(), cancellationToken);
        if (!string.IsNullOrWhiteSpace(orphanRelativePath))
        {
            TryDeleteUploadedFile(orphanRelativePath);
        }
        return Ok(new ApiResponse<EquipmentDto>(true, "Equipment image removed.", updated));
    }

    private async Task<EquipmentImageUploadDto> SaveValidatedImageFileAsync(IFormFile? file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length <= 0)
        {
            throw new ValidationException("Please select an image file to upload.");
        }

        if (file.Length > MaxImageBytes)
        {
            throw new ValidationException("Image file size must not exceed 5 MB.");
        }

        var extension = Path.GetExtension(file.FileName);
        if (string.IsNullOrWhiteSpace(extension) || !AllowedImageExtensions.TryGetValue(extension, out var canonicalMime))
        {
            throw new ValidationException("Only JPG, PNG, and WebP image files are supported.");
        }

        var header = new byte[12];
        await using (var inspectStream = file.OpenReadStream())
        {
            var bytesRead = await inspectStream.ReadAtLeastAsync(header, header.Length, throwOnEndOfStream: false, cancellationToken);
            if (!IsSupportedImageSignature(extension, header, bytesRead))
            {
                throw new ValidationException("Uploaded file content does not match a valid JPG, PNG, or WebP image.");
            }
        }

        var uploadDir = GetEquipmentUploadDirectory();
        Directory.CreateDirectory(uploadDir);

        var safeFileName = $"{Guid.NewGuid():N}{extension.ToLowerInvariant()}";
        var targetPath = Path.Combine(uploadDir, safeFileName);
        await using (var output = System.IO.File.Create(targetPath))
        {
            await file.CopyToAsync(output, cancellationToken);
        }

        return new EquipmentImageUploadDto($"/uploads/equipment/{safeFileName}", safeFileName, file.Length, canonicalMime);
    }

    private string GetEquipmentUploadDirectory()
    {
        var webRoot = string.IsNullOrWhiteSpace(_environment.WebRootPath)
            ? Path.Combine(_environment.ContentRootPath, "wwwroot")
            : _environment.WebRootPath;
        return Path.Combine(webRoot, "uploads", "equipment");
    }

    private void TryDeleteUploadedFile(string relativeUrl)
    {
        const string prefix = "/uploads/equipment/";
        if (!relativeUrl.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        var fileName = relativeUrl[prefix.Length..].TrimStart('/');
        if (string.IsNullOrWhiteSpace(fileName) || fileName.Contains('/') || fileName.Contains('\\'))
        {
            return;
        }

        var uploadDir = Path.GetFullPath(GetEquipmentUploadDirectory());
        var fullPath = Path.GetFullPath(Path.Combine(uploadDir, fileName));
        if (fullPath.StartsWith(uploadDir + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) &&
            System.IO.File.Exists(fullPath))
        {
            System.IO.File.Delete(fullPath);
        }
    }

    private static bool IsSupportedImageSignature(string extension, byte[] header, int bytesRead)
    {
        return extension.ToLowerInvariant() switch
        {
            ".jpg" or ".jpeg" => bytesRead >= 3 && header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF,
            ".png" => bytesRead >= 8 &&
                      header[0] == 0x89 && header[1] == 0x50 && header[2] == 0x4E && header[3] == 0x47 &&
                      header[4] == 0x0D && header[5] == 0x0A && header[6] == 0x1A && header[7] == 0x0A,
            ".webp" => bytesRead >= 12 &&
                       header[0] == 0x52 && header[1] == 0x49 && header[2] == 0x46 && header[3] == 0x46 &&
                       header[8] == 0x57 && header[9] == 0x45 && header[10] == 0x42 && header[11] == 0x50,
            _ => false
        };
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = "Owner")]
    [ProducesResponseType(typeof(ApiResponse<EquipmentDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<EquipmentDto>>> Update(int id, [FromBody] UpdateEquipmentRequestDto request, CancellationToken cancellationToken)
    {
        var updated = await _equipmentService.UpdateAsync(id, User.GetUserId(), request, cancellationToken);
        return Ok(new ApiResponse<EquipmentDto>(true, "Equipment listing updated.", updated));
    }

    [HttpPatch("{id:int}/availability")]
    [Authorize(Roles = "Owner")]
    [ProducesResponseType(typeof(ApiResponse<EquipmentDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<EquipmentDto>>> SetAvailability(int id, [FromBody] UpdateEquipmentAvailabilityStatusDto request, CancellationToken cancellationToken)
    {
        var updated = await _equipmentService.SetAvailabilityStatusAsync(id, User.GetUserId(), request.Available, cancellationToken);
        return Ok(new ApiResponse<EquipmentDto>(true, request.Available ? "Listing resumed." : "Listing paused.", updated));
    }

    [HttpDelete("{id:int}")]
    [Authorize(Roles = "Owner,Admin")]
    [ProducesResponseType(typeof(ApiResponse<EquipmentDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<EquipmentDto>>> Archive(int id, CancellationToken cancellationToken)
    {
        var archived = await _equipmentService.ArchiveAsync(id, User.GetUserId(), User.GetUserRole(), cancellationToken);
        return Ok(new ApiResponse<EquipmentDto>(true, "Equipment listing archived.", archived));
    }

    [HttpPatch("{id:int}/verify")]
    [Authorize(Roles = "Admin")]
    [ProducesResponseType(typeof(ApiResponse<EquipmentDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<EquipmentDto>>> Verify(int id, [FromBody] VerifyEquipmentRequestDto request, CancellationToken cancellationToken)
    {
        var verified = await _equipmentService.VerifyAsync(id, request, cancellationToken);
        return Ok(new ApiResponse<EquipmentDto>(true, $"Equipment listing {verified.Status.ToLowerInvariant()}.", verified));
    }

    [HttpGet("{id:int}/reviews")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(ApiResponse<IReadOnlyList<ReviewDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<ReviewDto>>>> GetReviews(int id, CancellationToken cancellationToken)
    {
        var reviews = await _reviewService.GetEquipmentReviewsAsync(id, cancellationToken);
        return Ok(new ApiResponse<IReadOnlyList<ReviewDto>>(true, "Equipment reviews retrieved.", reviews));
    }

    [HttpGet("{id:int}/availability-blocks")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(ApiResponse<IReadOnlyList<AvailabilityBlockDto>>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<AvailabilityBlockDto>>>> GetAvailabilityBlocks(int id, CancellationToken cancellationToken)
    {
        var blocks = await _availabilityService.GetByEquipmentAsync(id, cancellationToken);
        return Ok(new ApiResponse<IReadOnlyList<AvailabilityBlockDto>>(true, "Availability blocks retrieved.", blocks));
    }

    [HttpGet("{id:int}/availability/check")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(ApiResponse<AvailabilityCheckResultDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<ApiResponse<AvailabilityCheckResultDto>>> CheckAvailability(
        int id,
        [FromQuery] DateOnly? startDate = null,
        [FromQuery] DateOnly? endDate = null,
        [FromQuery] DateTime? startDateTime = null,
        [FromQuery] DateTime? endDateTime = null,
        CancellationToken cancellationToken = default)
    {
        var check = await _availabilityService.CheckAvailabilityAsync(id, startDate, endDate, startDateTime, endDateTime, cancellationToken);
        return Ok(new ApiResponse<AvailabilityCheckResultDto>(true, check.IsAvailable ? "Equipment is available." : (check.Reason ?? "Unavailable."), check));
    }
}
