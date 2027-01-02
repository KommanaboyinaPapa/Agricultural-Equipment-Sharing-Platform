using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Domain.Common;
using AgriculturalEquipment.Tests.Infrastructure;

namespace AgriculturalEquipment.Tests.Integration;

public class BookingCompletionApiTests : IClassFixture<CustomWebApplicationFactory>
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private readonly CustomWebApplicationFactory _factory;
    private readonly HttpClient _client;

    public BookingCompletionApiTests(CustomWebApplicationFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task AutomaticCompletion_SupportsBothSequences_EnforcesManualGuard_AndPreventsDuplicateHistoryOverHttp()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var owner = await RegisterAsync("FR15 Owner", $"fr15.own.{suffix}@api.test", "Pass@123", "Owner", "Guntur");
        var farmer = await RegisterAsync("FR15 Farmer", $"fr15.frm.{suffix}@api.test", "Pass@123", "Farmer", "Guntur");
        var admin = await LoginAsync(_factory.SeededAdminEmail, _factory.SeededAdminPassword, "Admin");

        var categories = await _client.GetFromJsonAsync<ApiResponse<List<CategoryDto>>>("/api/categories", JsonOptions);
        var categoryId = categories!.Data!.First().Id;

        var eqNoDepId = await CreateAndApproveEquipmentAsync(owner.Token, admin.Token, categoryId, $"ZeroDep FR15 {suffix}", 2000m, 0m);
        var eqWithDepId = await CreateAndApproveEquipmentAsync(owner.Token, admin.Token, categoryId, $"Deposit FR15 {suffix}", 2500m, 6000m);

        // --- Sequence A (Return -> Pay -> Auto Complete, 0 deposit) ---
        var seqAStart = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(5));
        var bA = await CreateApproveHandoverAsync(farmer.Token, owner.Token, eqNoDepId, seqAStart, seqAStart);

        SetBearer(owner.Token);
        (await _client.PostAsJsonAsync($"/api/bookings/{bA.Id}/return-inspection", new CreateReturnInspectionRequestDto
        {
            MeterReading = 130m,
            Condition = "Good",
            LateFee = 200m
        })).EnsureSuccessStatusCode();

        // Stays Returned & manual complete rejected with 409 before settlement
        var returnedA = await GetBookingAsync(owner.Token, bA.Id);
        Assert.Equal("Returned", returnedA.Status);
        Assert.Equal(HttpStatusCode.Conflict, (await _client.PostAsync($"/api/bookings/{bA.Id}/complete", null)).StatusCode);

        // Failed mock payment leaves status as Returned
        SetBearer(farmer.Token);
        var failPay = await _client.PostAsJsonAsync("/api/payments/mock", new InitiatePaymentRequestDto
        {
            BookingId = bA.Id,
            Method = "MockCard",
            SimulateFailure = true
        });
        Assert.Equal(HttpStatusCode.Created, failPay.StatusCode);
        Assert.Equal("Returned", (await GetBookingAsync(farmer.Token, bA.Id)).Status);

        // Valid mock payment automatically transitions Returned -> Completed
        var okPayA = await _client.PostAsJsonAsync("/api/payments/mock", new InitiatePaymentRequestDto
        {
            BookingId = bA.Id,
            Method = "MockUPI"
        });
        Assert.Equal(HttpStatusCode.Created, okPayA.StatusCode);

        var completedA = await GetBookingAsync(farmer.Token, bA.Id);
        Assert.Equal("Completed", completedA.Status);
        Assert.Single(completedA.History, h => h.ToStatus == "Completed");

        // Manual complete after auto-completion is idempotent (200 OK, no duplicate Completed history)
        SetBearer(owner.Token);
        Assert.Equal(HttpStatusCode.OK, (await _client.PostAsync($"/api/bookings/{bA.Id}/complete", null)).StatusCode);
        Assert.Single((await GetBookingAsync(owner.Token, bA.Id)).History, h => h.ToStatus == "Completed");

        // --- Sequence B (Pay while InUse -> stays InUse -> Return -> Auto Complete, 0 deposit) ---
        var seqBStart = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(10));
        var bB = await CreateApproveHandoverAsync(farmer.Token, owner.Token, eqNoDepId, seqBStart, seqBStart.AddDays(1));

        SetBearer(farmer.Token);
        (await _client.PostAsJsonAsync("/api/payments/mock", new InitiatePaymentRequestDto
        {
            BookingId = bB.Id,
            Method = "MockUPI"
        })).EnsureSuccessStatusCode();
        Assert.Equal("InUse", (await GetBookingAsync(farmer.Token, bB.Id)).Status);

        // Review rejected while not completed
        Assert.Equal(HttpStatusCode.Conflict, (await _client.PostAsJsonAsync("/api/reviews", new CreateReviewRequestDto
        {
            BookingId = bB.Id,
            Rating = 5,
            Comment = "Too early"
        })).StatusCode);

        SetBearer(owner.Token);
        (await _client.PostAsJsonAsync($"/api/bookings/{bB.Id}/return-inspection", new CreateReturnInspectionRequestDto
        {
            MeterReading = 180m,
            Condition = "Good"
        })).EnsureSuccessStatusCode();

        var completedB = await GetBookingAsync(owner.Token, bB.Id);
        Assert.Equal("Completed", completedB.Status);
        Assert.Single(completedB.History, h => h.ToStatus == "Completed");

        // Eligible review now unlocks immediately
        SetBearer(farmer.Token);
        Assert.Equal(HttpStatusCode.Created, (await _client.PostAsJsonAsync("/api/reviews", new CreateReviewRequestDto
        {
            BookingId = bB.Id,
            Rating = 5,
            Comment = "Auto-completed and ready to review"
        })).StatusCode);

        // --- Deposit booking: Return + Pay -> stays Returned -> Settle Deposit -> Auto Complete ---
        var depStart = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(15));
        var bDep = await CreateApproveHandoverAsync(farmer.Token, owner.Token, eqWithDepId, depStart, depStart);

        SetBearer(owner.Token);
        (await _client.PostAsJsonAsync($"/api/bookings/{bDep.Id}/return-inspection", new CreateReturnInspectionRequestDto
        {
            MeterReading = 60m,
            Condition = "Good",
            LateFee = 500m
        })).EnsureSuccessStatusCode();

        SetBearer(farmer.Token);
        (await _client.PostAsJsonAsync("/api/payments/mock", new InitiatePaymentRequestDto
        {
            BookingId = bDep.Id,
            Method = "MockUPI"
        })).EnsureSuccessStatusCode();

        // Still Returned and manual complete blocked until refundable deposit is settled
        Assert.Equal("Returned", (await GetBookingAsync(farmer.Token, bDep.Id)).Status);
        SetBearer(owner.Token);
        Assert.Equal(HttpStatusCode.Conflict, (await _client.PostAsync($"/api/bookings/{bDep.Id}/complete", null)).StatusCode);

        (await _client.PostAsJsonAsync("/api/payments/deposit-settlement", new DepositSettlementRequestDto
        {
            BookingId = bDep.Id,
            DeductionAmount = 500m,
            Reason = "Late fee settled"
        })).EnsureSuccessStatusCode();

        var completedDep = await GetBookingAsync(owner.Token, bDep.Id);
        Assert.Equal("Completed", completedDep.Status);
        Assert.Single(completedDep.History, h => h.ToStatus == "Completed");
    }

    private async Task<int> CreateAndApproveEquipmentAsync(string ownerToken, string adminToken, int categoryId, string name, decimal rent, decimal deposit)
    {
        SetBearer(ownerToken);
        var createResp = await _client.PostAsJsonAsync("/api/equipment", new CreateEquipmentRequestDto
        {
            Name = name,
            CategoryId = categoryId,
            District = "Guntur",
            BaseRent = rent,
            OperatorFee = 0m,
            Deposit = deposit,
            Description = $"{name} HTTP FR-15 test listing."
        });
        createResp.EnsureSuccessStatusCode();
        var eqId = (await createResp.Content.ReadFromJsonAsync<ApiResponse<EquipmentDto>>(JsonOptions))!.Data!.Id;

        SetBearer(adminToken);
        (await _client.PatchAsJsonAsync($"/api/equipment/{eqId}/verify", new VerifyEquipmentRequestDto { Status = "Approved" }))
            .EnsureSuccessStatusCode();
        return eqId;
    }

    private async Task<BookingDto> CreateApproveHandoverAsync(string farmerToken, string ownerToken, int equipmentId, DateOnly start, DateOnly end)
    {
        SetBearer(farmerToken);
        var createResp = await _client.PostAsJsonAsync("/api/bookings", new CreateBookingRequestDto
        {
            EquipmentId = equipmentId,
            StartDate = start,
            EndDate = end
        });
        createResp.EnsureSuccessStatusCode();
        var bookingId = (await createResp.Content.ReadFromJsonAsync<ApiResponse<BookingDto>>(JsonOptions))!.Data!.Id;

        SetBearer(ownerToken);
        (await _client.PostAsync($"/api/bookings/{bookingId}/approve", null)).EnsureSuccessStatusCode();
        (await _client.PostAsJsonAsync($"/api/bookings/{bookingId}/handover", new CreateHandoverRequestDto
        {
            MeterReading = 50m,
            Condition = "Good"
        })).EnsureSuccessStatusCode();

        return await GetBookingAsync(ownerToken, bookingId);
    }

    private async Task<BookingDto> GetBookingAsync(string token, int bookingId)
    {
        SetBearer(token);
        var resp = await _client.GetFromJsonAsync<ApiResponse<BookingDto>>($"/api/bookings/{bookingId}", JsonOptions);
        return resp!.Data!;
    }

    private async Task<AuthResponseDto> RegisterAsync(string fullName, string email, string password, string role, string district)
    {
        SetBearer(null);
        var response = await _client.PostAsJsonAsync("/api/auth/register", new RegisterRequestDto
        {
            FullName = fullName,
            Email = email,
            Password = password,
            Role = role,
            District = district
        });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<ApiResponse<AuthResponseDto>>(JsonOptions))!.Data!;
    }

    private async Task<AuthResponseDto> LoginAsync(string email, string password, string role)
    {
        SetBearer(null);
        var response = await _client.PostAsJsonAsync("/api/auth/login", new LoginRequestDto
        {
            Email = email,
            Password = password,
            Role = role
        });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<ApiResponse<AuthResponseDto>>(JsonOptions))!.Data!;
    }

    private void SetBearer(string? token)
    {
        _client.DefaultRequestHeaders.Authorization = string.IsNullOrWhiteSpace(token)
            ? null
            : new AuthenticationHeaderValue("Bearer", token);
    }
}
