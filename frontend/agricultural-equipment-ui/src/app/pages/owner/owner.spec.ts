import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { Owner } from './owner';

describe('Owner component (FR-15 automatic booking completion UI)', () => {
  let component: Owner;
  let fixture: ComponentFixture<Owner>;
  let httpMock: HttpTestingController;

  const emptyDashboard = {
    totalEquipment: 1,
    activeEquipment: 1,
    pendingRequests: 0,
    approvedBookings: 0,
    activeRentals: 0,
    completedRentals: 0,
    totalEarnings: 0,
    pendingDepositSettlements: 1,
    equipmentUtilization: [],
    maintenanceBlocks: []
  };

  function flushInitialOwnerRequests(bookingsPayload: unknown[] = []): void {
    httpMock.match(req => req.url.endsWith('/api/dashboards/owner')).forEach(r =>
      r.flush({ success: true, message: 'ok', data: emptyDashboard })
    );
    httpMock.match(req => req.url.endsWith('/api/categories')).forEach(r =>
      r.flush({ success: true, message: 'ok', data: [{ id: 1, name: 'Tractors', icon: 'bi-truck', isActive: true, count: 1 }] })
    );
    httpMock.match(req => req.url.endsWith('/api/equipment/mine')).forEach(r =>
      r.flush({ success: true, message: 'ok', data: [] })
    );
    httpMock.match(req => req.url.endsWith('/api/availability/mine')).forEach(r =>
      r.flush({ success: true, message: 'ok', data: [] })
    );
    httpMock.match(req => req.url.endsWith('/api/bookings/owner')).forEach(r =>
      r.flush({ success: true, message: 'ok', data: bookingsPayload })
    );
    httpMock.match(req => req.url.endsWith('/api/disputes/my')).forEach(r =>
      r.flush({ success: true, message: 'ok', data: [] })
    );
  }

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [Owner],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();

    fixture = TestBed.createComponent(Owner);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('does not render a manual Complete button on Returned bookings and reflects automatic completion after return inspection', () => {
    const returnedBooking = {
      id: 71,
      equipmentId: 5,
      equipmentName: 'John Deere 5050D',
      farmerId: 2,
      farmerName: 'Ravi Kumar',
      startDate: '2026-12-30',
      endDate: '2026-12-30',
      rentalDays: 1,
      operatorRequested: false,
      baseRent: 2000,
      operatorFee: 0,
      deposit: 5000,
      additionalCharges: 0,
      adjustment: 0,
      total: 7000,
      status: 'Returned',
      rejectionReason: null,
      cancellationReason: null,
      createdAt: '2026-12-28T10:00:00Z',
      history: []
    };

    fixture.detectChanges();
    flushInitialOwnerRequests([returnedBooking]);

    component.tab = 'bookings';
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Awaiting settlement');
    expect(text).toContain('Settle deposit');

    const buttons = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'))
      .map(btn => btn.textContent?.trim());
    expect(buttons).not.toContain('Complete');

    // Submit deposit settlement and verify booking status refresh triggers automatic Completed feedback
    component.openSettlement(returnedBooking as never);
    component.submitDepositSettlement();

    const settleReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/payments/deposit-settlement`);
    expect(settleReq.request.method).toBe('POST');
    settleReq.flush({
      success: true,
      message: 'Deposit settled.',
      data: {
        id: 12,
        bookingId: 71,
        payerUserId: 1,
        payerName: 'Owner',
        amount: 5000,
        depositPortion: 0,
        method: 'MockDepositSettlement',
        paymentType: 'DepositRefund',
        status: 'Refunded',
        transactionReference: 'MOCK-DEP-71',
        notes: 'Full refund',
        paidAt: '2026-12-28T12:00:00Z'
      }
    });

    const completedBooking = { ...returnedBooking, status: 'Completed' };
    httpMock.expectOne(`${environment.apiBaseUrl}/api/bookings/owner`).flush({
      success: true,
      message: 'ok',
      data: [completedBooking]
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/dashboards/owner`).flush({
      success: true,
      message: 'ok',
      data: { ...emptyDashboard, pendingDepositSettlements: 0, completedRentals: 1 }
    });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/bookings/71`).flush({
      success: true,
      message: 'ok',
      data: completedBooking
    });

    fixture.detectChanges();
    expect(component.actionMessage()).toContain('Booking #71 is now Completed');
  });

  it('shows zero-listing onboarding CTA, Archived read-only badge, and separates deposits from earned rental revenue', () => {
    fixture.detectChanges();
    flushInitialOwnerRequests([
      {
        id: 1,
        equipmentId: 5,
        equipmentName: 'John Deere 5050D',
        farmerId: 2,
        farmerName: 'Ravi Kumar',
        startDate: '2027-01-20',
        endDate: '2027-01-20',
        days: 1,
        operator: false,
        baseRent: 2400,
        operatorFee: 0,
        deposit: 8000,
        additionalCharges: 0,
        adjustment: 0,
        total: 10400,
        status: 'Pending',
        history: []
      },
      {
        id: 2,
        equipmentId: 6,
        equipmentName: 'Kirloskar Pump',
        farmerId: 2,
        farmerName: 'Ravi Kumar',
        startDate: '2027-01-22',
        endDate: '2027-01-23',
        days: 2,
        operator: false,
        baseRent: 1500,
        operatorFee: 0,
        deposit: 2500,
        additionalCharges: 0,
        adjustment: 0,
        total: 4000,
        status: 'Completed',
        history: []
      }
    ]);
    fixture.detectChanges();

    // Zero-listing onboarding CTA appears on Overview
    expect(fixture.nativeElement.querySelector('[data-testid="owner-zero-listings-cta"]')).not.toBeNull();

    // Earnings table marks Pending booking as ₹0 (Not earned yet) and excludes deposits
    component.selectTab('earnings');
    fixture.detectChanges();
    const earningsText = fixture.nativeElement.querySelector('[data-testid="owner-earnings-table"]')?.textContent ?? '';
    expect(earningsText).toContain('Not earned yet');
    expect(earningsText).toContain('₹1,500');
    expect(earningsText).toContain('Deposit (excl.)');
    expect(component.bookingEarnedAmount(component.bookings()[0])).toBe(0);
    expect(component.bookingEarnedAmount(component.bookings()[1])).toBe(1500);

    // Archived equipment renders Read-only badge without Edit/Pause/Archive buttons
    component.equipment.set([
      {
        id: 99,
        name: 'Old Archived Tractor',
        categoryId: 1,
        category: 'Tractors',
        district: 'Guntur',
        ownerId: 1,
        ownerName: 'Owner',
        ownerPhone: null,
        baseRent: 1500,
        operatorFee: 0,
        deposit: 3000,
        rating: 0,
        reviews: 0,
        available: false,
        status: 'Archived',
        image: null,
        description: 'Archived',
        specifications: {}
      }
    ]);
    component.selectTab('equipment');
    fixture.detectChanges();
    const eqRow = fixture.nativeElement.querySelector('tbody tr') as HTMLTableRowElement;
    expect(eqRow.textContent).toContain('Read-only');
    expect(eqRow.querySelectorAll('button').length).toBe(0);
  });
});
