using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.Extensions.Configuration;

namespace AgriculturalEquipment.DataAccess.Data;

/// <summary>
/// Design-time factory enabling EF Core tooling (migrations add / database update) directly
/// from DataAccess or API using environment variables, local JSON, and API User Secrets.
/// </summary>
public sealed class ApplicationDbContextFactory : IDesignTimeDbContextFactory<ApplicationDbContext>
{
    private const string ApiUserSecretsId = "e3e21723-5071-4825-8155-550295ff2269";

    public ApplicationDbContext CreateDbContext(string[] args)
    {
        var environmentName = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT")
            ?? Environment.GetEnvironmentVariable("DOTNET_ENVIRONMENT")
            ?? "Development";

        var apiPath = ResolveApiProjectPath();
        var configBuilder = new ConfigurationBuilder()
            .SetBasePath(apiPath)
            .AddJsonFile("appsettings.json", optional: true)
            .AddJsonFile($"appsettings.{environmentName}.json", optional: true)
            .AddJsonFile("appsettings.Local.json", optional: true)
            .AddJsonFile($"appsettings.{environmentName}.local.json", optional: true)
            .AddUserSecrets(ApiUserSecretsId)
            .AddEnvironmentVariables();

        var configuration = configBuilder.Build();
        var connectionString = configuration.GetConnectionString("DefaultConnection");

        var isValidSqlServerConnection =
            !string.IsNullOrWhiteSpace(connectionString) &&
            !connectionString.Contains('<') &&
            !connectionString.Contains("Port=3306", StringComparison.OrdinalIgnoreCase);

        var effectiveConnectionString = isValidSqlServerConnection
            ? connectionString!
            : "Server=localhost;Database=AgriculturalEquipmentSharingDB;Trusted_Connection=True;TrustServerCertificate=True;";

        var optionsBuilder = new DbContextOptionsBuilder<ApplicationDbContext>();
        optionsBuilder.UseSqlServer(effectiveConnectionString, sqlOptions =>
            sqlOptions.MigrationsAssembly(typeof(ApplicationDbContext).Assembly.FullName));

        return new ApplicationDbContext(optionsBuilder.Options);
    }

    private static string ResolveApiProjectPath()
    {
        var cwd = Directory.GetCurrentDirectory();
        var candidates = new[]
        {
            cwd,
            Path.Combine(cwd, "AgriculturalEquipment.API"),
            Path.GetFullPath(Path.Combine(cwd, "..", "AgriculturalEquipment.API"))
        };

        return candidates.FirstOrDefault(dir => File.Exists(Path.Combine(dir, "appsettings.json"))) ?? cwd;
    }
}
