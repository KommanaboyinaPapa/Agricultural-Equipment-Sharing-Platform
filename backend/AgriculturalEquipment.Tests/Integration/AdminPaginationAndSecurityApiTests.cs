using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Tests.Infrastructure;
using Microsoft.AspNetCore.Hosting;

namespace AgriculturalEquipment.Tests.Integration;

public class AdminPaginationAndSecurityApiTests : IClassFixture<CustomWebApplicationFactory>
{
    private readonly CustomWebApplicationFactory _factory;
    private readonly HttpClient _client;
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public AdminPaginationAndSecurityApiTests(CustomWebApplicationFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task SecurityHeaders_ArePresent_OnApiResponses()
    {
        var resp = await _client.GetAsync("/api/health");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);

        Assert.Equal("nosniff", resp.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("DENY", resp.Headers.GetValues("X-Frame-Options").Single());
        Assert.Equal("strict-origin-when-cross-origin", resp.Headers.GetValues("Referrer-Policy").Single());
        Assert.Equal("camera=(), microphone=(), geolocation=()", resp.Headers.GetValues("Permissions-Policy").Single());
        Assert.Equal("default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'", resp.Headers.GetValues("Content-Security-Policy").Single());
    }

    [Fact]
    public async Task Swagger_IsDisabled_WhenConfiguredFalse_And_CorsOmitsAllowCredentials()
    {
        using var prodLikeFactory = _factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Swagger:Enabled", "false");
        });
        using var client = prodLikeFactory.CreateClient();

        var swaggerResp = await client.GetAsync("/swagger/v1/swagger.json");
        Assert.Equal(HttpStatusCode.NotFound, swaggerResp.StatusCode);

        using var corsReq = new HttpRequestMessage(HttpMethod.Get, "/api/health");
        corsReq.Headers.Add("Origin", "http://localhost:4200");
        var corsResp = await client.SendAsync(corsReq);
        Assert.Equal(HttpStatusCode.OK, corsResp.StatusCode);
        Assert.True(corsResp.Headers.TryGetValues("Access-Control-Allow-Origin", out var origins));
        Assert.Equal("http://localhost:4200", origins!.Single());
        Assert.False(corsResp.Headers.Contains("Access-Control-Allow-Credentials"));
    }

    [Fact]
    public async Task AdminPagedEndpoints_RequireAdminRole_AndReturnPagedMetadata()
    {
        // Unauthenticated -> 401
        _client.DefaultRequestHeaders.Authorization = null;
        Assert.Equal(HttpStatusCode.Unauthorized, (await _client.GetAsync("/api/equipment/admin/paged")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _client.GetAsync("/api/bookings/admin/paged")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _client.GetAsync("/api/payments/admin/paged")).StatusCode);

        // Farmer -> 403
        var farmerResp = await _client.PostAsJsonAsync("/api/auth/register", new RegisterRequestDto
        {
            FullName = "Paged Farmer",
            Email = $"paged.farmer.{Guid.NewGuid():N}@api.test",
            Password = "Password@123",
            Role = "Farmer",
            District = "Guntur",
            PhoneNumber = "+91 98480-11223"
        });
        Assert.Equal(HttpStatusCode.Created, farmerResp.StatusCode);
        var farmerToken = (await farmerResp.Content.ReadFromJsonAsync<ApiResponse<AuthResponseDto>>(JsonOptions))!.Data!.Token;
        _client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", farmerToken);
        Assert.Equal(HttpStatusCode.Forbidden, (await _client.GetAsync("/api/equipment/admin/paged")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await _client.GetAsync("/api/bookings/admin/paged")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await _client.GetAsync("/api/payments/admin/paged")).StatusCode);

        // Invalid phone on register -> 400
        var badPhoneResp = await _client.PostAsJsonAsync("/api/auth/register", new RegisterRequestDto
        {
            FullName = "Bad Phone",
            Email = $"bad.phone.{Guid.NewGuid():N}@api.test",
            Password = "Password@123",
            Role = "Farmer",
            PhoneNumber = "abc123"
        });
        Assert.Equal(HttpStatusCode.BadRequest, badPhoneResp.StatusCode);

        // Admin -> 200 with pageSize clamped to 100
        var adminLogin = await _client.PostAsJsonAsync("/api/auth/login", new LoginRequestDto
        {
            Email = _factory.SeededAdminEmail,
            Password = _factory.SeededAdminPassword,
            Role = "Admin"
        });
        adminLogin.EnsureSuccessStatusCode();
        var adminToken = (await adminLogin.Content.ReadFromJsonAsync<ApiResponse<AuthResponseDto>>(JsonOptions))!.Data!.Token;
        _client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminToken);

        var eqPaged = await _client.GetFromJsonAsync<ApiResponse<PagedResult<EquipmentDto>>>("/api/equipment/admin/paged?page=1&pageSize=500", JsonOptions);
        Assert.True(eqPaged!.Success);
        Assert.Equal(1, eqPaged.Data!.Page);
        Assert.Equal(100, eqPaged.Data.PageSize);
        Assert.True(eqPaged.Data.TotalPages >= 1);

        var bkPaged = await _client.GetFromJsonAsync<ApiResponse<PagedResult<BookingDto>>>("/api/bookings/admin/paged?page=0&pageSize=0", JsonOptions);
        Assert.True(bkPaged!.Success);
        Assert.Equal(1, bkPaged.Data!.Page);
        Assert.Equal(1, bkPaged.Data.PageSize);

        var payPaged = await _client.GetFromJsonAsync<ApiResponse<PagedResult<PaymentRecordDto>>>("/api/payments/admin/paged?paymentType=BookingPayment&page=1&pageSize=20", JsonOptions);
        Assert.True(payPaged!.Success);
        Assert.Equal(1, payPaged.Data!.Page);
        Assert.Equal(20, payPaged.Data.PageSize);
    }

    [Fact]
    public async Task AuthEndpoints_EnforceRateLimit_Returning429WithJsonPayload()
    {
        using var rateFactory = _factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("RateLimiting:AuthPermitLimit", "2");
        });
        using var client = rateFactory.CreateClient();

        var loginPayload = new LoginRequestDto { Email = "nonexistent@api.test", Password = "WrongPassword1" };
        var r1 = await client.PostAsJsonAsync("/api/auth/login", loginPayload);
        var r2 = await client.PostAsJsonAsync("/api/auth/login", loginPayload);
        var r3 = await client.PostAsJsonAsync("/api/auth/login", loginPayload);

        Assert.NotEqual(HttpStatusCode.TooManyRequests, r1.StatusCode);
        Assert.NotEqual(HttpStatusCode.TooManyRequests, r2.StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, r3.StatusCode);

        var body = await r3.Content.ReadFromJsonAsync<ApiResponse<object>>(JsonOptions);
        Assert.NotNull(body);
        Assert.False(body!.Success);
        Assert.Equal("RATE_LIMITED", body.ErrorCode);
    }
}
