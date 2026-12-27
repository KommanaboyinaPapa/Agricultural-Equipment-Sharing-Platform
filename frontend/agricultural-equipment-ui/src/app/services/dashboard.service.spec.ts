import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { jwtInterceptor } from '../interceptors/jwt.interceptor';
import { DashboardService } from './dashboard.service';

function makeValidJwt(): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).replace(/=/g, '');
  const payload = btoa(JSON.stringify({ sub: '1', exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=/g, '');
  return `${header}.${payload}.sig`;
}

describe('Phase 6: DashboardService', () => {
  let service: DashboardService;
  let httpMock: HttpTestingController;
  const baseUrl = `${environment.apiBaseUrl}/api/dashboards`;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('aes_token', makeValidJwt());
    localStorage.setItem('aes_token_expires', new Date(Date.now() + 3600_000).toISOString());
    localStorage.setItem('aes_user', JSON.stringify({ id: 1, name: 'Test', fullName: 'Test', email: 't@t.local', role: 'Admin' }));

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([jwtInterceptor])),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(DashboardService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('fetches farmer, owner, and admin dashboards with optional date and district query filters', async () => {
    const farmerPromise = firstValueFrom(service.getFarmerDashboard({ startDate: '2027-01-01', endDate: '2027-01-31', district: 'Guntur' }));
    const fReq = httpMock.expectOne(r => r.url === `${baseUrl}/farmer`);
    expect(fReq.request.params.get('startDate')).toBe('2027-01-01');
    expect(fReq.request.params.get('endDate')).toBe('2027-01-31');
    expect(fReq.request.params.get('district')).toBe('Guntur');
    fReq.flush({
      success: true,
      message: 'ok',
      data: {
        totalBookings: 4,
        pendingBookings: 1,
        activeBookings: 2,
        completedBookings: 1,
        totalSpent: 15000,
        refundableDepositsHeld: 8000,
        recentBookings: [],
        paymentHistory: [],
        reviews: [],
        disputes: []
      }
    });
    expect((await farmerPromise).refundableDepositsHeld).toBe(8000);

    const ownerPromise = firstValueFrom(service.getOwnerDashboard({ district: 'Visakhapatnam' }));
    const oReq = httpMock.expectOne(r => r.url === `${baseUrl}/owner`);
    expect(oReq.request.params.get('district')).toBe('Visakhapatnam');
    oReq.flush({
      success: true,
      message: 'ok',
      data: {
        equipmentCount: 3,
        activeListingsCount: 2,
        pendingRequests: 1,
        approvedBookings: 1,
        activeRentals: 0,
        completedRentals: 2,
        totalEarnings: 12000,
        pendingSettlements: 0,
        equipmentUtilization: [{ equipmentId: 10, equipmentName: 'Tractor', district: 'Visakhapatnam', bookedDays: 5, earnings: 12000, totalBookings: 2 }],
        maintenanceSchedules: []
      }
    });
    expect((await ownerPromise).totalEarnings).toBe(12000);

    const adminPromise = firstValueFrom(service.getAdminDashboard());
    const aReq = httpMock.expectOne(`${baseUrl}/admin`);
    aReq.flush({
      success: true,
      message: 'ok',
      data: {
        totalUsers: 12,
        totalFarmers: 8,
        totalOwners: 3,
        totalEquipment: 10,
        pendingEquipmentVerifications: 2,
        totalBookings: 15,
        pendingBookings: 3,
        activeBookings: 4,
        completedBookings: 7,
        grossPaymentVolume: 90000,
        rentalRevenue: 65000,
        openDisputes: 1,
        resolvedDisputes: 2,
        districtUtilization: [{ district: 'Markapuram', equipmentCount: 4, bookingCount: 6, utilizationPercentage: 45, revenue: 30000 }]
      }
    });
    expect((await adminPromise).districtUtilization[0].utilizationPercentage).toBe(45);
  });
});
