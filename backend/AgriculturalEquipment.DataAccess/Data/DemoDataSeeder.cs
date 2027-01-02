using System.Text.Json;
using AgriculturalEquipment.Domain.Common;
using AgriculturalEquipment.Domain.Entities;
using AgriculturalEquipment.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace AgriculturalEquipment.DataAccess.Data;

public static class DemoDataSeeder
{
    public const string DemoOwner1Email = "owner1.ap@agrishare.local";
    public const string DemoOwner2Email = "owner2.ap@agrishare.local";
    public const string DemoFarmer1Email = "farmer1.ap@agrishare.local";
    public const string DemoFarmer2Email = "farmer2.ap@agrishare.local";

    public static async Task<DemoSeedResult> SeedAsync(
        ApplicationDbContext context,
        Func<string, string> passwordHasher,
        DemoSeedSettings? settings,
        ILogger logger,
        CancellationToken cancellationToken = default)
    {
        if (settings is null || !settings.Enabled)
        {
            logger.LogInformation("SRS demo data seed skipped (DemoSeed:Enabled is false).");
            return new DemoSeedResult(0, 0, 0, 0, 0);
        }

        // Ensure prerequisite categories exist first without touching Admin or real user accounts.
        var categoriesAdded = await DatabaseSeeder.EnsureSrsCategoriesAsync(context, cancellationToken);

        var (ownersCreated, farmersCreated, ownersByEmail, farmersByEmail) =
            await SeedDemoUsersAsync(context, passwordHasher, settings, logger, cancellationToken);

        var equipmentCreated = await SeedDemoEquipmentAsync(context, ownersByEmail, logger, cancellationToken);

        var bookingsCreated = settings.SeedSampleBookingsAfterApproval
            ? await SeedSampleBookingsOnApprovedEquipmentAsync(context, ownersByEmail, farmersByEmail, logger, cancellationToken)
            : 0;

        logger.LogInformation(
            "SRS demo seed summary: CategoriesAdded={CategoriesAdded}, OwnersAdded={OwnersAdded}, FarmersAdded={FarmersAdded}, EquipmentAdded={EquipmentAdded}, SampleBookingsAdded={SampleBookingsAdded}.",
            categoriesAdded,
            ownersCreated,
            farmersCreated,
            equipmentCreated,
            bookingsCreated);

        return new DemoSeedResult(categoriesAdded, ownersCreated, farmersCreated, equipmentCreated, bookingsCreated);
    }

    private static async Task<(
        int OwnersCreated,
        int FarmersCreated,
        Dictionary<string, User> OwnersByEmail,
        Dictionary<string, User> FarmersByEmail)> SeedDemoUsersAsync(
        ApplicationDbContext context,
        Func<string, string> passwordHasher,
        DemoSeedSettings settings,
        ILogger logger,
        CancellationToken cancellationToken)
    {
        var specs = new (string FullName, string Email, UserRole Role, string Phone, string District, string Village, string? Password)[]
        {
            ("Ramesh Naidu", DemoOwner1Email, UserRole.Owner, "+91 9848011223", "Guntur", "Tenali", settings.OwnerPassword),
            ("Lakshmi Narayana", DemoOwner2Email, UserRole.Owner, "+91 9848044556", "NTR", "Mylavaram", settings.OwnerPassword),
            ("Venkatesh Rao", DemoFarmer1Email, UserRole.Farmer, "+91 9440011223", "Krishna", "Vuyyuru", settings.FarmerPassword),
            ("Sravani Devi", DemoFarmer2Email, UserRole.Farmer, "+91 9440044556", "East Godavari", "Rajanagaram", settings.FarmerPassword)
        };

        var targetEmails = specs.Select(s => s.Email).ToList();
        var existingUsers = await context.Users
            .Where(u => targetEmails.Contains(u.Email.ToLower()))
            .ToDictionaryAsync(u => u.Email.ToLowerInvariant(), cancellationToken);

        var ownersCreated = 0;
        var farmersCreated = 0;

        foreach (var spec in specs)
        {
            if (existingUsers.ContainsKey(spec.Email))
            {
                // Preserve existing accounts without altering passwords or user details.
                continue;
            }

            if (DatabaseSeeder.IsWeakOrPlaceholderPassword(spec.Password))
            {
                logger.LogWarning(
                    "Demo user {Email} skipped: configure strong DemoSeed passwords (>= 8 chars, non-placeholder) via User Secrets or environment variables.",
                    spec.Email);
                continue;
            }

            var created = new User
            {
                FullName = spec.FullName,
                Email = spec.Email,
                PasswordHash = passwordHasher(spec.Password!),
                Role = spec.Role,
                PhoneNumber = spec.Phone,
                District = spec.District,
                Village = spec.Village,
                IsActive = true,
                TokenVersion = 0
            };

            await context.Users.AddAsync(created, cancellationToken);
            existingUsers[spec.Email] = created;
            if (spec.Role == UserRole.Owner) ownersCreated++;
            if (spec.Role == UserRole.Farmer) farmersCreated++;
        }

        if (ownersCreated > 0 || farmersCreated > 0)
        {
            await context.SaveChangesAsync(cancellationToken);
        }

        var ownersByEmail = existingUsers.Values
            .Where(u => u.Role == UserRole.Owner)
            .ToDictionary(u => u.Email.ToLowerInvariant(), u => u);
        var farmersByEmail = existingUsers.Values
            .Where(u => u.Role == UserRole.Farmer)
            .ToDictionary(u => u.Email.ToLowerInvariant(), u => u);

        return (ownersCreated, farmersCreated, ownersByEmail, farmersByEmail);
    }

    private static async Task<int> SeedDemoEquipmentAsync(
        ApplicationDbContext context,
        Dictionary<string, User> ownersByEmail,
        ILogger logger,
        CancellationToken cancellationToken)
    {
        if (!ownersByEmail.TryGetValue(DemoOwner1Email, out var owner1) ||
            !ownersByEmail.TryGetValue(DemoOwner2Email, out var owner2))
        {
            logger.LogWarning("Demo equipment seed skipped because the two demo Owner accounts are not present.");
            return 0;
        }

        var categories = await context.EquipmentCategories.ToListAsync(cancellationToken);
        var catLookup = categories.ToDictionary(c => c.Name, c => c.Id, StringComparer.OrdinalIgnoreCase);

        int ResolveCategoryId(string preferred, string fallback)
            => catLookup.TryGetValue(preferred, out var id) ? id : catLookup[fallback];

        var definitions = new[]
        {
            new EquipmentSeedDef("John Deere 5050D 4WD Tractor", ResolveCategoryId("Tractors", "Tractor"), owner1.Id, "Guntur", "Tenali Road, Pedakakani", 2400m, 600m, 8000m,
                "50 HP four-wheel-drive utility tractor tuned for black cotton soil ploughing and haulage.",
                "/images/photos/tractor-tillage.jpg",
                new Dictionary<string, string> { ["Brand"] = "John Deere", ["Model"] = "5050D 4WD", ["Horsepower"] = "50 HP", ["Fuel"] = "Diesel", ["Drive"] = "4WD" }),

            new EquipmentSeedDef("Mahindra Arjun Novo 605 DI-i", ResolveCategoryId("Tractors", "Tractor"), owner2.Id, "NTR", "Ibrahimpatnam Agro Hub", 2800m, 650m, 9000m,
                "57 HP heavy-duty farm tractor ideal for deep tillage, subsoiling, and multi-implement towing.",
                "/images/photos/tractor-utility.jpg",
                new Dictionary<string, string> { ["Brand"] = "Mahindra", ["Model"] = "Arjun Novo 605 DI-i", ["Horsepower"] = "57 HP", ["PTO Power"] = "50.3 HP", ["Transmission"] = "15F + 3R Synchromesh" }),

            new EquipmentSeedDef("Kubota DC-68G Combine Harvester", ResolveCategoryId("Harvesters", "Harvester"), owner1.Id, "Krishna", "Gudivada Paddy Yard", 6500m, 1200m, 15000m,
                "High-throughput paddy combine harvester with rubber crawler tracks for wet coastal fields.",
                "/images/photos/combine-harvester.jpg",
                new Dictionary<string, string> { ["Brand"] = "Kubota", ["Model"] = "DC-68G-HK", ["Horsepower"] = "68 HP", ["Grain Tank"] = "1300 L", ["Crop Type"] = "Paddy & Wheat" }),

            new EquipmentSeedDef("Claas Crop Tiger 40 Multi-Crop Harvester", ResolveCategoryId("Harvesters", "Harvester"), owner2.Id, "East Godavari", "Rajahmundry Agro Depot", 7200m, 1400m, 18000m,
                "Multi-crop track combine harvester engineered for low grain loss across paddy, maize, and pulses.",
                "/images/photos/claas-multi-crop-harvester.jpg",
                new Dictionary<string, string> { ["Brand"] = "Claas", ["Model"] = "Crop Tiger 40 Terra Trac", ["Horsepower"] = "76 HP", ["Cutter Bar"] = "2.1 m", ["Traction"] = "Rubber Track" }),

            new EquipmentSeedDef("Shaktiman Regular Plus 7ft Rotavator", ResolveCategoryId("Rotavators", "Tillers"), owner1.Id, "West Godavari", "Bhimavaram Canal Road", 1100m, 300m, 3500m,
                "7-foot multi-speed rotary tiller for rapid puddling and fine seedbed preparation.",
                "/images/photos/rotary-tiller.jpg",
                new Dictionary<string, string> { ["Brand"] = "Shaktiman", ["Model"] = "SRT-7 Regular Plus", ["Working Width"] = "2.05 m (7 ft)", ["Blades"] = "54 L-Type", ["Tractor Match"] = "45-55 HP" }),

            new EquipmentSeedDef("Fieldking Heavy Duty 6ft Rotavator", ResolveCategoryId("Rotavators", "Tillers"), owner2.Id, "Prakasam", "Ongole Agri Cluster", 950m, 300m, 3000m,
                "Boron-steel blade rotavator with oil-immersed side gear drive for dry and wet soils.",
                "/images/photos/fieldking-rotavator-6ft.jpg",
                new Dictionary<string, string> { ["Brand"] = "Fieldking", ["Model"] = "FKRT-175 Gold", ["Working Width"] = "1.75 m (6 ft)", ["Blades"] = "42 Boron Steel", ["Gearbox"] = "Multi-Speed" }),

            new EquipmentSeedDef("VST Shakti 130DI Power Tiller", ResolveCategoryId("Tillers", "Rotavators"), owner1.Id, "Markapuram", "Yerragondapalem Highway", 1250m, 350m, 4000m,
                "Compact 13 HP diesel walk-behind power tiller ideal for orchard inter-row cultivation.",
                "/images/photos/power-tiller.jpg",
                new Dictionary<string, string> { ["Brand"] = "VST Shakti", ["Model"] = "130DI Field Pro", ["Power"] = "13 HP Diesel", ["Tilling Width"] = "600 mm", ["Cooling"] = "Water Cooled" }),

            new EquipmentSeedDef("Aspee HTP Boom Tractor Sprayer 500L", ResolveCategoryId("Sprayers", "Sprayer"), owner2.Id, "Kurnool", "Nandyal Highway Market", 1350m, 400m, 4000m,
                "500-litre 3-point mounted hydraulic boom sprayer delivering uniform row-crop protection.",
                "/images/photos/boom-sprayer.jpg",
                new Dictionary<string, string> { ["Brand"] = "Aspee", ["Model"] = "ABT-500 Boom", ["Tank Capacity"] = "500 L", ["Boom Span"] = "12 m", ["Operating Pressure"] = "40 bar" }),

            new EquipmentSeedDef("KisanKraft 600L Mist Orchard Sprayer", ResolveCategoryId("Sprayers", "Sprayer"), owner1.Id, "Tirupati", "Chandragiri Mango Belt", 1450m, 400m, 4500m,
                "Air-blast mist sprayer tailored for citrus, mango, and cotton pest control.",
                "/images/photos/orchard-sprayer.jpg",
                new Dictionary<string, string> { ["Brand"] = "KisanKraft", ["Model"] = "KK-ORS-600", ["Tank Capacity"] = "600 L", ["Vertical Throw"] = "14 m", ["Hitch"] = "Category-I/II" }),

            new EquipmentSeedDef("Dasmesh 9-Row Zero-Till Seed Drill", ResolveCategoryId("Seed Drills", "Tractors"), owner2.Id, "Eluru", "Jangareddygudem Shed", 1500m, 350m, 4500m,
                "Precision 9-row zero-till seed-cum-fertilizer drill reducing fuel cost and moisture loss.",
                "/images/photos/seed-drill.jpg",
                new Dictionary<string, string> { ["Brand"] = "Dasmesh", ["Model"] = "DS-9ZT Precision", ["Rows"] = "9 Row", ["Hopper Capacity"] = "140 kg", ["Row Spacing"] = "180-220 mm" }),

            new EquipmentSeedDef("Kirloskar 8HP Diesel Irrigation Pump", ResolveCategoryId("Irrigation Pumps", "Sprayers"), owner1.Id, "YSR Kadapa", "Proddatur Canal Gate", 750m, 0m, 2500m,
                "Portable 8 HP diesel centrifugal pump set engineered for high-volume canal and borewell lift.",
                "/images/photos/irrigation-pump.jpg",
                new Dictionary<string, string> { ["Brand"] = "Kirloskar", ["Model"] = "DM8 Agro Pump", ["Power"] = "8 HP Diesel", ["Discharge Rate"] = "1150 LPM", ["Pipe Size"] = "100 mm x 100 mm" }),

            new EquipmentSeedDef("Sonalika Multi-Crop High-Output Thresher", ResolveCategoryId("Threshers", "Harvesters"), owner2.Id, "Polavaram", "Polavaram Agro Kendra", 2600m, 600m, 7000m,
                "Heavy-duty multi-crop drum thresher with dual cleaning sieves for paddy, maize, and groundnut.",
                "/images/photos/thresher.jpg",
                new Dictionary<string, string> { ["Brand"] = "Sonalika", ["Model"] = "MC-900 Pro", ["Throughput"] = "1800 kg/hr", ["Tractor Match"] = "40-50 HP", ["Rotor"] = "Balanced Steel Drum" })
        };

        var demoOwnerIds = new[] { owner1.Id, owner2.Id };
        var existingOwnedNames = (await context.Equipment
            .Where(e => demoOwnerIds.Contains(e.OwnerId))
            .Select(e => new { e.OwnerId, e.Name })
            .ToListAsync(cancellationToken))
            .Select(x => (x.OwnerId, x.Name.ToLowerInvariant()))
            .ToHashSet();

        var added = 0;
        foreach (var def in definitions)
        {
            if (existingOwnedNames.Contains((def.OwnerId, def.Name.ToLowerInvariant())))
            {
                continue;
            }

            var equipment = new Equipment
            {
                Name = def.Name,
                CategoryId = def.CategoryId,
                OwnerId = def.OwnerId,
                District = def.District,
                LocationDetails = def.LocationDetails,
                DailyRate = def.DailyRate,
                OperatorDailyFee = def.OperatorDailyFee,
                SecurityDeposit = def.SecurityDeposit,
                ImageUrl = def.ImageUrl,
                Description = def.Description,
                SpecificationsJson = JsonSerializer.Serialize(def.Specs),
                IsAvailable = true,
                // Always enter as Pending so real Admin verification controls public catalog visibility.
                VerificationStatus = EquipmentVerificationStatus.Pending,
                VerificationNotes = null,
                AverageRating = 0m,
                ReviewCount = 0
            };

            if (!string.IsNullOrWhiteSpace(def.ImageUrl))
            {
                equipment.Images.Add(new EquipmentImage
                {
                    ImageUrl = def.ImageUrl,
                    DisplayOrder = 0,
                    IsPrimary = true
                });
            }

            await context.Equipment.AddAsync(equipment, cancellationToken);

            added++;
        }

        if (added > 0)
        {
            await context.SaveChangesAsync(cancellationToken);
        }

        return added;
    }

    private static async Task<int> SeedSampleBookingsOnApprovedEquipmentAsync(
        ApplicationDbContext context,
        Dictionary<string, User> ownersByEmail,
        Dictionary<string, User> farmersByEmail,
        ILogger logger,
        CancellationToken cancellationToken)
    {
        if (!ownersByEmail.TryGetValue(DemoOwner1Email, out var owner1) ||
            !ownersByEmail.TryGetValue(DemoOwner2Email, out var owner2) ||
            !farmersByEmail.TryGetValue(DemoFarmer1Email, out var farmer1) ||
            !farmersByEmail.TryGetValue(DemoFarmer2Email, out var farmer2))
        {
            return 0;
        }

        var demoOwnerIds = new[] { owner1.Id, owner2.Id };
        var approvedDemoEquipment = await context.Equipment
            .Where(e => demoOwnerIds.Contains(e.OwnerId) && e.VerificationStatus == EquipmentVerificationStatus.Approved && e.IsAvailable)
            .OrderBy(e => e.Id)
            .ToListAsync(cancellationToken);

        if (approvedDemoEquipment.Count < 3)
        {
            logger.LogInformation(
                "Demo sample bookings deferred: {ApprovedCount} approved demo equipment listings found (need >= 3 approved via Admin verification first).",
                approvedDemoEquipment.Count);
            return 0;
        }

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var addedBookings = 0;

        // 1. Pending sample booking on first approved demo listing
        var eq1 = approvedDemoEquipment[0];
        var pStart = today.AddDays(14);
        var pEnd = today.AddDays(15);
        if (await CanInsertDemoBookingAsync(context, eq1.Id, pStart, pEnd, cancellationToken))
        {
            var includeOperator = eq1.OperatorDailyFee > 0m;
            var baseRent = eq1.DailyRate * 2;
            var opFee = includeOperator ? eq1.OperatorDailyFee * 2 : 0m;
            var booking = new Booking
            {
                EquipmentId = eq1.Id,
                FarmerId = farmer1.Id,
                StartDate = pStart,
                EndDate = pEnd,
                RentalDays = 2,
                IncludeOperator = includeOperator,
                DailyRateSnapshot = eq1.DailyRate,
                OperatorDailyFeeSnapshot = eq1.OperatorDailyFee,
                BaseRentAmount = baseRent,
                OperatorFeeAmount = opFee,
                SecurityDepositAmount = eq1.SecurityDeposit,
                AdditionalChargesAmount = 0m,
                AdjustmentAmount = 0m,
                TotalAmount = baseRent + opFee + eq1.SecurityDeposit,
                Status = BookingStatus.Pending
            };
            booking.StatusHistories.Add(new BookingStatusHistory
            {
                FromStatus = null,
                ToStatus = BookingStatus.Pending,
                ChangedByUserId = farmer1.Id,
                Notes = "Demo pending booking request created.",
                ChangedAt = DateTime.UtcNow
            });
            await context.Bookings.AddAsync(booking, cancellationToken);
            addedBookings++;
        }

        // 2. Approved sample booking on second approved demo listing
        var eq2 = approvedDemoEquipment[1];
        var aStart = today.AddDays(18);
        var aEnd = today.AddDays(19);
        if (await CanInsertDemoBookingAsync(context, eq2.Id, aStart, aEnd, cancellationToken))
        {
            var baseRent = eq2.DailyRate * 2;
            var booking = new Booking
            {
                EquipmentId = eq2.Id,
                FarmerId = farmer2.Id,
                StartDate = aStart,
                EndDate = aEnd,
                RentalDays = 2,
                IncludeOperator = false,
                DailyRateSnapshot = eq2.DailyRate,
                OperatorDailyFeeSnapshot = eq2.OperatorDailyFee,
                BaseRentAmount = baseRent,
                OperatorFeeAmount = 0m,
                SecurityDepositAmount = eq2.SecurityDeposit,
                AdditionalChargesAmount = 0m,
                AdjustmentAmount = 0m,
                TotalAmount = baseRent + eq2.SecurityDeposit,
                Status = BookingStatus.Approved
            };
            var t0 = DateTime.UtcNow.AddMinutes(-5);
            booking.StatusHistories.Add(new BookingStatusHistory
            {
                FromStatus = null,
                ToStatus = BookingStatus.Pending,
                ChangedByUserId = farmer2.Id,
                Notes = "Demo booking request submitted.",
                ChangedAt = t0
            });
            booking.StatusHistories.Add(new BookingStatusHistory
            {
                FromStatus = BookingStatus.Pending,
                ToStatus = BookingStatus.Approved,
                ChangedByUserId = eq2.OwnerId,
                Notes = "Approved by demo equipment owner.",
                ChangedAt = t0.AddMinutes(2)
            });
            await context.Bookings.AddAsync(booking, cancellationToken);
            addedBookings++;
        }

        // 3. Complete historical lifecycle sample booking (with Handover, Return, BookingPayment, DepositRefund, StatusHistories)
        var eq3 = approvedDemoEquipment[2];
        var cStart = today.AddDays(22);
        var cEnd = today.AddDays(23);
        var hasCompletedDemo = await context.Bookings.AnyAsync(
            b => b.EquipmentId == eq3.Id && b.Status == BookingStatus.Completed && b.StartDate == cStart && b.EndDate == cEnd,
            cancellationToken);

        if (!hasCompletedDemo && await CanInsertDemoBookingAsync(context, eq3.Id, cStart, cEnd, cancellationToken))
        {
            var baseRent = eq3.DailyRate * 2;
            var total = baseRent + eq3.SecurityDeposit;
            var t0 = DateTime.UtcNow.AddHours(-2);

            var completedBooking = new Booking
            {
                EquipmentId = eq3.Id,
                FarmerId = farmer1.Id,
                StartDate = cStart,
                EndDate = cEnd,
                RentalDays = 2,
                IncludeOperator = false,
                DailyRateSnapshot = eq3.DailyRate,
                OperatorDailyFeeSnapshot = eq3.OperatorDailyFee,
                BaseRentAmount = baseRent,
                OperatorFeeAmount = 0m,
                SecurityDepositAmount = eq3.SecurityDeposit,
                AdditionalChargesAmount = 0m,
                AdjustmentAmount = 0m,
                TotalAmount = total,
                Status = BookingStatus.Completed
            };

            completedBooking.StatusHistories.Add(new BookingStatusHistory { FromStatus = null, ToStatus = BookingStatus.Pending, ChangedByUserId = farmer1.Id, Notes = "Demo booking created.", ChangedAt = t0 });
            completedBooking.StatusHistories.Add(new BookingStatusHistory { FromStatus = BookingStatus.Pending, ToStatus = BookingStatus.Approved, ChangedByUserId = eq3.OwnerId, Notes = "Approved by owner.", ChangedAt = t0.AddMinutes(5) });
            completedBooking.StatusHistories.Add(new BookingStatusHistory { FromStatus = BookingStatus.Approved, ToStatus = BookingStatus.InUse, ChangedByUserId = eq3.OwnerId, Notes = "Handover recorded at meter reading 100.00.", ChangedAt = t0.AddMinutes(10) });
            completedBooking.StatusHistories.Add(new BookingStatusHistory { FromStatus = BookingStatus.InUse, ToStatus = BookingStatus.Returned, ChangedByUserId = eq3.OwnerId, Notes = "Return inspection recorded at meter reading 118.00.", ChangedAt = t0.AddMinutes(20) });
            completedBooking.StatusHistories.Add(new BookingStatusHistory { FromStatus = BookingStatus.Returned, ToStatus = BookingStatus.Completed, ChangedByUserId = eq3.OwnerId, Notes = "Completed automatically after return inspection and final settlement.", ChangedAt = t0.AddMinutes(25) });

            completedBooking.HandoverLogs.Add(new HandoverLog
            {
                InspectorUserId = eq3.OwnerId,
                InspectionType = InspectionType.Handover,
                MeterReading = 100m,
                Condition = EquipmentCondition.Good,
                Notes = "Delivered with full fuel and clean blades.",
                DamageReported = false,
                InspectedAt = t0.AddMinutes(10)
            });
            completedBooking.HandoverLogs.Add(new HandoverLog
            {
                InspectorUserId = eq3.OwnerId,
                InspectionType = InspectionType.Return,
                MeterReading = 118m,
                Condition = EquipmentCondition.Good,
                DamageReported = false,
                LateFee = 0m,
                Adjustment = 0m,
                InspectedAt = t0.AddMinutes(20)
            });

            completedBooking.PaymentRecords.Add(new PaymentRecord
            {
                PayerUserId = farmer1.Id,
                Amount = total,
                DepositPortion = eq3.SecurityDeposit,
                PaymentMethod = "MockUPI",
                PaymentType = PaymentType.BookingPayment,
                Status = PaymentStatus.Paid,
                TransactionReference = $"MOCK-DEMO-PAY-{Guid.NewGuid():N}"[..24].ToUpperInvariant(),
                IsPrimaryBookingPayment = true,
                Notes = "Demo rental + refundable deposit mock payment.",
                PaidAt = t0.AddMinutes(22)
            });

            if (eq3.SecurityDeposit > 0m)
            {
                completedBooking.PaymentRecords.Add(new PaymentRecord
                {
                    PayerUserId = eq3.OwnerId,
                    Amount = eq3.SecurityDeposit,
                    DepositPortion = 0m,
                    PaymentMethod = "MockDepositSettlement",
                    PaymentType = PaymentType.DepositRefund,
                    Status = PaymentStatus.Refunded,
                    TransactionReference = $"MOCK-DEMO-DEP-{Guid.NewGuid():N}"[..24].ToUpperInvariant(),
                    IsPrimaryBookingPayment = null,
                    Notes = "Full security deposit refunded after clean return inspection.",
                    PaidAt = t0.AddMinutes(25)
                });
            }

            await context.Bookings.AddAsync(completedBooking, cancellationToken);
            addedBookings++;
        }

        if (addedBookings > 0)
        {
            await context.SaveChangesAsync(cancellationToken);
        }

        return addedBookings;
    }

    private static async Task<bool> CanInsertDemoBookingAsync(
        ApplicationDbContext context,
        int equipmentId,
        DateOnly startDate,
        DateOnly endDate,
        CancellationToken cancellationToken)
    {
        var existingBookings = await context.Bookings
            .Where(b => b.EquipmentId == equipmentId &&
                        (b.Status == BookingStatus.Pending || b.Status == BookingStatus.Approved || b.Status == BookingStatus.InUse))
            .Select(b => new { b.StartDate, b.EndDate })
            .ToListAsync(cancellationToken);

        if (existingBookings.Any(b => BookingOverlapRules.IntervalsOverlap(b.StartDate, b.EndDate, startDate, endDate)))
        {
            return false;
        }

        var existingBlocks = await context.AvailabilityBlocks
            .Where(b => b.EquipmentId == equipmentId)
            .Select(b => new { b.StartDate, b.EndDate })
            .ToListAsync(cancellationToken);

        return !existingBlocks.Any(b => BookingOverlapRules.IntervalsOverlap(b.StartDate, b.EndDate, startDate, endDate));
    }

    private sealed record EquipmentSeedDef(
        string Name,
        int CategoryId,
        int OwnerId,
        string District,
        string LocationDetails,
        decimal DailyRate,
        decimal OperatorDailyFee,
        decimal SecurityDeposit,
        string Description,
        string? ImageUrl,
        Dictionary<string, string> Specs);
}

public sealed class DemoSeedSettings
{
    public bool Enabled { get; set; }
    public string OwnerPassword { get; set; } = string.Empty;
    public string FarmerPassword { get; set; } = string.Empty;
    public bool SeedSampleBookingsAfterApproval { get; set; } = true;
}

public sealed record DemoSeedResult(
    int CategoriesAdded,
    int OwnersAdded,
    int FarmersAdded,
    int EquipmentAdded,
    int SampleBookingsAdded);
