using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Services;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AgriculturalEquipment.Tests.Unit;

public class BookingCancellationFr11Tests
{
    [Fact]
    public async Task CancelAsync_EnforcesPendingOrApproved_BeforeStartDateTime_AuthorizesCorrectUsers_CreatesRefund_AndFreesAvailability()
    {
        using var db = new SqliteUnitContext();
        var (farmer, owner, admin, category, equipment) = await db.SeedCoreDataAsync();

        var unrelatedUser = new User
        {
            FullName = "Unrelated Farmer",
            Email = "unrelated.cancel@fr11.local",
            PasswordHash = new BCryptPasswordHasher().HashPassword("Pass@123"),
            Role = UserRole.Farmer,
            District = "Guntur",
            IsActive = true
        };
        await db.Context.Users.AddAsync(unrelatedUser);
        await db.Context.SaveChangesAsync();

        var bookings = new BookingService(db.UnitOfWork);
        var payments = new PaymentService(db.UnitOfWork);
        var availability = new AvailabilityService(db.UnitOfWork);

        var futureStart = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(6));
        var futureEnd = futureStart.AddDays(1);

        // 1. Paid Approved booking strictly before start -> cancelled by Farmer -> DepositRefund created + slot freed
        var paidApproved = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = futureStart,
            EndDate = futureEnd,
            Operator = false
        });
        await bookings.ApproveAsync(paidApproved.Id, owner.Id);
        await payments.InitiateMockPaymentAsync(farmer.Id, new InitiatePaymentRequestDto
        {
            BookingId = paidApproved.Id,
            Method = "UPI"
        });

        // Unrelated user cannot cancel -> ForbiddenException
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            bookings.CancelAsync(paidApproved.Id, unrelatedUser.Id, UserRole.Farmer, "Unauthorized cancel"));

        var cancelled = await bookings.CancelAsync(paidApproved.Id, farmer.Id, UserRole.Farmer, "Schedule moved");
        Assert.Equal("Cancelled", cancelled.Status);
        Assert.Equal("Schedule moved", cancelled.CancellationReason);
        Assert.Contains(cancelled.History, h => h.ToStatus == "Cancelled" && h.FromStatus == "Approved");

        var paymentLogs = await payments.GetBookingPaymentsAsync(paidApproved.Id, farmer.Id, UserRole.Farmer);
        Assert.Contains(paymentLogs, p => p.PaymentType == "DepositRefund" && p.Status == "Refunded" && p.Amount == paidApproved.Total);

        // Duplicate cancellation rejected
        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CancelAsync(paidApproved.Id, farmer.Id, UserRole.Farmer, "Second cancel"));

        // Freed range is bookable again
        Assert.True((await availability.CheckAvailabilityAsync(equipment.Id, futureStart, futureEnd)).IsAvailable);

        // 2. Pending booking strictly before start -> Admin can cancel cleanly
        var pendingBooking = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = futureStart,
            EndDate = futureEnd,
            Operator = false
        });
        var adminCancelled = await bookings.CancelAsync(pendingBooking.Id, admin.Id, UserRole.Admin, "Admin support cancel");
        Assert.Equal("Cancelled", adminCancelled.Status);

        // 3. Daily booking starting today (startDate == UTC today -> StartDateTime 00:00 UTC <= UtcNow) rejected at/after start boundary
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var todayBooking = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = equipment.Id,
            StartDate = today,
            EndDate = today,
            Operator = false
        });
        await bookings.ApproveAsync(todayBooking.Id, owner.Id);

        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CancelAsync(todayBooking.Id, farmer.Id, UserRole.Farmer, "Cancel on start day"));

        // 4. Hourly booking already at/past StartDateTime rejected; future hourly booking allowed
        var hourlyEq = new Equipment
        {
            Name = "Hourly Cancel Equipment",
            CategoryId = category.Id,
            OwnerId = owner.Id,
            District = "Guntur",
            RentalUnit = RentalUnit.Hourly,
            DailyRate = 400m,
            OperatorDailyFee = 100m,
            SecurityDeposit = 1000m,
            Description = "Hourly machine for FR-11 cancellation test.",
            IsAvailable = true,
            VerificationStatus = EquipmentVerificationStatus.Approved
        };
        await db.Context.Equipment.AddAsync(hourlyEq);
        await db.Context.SaveChangesAsync();

        var futureHourStart = DateTime.UtcNow.AddHours(3);
        var futureHourBooking = await bookings.CreateBookingAsync(farmer.Id, new CreateBookingRequestDto
        {
            EquipmentId = hourlyEq.Id,
            StartDateTime = futureHourStart,
            EndDateTime = futureHourStart.AddHours(2),
            Operator = false
        });
        var cancelledHourly = await bookings.CancelAsync(futureHourBooking.Id, owner.Id, UserRole.Owner, "Weather advisory");
        Assert.Equal("Cancelled", cancelledHourly.Status);

        var startedHourlyEntity = new Booking
        {
            EquipmentId = hourlyEq.Id,
            FarmerId = farmer.Id,
            RentalUnit = RentalUnit.Hourly,
            StartDate = today,
            EndDate = today,
            StartDateTime = DateTime.UtcNow.AddMinutes(-15),
            EndDateTime = DateTime.UtcNow.AddHours(2),
            RentalDays = 1,
            DurationUnits = 2.25m,
            Status = BookingStatus.Approved,
            DailyRateSnapshot = 400m,
            OperatorDailyFeeSnapshot = 0m,
            BaseRentAmount = 900m,
            OperatorFeeAmount = 0m,
            SecurityDepositAmount = 1000m,
            TotalAmount = 1900m
        };
        await db.Context.Bookings.AddAsync(startedHourlyEntity);
        await db.Context.SaveChangesAsync();

        await Assert.ThrowsAsync<ConflictException>(() =>
            bookings.CancelAsync(startedHourlyEntity.Id, farmer.Id, UserRole.Farmer, "Cancel after hourly start"));
    }
}

public class BookingCancellationApiTests : IClassFixture<CustomWebApplicationFactory>
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private readonly CustomWebApplicationFactory _factory;
    private readonly HttpClient _client;

    public BookingCancellationApiTests(CustomWebApplicationFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task PostCancel_Returns200BeforeStart_And409AtOrAfterStart_OverHttp()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var owner = await RegisterAsync("Cancel Owner", $"can.own.{suffix}@api.test", "Pass@123", "Owner", "Guntur");
        var farmer = await RegisterAsync("Cancel Farmer", $"can.farm.{suffix}@api.test", "Pass@123", "Farmer", "Guntur");
        var admin = await LoginAdminAsync();

        var cats = await _client.GetFromJsonAsync<ApiResponse<List<CategoryDto>>>("/api/categories", JsonOptions);
        var categoryId = cats!.Data!.First().Id;

        _client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", owner.Token);
        var eqResp = await _client.PostAsJsonAsync("/api/equipment", new CreateEquipmentRequestDto
        {
            Name = $"FR11 Tractor {suffix}",
            CategoryId = categoryId,
            District = "Guntur",
            BaseRent = 2000m,
            OperatorFee = 400m,
            Deposit = 5000m,
            Description = "FR-11 HTTP cancellation verification tractor."
        });
        var eq = (await eqResp.Content.ReadFromJsonAsync<ApiResponse<EquipmentDto>>(JsonOptions))!.Data!;

        _client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", admin.Token);
        (await _client.PatchAsJsonAsync($"/api/equipment/{eq.Id}/verify", new VerifyEquipmentRequestDto { Status = "Approved" })).EnsureSuccessStatusCode();

        // 1. Future booking -> Farmer cancels -> 200 OK
        _client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", farmer.Token);
        var futureDay = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(4));
        var futureBookingResp = await _client.PostAsJsonAsync("/api/bookings", new CreateBookingRequestDto
        {
            EquipmentId = eq.Id,
            StartDate = futureDay,
            EndDate = futureDay
        });
        Assert.Equal(HttpStatusCode.Created, futureBookingResp.StatusCode);
        var futureBooking = (await futureBookingResp.Content.ReadFromJsonAsync<ApiResponse<BookingDto>>(JsonOptions))!.Data!;

        var cancelOk = await _client.PostAsJsonAsync($"/api/bookings/{futureBooking.Id}/cancel", new BookingDecisionRequestDto { Reason = "Plan changed" });
        Assert.Equal(HttpStatusCode.OK, cancelOk.StatusCode);
        var cancelledDto = (await cancelOk.Content.ReadFromJsonAsync<ApiResponse<BookingDto>>(JsonOptions))!.Data!;
        Assert.Equal("Cancelled", cancelledDto.Status);

        // 2. Today booking (already started at 00:00 UTC) -> cancel returns 409 Conflict
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var todayResp = await _client.PostAsJsonAsync("/api/bookings", new CreateBookingRequestDto
        {
            EquipmentId = eq.Id,
            StartDate = today,
            EndDate = today
        });
        Assert.Equal(HttpStatusCode.Created, todayResp.StatusCode);
        var todayBooking = (await todayResp.Content.ReadFromJsonAsync<ApiResponse<BookingDto>>(JsonOptions))!.Data!;

        var cancelLate = await _client.PostAsJsonAsync($"/api/bookings/{todayBooking.Id}/cancel", new BookingDecisionRequestDto { Reason = "Same day too late" });
        Assert.Equal(HttpStatusCode.Conflict, cancelLate.StatusCode);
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
        return (await resp.Content.ReadFromJsonAsync<ApiResponse<AuthResponseDto>>(JsonOptions))!.Data!;
    }

    private async Task<AuthResponseDto> LoginAdminAsync()
    {
        var resp = await _client.PostAsJsonAsync("/api/auth/login", new LoginRequestDto
        {
            Email = _factory.SeededAdminEmail,
            Password = _factory.SeededAdminPassword,
            Role = "Admin"
        });
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<ApiResponse<AuthResponseDto>>(JsonOptions))!.Data!;
    }
}
