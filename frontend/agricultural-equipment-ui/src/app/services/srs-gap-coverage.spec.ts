import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { jwtInterceptor } from '../interceptors/jwt.interceptor';
import { Catalog } from '../pages/catalog/catalog';
import { Owner } from '../pages/owner/owner';
import { resolveAssetUrl } from './api-utils';
import { DisputeService } from './dispute.service';
import { EquipmentService } from './equipment.service';

function makeValidJwt(role: 'Farmer' | 'Owner' | 'Admin' = 'Owner'): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).replace(/=/g, '');
  const payload = btoa(JSON.stringify({ sub: '7', role, exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=/g, '');
  return `${header}.${payload}.sig`;
}

describe('SRS Gap Coverage: Uploads, Operator Filter, Brand/Capacity Specs, and Owner Disputes', () => {
  let httpMock: HttpTestingController;
  let equipmentService: EquipmentService;
  let disputeService: DisputeService;

  const equipUrl = `${environment.apiBaseUrl}/api/equipment`;
  const catUrl = `${environment.apiBaseUrl}/api/categories`;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('aes_token', makeValidJwt('Owner'));
    localStorage.setItem('aes_token_expires', new Date(Date.now() + 3600_000).toISOString());
    localStorage.setItem('aes_user', JSON.stringify({
      id: 7,
      name: 'Suresh',
      fullName: 'Suresh Owner',
      email: 'owner@test.local',
      role: 'Owner',
      district: 'Guntur'
    }));

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([jwtInterceptor])),
        provideHttpClientTesting()
      ]
    });
    httpMock = TestBed.inject(HttpTestingController);
    equipmentService = TestBed.inject(EquipmentService);
    disputeService = TestBed.inject(DisputeService);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('resolveAssetUrl maps uploaded relative paths to API base URL and preserves static assets', () => {
    expect(resolveAssetUrl('/uploads/equipment/test.png')).toBe(`${environment.apiBaseUrl}/uploads/equipment/test.png`);
    expect(resolveAssetUrl('/images/tractor.svg')).toBe('/images/tractor.svg');
    expect(resolveAssetUrl('https://cdn.example.com/tractor.jpg')).toBe('https://cdn.example.com/tractor.jpg');
    expect(resolveAssetUrl('   ')).toBeNull();
    expect(resolveAssetUrl(null)).toBeNull();
  });

  it('EquipmentService.searchPublic passes hasOperator query parameter when set and uploadImage posts multipart FormData', async () => {
    const searchPromise = firstValueFrom(equipmentService.searchPublic({ district: 'Guntur', hasOperator: true, page: 1, pageSize: 6 }));
    const searchReq = httpMock.expectOne(r => r.url === equipUrl && r.params.get('hasOperator') === 'true' && r.params.get('district') === 'Guntur');
    expect(searchReq.request.method).toBe('GET');
    searchReq.flush({ success: true, message: 'ok', data: { items: [], totalCount: 0, page: 1, pageSize: 6, totalPages: 1 } });
    expect((await searchPromise).totalCount).toBe(0);

    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'tractor.png', { type: 'image/png' });
    const uploadPromise = firstValueFrom(equipmentService.uploadImage(pngFile));
    const uploadReq = httpMock.expectOne(`${equipUrl}/upload-image`);
    expect(uploadReq.request.method).toBe('POST');
    expect(uploadReq.request.body instanceof FormData).toBe(true);
    uploadReq.flush({
      success: true,
      message: 'Equipment image uploaded.',
      data: { imageUrl: '/uploads/equipment/abc.png', fileName: 'abc.png', sizeBytes: 4, contentType: 'image/png' }
    });
    expect((await uploadPromise).imageUrl).toBe('/uploads/equipment/abc.png');
  });

  it('DisputeService.create sends POST /api/disputes for authenticated Owner', async () => {
    const reqPromise = firstValueFrom(disputeService.create({ bookingId: 55, reason: 'Handover delay by renter' }));
    const req = httpMock.expectOne(`${environment.apiBaseUrl}/api/disputes`);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Authorization')).toContain('Bearer ');
    req.flush({
      success: true,
      message: 'Dispute submitted for admin review.',
      data: {
        id: 12,
        bookingId: 55,
        equipmentName: 'Tractor',
        raisedByUserId: 7,
        raisedByName: 'Suresh Owner',
        reason: 'Handover delay by renter',
        evidenceUrls: [],
        status: 'Open',
        createdAt: '2026-12-27T00:00:00Z'
      }
    });
    const created = await reqPromise;
    expect(created.raisedByUserId).toBe(7);
  });

  it('Catalog component filters by operatorFilter (#catalogOperator) and clears it on clearFilters', async () => {
    const fixture: ComponentFixture<Catalog> = TestBed.createComponent(Catalog);
    fixture.detectChanges();

    httpMock.expectOne(`${catUrl}?activeOnly=true`).flush({ success: true, message: 'ok', data: [] });
    await new Promise(resolve => setTimeout(resolve, 210));
    httpMock.expectOne(r => r.url === equipUrl && !r.params.has('hasOperator')).flush({
      success: true,
      message: 'ok',
      data: { items: [], totalCount: 0, page: 1, pageSize: 6, totalPages: 1 }
    });

    const component = fixture.componentInstance;
    component.operatorFilter = 'true';
    component.onFilterChange();
    await new Promise(resolve => setTimeout(resolve, 210));

    const filteredReq = httpMock.expectOne(r => r.url === equipUrl && r.params.get('hasOperator') === 'true');
    filteredReq.flush({ success: true, message: 'ok', data: { items: [], totalCount: 0, page: 1, pageSize: 6, totalPages: 1 } });

    component.clearFilters();
    expect(component.operatorFilter).toBe('');
    await new Promise(resolve => setTimeout(resolve, 210));
    httpMock.expectOne(r => r.url === equipUrl && !r.params.has('hasOperator')).flush({
      success: true,
      message: 'ok',
      data: { items: [], totalCount: 0, page: 1, pageSize: 6, totalPages: 1 }
    });
  });

  it('Owner component submits Brand/Model & Capacity specs and Owner disputes cleanly', async () => {
    const fixture: ComponentFixture<Owner> = TestBed.createComponent(Owner);
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/api/dashboards/owner`).flush({
      success: true,
      message: 'ok',
      data: {
        totalEquipment: 0,
        pendingVerificationEquipment: 0,
        approvedEquipment: 0,
        activeRentals: 0,
        pendingBookingRequests: 0,
        approvedBookings: 0,
        totalEarnings: 0,
        settledDepositDeductions: 0,
        utilizationRatePercent: 0,
        activeMaintenanceBlocks: 0,
        recentBookings: [],
        upcomingMaintenance: []
      }
    });
    httpMock.expectOne(`${equipUrl}/mine`).flush({ success: true, message: 'ok', data: [] });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/availability/mine`).flush({ success: true, message: 'ok', data: [] });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/bookings/owner`).flush({ success: true, message: 'ok', data: [] });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/disputes/my`).flush({ success: true, message: 'ok', data: [] });
    httpMock.expectOne(`${catUrl}?activeOnly=true`).flush({
      success: true,
      message: 'ok',
      data: [{ id: 1, name: 'Tractors', icon: 'bi-truck', isActive: true, count: 0 }]
    });

    const component = fixture.componentInstance;
    component.startAdd();
    expect(component.editing).not.toBeNull();
    component.editing!.name = 'John Deere 5050D';
    component.editing!.categoryId = 1;
    component.editing!.district = 'Guntur';
    component.editing!.brandModel = 'John Deere 5050D';
    component.editing!.capacity = '50 HP / 2.2 acres/hr';
    component.editing!.description = 'Heavy utility agricultural tractor.';

    const fakeInput = { files: [new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'jd.png', { type: 'image/png' })], value: 'jd.png' };
    component.onImageFileSelected({ target: fakeInput as unknown as HTMLInputElement } as unknown as Event);
    const upReq = httpMock.expectOne(`${equipUrl}/upload-image`);
    expect(upReq.request.method).toBe('POST');
    upReq.flush({
      success: true,
      message: 'Equipment image uploaded.',
      data: { imageUrl: '/uploads/equipment/jd.png', fileName: 'jd.png', sizeBytes: 4, contentType: 'image/png' }
    });
    expect(component.editing!.image).toBe('/uploads/equipment/jd.png');

    component.save();

    const createReq = httpMock.expectOne(equipUrl);
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.body.specifications['Brand / Model']).toBe('John Deere 5050D');
    expect(createReq.request.body.specifications['Capacity']).toBe('50 HP / 2.2 acres/hr');
    createReq.flush({
      success: true,
      message: 'Equipment listing created.',
      data: {
        id: 30,
        name: 'John Deere 5050D',
        categoryId: 1,
        category: 'Tractors',
        district: 'Guntur',
        ownerId: 7,
        ownerName: 'Suresh Owner',
        ownerPhone: null,
        baseRent: 1200,
        operatorFee: 300,
        deposit: 3000,
        rating: 0,
        reviews: 0,
        available: true,
        status: 'Pending',
        image: null,
        description: 'Heavy utility agricultural tractor.',
        specifications: { 'Brand / Model': 'John Deere 5050D', 'Capacity': '50 HP / 2.2 acres/hr' }
      }
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/dashboards/owner`).flush({
      success: true,
      message: 'ok',
      data: {
        totalEquipment: 1,
        pendingVerificationEquipment: 1,
        approvedEquipment: 0,
        activeRentals: 0,
        pendingBookingRequests: 0,
        approvedBookings: 0,
        totalEarnings: 0,
        settledDepositDeductions: 0,
        utilizationRatePercent: 0,
        activeMaintenanceBlocks: 0,
        recentBookings: [],
        upcomingMaintenance: []
      }
    });

    // Owner submits dispute on tab
    component.disputeBooking = 55;
    component.disputeReason = 'Returned late with soil caked cutter bar';
    component.submitDispute();
    const dispReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/disputes`);
    expect(dispReq.request.method).toBe('POST');
    dispReq.flush({
      success: true,
      message: 'Dispute submitted for admin review.',
      data: {
        id: 14,
        bookingId: 55,
        equipmentName: 'John Deere 5050D',
        raisedByUserId: 7,
        raisedByName: 'Suresh Owner',
        reason: 'Returned late with soil caked cutter bar',
        evidenceUrls: [],
        status: 'Open',
        createdAt: '2026-12-27T00:00:00Z'
      }
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/disputes/my`).flush({ success: true, message: 'ok', data: [] });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/dashboards/owner`).flush({
      success: true,
      message: 'ok',
      data: {
        totalEquipment: 1,
        pendingVerificationEquipment: 1,
        approvedEquipment: 0,
        activeRentals: 0,
        pendingBookingRequests: 0,
        approvedBookings: 0,
        totalEarnings: 0,
        settledDepositDeductions: 0,
        utilizationRatePercent: 0,
        activeMaintenanceBlocks: 0,
        recentBookings: [],
        upcomingMaintenance: []
      }
    });
  });
});
