import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../services/auth.service';
import { EquipmentDetail } from './equipment-detail';

describe('EquipmentDetail component (Phase 3 availability & booking)', () => {
  let component: EquipmentDetail;
  let fixture: ComponentFixture<EquipmentDetail>;
  let httpMock: HttpTestingController;
  let auth: AuthService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [EquipmentDetail],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: of(new Map([['id', '101']])) } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(EquipmentDetail);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('loads equipment details, blocks, reviews, runs availability check & price breakdown, and submits booking', async () => {
    fixture.detectChanges();

    const eqReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/101`);
    eqReq.flush({
      success: true,
      message: 'ok',
      data: {
        id: 101,
        name: 'Mahindra 575 DI',
        categoryId: 1,
        category: 'Tractors',
        district: 'Guntur',
        locationDetails: null,
        ownerId: 2,
        ownerName: 'Suresh',
        ownerPhone: '+91 9876543210',
        baseRent: 2000,
        operatorFee: 500,
        deposit: 5000,
        rating: 4.8,
        reviews: 1,
        available: true,
        status: 'Approved',
        verificationNotes: null,
        image: null,
        description: '45 HP Tractor',
        specifications: { Power: '45 HP' },
        createdAt: '2026-12-27T00:00:00Z',
        updatedAt: '2026-12-27T00:00:00Z'
      }
    });

    const revReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/101/reviews`);
    revReq.flush({ success: true, message: 'ok', data: [] });

    const blocksReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/101/availability-blocks`);
    blocksReq.flush({
      success: true,
      message: 'ok',
      data: [
        {
          id: 1,
          equipmentId: 101,
          equipmentName: 'Mahindra 575 DI',
          startDate: '2027-06-10',
          endDate: '2027-06-12',
          blockType: 'Maintenance',
          reason: 'Scheduled service',
          createdAt: '2026-12-27T00:00:00Z'
        }
      ]
    });

    await fixture.whenStable();
    expect(component.availabilityBlocks().length).toBe(1);

    // Date change runs availability/check and bookings/price-breakdown
    component.startDate = '2027-05-10';
    component.endDate = '2027-05-11';
    component.operator = true;
    component.updateDates();

    const availReq = httpMock.expectOne(r => r.url === `${environment.apiBaseUrl}/api/equipment/101/availability/check`);
    availReq.flush({ success: true, message: 'Available', data: { isAvailable: true, reason: null, blockedRanges: [] } });

    const priceReq = httpMock.expectOne(r => r.url === `${environment.apiBaseUrl}/api/bookings/price-breakdown`);
    priceReq.flush({
      success: true,
      message: 'ok',
      data: {
        days: 2,
        dailyRate: 2000,
        operatorDailyFee: 500,
        operator: true,
        baseRent: 4000,
        operatorFee: 1000,
        deposit: 5000,
        additionalCharges: 0,
        adjustment: 0,
        total: 10000
      }
    });

    expect(component.total).toBe(10000);
    expect(component.availabilityCheck()?.isAvailable).toBe(true);

    // Simulate Farmer session & submit booking
    const header = btoa(JSON.stringify({ alg: 'HS256' })).replace(/=/g, '');
    const payload = btoa(JSON.stringify({ sub: '10', exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=/g, '');
    localStorage.setItem('aes_token', `${header}.${payload}.sig`);
    localStorage.setItem('aes_token_expires', new Date(Date.now() + 3600_000).toISOString());
    auth.currentUser.set({ id: 10, name: 'Ravi', fullName: 'Ravi', email: 'ravi@example.com', role: 'Farmer' });

    component.request();
    const bookReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/bookings`);
    expect(bookReq.request.method).toBe('POST');
    expect(bookReq.request.body).toEqual({
      equipmentId: 101,
      startDate: '2027-05-10',
      endDate: '2027-05-11',
      operator: true
    });
    bookReq.flush({
      success: true,
      message: 'Booking request submitted successfully.',
      data: {
        id: 88,
        equipmentId: 101,
        equipmentName: 'Mahindra 575 DI',
        farmerId: 10,
        farmerName: 'Ravi',
        ownerId: 2,
        ownerName: 'Suresh',
        startDate: '2027-05-10',
        endDate: '2027-05-11',
        days: 2,
        operator: true,
        status: 'Pending',
        baseRent: 4000,
        operatorFee: 1000,
        deposit: 5000,
        additionalCharges: 0,
        adjustment: 0,
        total: 10000,
        cancellationReason: null,
        rejectionReason: null,
        handover: null,
        returnInspection: null,
        history: [],
        createdAt: '2026-12-27T00:00:00Z'
      }
    });

    // After creation, detail refreshes availability & breakdown
    const postAvail = httpMock.expectOne(r => r.url === `${environment.apiBaseUrl}/api/equipment/101/availability/check`);
    postAvail.flush({ success: true, message: 'Overlap', data: { isAvailable: false, reason: 'Overlap', blockedRanges: [] } });
    const postPrice = httpMock.expectOne(r => r.url === `${environment.apiBaseUrl}/api/bookings/price-breakdown`);
    postPrice.flush({ success: true, message: 'ok', data: { days: 2, dailyRate: 2000, operatorDailyFee: 500, operator: true, baseRent: 4000, operatorFee: 1000, deposit: 5000, additionalCharges: 0, adjustment: 0, total: 10000 } });

    expect(component.isSuccessMessage()).toBe(true);
    expect(component.createdBooking()?.id).toBe(88);
  });

  it('supports hourly availability check, min 1h guard, price breakdown, and booking submission for Hourly equipment', async () => {
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/101`).flush({
      success: true,
      message: 'ok',
      data: {
        id: 101,
        name: 'Power Weeder Hourly',
        categoryId: 3,
        category: 'Tillers',
        district: 'Guntur',
        ownerId: 2,
        ownerName: 'Suresh',
        ownerPhone: null,
        baseRent: 500,
        operatorFee: 100,
        deposit: 1500,
        rating: 4.9,
        reviews: 0,
        available: true,
        status: 'Approved',
        image: null,
        description: 'Hourly tiller rental.',
        specifications: {},
        rentalUnit: 'Hourly'
      }
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/101/reviews`).flush({ success: true, message: 'ok', data: [] });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/101/availability-blocks`).flush({ success: true, message: 'ok', data: [] });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('#bookingStartDateTime')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#rentalHoursInput')).not.toBeNull();

    // < 1 hour rejected client-side without issuing API calls
    component.startDateTime = '2027-05-10T09:00';
    component.endDateTime = '2027-05-10T09:45';
    component.updateDates();
    expect(component.availabilityCheck()?.isAvailable).toBe(false);
    expect(component.availabilityCheck()?.reason).toContain('1 hour');

    // Valid 3 hour window triggers hourly check & breakdown
    component.endDateTime = '2027-05-10T12:00';
    component.operator = true;
    component.updateDates();

    const availReq = httpMock.expectOne(r => r.url === `${environment.apiBaseUrl}/api/equipment/101/availability/check` && r.params.get('startDateTime') === '2027-05-10T09:00');
    availReq.flush({ success: true, message: 'ok', data: { isAvailable: true, reason: null, blockedRanges: [] } });
    const priceReq = httpMock.expectOne(r => r.url === `${environment.apiBaseUrl}/api/bookings/price-breakdown` && r.params.get('endDateTime') === '2027-05-10T12:00');
    priceReq.flush({
      success: true,
      message: 'ok',
      data: {
        days: 1,
        dailyRate: 500,
        operatorDailyFee: 100,
        operator: true,
        baseRent: 1500,
        operatorFee: 300,
        deposit: 1500,
        additionalCharges: 0,
        adjustment: 0,
        total: 3300,
        rentalUnit: 'Hourly',
        durationUnits: 3
      }
    });
    expect(component.hours).toBe(3);
    expect(component.total).toBe(3300);

    const header = btoa(JSON.stringify({ alg: 'HS256' })).replace(/=/g, '');
    const payload = btoa(JSON.stringify({ sub: '10', exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=/g, '');
    localStorage.setItem('aes_token', `${header}.${payload}.sig`);
    localStorage.setItem('aes_token_expires', new Date(Date.now() + 3600_000).toISOString());
    auth.currentUser.set({ id: 10, name: 'Ravi', fullName: 'Ravi', email: 'ravi@example.com', role: 'Farmer' });

    component.request();
    const bookReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/bookings`);
    expect(bookReq.request.body).toEqual({
      equipmentId: 101,
      startDateTime: '2027-05-10T09:00',
      endDateTime: '2027-05-10T12:00',
      operator: true
    });
    bookReq.flush({
      success: true,
      message: 'ok',
      data: {
        id: 105,
        equipmentId: 101,
        equipmentName: 'Power Weeder Hourly',
        farmerId: 10,
        farmerName: 'Ravi',
        ownerId: 2,
        ownerName: 'Suresh',
        startDate: '2027-05-10',
        endDate: '2027-05-10',
        days: 1,
        durationUnits: 3,
        rentalUnit: 'Hourly',
        startDateTime: '2027-05-10T09:00:00',
        endDateTime: '2027-05-10T12:00:00',
        operator: true,
        status: 'Pending',
        baseRent: 1500,
        operatorFee: 300,
        deposit: 1500,
        total: 3300
      }
    });
    httpMock.expectOne(r => r.url === `${environment.apiBaseUrl}/api/equipment/101/availability/check`).flush({ success: true, message: 'ok', data: { isAvailable: false, reason: 'Overlap', blockedRanges: [] } });
    httpMock.expectOne(r => r.url === `${environment.apiBaseUrl}/api/bookings/price-breakdown`).flush({ success: true, message: 'ok', data: { days: 1, dailyRate: 500, operatorDailyFee: 100, operator: true, baseRent: 1500, operatorFee: 300, deposit: 1500, additionalCharges: 0, adjustment: 0, total: 3300, rentalUnit: 'Hourly', durationUnits: 3 } });
    expect(component.createdBooking()?.id).toBe(105);
  });

  it('renders interactive multi-image gallery thumbnails and compatible implements on equipment detail', async () => {
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/101`).flush({
      success: true,
      message: 'ok',
      data: {
        id: 101,
        name: 'Gallery & Implement Tractor',
        categoryId: 1,
        category: 'Tractors',
        district: 'Guntur',
        ownerId: 2,
        ownerName: 'Suresh',
        ownerPhone: null,
        baseRent: 2400,
        operatorFee: 500,
        deposit: 6000,
        rating: 4.8,
        reviews: 0,
        available: true,
        status: 'Approved',
        image: '/images/front.png',
        images: [
          { id: 1, imageUrl: '/images/front.png', displayOrder: 0, isPrimary: true },
          { id: 2, imageUrl: '/images/side.png', displayOrder: 1, isPrimary: false }
        ],
        implements: [
          { id: 5, name: '6-ft Rotavator', implementType: 'Tillage', specification: '42 blades', isIncludedInRate: true, additionalRate: 0 },
          { id: 6, name: 'Hydraulic Trailer', implementType: 'Haulage', specification: '5 Ton', isIncludedInRate: false, additionalRate: 600 }
        ],
        description: 'Tractor with gallery and implements.',
        specifications: { Power: '50 HP' },
        rentalUnit: 'Daily'
      }
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/101/reviews`).flush({ success: true, message: 'ok', data: [] });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment/101/availability-blocks`).flush({ success: true, message: 'ok', data: [] });
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('6-ft Rotavator');
    expect(text).toContain('Included in rental rate');
    expect(text).toContain('Hydraulic Trailer');
    expect(text).toContain('+₹600 additional');
    expect(component.displayedImageUrl()).toBe('/images/front.png');

    const thumbBtn = fixture.nativeElement.querySelector('button[aria-label="View photo 2"]') as HTMLButtonElement;
    expect(thumbBtn).not.toBeNull();
    thumbBtn.click();
    fixture.detectChanges();
    expect(component.displayedImageUrl()).toBe('/images/side.png');
  });
});
