import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { Admin } from './admin';

describe('Admin component (dashboard, verification, categories, and disputes)', () => {
  let component: Admin;
  let fixture: ComponentFixture<Admin>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [Admin],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();

    fixture = TestBed.createComponent(Admin);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('loads admin dashboard, equipment, categories, and disputes; verifies equipment, adds category, and updates dispute status', async () => {
    fixture.detectChanges();

    const dashPayload = {
      totalUsers: 5,
      totalFarmers: 2,
      totalOwners: 2,
      totalEquipment: 1,
      pendingEquipmentVerifications: 1,
      totalBookings: 0,
      pendingBookings: 0,
      activeBookings: 0,
      completedBookings: 0,
      grossPaymentVolume: 0,
      rentalRevenue: 0,
      openDisputes: 1,
      resolvedDisputes: 0,
      districtUtilization: [{ district: 'Guntur', equipmentCount: 1, bookingCount: 0, utilizationPercentage: 0, revenue: 0 }]
    };

    const dashReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/dashboards/admin`);
    dashReq.flush({ success: true, message: 'ok', data: dashPayload });

    const eqReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin`);
    eqReq.flush({
      success: true,
      message: 'ok',
      data: [
        {
          id: 50,
          name: 'Rotavator X',
          categoryId: 3,
          category: 'Tillers',
          district: 'Guntur',
          locationDetails: null,
          ownerId: 2,
          ownerName: 'Vikram Shinde',
          ownerPhone: null,
          baseRent: 1100,
          operatorFee: 250,
          deposit: 3000,
          rating: 0,
          reviews: 0,
          available: true,
          status: 'Pending',
          verificationNotes: null,
          image: null,
          description: 'Heavy duty tiller',
          specifications: {},
          createdAt: '2026-12-27T00:00:00Z',
          updatedAt: '2026-12-27T00:00:00Z'
        }
      ]
    });

    const catReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/categories?activeOnly=false`);
    catReq.flush({
      success: true,
      message: 'ok',
      data: [{ id: 1, name: 'Tractors', icon: 'bi-truck', description: null, isActive: true, count: 1 }]
    });

    const dispReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/disputes`);
    dispReq.flush({
      success: true,
      message: 'ok',
      data: [
        {
          id: 70,
          bookingId: 12,
          equipmentName: 'Tractor',
          raisedByUserId: 5,
          raisedByName: 'Ravi',
          reason: 'Fuel deduction dispute',
          evidenceUrls: [],
          status: 'Open',
          resolutionNotes: null,
          resolvedByUserId: null,
          resolvedByName: null,
          createdAt: '2026-12-27T00:00:00Z',
          resolvedAt: null
        }
      ]
    });

    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.dashboard()?.totalUsers).toBe(5);
    expect(component.pending().length).toBe(1);

    const adminDistrictSelect = fixture.nativeElement.querySelector('#adminFilterDistrict') as HTMLSelectElement;
    expect(adminDistrictSelect.options.length).toBe(29);
    expect(Array.from(adminDistrictSelect.options).map(o => o.value)).toContain('Markapuram');

    component.verificationNotes[50] = 'Inspected documents';
    component.verify(component.equipment()[0], 'Approved');
    const verifyReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/50/verify`);
    expect(verifyReq.request.method).toBe('PATCH');
    verifyReq.flush({
      success: true,
      message: 'Equipment listing approved.',
      data: { ...component.equipment()[0], status: 'Approved', verificationNotes: 'Inspected documents' }
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/dashboards/admin`).flush({ success: true, message: 'ok', data: { ...dashPayload, pendingEquipmentVerifications: 0 } });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/categories?activeOnly=false`).flush({ success: true, message: 'ok', data: [{ id: 1, name: 'Tractors', icon: 'bi-truck', description: null, isActive: true, count: 2 }] });
    expect(component.pending().length).toBe(0);

    component.newCategoryName = 'Seeders';
    component.addCategory();
    const createCatReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/categories`);
    expect(createCatReq.request.method).toBe('POST');
    createCatReq.flush({
      success: true,
      message: 'Category created.',
      data: { id: 6, name: 'Seeders', icon: 'bi-grid', description: null, isActive: true, count: 0 }
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/dashboards/admin`).flush({ success: true, message: 'ok', data: dashPayload });
    expect(component.categories().some(c => c.name === 'Seeders')).toBe(true);

    component.disputeNotesById[70] = 'Refund upheld';
    component.updateDispute(component.disputes()[0], 'Resolved');
    const updateDispReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/disputes/70`);
    expect(updateDispReq.request.method).toBe('PATCH');
    updateDispReq.flush({
      success: true,
      message: 'Dispute updated.',
      data: { ...component.disputes()[0], status: 'Resolved', resolutionNotes: 'Refund upheld' }
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/dashboards/admin`).flush({ success: true, message: 'ok', data: { ...dashPayload, openDisputes: 0, resolvedDisputes: 1 } });
    expect(component.disputes()[0].status).toBe('Resolved');
  });
});
