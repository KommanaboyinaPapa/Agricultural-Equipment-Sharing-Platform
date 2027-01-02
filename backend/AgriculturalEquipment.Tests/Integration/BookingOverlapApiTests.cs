using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Domain.Common;
using AgriculturalEquipment.Tests.Infrastructure;

namespace AgriculturalEquipment.Tests.Integration;

public class BookingOverlapApiTests : IClassFixture<CustomWebApplicationFactory>
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private readonly CustomWebApplicationFactory _factory;
    private readonly HttpClient _client;

    public BookingOverlapApiTests(CustomWebApplicationFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task AvailabilityCheck_PublicSearch_And_BookingEndpoints_EnforceConsistentDailyOverlapAndPricingOverHttp()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var owner = await RegisterAsync("Overlap Owner", $"own.{suffix}@api.test", "Pass@123", "Owner", "Guntur");
        var farmer1 = await RegisterAsync("Overlap Farmer1", $"f1.{suffix}@api.test", "Pass@123", "Farmer", "Guntur");
        var farmer2 = await RegisterAsync("Overlap Farmer2", $"f2.{suffix}@api.test", "Pass@123", "Farmer", "Guntur");
        var admin = await LoginAsync(_factory.SeededAdminEmail, _factory.SeededAdminPassword, "Admin");

        var categories = await _client.GetFromJsonAsync<ApiResponse<List<CategoryDto>>>("/api/categories", JsonOptions);
        var categoryId = categories!.Data!.First().Id;

        SetBearer(owner.Token);
        var eqResp = await _client.PostAsJsonAsync("/api/equipment", new CreateEquipmentRequestDto
        {
            Name = $"Reconciled Harvester {suffix}",
            CategoryId = categoryId,
            District = "Guntur",
            BaseRent = 2500m,
            OperatorFee = 500m,
            Deposit = 5000m,
            Description = "Calendar-date checkout boundary verification harvester."
        });
        eqResp.EnsureSuccessStatusCode();
        var equipmentId = (await eqResp.Content.ReadFromJsonAsync<ApiResponse<EquipmentDto>>(JsonOptions))!.Data!.Id;

        SetBearer(admin.Token);
        (await _client.PatchAsJsonAsync($"/api/equipment/{equipmentId}/verify", new VerifyEquipmentRequestDto { Status = "Approved" }))
            .EnsureSuccessStatusCode();

        // Book [d+20 .. d+22] -> 3 occupied days (7500 + 5000 = 12500), checkout boundary = d+23
        var start = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(20));
        var end = start.AddDays(2);
        var checkoutDay = BookingOverlapRules.GetCheckoutBoundary(end);

        SetBearer(farmer1.Token);
        var b1Resp = await _client.PostAsJsonAsync("/api/bookings", new CreateBookingRequestDto
        {
            EquipmentId = equipmentId,
            StartDate = start,
            EndDate = end,
            Operator = false
        });
        Assert.Equal(HttpStatusCode.Created, b1Resp.StatusCode);
        var b1 = (await b1Resp.Content.ReadFromJsonAsync<ApiResponse<BookingDto>>(JsonOptions))!.Data!;
        Assert.Equal(3, b1.Days);
        Assert.Equal(12500m, b1.Total);

        SetBearer(owner.Token);
        Assert.Equal(HttpStatusCode.OK, (await _client.PostAsync($"/api/bookings/{b1.Id}/approve", null)).StatusCode);

        // Public availability check: shared final occupied day [end..end+1] is unavailable; [checkoutDay..checkoutDay+1] is available
        _client.DefaultRequestHeaders.Authorization = null;
        var touchingEndCheck = await _client.GetFromJsonAsync<ApiResponse<AvailabilityCheckResultDto>>(
            $"/api/equipment/{equipmentId}/availability/check?startDate={end:yyyy-MM-dd}&endDate={end.AddDays(1):yyyy-MM-dd}", JsonOptions);
        Assert.False(touchingEndCheck!.Data!.IsAvailable);

        var sameDayOccupiedCheck = await _client.GetFromJsonAsync<ApiResponse<AvailabilityCheckResultDto>>(
            $"/api/equipment/{equipmentId}/availability/check?startDate={end:yyyy-MM-dd}&endDate={end:yyyy-MM-dd}", JsonOptions);
        Assert.False(sameDayOccupiedCheck!.Data!.IsAvailable);

        var adjacentCheck = await _client.GetFromJsonAsync<ApiResponse<AvailabilityCheckResultDto>>(
            $"/api/equipment/{equipmentId}/availability/check?startDate={checkoutDay:yyyy-MM-dd}&endDate={checkoutDay.AddDays(1):yyyy-MM-dd}", JsonOptions);
        Assert.True(adjacentCheck!.Data!.IsAvailable);

        // Public equipment search: excluded on occupied range and final occupied day, included on checkout boundary [checkoutDay..checkoutDay+1]
        var searchOverlap = await _client.GetFromJsonAsync<ApiResponse<PagedResult<EquipmentDto>>>(
            $"/api/equipment?query={suffix}&startDate={start:yyyy-MM-dd}&endDate={end:yyyy-MM-dd}", JsonOptions);
        Assert.Equal(0, searchOverlap!.Data!.TotalCount);

        var searchFinalDay = await _client.GetFromJsonAsync<ApiResponse<PagedResult<EquipmentDto>>>(
            $"/api/equipment?query={suffix}&startDate={end:yyyy-MM-dd}&endDate={end:yyyy-MM-dd}", JsonOptions);
        Assert.Equal(0, searchFinalDay!.Data!.TotalCount);

        var searchAdjacent = await _client.GetFromJsonAsync<ApiResponse<PagedResult<EquipmentDto>>>(
            $"/api/equipment?query={suffix}&startDate={checkoutDay:yyyy-MM-dd}&endDate={checkoutDay.AddDays(1):yyyy-MM-dd}", JsonOptions);
        Assert.Equal(1, searchAdjacent!.Data!.TotalCount);

        // Farmer 2 booking starting on occupied final day [end..end+1] rejected with 409; adjacent [checkoutDay..checkoutDay] same-day (1 day = 3000+5000 = 8000) succeeds (201)
        SetBearer(farmer2.Token);
        var conflictPost = await _client.PostAsJsonAsync("/api/bookings", new CreateBookingRequestDto
        {
            EquipmentId = equipmentId,
            StartDate = end,
            EndDate = end.AddDays(1)
        });
        Assert.Equal(HttpStatusCode.Conflict, conflictPost.StatusCode);

        var adjacentSameDayPost = await _client.PostAsJsonAsync("/api/bookings", new CreateBookingRequestDto
        {
            EquipmentId = equipmentId,
            StartDate = checkoutDay,
            EndDate = checkoutDay,
            Operator = true
        });
        Assert.Equal(HttpStatusCode.Created, adjacentSameDayPost.StatusCode);
        var b2 = (await adjacentSameDayPost.Content.ReadFromJsonAsync<ApiResponse<BookingDto>>(JsonOptions))!.Data!;
        Assert.Equal(1, b2.Days);
        Assert.Equal(8000m, b2.Total);
    }

    [Fact]
    public async Task HourlyBooking_PriceBreakdown_AvailabilityCheck_AndOverlapRejection_WorkOverHttp()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var owner = await RegisterAsync("Hourly Owner", $"hown.{suffix}@api.test", "Pass@123", "Owner", "Guntur");
        var farmer1 = await RegisterAsync("Hourly Farmer1", $"hf1.{suffix}@api.test", "Pass@123", "Farmer", "Guntur");
        var farmer2 = await RegisterAsync("Hourly Farmer2", $"hf2.{suffix}@api.test", "Pass@123", "Farmer", "Guntur");
        var admin = await LoginAsync(_factory.SeededAdminEmail, _factory.SeededAdminPassword, "Admin");

        var categories = await _client.GetFromJsonAsync<ApiResponse<List<CategoryDto>>>("/api/categories", JsonOptions);
        var categoryId = categories!.Data!.First().Id;

        SetBearer(owner.Token);
        var eqResp = await _client.PostAsJsonAsync("/api/equipment", new CreateEquipmentRequestDto
        {
            Name = $"Hourly Sprayer {suffix}",
            CategoryId = categoryId,
            District = "Guntur",
            BaseRent = 500m,
            OperatorFee = 100m,
            Deposit = 1500m,
            RentalUnit = "Hourly",
            Description = "Hourly agricultural boom sprayer over HTTP."
        });
        Assert.Equal(HttpStatusCode.Created, eqResp.StatusCode);
        var eq = (await eqResp.Content.ReadFromJsonAsync<ApiResponse<EquipmentDto>>(JsonOptions))!.Data!;
        Assert.Equal("Hourly", eq.RentalUnit);

        SetBearer(admin.Token);
        (await _client.PatchAsJsonAsync($"/api/equipment/{eq.Id}/verify", new VerifyEquipmentRequestDto { Status = "Approved" }))
            .EnsureSuccessStatusCode();

        // Filter catalog by rentalUnit=Hourly
        _client.DefaultRequestHeaders.Authorization = null;
        var filtered = await _client.GetFromJsonAsync<ApiResponse<PagedResult<EquipmentDto>>>(
            $"/api/equipment?query={suffix}&rentalUnit=Hourly", JsonOptions);
        Assert.Equal(1, filtered!.Data!.TotalCount);
        Assert.Equal("Hourly", filtered.Data.Items[0].RentalUnit);

        var startDt = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(12)).ToDateTime(new TimeOnly(9, 0));
        var endDt = startDt.AddHours(4); // 4 hours: 2000 + 400 + 1500 = 3900

        // Price breakdown endpoint with startDateTime & endDateTime
        var bdResp = await _client.GetFromJsonAsync<ApiResponse<BookingPriceBreakdownDto>>(
            $"/api/bookings/price-breakdown?equipmentId={eq.Id}&startDateTime={startDt:yyyy-MM-ddTHH:mm:ss}&endDateTime={endDt:yyyy-MM-ddTHH:mm:ss}&includeOperator=true",
            JsonOptions);
        Assert.Equal("Hourly", bdResp!.Data!.RentalUnit);
        Assert.Equal(4m, bdResp.Data.DurationUnits);
        Assert.Equal(3900m, bdResp.Data.Total);

        // Create booking [09:00 .. 13:00)
        SetBearer(farmer1.Token);
        var createResp = await _client.PostAsJsonAsync("/api/bookings", new CreateBookingRequestDto
        {
            EquipmentId = eq.Id,
            StartDateTime = startDt,
            EndDateTime = endDt,
            Operator = true
        });
        Assert.Equal(HttpStatusCode.Created, createResp.StatusCode);
        var b1 = (await createResp.Content.ReadFromJsonAsync<ApiResponse<BookingDto>>(JsonOptions))!.Data!;
        Assert.Equal("Hourly", b1.RentalUnit);
        Assert.Equal(4m, b1.DurationUnits);
        Assert.Equal(3900m, b1.Total);

        // Overlap check rejects [11:00 .. 14:00), allows adjacent [13:00 .. 16:00)
        _client.DefaultRequestHeaders.Authorization = null;
        var badCheck = await _client.GetFromJsonAsync<ApiResponse<AvailabilityCheckResultDto>>(
            $"/api/equipment/{eq.Id}/availability/check?startDateTime={startDt.AddHours(2):yyyy-MM-ddTHH:mm:ss}&endDateTime={endDt.AddHours(1):yyyy-MM-ddTHH:mm:ss}",
            JsonOptions);
        Assert.False(badCheck!.Data!.IsAvailable);

        var okCheck = await _client.GetFromJsonAsync<ApiResponse<AvailabilityCheckResultDto>>(
            $"/api/equipment/{eq.Id}/availability/check?startDateTime={endDt:yyyy-MM-ddTHH:mm:ss}&endDateTime={endDt.AddHours(3):yyyy-MM-ddTHH:mm:ss}",
            JsonOptions);
        Assert.True(okCheck!.Data!.IsAvailable);

        // Farmer 2 overlapping booking rejected with 409; adjacent [13:00 .. 16:00) accepted (201)
        SetBearer(farmer2.Token);
        var overlapPost = await _client.PostAsJsonAsync("/api/bookings", new CreateBookingRequestDto
        {
            EquipmentId = eq.Id,
            StartDateTime = startDt.AddHours(2),
            EndDateTime = endDt.AddHours(1)
        });
        Assert.Equal(HttpStatusCode.Conflict, overlapPost.StatusCode);

        var adjPost = await _client.PostAsJsonAsync("/api/bookings", new CreateBookingRequestDto
        {
            EquipmentId = eq.Id,
            StartDateTime = endDt,
            EndDateTime = endDt.AddHours(3)
        });
        Assert.Equal(HttpStatusCode.Created, adjPost.StatusCode);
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

    private async Task<AuthResponseDto> LoginAsync(string email, string password, string role)
    {
        var resp = await _client.PostAsJsonAsync("/api/auth/login", new LoginRequestDto
        {
            Email = email,
            Password = password,
            Role = role
        });
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<ApiResponse<AuthResponseDto>>(JsonOptions))!.Data!;
    }
}
