using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using AgriculturalEquipment.API.Middleware;
using AgriculturalEquipment.API.Security;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.Business.Services;
using AgriculturalEquipment.DataAccess.Data;
using AgriculturalEquipment.DataAccess.Repositories;
using AgriculturalEquipment.Domain.Interfaces;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi;

var builder = WebApplication.CreateBuilder(args);

builder.Configuration
    .AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: true)
    .AddJsonFile($"appsettings.{builder.Environment.EnvironmentName}.local.json", optional: true, reloadOnChange: true);

if (EF.IsDesignTime && !builder.Environment.IsDevelopment())
{
    builder.Configuration.AddUserSecrets<Program>(optional: true);
}

// Database configuration (skip MySQL registration when integration tests override DbContext with Testing environment)
if (!builder.Environment.IsEnvironment("Testing"))
{
    var connectionString = builder.Configuration.GetConnectionString("DefaultConnection");
    var hasValidConnectionString = !string.IsNullOrWhiteSpace(connectionString) && !connectionString.Contains('<');

    if (!hasValidConnectionString && !EF.IsDesignTime)
    {
        throw new InvalidOperationException(
            "ConnectionStrings:DefaultConnection is not configured. Configure it via User Secrets, environment variables, or local appsettings.");
    }

    var serverVersion = Version.TryParse(builder.Configuration["Database:MySqlVersion"], out var parsedVersion)
        ? new MySqlServerVersion(parsedVersion)
        : new MySqlServerVersion(new Version(8, 0, 44));

    builder.Services.AddDbContext<ApplicationDbContext>(options =>
    {
        if (hasValidConnectionString)
        {
            options.UseMySql(connectionString!, serverVersion, mySqlOptions =>
                mySqlOptions.MigrationsAssembly(typeof(ApplicationDbContext).Assembly.FullName));
        }
        else
        {
            options.UseMySql(serverVersion, mySqlOptions =>
                mySqlOptions.MigrationsAssembly(typeof(ApplicationDbContext).Assembly.FullName));
        }
    });
}

// Repository & UnitOfWork DI registrations
builder.Services.AddScoped<IUserRepository, UserRepository>();
builder.Services.AddScoped<IEquipmentCategoryRepository, EquipmentCategoryRepository>();
builder.Services.AddScoped<IEquipmentRepository, EquipmentRepository>();
builder.Services.AddScoped<IAvailabilityBlockRepository, AvailabilityBlockRepository>();
builder.Services.AddScoped<IBookingRepository, BookingRepository>();
builder.Services.AddScoped<IHandoverLogRepository, HandoverLogRepository>();
builder.Services.AddScoped<IPaymentRecordRepository, PaymentRecordRepository>();
builder.Services.AddScoped<IReviewRepository, ReviewRepository>();
builder.Services.AddScoped<IDisputeRepository, DisputeRepository>();
builder.Services.AddScoped<IUnitOfWork, UnitOfWork>();

// Business services & security
builder.Services.AddScoped<IPasswordHasher, BCryptPasswordHasher>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<ICategoryService, CategoryService>();
builder.Services.AddScoped<IEquipmentService, EquipmentService>();
builder.Services.AddScoped<IAvailabilityService, AvailabilityService>();
builder.Services.AddScoped<IBookingService, BookingService>();
builder.Services.AddScoped<IInspectionService, InspectionService>();
builder.Services.AddScoped<IPaymentService, PaymentService>();
builder.Services.AddScoped<IReviewService, ReviewService>();
builder.Services.AddScoped<IDisputeService, DisputeService>();
builder.Services.AddScoped<IDashboardService, DashboardService>();

// JWT Configuration
builder.Services.Configure<JwtOptions>(builder.Configuration.GetSection(JwtOptions.SectionName));
var jwtOptions = builder.Configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>() ?? new JwtOptions();

byte[] signingKeyBytes;
var usingEphemeralDevKey = false;
if (!string.IsNullOrWhiteSpace(jwtOptions.Key) && !jwtOptions.Key.Contains('<') && Encoding.UTF8.GetByteCount(jwtOptions.Key) >= 32)
{
    signingKeyBytes = Encoding.UTF8.GetBytes(jwtOptions.Key);
}
else if (builder.Environment.IsDevelopment() || EF.IsDesignTime)
{
    signingKeyBytes = RandomNumberGenerator.GetBytes(32);
    usingEphemeralDevKey = true;
}
else
{
    throw new InvalidOperationException("Jwt:Key must be configured with at least 32 bytes via user secrets or environment variables.");
}

builder.Services.AddSingleton<IJwtTokenGenerator>(sp =>
    new JwtTokenGenerator(sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<JwtOptions>>(), signingKeyBytes));

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwtOptions.Issuer,
            ValidateAudience = true,
            ValidAudience = jwtOptions.Audience,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(signingKeyBytes),
            ClockSkew = TimeSpan.FromMinutes(1),
            NameClaimType = ClaimTypes.Name,
            RoleClaimType = ClaimTypes.Role
        };

        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = async context =>
            {
                var userIdRaw = context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier)
                                ?? context.Principal?.FindFirstValue(JwtRegisteredClaimNames.Sub);
                var versionRaw = context.Principal?.FindFirstValue("token_version");

                if (!int.TryParse(userIdRaw, out var userId) || !int.TryParse(versionRaw, out var tokenVersion))
                {
                    context.Fail("Invalid token claims.");
                    return;
                }

                var authService = context.HttpContext.RequestServices.GetRequiredService<IAuthService>();
                if (!await authService.IsTokenVersionValidAsync(userId, tokenVersion, context.HttpContext.RequestAborted))
                {
                    context.Fail("Token has been revoked or user is inactive.");
                }
            }
        };
    });

builder.Services.AddAuthorization();

// CORS for Angular frontend
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
    ?? ["http://localhost:4200", "http://127.0.0.1:4200"];

builder.Services.AddCors(options =>
{
    options.AddPolicy("AngularDev", policy =>
        policy.WithOrigins(allowedOrigins)
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials());
});

builder.Services.Configure<RouteOptions>(options => options.LowercaseUrls = true);

builder.Services.AddControllers()
    .ConfigureApiBehaviorOptions(options =>
    {
        options.InvalidModelStateResponseFactory = context =>
        {
            var errors = context.ModelState.Values
                .SelectMany(v => v.Errors)
                .Select(e => string.IsNullOrWhiteSpace(e.ErrorMessage) ? "Invalid input." : e.ErrorMessage)
                .ToList();

            var response = new ApiResponse<object>(false, "Validation failed.", null, "VALIDATION_ERROR", errors);
            return new BadRequestObjectResult(response);
        };
    });

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "Agricultural Equipment Sharing Platform API",
        Version = "v1",
        Description = "ASP.NET Core Web API for Agricultural Equipment Sharing (N-tier + EF Core + Pomelo MySQL + Mock Payments)"
    });

    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Description = "JWT Authorization header using the Bearer scheme. Example: 'Bearer {token}'",
        Name = "Authorization",
        In = ParameterLocation.Header,
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT"
    });

    options.AddSecurityRequirement(doc => new OpenApiSecurityRequirement
    {
        [new OpenApiSecuritySchemeReference("Bearer", doc)] = []
    });
});

var app = builder.Build();

if (usingEphemeralDevKey)
{
    app.Logger.LogWarning("Using ephemeral development JWT signing key. Configure Jwt:Key via user secrets or environment variables.");
}

app.UseMiddleware<GlobalExceptionMiddleware>();

if (app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("Swagger:Enabled"))
{
    app.UseSwagger();
    app.UseSwaggerUI(c =>
    {
        c.SwaggerEndpoint("/swagger/v1/swagger.json", "AgriculturalEquipment API v1");
        c.RoutePrefix = "swagger";
    });
}

if (!app.Environment.IsEnvironment("Testing"))
{
    app.UseHttpsRedirection();
}

var webRootPath = string.IsNullOrWhiteSpace(app.Environment.WebRootPath)
    ? Path.Combine(app.Environment.ContentRootPath, "wwwroot")
    : app.Environment.WebRootPath;
Directory.CreateDirectory(Path.Combine(webRootPath, "uploads", "equipment"));

app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new Microsoft.Extensions.FileProviders.PhysicalFileProvider(webRootPath)
});

app.UseCors("AngularDev");
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

// Seed default categories and optionally Admin account (only if DB connection is configured & reachable)
if (app.Configuration.GetValue<bool>("Database:SeedOnStartup") &&
    !app.Environment.IsEnvironment("Testing") &&
    !EF.IsDesignTime)
{
    var configuredConn = app.Configuration.GetConnectionString("DefaultConnection") ?? string.Empty;
    if (string.IsNullOrWhiteSpace(configuredConn) || configuredConn.Contains('<'))
    {
        app.Logger.LogWarning("Database seeding skipped on startup because ConnectionStrings:DefaultConnection still uses placeholders.");
    }
    else
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher>();
        var adminSeed = app.Configuration.GetSection("AdminSeed").Get<AdminSeedSettings>();
        try
        {
            using var seedCts = new CancellationTokenSource(TimeSpan.FromSeconds(3));
            if (await db.Database.CanConnectAsync(seedCts.Token))
            {
                await DatabaseSeeder.SeedAsync(db, hasher.HashPassword, adminSeed, app.Logger, seedCts.Token, hasher.VerifyPassword);
            }
            else
            {
                app.Logger.LogWarning("Database connection unavailable at startup; skipping automatic seed.");
            }
        }
        catch (Exception ex)
        {
            app.Logger.LogWarning(ex, "Database seeding skipped on startup (ensure migrations are applied).");
        }
    }
}

app.Run();

public partial class Program { }
