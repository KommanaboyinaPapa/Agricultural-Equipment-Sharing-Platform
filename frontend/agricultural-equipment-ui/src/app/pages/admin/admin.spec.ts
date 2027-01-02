import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { Admin } from './admin';

const paged = <T>(items: T[], page = 1, pageSize = 20, totalCount = items.length) => ({
  items,
  totalCount,
  page,
  pageSize,
  totalPages: totalCount === 0 ? 1 : Math.ceil(totalCount / pageSize)
});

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

    const eqReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=1&pageSize=4&status=Pending`);
    eqReq.flush({
      success: true,
      message: 'ok',
      data: paged([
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
      ], 1, 4)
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
    component.verify(component.pendingPreview()[0], 'Approved');
    const verifyReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/50/verify`);
    expect(verifyReq.request.method).toBe('PATCH');
    verifyReq.flush({
      success: true,
      message: 'Equipment listing approved.',
      data: { ...component.pendingPreview()[0], status: 'Approved', verificationNotes: 'Inspected documents' }
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/dashboards/admin`).flush({ success: true, message: 'ok', data: { ...dashPayload, pendingEquipmentVerifications: 0 } });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/categories?activeOnly=false`).flush({ success: true, message: 'ok', data: [{ id: 1, name: 'Tractors', icon: 'bi-truck', description: null, isActive: true, count: 2 }] });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=1&pageSize=4&status=Pending`).flush({ success: true, message: 'ok', data: paged([], 1, 4, 0) });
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

  it('lazy-loads platform bookings and payments when opening the Bookings and Payments tabs', async () => {
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/api/dashboards/admin`).flush({
      success: true,
      message: 'ok',
      data: {
        totalUsers: 5,
        totalFarmers: 2,
        totalOwners: 2,
        totalEquipment: 1,
        pendingEquipmentVerifications: 0,
        totalBookings: 1,
        pendingBookings: 0,
        activeBookings: 0,
        completedBookings: 1,
        grossPaymentVolume: 2400,
        rentalRevenue: 2400,
        openDisputes: 0,
        resolvedDisputes: 0,
        districtUtilization: []
      }
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=1&pageSize=4&status=Pending`).flush({ success: true, message: 'ok', data: paged([], 1, 4, 0) });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/categories?activeOnly=false`).flush({ success: true, message: 'ok', data: [] });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/disputes`).flush({ success: true, message: 'ok', data: [] });

    await fixture.whenStable();
    fixture.detectChanges();

    const navButtons = Array.from(fixture.nativeElement.querySelectorAll('.portal-nav-btn')) as HTMLButtonElement[];
    navButtons.find(b => b.textContent?.includes('Bookings'))!.click();
    const bookingsReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/bookings/admin/paged?page=1&pageSize=20`);
    expect(bookingsReq.request.method).toBe('GET');
    bookingsReq.flush({
      success: true,
      message: 'ok',
      data: paged([
        {
          id: 91,
          equipmentId: 10,
          equipmentName: 'John Deere 5050D',
          farmerId: 5,
          farmerName: 'Suresh',
          ownerId: 2,
          ownerName: 'Ramesh',
          startDate: '2026-12-20',
          endDate: '2026-12-21',
          days: 2,
          rentalUnit: 'Daily',
          durationUnits: 2,
          operator: false,
          baseRent: 2400,
          operatorFee: 0,
          deposit: 3000,
          additionalCharges: 0,
          adjustment: 0,
          total: 5400,
          status: 'Completed',
          createdAt: '2026-12-19T09:00:00Z',
          history: []
        }
      ])
    });

    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.bookings().length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('John Deere 5050D');

    navButtons.find(b => b.textContent?.includes('Payments'))!.click();
    const paymentsReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/payments/admin/paged?page=1&pageSize=20`);
    expect(paymentsReq.request.method).toBe('GET');
    paymentsReq.flush({
      success: true,
      message: 'ok',
      data: paged([
        {
          id: 301,
          bookingId: 91,
          equipmentName: 'John Deere 5050D',
          payerUserId: 5,
          paymentType: 'BookingPayment',
          method: 'UPI',
          amount: 5400,
          depositPortion: 3000,
          status: 'Paid',
          transactionReference: 'MOCK-ADMIN-91',
          isMockPayment: true,
          notes: null,
          paidAt: '2026-12-19T10:00:00Z'
        }
      ])
    });

    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.payments().length).toBe(1);
    expect(component.paidBookingVolume()).toBe(5400);
    expect(fixture.nativeElement.textContent).toContain('MOCK-ADMIN-91');
  });

  it('resets verification filter to Pending when opening Review queue and displays accurate status counts', async () => {
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/api/dashboards/admin`).flush({
      success: true,
      message: 'ok',
      data: {
        totalUsers: 5,
        totalFarmers: 2,
        totalOwners: 2,
        totalEquipment: 4,
        pendingEquipmentVerifications: 2,
        approvedEquipment: 1,
        activeListings: 1,
        rejectedEquipment: 1,
        archivedEquipment: 1,
        totalBookings: 0,
        pendingBookings: 0,
        activeBookings: 0,
        completedBookings: 0,
        grossPaymentVolume: 0,
        rentalRevenue: 0,
        openDisputes: 0,
        resolvedDisputes: 0,
        districtUtilization: []
      }
    });

    const makeEq = (id: number, name: string, status: string) => ({
      id,
      name,
      categoryId: 1,
      category: 'Tractors',
      district: 'Guntur',
      locationDetails: null,
      ownerId: 2,
      ownerName: 'Owner',
      ownerPhone: null,
      baseRent: 1500,
      operatorFee: 300,
      deposit: 4000,
      rating: 0,
      reviews: 0,
      available: status !== 'Archived',
      status,
      verificationNotes: null,
      image: '/images/photos/tractor-tillage.jpg',
      description: 'Test machine',
      specifications: {},
      createdAt: '2026-12-27T00:00:00Z',
      updatedAt: '2026-12-27T00:00:00Z'
    });

    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=1&pageSize=4&status=Pending`).flush({
      success: true,
      message: 'ok',
      data: paged([
        makeEq(2, 'Pending Harvester', 'Pending'),
        makeEq(3, 'Pending Pump', 'Pending')
      ], 1, 4, 2)
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/categories?activeOnly=false`).flush({ success: true, message: 'ok', data: [] });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/disputes`).flush({ success: true, message: 'ok', data: [] });

    await fixture.whenStable();
    fixture.detectChanges();

    const sidebarText = fixture.nativeElement.querySelector('.portal-sidebar-footer')?.textContent ?? '';
    expect(sidebarText).toContain('2 pending approvals');
    expect(component.approvedCount()).toBe(1);
    expect(component.rejectedCount()).toBe(1);
    expect(component.archivedCount()).toBe(1);

    // Simulate user selecting Approved filter on Verification tab, then returning to Overview and clicking Review queue
    component.selectTab('verification');
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=1&pageSize=20`).flush({
      success: true,
      message: 'ok',
      data: paged([
        makeEq(1, 'Approved Tractor', 'Approved'),
        makeEq(2, 'Pending Harvester', 'Pending'),
        makeEq(3, 'Pending Pump', 'Pending'),
        makeEq(4, 'Rejected Sprayer', 'Rejected'),
        makeEq(5, 'Archived Tiller', 'Archived')
      ])
    });
    fixture.detectChanges();

    component.setEquipmentStatusFilter('Approved');
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=1&pageSize=20&status=Approved`).flush({
      success: true,
      message: 'ok',
      data: paged([makeEq(1, 'Approved Tractor', 'Approved')], 1, 20, 1)
    });
    fixture.detectChanges();
    expect(component.filteredEquipment().length).toBe(1);
    const summaryApproved = fixture.nativeElement.querySelector('[data-testid="verification-summary"]')?.textContent ?? '';
    expect(summaryApproved).toContain('Showing 1 of 1 matching listings');
    expect(summaryApproved).toContain('Filter: Approved');
    expect(summaryApproved).toContain('Pending: 2');

    component.selectTab('overview');
    fixture.detectChanges();
    const reviewQueueBtn = Array.from(fixture.nativeElement.querySelectorAll('button')).find(
      b => (b as HTMLButtonElement).textContent?.trim() === 'Review queue'
    ) as HTMLButtonElement;
    reviewQueueBtn.click();
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=1&pageSize=20&status=Pending`).flush({
      success: true,
      message: 'ok',
      data: paged([
        makeEq(2, 'Pending Harvester', 'Pending'),
        makeEq(3, 'Pending Pump', 'Pending')
      ], 1, 20, 2)
    });
    fixture.detectChanges();

    expect(component.tab).toBe('verification');
    expect(component.statusFilter()).toBe('Pending');
    expect(component.filteredEquipment().length).toBe(2);
    const tableText = fixture.nativeElement.querySelector('tbody')?.textContent ?? '';
    expect(tableText).toContain('Pending Harvester');
    expect(tableText).toContain('Pending Pump');
    expect(tableText).not.toContain('Approved Tractor');
  });

  it('maps Admin Bookings headers strictly to the matching BookingDto fields without duplicating equipment names', async () => {
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/api/dashboards/admin`).flush({
      success: true,
      message: 'ok',
      data: {
        totalUsers: 5,
        totalFarmers: 2,
        totalOwners: 2,
        totalEquipment: 2,
        pendingEquipmentVerifications: 0,
        totalBookings: 2,
        pendingBookings: 1,
        activeBookings: 0,
        completedBookings: 1,
        grossPaymentVolume: 18000,
        rentalRevenue: 4000,
        openDisputes: 0,
        resolvedDisputes: 0,
        districtUtilization: []
      }
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=1&pageSize=4&status=Pending`).flush({ success: true, message: 'ok', data: paged([], 1, 4, 0) });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/categories?activeOnly=false`).flush({ success: true, message: 'ok', data: [] });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/disputes`).flush({ success: true, message: 'ok', data: [] });

    await fixture.whenStable();
    fixture.detectChanges();

    const navButtons = Array.from(fixture.nativeElement.querySelectorAll('.portal-nav-btn')) as HTMLButtonElement[];
    navButtons.find(b => b.textContent?.includes('Bookings'))!.click();

    httpMock.expectOne(`${environment.apiBaseUrl}/api/bookings/admin/paged?page=1&pageSize=20`).flush({
      success: true,
      message: 'ok',
      data: paged([
        {
          id: 2,
          equipmentId: 54,
          equipmentName: 'John Deere 5050D 4WD Tractor',
          equipmentImage: '/images/photos/tractor-tillage.jpg',
          equipmentCategory: 'Tractors',
          farmerId: 10,
          farmerName: 'Venkatesh Rao',
          ownerId: 2,
          ownerName: 'Ramesh Naidu',
          startDate: '2027-01-16',
          endDate: '2027-01-17',
          days: 2,
          rentalUnit: 'Daily',
          durationUnits: 2,
          operator: true,
          baseRent: 4800,
          operatorFee: 1200,
          deposit: 8000,
          additionalCharges: 0,
          adjustment: 0,
          total: 14000,
          status: 'Pending',
          createdAt: '2026-12-29T07:00:00Z',
          history: []
        },
        {
          id: 4,
          equipmentId: 64,
          equipmentName: 'Kirloskar 8HP Diesel Irrigation Pump',
          equipmentImage: '/images/photos/irrigation-pump.jpg',
          equipmentCategory: 'Irrigation Pumps',
          farmerId: 10,
          farmerName: 'Venkatesh Rao',
          ownerId: 2,
          ownerName: 'Ramesh Naidu',
          startDate: '2027-01-24',
          endDate: '2027-01-25',
          days: 2,
          rentalUnit: 'Daily',
          durationUnits: 2,
          operator: false,
          baseRent: 1500,
          operatorFee: 0,
          deposit: 2500,
          additionalCharges: 0,
          adjustment: 0,
          total: 4000,
          status: 'Completed',
          createdAt: '2026-12-29T07:00:00Z',
          history: []
        }
      ])
    });

    await fixture.whenStable();
    fixture.detectChanges();

    const table = fixture.nativeElement.querySelector('[data-testid="admin-bookings-table"]') as HTMLTableElement;
    expect(table).not.toBeNull();
    const headers = Array.from(table.querySelectorAll('thead th')).map(th => th.textContent?.trim());
    expect(headers).toEqual(['Booking / Equipment', 'Farmer / Owner', 'Rental Dates', 'Status', 'Total Amount', 'Actions']);

    const rows = Array.from(table.querySelectorAll('tbody tr'));
    expect(rows.length).toBe(2);

    const r0Cells = Array.from(rows[0].querySelectorAll('td'));
    expect(r0Cells.length).toBe(6);
    const bookingText = r0Cells[0].textContent ?? '';
    expect(bookingText).toContain('#2 John Deere 5050D 4WD Tractor');
    expect(bookingText).toContain('Tractors');
    expect(bookingText.match(/John Deere 5050D 4WD Tractor/g)?.length).toBe(1);
    const r0Img = r0Cells[0].querySelector('img') as HTMLImageElement;
    expect(r0Img).not.toBeNull();
    expect(r0Img.getAttribute('src')).toBe('/images/photos/tractor-tillage.jpg');
    expect(r0Img.getAttribute('alt')).toBe('');

    expect(r0Cells[1].textContent).toContain('Farmer: Venkatesh Rao');
    expect(r0Cells[1].textContent).toContain('Owner: Ramesh Naidu');
    expect(r0Cells[2].textContent).toContain('2027-01-16');
    expect(r0Cells[2].textContent).toContain('2027-01-17');
    expect(r0Cells[2].textContent).toContain('2 day(s)');
    expect(r0Cells[3].textContent?.trim()).toBe('Pending');
    expect(r0Cells[4].textContent?.trim()).toBe('₹14,000');
    expect(r0Cells[5].textContent).toContain('Details');
    expect(r0Cells[5].textContent).toContain('Cancel');

    const r1Cells = Array.from(rows[1].querySelectorAll('td'));
    expect(r1Cells.length).toBe(6);
    expect(r1Cells[0].textContent).toContain('#4 Kirloskar 8HP Diesel Irrigation Pump');
    expect(r1Cells[3].textContent?.trim()).toBe('Completed');
    expect(r1Cells[4].textContent?.trim()).toBe('₹4,000');
    expect(r1Cells[5].textContent).toContain('Details');
    expect(r1Cells[5].textContent).not.toContain('Cancel');
  });

  it('clarifies overview preview count, platform-wide KPIs, revenue vs gross volume, and legacy non-AP districts', async () => {
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/api/dashboards/admin`).flush({
      success: true,
      message: 'ok',
      data: {
        totalUsers: 471,
        totalFarmers: 244,
        totalOwners: 226,
        totalEquipment: 24,
        pendingEquipmentVerifications: 5,
        totalBookings: 4,
        pendingBookings: 2,
        activeBookings: 1,
        completedBookings: 1,
        grossPaymentVolume: 4000,
        rentalRevenue: 1500,
        openDisputes: 0,
        resolvedDisputes: 0,
        districtUtilization: [
          { district: 'Guntur', equipmentCount: 5, bookingCount: 2, utilizationPercentage: 2.0, revenue: 0 },
          { district: 'Nashik', equipmentCount: 4, bookingCount: 0, utilizationPercentage: 0, revenue: 0 }
        ]
      }
    });

    const pendingItems = [1, 2, 3, 4, 5].map(id => ({
      id,
      name: `Pending Machine ${id}`,
      categoryId: 1,
      category: 'Tractors',
      district: 'Guntur',
      locationDetails: null,
      ownerId: 2,
      ownerName: 'Owner',
      ownerPhone: null,
      baseRent: 1500,
      operatorFee: 300,
      deposit: 4000,
      rating: 0,
      reviews: 0,
      available: true,
      status: 'Pending',
      verificationNotes: null,
      image: '/images/photos/tractor-tillage.jpg',
      description: 'Test',
      specifications: {},
      createdAt: '2026-12-27T00:00:00Z',
      updatedAt: '2026-12-27T00:00:00Z'
    }));

    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=1&pageSize=4&status=Pending`).flush({ success: true, message: 'ok', data: paged(pendingItems.slice(0, 4), 1, 4, 5) });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/categories?activeOnly=false`).flush({
      success: true,
      message: 'ok',
      data: [{ id: 1, name: 'Tractors', icon: 'bi-truck', description: null, isActive: true, count: 1 }]
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/disputes`).flush({ success: true, message: 'ok', data: [] });

    await fixture.whenStable();
    fixture.detectChanges();

    const overviewText = fixture.nativeElement.textContent ?? '';
    expect(overviewText).toContain('Showing 4 of 5 pending approvals');
    expect(overviewText).toContain('Platform-wide (not filtered)');
    expect(overviewText).toContain('Earned rent & fees (excl. deposits)');
    expect(overviewText).toContain('Gross paid (incl. deposits): ₹4,000');
    expect(overviewText).toContain('1 / 28');
    expect(overviewText).toContain('+ 1 legacy non-AP (Nashik)');
    expect(component.trackedApDistricts().length).toBe(1);
    expect(component.trackedLegacyDistricts().length).toBe(1);

    component.selectTab('analytics');
    fixture.detectChanges();
    const analyticsText = fixture.nativeElement.textContent ?? '';
    expect(analyticsText).toContain('Legacy non-AP');
    expect(analyticsText).toContain('Rental revenue (rental-date basis, excl. deposits): ₹1,500');
    expect(analyticsText).toContain('Gross paid volume (payment-date basis, incl. deposits): ₹4,000');
    expect(analyticsText).toContain('30-day window');
    expect(analyticsText).toContain('Approved, InUse, Returned, and Completed');
    expect(analyticsText).toContain('Pending, Rejected, or Cancelled');
  });

  it('displays exact dispute empty states, payer names, rental/deposit payment breakdown, UTC dates, category grammar, and deactivation guards', async () => {
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/api/dashboards/admin`).flush({
      success: true,
      message: 'ok',
      data: {
        totalUsers: 5,
        totalFarmers: 2,
        totalOwners: 2,
        totalEquipment: 2,
        pendingEquipmentVerifications: 1,
        approvedEquipment: 1,
        activeListings: 1,
        rejectedEquipment: 0,
        archivedEquipment: 3,
        totalBookings: 1,
        pendingBookings: 0,
        activeBookings: 0,
        completedBookings: 1,
        rejectedBookings: 1,
        cancelledBookings: 0,
        grossPaymentVolume: 4000,
        rentalRevenue: 1500,
        openDisputes: 0,
        resolvedDisputes: 0,
        utilizationWindowDays: 30,
        districtUtilization: []
      }
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=1&pageSize=4&status=Pending`).flush({
      success: true,
      message: 'ok',
      data: paged([
        {
          id: 2,
          name: 'Pending Drill',
          categoryId: 1,
          category: 'Sprayers',
          district: 'Guntur',
          locationDetails: null,
          ownerId: 2,
          ownerName: 'Ramesh',
          ownerPhone: null,
          baseRent: 900,
          operatorFee: 0,
          deposit: 1500,
          rentalUnit: 'Daily',
          rating: 0,
          reviews: 0,
          available: true,
          status: 'Pending',
          verificationNotes: null,
          image: null,
          description: 'Pending unit',
          specifications: {},
          createdAt: '2026-12-28T09:00:00Z',
          updatedAt: '2026-12-28T09:00:00Z'
        }
      ], 1, 4, 1)
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/categories?activeOnly=false`).flush({
      success: true,
      message: 'ok',
      data: [
        { id: 1, name: 'Sprayers', icon: 'bi-droplet', description: null, isActive: true, count: 1, approvedCount: 1, pendingCount: 1, rejectedCount: 0, archivedCount: 2 },
        { id: 2, name: 'Harvesters', icon: 'bi-scissors', description: null, isActive: true, count: 0, approvedCount: 0, pendingCount: 0, rejectedCount: 0, archivedCount: 0 }
      ]
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/disputes`).flush({ success: true, message: 'ok', data: [] });

    await fixture.whenStable();
    fixture.detectChanges();

    // Overview shows full listing status breakdown
    const overviewText = fixture.nativeElement.textContent ?? '';
    expect(overviewText).toContain('1 pending · 1 approved (1 active)');
    expect(overviewText).toContain('0 rejected · 3 archived (excl.)');
    expect(overviewText).toContain('1 rejected · 0 cancelled');

    // Disputes empty state when database has zero disputes
    component.selectTab('disputes');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="disputes-empty-state"]')?.textContent?.trim()).toBe('No disputes have been raised yet.');

    // Disputes empty state when records exist but filter excludes them
    component.disputes.set([
      {
        id: 1,
        bookingId: 10,
        equipmentName: 'Sprayer',
        raisedByUserId: 5,
        raisedByName: 'Venkatesh',
        farmerName: 'Venkatesh',
        ownerName: 'Ramesh',
        reason: 'Test reason',
        evidenceUrls: [],
        status: 'Open',
        createdAt: '2026-12-28T10:00:00Z'
      }
    ]);
    component.disputeStatusFilter.set('Resolved');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="disputes-empty-state"]')?.textContent?.trim()).toBe('No disputes match the selected filter.');
    component.disputeStatusFilter.set('');
    fixture.detectChanges();
    const dispText = fixture.nativeElement.textContent ?? '';
    expect(dispText).toContain('Farmer: Venkatesh');
    expect(dispText).toContain('Owner: Ramesh');
    expect(dispText).toContain('In Review');
    expect(dispText).toContain('UTC');

    // Verifications: hourly rate label, submitted date, repeat Approve disabled, confirmation dialog cancel/confirm
    component.selectTab('verification');
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=1&pageSize=20`).flush({
      success: true,
      message: 'ok',
      data: paged([
        {
          id: 1,
          name: 'Hourly Sprayer',
          categoryId: 1,
          category: 'Sprayers',
          district: 'Guntur',
          locationDetails: null,
          ownerId: 2,
          ownerName: 'Ramesh',
          ownerPhone: null,
          baseRent: 250,
          operatorFee: 50,
          deposit: 500,
          rentalUnit: 'Hourly',
          rating: 0,
          reviews: 0,
          available: true,
          status: 'Approved',
          verificationNotes: null,
          image: null,
          description: 'Hourly unit',
          specifications: {},
          createdAt: '2026-12-27T08:30:00Z',
          updatedAt: '2026-12-27T08:30:00Z'
        },
        {
          id: 2,
          name: 'Pending Drill',
          categoryId: 1,
          category: 'Sprayers',
          district: 'Guntur',
          locationDetails: null,
          ownerId: 2,
          ownerName: 'Ramesh',
          ownerPhone: null,
          baseRent: 900,
          operatorFee: 0,
          deposit: 1500,
          rentalUnit: 'Daily',
          rating: 0,
          reviews: 0,
          available: true,
          status: 'Pending',
          verificationNotes: null,
          image: null,
          description: 'Pending unit',
          specifications: {},
          createdAt: '2026-12-28T09:00:00Z',
          updatedAt: '2026-12-28T09:00:00Z'
        }
      ])
    });
    fixture.detectChanges();
    const verRows = Array.from(fixture.nativeElement.querySelectorAll('tbody tr')) as HTMLTableRowElement[];
    expect(verRows[0].textContent).toContain('₹250/hr');
    expect(verRows[0].textContent).toContain('27 Dec 2026');
    const approvedRowBtn = Array.from(verRows[0].querySelectorAll('button')).find(b => b.textContent?.trim() === 'Approve') as HTMLButtonElement;
    expect(approvedRowBtn.disabled).toBe(true);
    const pendingApproveBtn = Array.from(verRows[1].querySelectorAll('button')).find(b => b.textContent?.trim() === 'Approve') as HTMLButtonElement;
    pendingApproveBtn.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')?.textContent).toContain('Pending Drill');
    // Cancel leaves state untouched
    component.cancelConfirmation();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();

    // Categories: singular/plural grammar, duplicate check, and deactivation guard
    component.selectTab('categories');
    fixture.detectChanges();
    const catText = fixture.nativeElement.textContent ?? '';
    expect(catText).toContain('1 approved listing');
    expect(catText).toContain('0 approved listings');
    expect(catText).toContain('Pending: 1');
    expect(catText).toContain('Archived: 2');

    component.newCategoryName = 'sprayers';
    component.addCategory();
    expect(component.actionError()).toContain("already exists");

    component.startEditCategory(component.categories()[0]);
    component.editingCategory!.isActive = false;
    component.confirmSaveCategoryEdit();
    expect(component.actionError()).toContain('Cannot deactivate');
    expect(component.pendingConfirm()).toBeNull();

    // Empty category opens confirmation dialog for deactivation
    component.startEditCategory(component.categories()[1]);
    component.editingCategory!.isActive = false;
    component.confirmSaveCategoryEdit();
    expect(component.pendingConfirm()?.title).toContain('Deactivate category "Harvesters"');
    component.cancelConfirmation();

    // Payments: payer name, DepositRefund vs BookingPayment distinction, UTC timestamp, explanatory copy
    component.selectTab('payments');
    httpMock.expectOne(`${environment.apiBaseUrl}/api/payments/admin/paged?page=1&pageSize=20`).flush({
      success: true,
      message: 'ok',
      data: paged([
        {
          id: 1,
          bookingId: 4,
          equipmentName: 'Kirloskar Pump',
          payerUserId: 10,
          payerName: 'Venkatesh Rao',
          amount: 4000,
          depositPortion: 2500,
          bookingBaseRent: 1500,
          bookingOperatorFee: 0,
          bookingDeposit: 2500,
          method: 'UPI',
          paymentType: 'BookingPayment',
          status: 'Paid',
          transactionReference: 'MOCK-PAY-1',
          paidAt: '2027-01-02T01:51:00Z',
          isMockPayment: true
        },
        {
          id: 2,
          bookingId: 4,
          equipmentName: 'Kirloskar Pump',
          payerUserId: 2,
          payerName: 'Ramesh Naidu',
          amount: 2500,
          depositPortion: 0,
          bookingBaseRent: 1500,
          bookingOperatorFee: 0,
          bookingDeposit: 2500,
          method: 'MockDepositSettlement',
          paymentType: 'DepositRefund',
          status: 'Refunded',
          transactionReference: 'MOCK-REF-2',
          paidAt: '2027-01-02T01:54:00Z',
          isMockPayment: true
        }
      ])
    });

    await fixture.whenStable();
    fixture.detectChanges();
    const payText = fixture.nativeElement.textContent ?? '';
    expect(payText).toContain('Venkatesh Rao');
    expect(payText).toContain('Ramesh Naidu');
    expect(payText).not.toContain('User #10');
    expect(payText).toContain('Booking Payment');
    expect(payText).toContain('Deposit Refund');
    expect(payText).toContain('not additional rental revenue');
    expect(payText).toContain('includes refundable security deposits');
    expect(payText).toContain('02 Jan 2027, 01:51 UTC');
    expect(component.paidBookingVolume()).toBe(4000);
    expect(component.paidBookingRentalTotal()).toBe(1500);
    expect(component.depositRefundVolume()).toBe(2500);
  });

  it('hides Approve/Reject and note input for Archived verification rows while keeping Pending actions enabled', async () => {
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/api/dashboards/admin`).flush({
      success: true,
      message: 'ok',
      data: {
        totalUsers: 5,
        totalFarmers: 2,
        totalOwners: 2,
        totalEquipment: 1,
        pendingEquipmentVerifications: 1,
        approvedEquipment: 0,
        activeListings: 0,
        rejectedEquipment: 0,
        archivedEquipment: 1,
        totalBookings: 0,
        pendingBookings: 0,
        activeBookings: 0,
        completedBookings: 0,
        rejectedBookings: 0,
        cancelledBookings: 0,
        grossPaymentVolume: 0,
        rentalRevenue: 0,
        openDisputes: 0,
        resolvedDisputes: 0,
        utilizationWindowDays: 30,
        districtUtilization: []
      }
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=1&pageSize=4&status=Pending`).flush({
      success: true,
      message: 'ok',
      data: paged([
        {
          id: 11,
          name: 'Pending Machine',
          categoryId: 1,
          category: 'Tractors',
          district: 'Guntur',
          ownerId: 2,
          ownerName: 'Owner',
          baseRent: 1800,
          operatorFee: 0,
          deposit: 3500,
          rentalUnit: 'Daily',
          rating: 0,
          reviews: 0,
          available: true,
          status: 'Pending',
          verificationNotes: null,
          image: null,
          description: 'Pending',
          specifications: {},
          createdAt: '2026-12-29T00:00:00Z'
        }
      ], 1, 4, 1)
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/categories?activeOnly=false`).flush({ success: true, message: 'ok', data: [] });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/disputes`).flush({ success: true, message: 'ok', data: [] });

    await fixture.whenStable();
    fixture.detectChanges();

    component.selectTab('verification');
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=1&pageSize=20`).flush({
      success: true,
      message: 'ok',
      data: paged([
        {
          id: 10,
          name: 'Archived Machine',
          categoryId: 1,
          category: 'Tractors',
          district: 'Guntur',
          ownerId: 2,
          ownerName: 'Owner',
          baseRent: 1500,
          operatorFee: 0,
          deposit: 3000,
          rentalUnit: 'Daily',
          rating: 0,
          reviews: 0,
          available: false,
          status: 'Archived',
          verificationNotes: 'Old note',
          image: null,
          description: 'Archived',
          specifications: {},
          createdAt: '2026-12-10T00:00:00Z'
        },
        {
          id: 11,
          name: 'Pending Machine',
          categoryId: 1,
          category: 'Tractors',
          district: 'Guntur',
          ownerId: 2,
          ownerName: 'Owner',
          baseRent: 1800,
          operatorFee: 0,
          deposit: 3500,
          rentalUnit: 'Daily',
          rating: 0,
          reviews: 0,
          available: true,
          status: 'Pending',
          verificationNotes: null,
          image: null,
          description: 'Pending',
          specifications: {},
          createdAt: '2026-12-29T00:00:00Z'
        }
      ])
    });
    fixture.detectChanges();

    const rows = Array.from(fixture.nativeElement.querySelectorAll('[data-testid="admin-verification-table"] tbody tr')) as HTMLTableRowElement[];
    expect(rows.length).toBe(2);

    // Archived row is strictly read-only
    expect(rows[0].textContent).toContain('Read-only');
    expect(rows[0].querySelector('[data-testid="archived-readonly-badge"]')).not.toBeNull();
    expect(rows[0].querySelectorAll('button').length).toBe(0);
    expect(rows[0].querySelector('input')).toBeNull();
    expect(rows[0].textContent).toContain('Old note');

    // Pending row retains enabled Approve and Reject buttons and editable note input
    const pendingBtns = Array.from(rows[1].querySelectorAll('button')) as HTMLButtonElement[];
    expect(pendingBtns.map(b => b.textContent?.trim())).toEqual(['Approve', 'Reject']);
    expect(pendingBtns.every(b => !b.disabled)).toBe(true);
    expect(rows[1].querySelector('input')).not.toBeNull();
  });

  it('paginates Verifications, Bookings, and Payments via /admin/paged with filter reset and page-size changes', async () => {
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/api/dashboards/admin`).flush({
      success: true,
      message: 'ok',
      data: {
        totalUsers: 5,
        totalFarmers: 2,
        totalOwners: 2,
        totalEquipment: 25,
        pendingEquipmentVerifications: 25,
        approvedEquipment: 0,
        activeListings: 0,
        rejectedEquipment: 0,
        archivedEquipment: 0,
        totalBookings: 22,
        pendingBookings: 22,
        activeBookings: 0,
        completedBookings: 0,
        rejectedBookings: 0,
        cancelledBookings: 0,
        grossPaymentVolume: 0,
        rentalRevenue: 0,
        openDisputes: 0,
        resolvedDisputes: 0,
        utilizationWindowDays: 30,
        districtUtilization: []
      }
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=1&pageSize=4&status=Pending`).flush({
      success: true,
      message: 'ok',
      data: paged([], 1, 4, 25)
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/categories?activeOnly=false`).flush({ success: true, message: 'ok', data: [] });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/disputes`).flush({ success: true, message: 'ok', data: [] });
    await fixture.whenStable();

    // Verifications pagination
    component.selectTab('verification');
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=1&pageSize=20`).flush({
      success: true,
      message: 'ok',
      data: paged([], 1, 20, 25)
    });
    component.goToEquipmentPage(2);
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=2&pageSize=20`).flush({
      success: true,
      message: 'ok',
      data: paged([], 2, 20, 25)
    });
    component.setEquipmentPageSize(10);
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=1&pageSize=10`).flush({
      success: true,
      message: 'ok',
      data: paged([], 1, 10, 25)
    });
    component.setEquipmentStatusFilter('Pending');
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/admin/paged?page=1&pageSize=10&status=Pending`).flush({
      success: true,
      message: 'ok',
      data: paged([], 1, 10, 25)
    });

    // Bookings pagination
    component.selectTab('bookings');
    httpMock.expectOne(`${environment.apiBaseUrl}/api/bookings/admin/paged?page=1&pageSize=20`).flush({
      success: true,
      message: 'ok',
      data: paged([], 1, 20, 22)
    });
    component.goToBookingsPage(2);
    httpMock.expectOne(`${environment.apiBaseUrl}/api/bookings/admin/paged?page=2&pageSize=20`).flush({
      success: true,
      message: 'ok',
      data: paged([], 2, 20, 22)
    });
    component.setBookingStatusFilter('Pending');
    httpMock.expectOne(`${environment.apiBaseUrl}/api/bookings/admin/paged?page=1&pageSize=20&status=Pending`).flush({
      success: true,
      message: 'ok',
      data: paged([], 1, 20, 22)
    });

    // Payments pagination
    component.selectTab('payments');
    httpMock.expectOne(`${environment.apiBaseUrl}/api/payments/admin/paged?page=1&pageSize=20`).flush({
      success: true,
      message: 'ok',
      data: paged([], 1, 20, 30)
    });
    component.setPaymentsPageSize(50);
    httpMock.expectOne(`${environment.apiBaseUrl}/api/payments/admin/paged?page=1&pageSize=50`).flush({
      success: true,
      message: 'ok',
      data: paged([], 1, 50, 30)
    });
    component.setPaymentTypeFilter('DepositRefund');
    httpMock.expectOne(`${environment.apiBaseUrl}/api/payments/admin/paged?page=1&pageSize=50&paymentType=DepositRefund`).flush({
      success: true,
      message: 'ok',
      data: paged([], 1, 50, 5)
    });

    expect(component.paymentsTotalCount()).toBe(5);
  });
});
