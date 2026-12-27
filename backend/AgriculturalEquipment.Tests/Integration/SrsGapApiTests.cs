using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Tests.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;

namespace AgriculturalEquipment.Tests.Integration;

public class SrsGapApiTests : IClassFixture<CustomWebApplicationFactory>
{
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };
    private readonly CustomWebApplicationFactory _factory;
    private readonly HttpClient _client;

    public SrsGapApiTests(CustomWebApplicationFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task UploadImage_OwnerDispute_And_JwtDistrictClaim_WorkOverHttp()
    {
        // 1. Register Farmer, Primary Owner, and Unrelated Owner
        var farmerAuth = await RegisterAsync("Dispute Farmer", "disp.farmer@test.local", "Farmer@123", "Farmer", "Guntur");
        var ownerAuth = await RegisterAsync("Dispute Owner", "disp.owner@test.local", "Owner@123", "Owner", "Krishna");
        var unrelatedOwnerAuth = await RegisterAsync("Other Owner", "disp.otherowner@test.local", "Owner@123", "Owner", "Prakasam");

        // Verify JWT contains district claim
        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(farmerAuth.Token);
        Assert.Equal("Guntur", jwt.Claims.FirstOrDefault(c => c.Type == "district")?.Value);

        // 2. Farmer cannot upload equipment image (403)
        SetBearer(farmerAuth.Token);
        using (var farmerForm = CreatePngUploadContent())
        {
            var forbiddenUpload = await _client.PostAsync("/api/equipment/upload-image", farmerForm);
            Assert.Equal(HttpStatusCode.Forbidden, forbiddenUpload.StatusCode);
        }

        // 3. Invalid non-image bytes with .png extension rejected (400)
        SetBearer(ownerAuth.Token);
        using (var badForm = new MultipartFormDataContent())
        {
            var badBytes = new ByteArrayContent("not a real png"u8.ToArray());
            badBytes.Headers.ContentType = new MediaTypeHeaderValue("image/png");
            badForm.Add(badBytes, "file", "spoof.png");

            var badUpload = await _client.PostAsync("/api/equipment/upload-image", badForm);
            Assert.Equal(HttpStatusCode.BadRequest, badUpload.StatusCode);
        }

        // 4. Valid PNG upload succeeds and is served cleanly via static files
        string? uploadedRelativeUrl = null;
        try
        {
            using (var pngForm = CreatePngUploadContent())
            {
                var okUpload = await _client.PostAsync("/api/equipment/upload-image", pngForm);
                Assert.Equal(HttpStatusCode.Created, okUpload.StatusCode);
                var uploadBody = await okUpload.Content.ReadFromJsonAsync<ApiResponse<EquipmentImageUploadDto>>(JsonOptions);
                uploadedRelativeUrl = uploadBody!.Data!.ImageUrl;
                Assert.StartsWith("/uploads/equipment/", uploadedRelativeUrl);
            }

            // Static file is served anonymously
            _client.DefaultRequestHeaders.Authorization = null;
            var staticResp = await _client.GetAsync(uploadedRelativeUrl);
            Assert.Equal(HttpStatusCode.OK, staticResp.StatusCode);

            // 5. Owner creates approved listing & Farmer books it -> Booking Owner CAN raise dispute, unrelated Owner CANNOT
            var categoriesResp = await _client.GetFromJsonAsync<ApiResponse<List<CategoryDto>>>("/api/categories", JsonOptions);
            var tractorCategoryId = categoriesResp!.Data!.First().Id;

            SetBearer(ownerAuth.Token);
            var createEquipResp = await _client.PostAsJsonAsync("/api/equipment", new CreateEquipmentRequestDto
            {
                Name = "Uploaded Image Tractor",
                CategoryId = tractorCategoryId,
                District = "Krishna",
                BaseRent = 2000m,
                OperatorFee = 450m,
                Deposit = 6000m,
                Image = uploadedRelativeUrl,
                Description = "Tractor with uploaded image attachment."
            });
            Assert.Equal(HttpStatusCode.Created, createEquipResp.StatusCode);
            var equip = (await createEquipResp.Content.ReadFromJsonAsync<ApiResponse<EquipmentDto>>(JsonOptions))!.Data!;

            // Admin approves listing
            var adminLoginResp = await _client.PostAsJsonAsync("/api/auth/login", new LoginRequestDto
            {
                Email = _factory.SeededAdminEmail,
                Password = _factory.SeededAdminPassword,
                Role = "Admin"
            });
            adminLoginResp.EnsureSuccessStatusCode();
            var adminToken = (await adminLoginResp.Content.ReadFromJsonAsync<ApiResponse<AuthResponseDto>>(JsonOptions))!.Data!.Token;
            SetBearer(adminToken);
            Assert.Equal(HttpStatusCode.OK, (await _client.PatchAsJsonAsync($"/api/equipment/{equip.Id}/verify", new VerifyEquipmentRequestDto { Status = "Approved" })).StatusCode);

            // Farmer creates booking
            SetBearer(farmerAuth.Token);
            var startDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(5));
            var bookingResp = await _client.PostAsJsonAsync("/api/bookings", new CreateBookingRequestDto
            {
                EquipmentId = equip.Id,
                StartDate = startDate,
                EndDate = startDate.AddDays(1),
                Operator = true
            });
            Assert.Equal(HttpStatusCode.Created, bookingResp.StatusCode);
            var booking = (await bookingResp.Content.ReadFromJsonAsync<ApiResponse<BookingDto>>(JsonOptions))!.Data!;

            // Unrelated owner blocked from raising dispute (403)
            SetBearer(unrelatedOwnerAuth.Token);
            var otherDisputeResp = await _client.PostAsJsonAsync("/api/disputes", new CreateDisputeRequestDto
            {
                BookingId = booking.Id,
                Reason = "Unauthorized third-party owner claim"
            });
            Assert.Equal(HttpStatusCode.Forbidden, otherDisputeResp.StatusCode);

            // Actual equipment owner CAN raise dispute (201)
            SetBearer(ownerAuth.Token);
            var ownerDisputeResp = await _client.PostAsJsonAsync("/api/disputes", new CreateDisputeRequestDto
            {
                BookingId = booking.Id,
                Reason = "Owner reports schedule mismatch with evidence"
            });
            Assert.Equal(HttpStatusCode.Created, ownerDisputeResp.StatusCode);
            var dispute = (await ownerDisputeResp.Content.ReadFromJsonAsync<ApiResponse<DisputeDto>>(JsonOptions))!.Data!;
            Assert.Equal(ownerAuth.User.Id, dispute.RaisedByUserId);
        }
        finally
        {
            if (!string.IsNullOrWhiteSpace(uploadedRelativeUrl))
            {
                var env = _factory.Services.GetRequiredService<IWebHostEnvironment>();
                var webRoot = string.IsNullOrWhiteSpace(env.WebRootPath)
                    ? Path.Combine(env.ContentRootPath, "wwwroot")
                    : env.WebRootPath;
                var filePath = Path.Combine(webRoot, uploadedRelativeUrl.TrimStart('/').Replace('/', Path.DirectorySeparatorChar));
                if (File.Exists(filePath))
                {
                    File.Delete(filePath);
                }
            }
        }
    }

    private static MultipartFormDataContent CreatePngUploadContent()
    {
        // Minimal 1x1 PNG header + bytes
        byte[] pngBytes =
        [
            0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
            0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52
        ];
        var form = new MultipartFormDataContent();
        var content = new ByteArrayContent(pngBytes);
        content.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(content, "file", "tractor-test.png");
        return form;
    }

    private void SetBearer(string token)
        => _client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);

    private async Task<AuthResponseDto> RegisterAsync(string name, string email, string password, string role, string district)
    {
        var resp = await _client.PostAsJsonAsync("/api/auth/register", new RegisterRequestDto
        {
            FullName = name,
            Email = email,
            Password = password,
            Role = role,
            District = district
        });
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<ApiResponse<AuthResponseDto>>(JsonOptions))!.Data!;
    }
}
