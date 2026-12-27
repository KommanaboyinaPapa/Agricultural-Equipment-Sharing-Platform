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
            District = "Nashik"
        });

        Assert.Equal("asha@test.local", created.User.Email);
        Assert.Equal("Farmer", created.User.Role);
        Assert.Equal("Asha Deshmukh", created.User.FullName);

        var persisted = await db.UnitOfWork.Users.GetByEmailAsync("asha@test.local");
        Assert.NotNull(persisted);
        Assert.NotEqual("Password123", persisted!.PasswordHash);
        Assert.True(hasher.VerifyPassword("Password123", persisted.PasswordHash));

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
}
