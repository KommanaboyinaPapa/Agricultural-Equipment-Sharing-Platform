using System.ComponentModel.DataAnnotations;
using AgriculturalEquipment.Business.DTOs;
using AgriculturalEquipment.Business.Interfaces;
using AgriculturalEquipment.Business.Services;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Exceptions;
using AgriculturalEquipment.Tests.Infrastructure;

namespace AgriculturalEquipment.Tests.Unit;

public class AuthAndSecurityTests
{
    private sealed class FakeJwtGenerator : IJwtTokenGenerator
    {
        public (string Token, DateTime ExpiresAt) GenerateToken(User user)
            => ($"fake-jwt-{user.Id}-v{user.TokenVersion}", DateTime.UtcNow.AddHours(1));
    }

    [Fact]
    public void PasswordHasher_HashesWithSaltAndVerifiesCorrectly()
    {
        var hasher = new BCryptPasswordHasher();
        var hash1 = hasher.HashPassword("StrongPass@123");
        var hash2 = hasher.HashPassword("StrongPass@123");

        Assert.NotEqual("StrongPass@123", hash1);
        Assert.NotEqual(hash1, hash2);
        Assert.True(hasher.VerifyPassword("StrongPass@123", hash1));
        Assert.False(hasher.VerifyPassword("WrongPass", hash1));
    }

    [Fact]
    public async Task Register_RejectsAdminRoleAndDuplicateEmails_AndHashesPassword()
    {
        using var db = new SqliteUnitContext();
        var hasher = new BCryptPasswordHasher();
        var auth = new AuthService(db.UnitOfWork, hasher, new FakeJwtGenerator());

        await Assert.ThrowsAsync<ForbiddenException>(() =>
            auth.RegisterAsync(new RegisterRequestDto
            {
                FullName = "Bad Admin",
                Email = "admin@bad.test",
                Password = "Password123",
                Role = "Admin"
            }));

        var created = await auth.RegisterAsync(new RegisterRequestDto
        {
            FullName = "Asha Deshmukh",
            Email = "Asha@Test.Local",
            Password = "Password123",
            Role = "Farmer",
            District = "Guntur",
            Village = "  Pedakakani  "
        });

        Assert.Equal("asha@test.local", created.User.Email);
        Assert.Equal("Farmer", created.User.Role);
        Assert.Equal("Asha Deshmukh", created.User.FullName);
        Assert.Equal("Pedakakani", created.User.Village);

        var persisted = await db.UnitOfWork.Users.GetByEmailAsync("asha@test.local");
        Assert.NotNull(persisted);
        Assert.Equal("Pedakakani", persisted!.Village);
        Assert.NotEqual("Password123", persisted.PasswordHash);
        Assert.True(hasher.VerifyPassword("Password123", persisted.PasswordHash));

        var updatedProfile = await auth.UpdateProfileAsync(persisted.Id, new UpdateProfileRequestDto
        {
            FullName = "Asha P. Deshmukh",
            PhoneNumber = "+91 9876543210",
            District = "Krishna",
            Village = "Vuyyuru"
        });
        Assert.Equal("Vuyyuru", updatedProfile.Village);
        var fetchedProfile = await auth.GetCurrentUserAsync(persisted.Id);
        Assert.Equal("Vuyyuru", fetchedProfile.Village);

        await Assert.ThrowsAsync<ConflictException>(() =>
            auth.RegisterAsync(new RegisterRequestDto
            {
                FullName = "Dup",
                Email = "asha@test.local",
                Password = "Password123",
                Role = "Owner"
            }));
    }

    [Fact]
    public async Task Login_And_Logout_VerifyRoleAndInvalidateTokenVersion()
    {
        using var db = new SqliteUnitContext();
        var (farmer, _, _, _, _) = await db.SeedCoreDataAsync();
        var auth = new AuthService(db.UnitOfWork, new BCryptPasswordHasher(), new FakeJwtGenerator());

        var login = await auth.LoginAsync(new LoginRequestDto
        {
            Email = farmer.Email,
            Password = "Pass@123",
            Role = "Farmer"
        });
        Assert.Contains("v0", login.Token);
        Assert.True(await auth.IsTokenVersionValidAsync(farmer.Id, 0));

        await Assert.ThrowsAsync<UnauthorizedException>(() =>
            auth.LoginAsync(new LoginRequestDto
            {
                Email = farmer.Email,
                Password = "Pass@123",
                Role = "Owner"
            }));

        await Assert.ThrowsAsync<UnauthorizedException>(() =>
            auth.LoginAsync(new LoginRequestDto
            {
                Email = farmer.Email,
                Password = "WrongPassword"
            }));

        await auth.LogoutAsync(farmer.Id);
        Assert.False(await auth.IsTokenVersionValidAsync(farmer.Id, 0));
        Assert.True(await auth.IsTokenVersionValidAsync(farmer.Id, 1));
    }

    [Theory]
    [InlineData(null, true)]
    [InlineData("", true)]
    [InlineData("9876543210", true)]
    [InlineData("+91 98480-11223", true)]
    [InlineData("(040) 2345678", true)]
    [InlineData("abc123", false)]
    [InlineData("12345", false)]
    [InlineData("-------", false)]
    [InlineData("(((())))", false)]
    [InlineData("++---  ", false)]
    [InlineData("12345678901234567", false)]
    [InlineData("123456789012345678901", false)]
    [InlineData("   ", false)]
    public void PhoneNumber_Validation_AppliesConsistentlyToRegisterAndProfileDtos(string? phone, bool expectedValid)
    {
        var registerDto = new RegisterRequestDto
        {
            FullName = "Kiran Kumar",
            Email = "kiran@test.local",
            Password = "Password@123",
            Role = "Farmer",
            PhoneNumber = phone
        };
        var registerResults = new List<ValidationResult>();
        var registerValid = Validator.TryValidateObject(registerDto, new ValidationContext(registerDto), registerResults, validateAllProperties: true);
        Assert.Equal(expectedValid, registerValid);

        var profileDto = new UpdateProfileRequestDto
        {
            FullName = "Kiran Kumar",
            PhoneNumber = phone
        };
        var profileResults = new List<ValidationResult>();
        var profileValid = Validator.TryValidateObject(profileDto, new ValidationContext(profileDto), profileResults, validateAllProperties: true);
        Assert.Equal(expectedValid, profileValid);
    }

    [Fact]
    public async Task Register_And_UpdateProfile_NormalizeWhitespacePhoneToNull()
    {
        using var db = new SqliteUnitContext();
        var auth = new AuthService(db.UnitOfWork, new BCryptPasswordHasher(), new FakeJwtGenerator());

        var created = await auth.RegisterAsync(new RegisterRequestDto
        {
            FullName = "Lakshmi Devi",
            Email = "lakshmi@test.local",
            Password = "Password@123",
            Role = "Farmer",
            PhoneNumber = "   "
        });
        Assert.Null(created.User.PhoneNumber);

        var updated = await auth.UpdateProfileAsync(created.User.Id, new UpdateProfileRequestDto
        {
            FullName = "Lakshmi Devi",
            PhoneNumber = "  +91 98480 12345  "
        });
        Assert.Equal("+91 98480 12345", updated.PhoneNumber);
    }

    [Theory]
    [InlineData("StrongPass1", true)]
    [InlineData("Pass@123", true)]
    [InlineData("short1A", false)]
    [InlineData("alllowercase1", false)]
    [InlineData("ALLUPPERCASE1", false)]
    [InlineData("NoDigitsHere", false)]
    [InlineData("12345678", false)]
    public void PasswordPolicy_AppliesToRegisterAndChangePassword_NotLogin(string password, bool expectedValid)
    {
        var registerDto = new RegisterRequestDto
        {
            FullName = "Test User",
            Email = "user@test.local",
            Password = password,
            Role = "Farmer"
        };
        var regValid = Validator.TryValidateObject(registerDto, new ValidationContext(registerDto), [], validateAllProperties: true);
        Assert.Equal(expectedValid, regValid);

        var changeDto = new ChangePasswordRequestDto
        {
            CurrentPassword = "legacy",
            NewPassword = password
        };
        var changeValid = Validator.TryValidateObject(changeDto, new ValidationContext(changeDto), [], validateAllProperties: true);
        Assert.Equal(expectedValid, changeValid);

        // Existing accounts with legacy passwords must still pass Login DTO validation
        var loginDto = new LoginRequestDto
        {
            Email = "user@test.local",
            Password = password
        };
        var loginValid = Validator.TryValidateObject(loginDto, new ValidationContext(loginDto), [], validateAllProperties: true);
        Assert.True(loginValid);
    }
}
