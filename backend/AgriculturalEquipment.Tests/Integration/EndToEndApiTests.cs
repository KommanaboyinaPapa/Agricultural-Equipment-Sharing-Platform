using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Tests.Infrastructure;

namespace AgriculturalEquipment.Tests.Integration;

public class EndToEndApiTests : IClassFixture<CustomWebApplicationFactory>
{
    private readonly HttpClient _client;
    private readonly CustomWebApplicationFactory _factory;
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public EndToEndApiTests(CustomWebApplicationFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    private void SetBearer(string token)
        => _client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);

    private void ClearBearer()
        => _client.DefaultRequestHeaders.Authorization = null;

    [Fact]
    public async Task Swagger_And_Health_AreAccessibleAnonymously()
    {
        ClearBearer();
        var health = await _client.GetAsync("/api/health");
        Assert.Equal(HttpStatusCode.OK, health.StatusCode);

        var swagger = await _client.GetAsync("/swagger/v1/swagger.json");
        Assert.Equal(HttpStatusCode.OK, swagger.StatusCode);
        var doc = await swagger.Content.ReadAsStringAsync();
        Assert.Contains("Agricultural Equipment Sharing Platform API", doc);
        Assert.Contains("/api/bookings", doc);

        var swaggerUi = await _client.GetAsync("/swagger/index.html");
        Assert.Equal(HttpStatusCode.OK, swaggerUi.StatusCode);
    }

    [Fact]
    public async Task FullApiWorkflow_EnforcesAuthRolesIdor_AndExecutesBookingPaymentReviewDisputeDashboards()
    {
        // 1. Unauthenticated access blocked
        ClearBearer();
        Assert.Equal(HttpStatusCode.Unauthorized, (await _client.GetAsync("/api/bookings/farmer")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _client.GetAsync("/api/dashboards/admin")).StatusCode);

        // 2. Register Owner 1, Owner 2, Farmer 1, Farmer 2
        var owner1Auth = await RegisterAsync("Owner One", "owner1@api.test", "Secret@123", "Owner", "Pune");
        var owner2Auth = await RegisterAsync("Owner Two", "owner2@api.test", "Secret@123", "Owner", "Nagpur");
        var farmer1Auth = await RegisterAsync("Farmer One", "farmer1@api.test", "Secret@123", "Farmer", "Nashik");
        var farmer2Auth = await RegisterAsync("Farmer Two", "farmer2@api.test", "Secret@123", "Farmer", "Nashik");

        // Admin self-registration blocked
        var adminRegResp = await _client.PostAsJsonAsync("/api/auth/register", new RegisterRequestDto
        {
            FullName = "Fake Admin",
            Email = "fakeadmin@api.test",
            Password = "Secret@123",
            Role = "Admin"
        });
        Assert.Equal(HttpStatusCode.BadRequest, adminRegResp.StatusCode);

        // Login Admin
        var adminAuth = await LoginAsync(_factory.SeededAdminEmail, _factory.SeededAdminPassword, "Admin");

        // 3. Role-based authorization checks
        SetBearer(farmer1Auth.Token);
        Assert.Equal(HttpStatusCode.Forbidden, (await _client.GetAsync("/api/dashboards/owner")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await _client.GetAsync("/api/dashboards/admin")).StatusCode);

        // 4. Logout revokes JWT immediately
        var logoutResp = await _client.PostAsync("/api/auth/logout", null);
        Assert.Equal(HttpStatusCode.OK, logoutResp.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _client.GetAsync("/api/auth/me")).StatusCode);

        // Re-login Farmer 1
        farmer1Auth = await LoginAsync("farmer1@api.test", "Secret@123", "Farmer");

        // 5. Fetch seeded categories & create equipment as Owner 1
        var catRes = await _client.GetFromJsonAsync<ApiResponse<List<CategoryDto>>>("/api/categories", JsonOptions);
        Assert.NotNull(catRes?.Data);
        var tractorCatId = catRes!.Data!.First(c => c.Name == "Tractors").Id;

        SetBearer(owner1Auth.Token);
        var createEqResp = await _client.PostAsJsonAsync("/api/equipment", new CreateEquipmentRequestDto
        {
            Name = "Swaraj 744 FE Tractor",
            CategoryId = tractorCatId,
            District = "Nashik",
            BaseRent = 2000m,
            OperatorFee = 500m,
            Deposit = 6000m,
            Description = "48 HP tractor for ploughing and rotavator tasks.",
            Specifications = new Dictionary<string, string> { ["Power"] = "48 HP" }
        });
        Assert.Equal(HttpStatusCode.Created, createEqResp.StatusCode);
        var eqBody = await createEqResp.Content.ReadFromJsonAsync<ApiResponse<EquipmentDto>>(JsonOptions);
        var equipmentId = eqBody!.Data!.Id;
        Assert.Equal("Pending", eqBody.Data.Status);

        // IDOR: Owner 2 cannot edit Owner 1's equipment
        SetBearer(owner2Auth.Token);
        var idorEditResp = await _client.PutAsJsonAsync($"/api/equipment/{equipmentId}", new UpdateEquipmentRequestDto
        {
            Name = "Hijacked",
            CategoryId = tractorCatId,
            District = "Pune",
            BaseRent = 100m,
            OperatorFee = 0m,
            Deposit = 0m,
            Description = "Invalid edit"
        });
        Assert.Equal(HttpStatusCode.Forbidden, idorEditResp.StatusCode);

        // Public search must NOT expose Pending equipment
        ClearBearer();
        var publicBeforeApproval = await _client.GetFromJsonAsync<ApiResponse<PagedResult<EquipmentDto>>>("/api/equipment?query=Swaraj", JsonOptions);
        Assert.Equal(0, publicBeforeApproval!.Data!.TotalCount);

        // Admin approves equipment -> now appears in public search
        SetBearer(adminAuth.Token);
        var verifyResp = await _client.PatchAsJsonAsync($"/api/equipment/{equipmentId}/verify", new VerifyEquipmentRequestDto
        {
            Status = "Approved",
            Notes = "Verified registration"
        });
        Assert.Equal(HttpStatusCode.OK, verifyResp.StatusCode);

        ClearBearer();
        var publicAfterApproval = await _client.GetFromJsonAsync<ApiResponse<PagedResult<EquipmentDto>>>("/api/equipment?query=Swaraj&district=Nashik", JsonOptions);
        Assert.Equal(1, publicAfterApproval!.Data!.TotalCount);

        // 6. Owner 1 adds maintenance blackout
        SetBearer(owner1Auth.Token);
        var blackoutStart = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(40));
        var blackoutEnd = blackoutStart.AddDays(2);
        var blockResp = await _client.PostAsJsonAsync("/api/availability", new CreateAvailabilityBlockRequestDto
        {
            EquipmentId = equipmentId,
            StartDate = blackoutStart,
            EndDate = blackoutEnd,
            BlockType = "Maintenance",
            Reason = "Hydraulic service"
        });
        Assert.Equal(HttpStatusCode.Created, blockResp.StatusCode);

        // Farmer 1 tries booking during blackout -> 409 Conflict
        SetBearer(farmer1Auth.Token);
        var blackoutBookingResp = await _client.PostAsJsonAsync("/api/bookings", new CreateBookingRequestDto
        {
            EquipmentId = equipmentId,
            StartDate = blackoutStart,
            EndDate = blackoutEnd,
            Operator = false
        });
        Assert.Equal(HttpStatusCode.Conflict, blackoutBookingResp.StatusCode);

        // Farmer 1 creates valid booking
        var bookStart = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(15));
        var bookEnd = bookStart.AddDays(1); // 2 days: 4000 + 1000 + 6000 = 11000
        var bookingResp = await _client.PostAsJsonAsync("/api/bookings", new CreateBookingRequestDto
        {
            EquipmentId = equipmentId,
            StartDate = bookStart,
            EndDate = bookEnd,
            Operator = true
        });
        Assert.Equal(HttpStatusCode.Created, bookingResp.StatusCode);
        var booking = (await bookingResp.Content.ReadFromJsonAsync<ApiResponse<BookingDto>>(JsonOptions))!.Data!;
        Assert.Equal(11000m, booking.Total);

        // Farmer 2 IDOR: cannot view or pay Farmer 1's booking
        SetBearer(farmer2Auth.Token);
        Assert.Equal(HttpStatusCode.Forbidden, (await _client.GetAsync($"/api/bookings/{booking.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await _client.PostAsJsonAsync("/api/payments/mock", new InitiatePaymentRequestDto { BookingId = booking.Id, Method = "UPI" })).StatusCode);

        // Farmer 2 overlapping booking -> 409 Conflict
        var overlapResp = await _client.PostAsJsonAsync("/api/bookings", new CreateBookingRequestDto
        {
            EquipmentId = equipmentId,
            StartDate = bookStart,
            EndDate = bookEnd,
            Operator = false
        });
        Assert.Equal(HttpStatusCode.Conflict, overlapResp.StatusCode);

        // 7. Owner 1 approves -> handover -> return inspection -> completes
        SetBearer(owner1Auth.Token);
        Assert.Equal(HttpStatusCode.OK, (await _client.PostAsync($"/api/bookings/{booking.Id}/approve", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await _client.PostAsJsonAsync($"/api/bookings/{booking.Id}/handover", new CreateHandoverRequestDto
        {
            MeterReading = 50m,
            Condition = "Good",
            Notes = "Clean unit"
        })).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await _client.PostAsJsonAsync($"/api/bookings/{booking.Id}/return-inspection", new CreateReturnInspectionRequestDto
        {
            MeterReading = 90m,
            Condition = "Good",
            LateFee = 300m
        })).StatusCode);
        // FR-15: Manual completion before final payment settlement must fail
        Assert.Equal(HttpStatusCode.Conflict, (await _client.PostAsync($"/api/bookings/{booking.Id}/complete", null)).StatusCode);

        // 8. Farmer 1 pays & blocks duplicate payment, Owner settles deposit (auto-completes booking), Farmer submits review & dispute
        SetBearer(farmer1Auth.Token);
        var payResp = await _client.PostAsJsonAsync("/api/payments/mock", new InitiatePaymentRequestDto
        {
            BookingId = booking.Id,
            Method = "UPI"
        });
        Assert.Equal(HttpStatusCode.Created, payResp.StatusCode);

        var dupPayResp = await _client.PostAsJsonAsync("/api/payments/mock", new InitiatePaymentRequestDto
        {
            BookingId = booking.Id,
            Method = "UPI"
        });
        Assert.Equal(HttpStatusCode.Conflict, dupPayResp.StatusCode);

        SetBearer(owner1Auth.Token);
        var settleResp = await _client.PostAsJsonAsync("/api/payments/deposit-settlement", new DepositSettlementRequestDto
        {
            BookingId = booking.Id
        });
        Assert.Equal(HttpStatusCode.Created, settleResp.StatusCode);

        // Idempotent manual complete returns OK after auto-completion without duplicating history
        var completeResp = await _client.PostAsync($"/api/bookings/{booking.Id}/complete", null);
        Assert.Equal(HttpStatusCode.OK, completeResp.StatusCode);

        SetBearer(farmer1Auth.Token);

        var revResp = await _client.PostAsJsonAsync("/api/reviews", new CreateReviewRequestDto
        {
            BookingId = booking.Id,
            Rating = 5,
            Comment = "Smooth tractor performance"
        });
        Assert.Equal(HttpStatusCode.Created, revResp.StatusCode);

        var dispResp = await _client.PostAsJsonAsync("/api/disputes", new CreateDisputeRequestDto
        {
            BookingId = booking.Id,
            Reason = "Clarifying late fee calculation",
            EvidenceUrls = ["https://example.com/receipt.png"]
        });
        Assert.Equal(HttpStatusCode.Created, dispResp.StatusCode);
        var dispute = (await dispResp.Content.ReadFromJsonAsync<ApiResponse<DisputeDto>>(JsonOptions))!.Data!;

        // 9. Admin resolves dispute and reads Admin Dashboard
        SetBearer(adminAuth.Token);
        var resolveResp = await _client.PatchAsJsonAsync($"/api/disputes/{dispute.Id}", new UpdateDisputeRequestDto
        {
            Status = "Resolved",
            ResolutionNotes = "Fee verified and upheld."
        });
        Assert.Equal(HttpStatusCode.OK, resolveResp.StatusCode);

        var adminDashResp = await _client.GetFromJsonAsync<ApiResponse<AdminDashboardDto>>("/api/dashboards/admin", JsonOptions);
        Assert.True(adminDashResp!.Data!.TotalUsers >= 5);
        Assert.Equal(1, adminDashResp.Data.CompletedBookings);
        Assert.Equal(1, adminDashResp.Data.ResolvedDisputes);
    }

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
        var body = await resp.Content.ReadFromJsonAsync<ApiResponse<AuthResponseDto>>(JsonOptions);
        return body!.Data!;
    }

    private async Task<AuthResponseDto> LoginAsync(string email, string password, string role)
    {
        var resp = await _client.PostAsJsonAsync("/api/auth/login", new LoginRequestDto
        {
            Email = email,
            Password = password,
            Role = role
        });
        resp.EnsureSuccessStatusCode();
        var body = await resp.Content.ReadFromJsonAsync<ApiResponse<AuthResponseDto>>(JsonOptions);
        return body!.Data!;
    }
}
