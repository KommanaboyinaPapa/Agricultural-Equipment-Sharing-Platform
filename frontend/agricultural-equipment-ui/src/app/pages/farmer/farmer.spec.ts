import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { Farmer } from './farmer';

describe('Farmer component (dashboard separation, payments, reviews, disputes, cancellation)', () => {
  let component: Farmer;
  let fixture: ComponentFixture<Farmer>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [Farmer],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();

    fixture = TestBed.createComponent(Farmer);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('separates Pending bookings from Active rentals, cleans equipment titles, prevents duplicate payment, and confirms cancel', async () => {
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/api/dashboards/farmer`).flush({
      success: true,
      message: 'ok',
      data: {
        totalBookings: 3,
        pendingBookings: 1,
        activeBookings: 1,
        completedBookings: 1,
        totalSpent: 1500,
        refundableDepositsHeld: 4500,
        recentBookings: [],
        paymentHistory: [],
        reviews: [],
        disputes: []
      }
    });

    httpMock.expectOne(`${environment.apiBaseUrl}/api/bookings/farmer`).flush({
      success: true,
      message: 'ok',
      data: [
        {
          id: 1,
          equipmentId: 44,
          equipmentName: 'Swaraj Phase3 Tractor 1798380273278-3-0-vshnh',
          equipmentCategory: 'Harvesters',
          farmerId: 10,
          farmerName: 'Venkatesh Rao',
          ownerId: 2,
          ownerName: 'Ramesh Naidu',
          startDate: '2027-01-20',
          endDate: '2027-01-20',
          days: 1,
          rentalUnit: 'Daily',
          durationUnits: 1,
          operator: false,
          baseRent: 2000,
          operatorFee: 0,
          deposit: 4000,
          total: 6000,
          status: 'Pending',
          history: []
        },
        {
          id: 3,
          equipmentId: 62,
          equipmentName: 'KisanKraft 600L Mist Orchard Sprayer',
          equipmentCategory: 'Sprayers',
          farmerId: 10,
          farmerName: 'Venkatesh Rao',
          ownerId: 2,
          ownerName: 'Ramesh Naidu',
          startDate: '2027-01-22',
          endDate: '2027-01-23',
          days: 2,
          rentalUnit: 'Daily',
          durationUnits: 2,
          operator: false,
          baseRent: 2900,
          operatorFee: 0,
          deposit: 4500,
          total: 7400,
          status: 'Approved',
          history: []
        },
        {
          id: 4,
          equipmentId: 64,
          equipmentName: 'Kirloskar 8HP Diesel Irrigation Pump',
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
          total: 4000,
          status: 'Completed',
          history: []
        }
      ]
    });

    httpMock.expectOne(`${environment.apiBaseUrl}/api/payments/my`).flush({
      success: true,
      message: 'ok',
      data: [
        {
          id: 1,
          bookingId: 4,
          equipmentName: 'Kirloskar 8HP Diesel Irrigation Pump',
          payerUserId: 10,
          amount: 4000,
          depositPortion: 2500,
          bookingBaseRent: 1500,
          bookingOperatorFee: 0,
          bookingDeposit: 2500,
          method: 'UPI',
          paymentType: 'BookingPayment',
          status: 'Paid',
          transactionReference: 'MOCK-PAY-4',
          paidAt: '2027-01-02T01:51:00Z',
          isMockPayment: true
        },
        {
          id: 2,
          bookingId: 4,
          equipmentName: 'Kirloskar 8HP Diesel Irrigation Pump',
          payerUserId: 2,
          amount: 2500,
          depositPortion: 0,
          bookingBaseRent: 1500,
          bookingOperatorFee: 0,
          bookingDeposit: 2500,
          method: 'MockDepositSettlement',
          paymentType: 'DepositRefund',
          status: 'Refunded',
          transactionReference: 'MOCK-REF-4',
          paidAt: '2027-01-02T01:54:00Z',
          isMockPayment: true
        }
      ]
    });

    httpMock.expectOne(`${environment.apiBaseUrl}/api/reviews/my`).flush({ success: true, message: 'ok', data: [] });
    httpMock.expectOne(`${environment.apiBaseUrl}/api/disputes/my`).flush({ success: true, message: 'ok', data: [] });

    await fixture.whenStable();
    fixture.detectChanges();

    // Pending vs Active strictly separated
    expect(component.pendingBookings().map(b => b.id)).toEqual([1]);
    expect(component.activeRentals().map(b => b.id)).toEqual([3]);
    expect(component.activeBookingsCount()).toBe(1);

    const pendingCard = fixture.nativeElement.querySelector('[data-testid="farmer-pending-section"]')?.textContent ?? '';
    const activeCard = fixture.nativeElement.querySelector('[data-testid="farmer-active-section"]')?.textContent ?? '';
    expect(pendingCard).toContain('Swaraj Phase3 Tractor');
    expect(pendingCard).not.toContain('1798380273278-3-0-vshnh');
    expect(pendingCard).not.toContain('KisanKraft');
    expect(activeCard).toContain('KisanKraft 600L Mist Orchard Sprayer');
    expect(activeCard).not.toContain('Swaraj Phase3 Tractor');

    // Payments KPIs & duplicate-payment prevention
    component.selectTab('payments');
    fixture.detectChanges();
    expect(component.paidBookingIds().has(4)).toBe(true);
    expect(component.depositsRefundedTotal()).toBe(2500);
    component.selectedPaymentBooking = 4;
    expect(component.selectedPaymentAlreadyPaid()).toBe(true);
    component.paySelected();
    expect(component.actionError()).toContain('already been paid');
    expect(fixture.nativeElement.textContent).toContain('02 Jan 2027, 01:51 UTC');

    // Cancellation confirmation dialog opens & cancels cleanly without HTTP call on dismiss
    component.selectTab('bookings');
    fixture.detectChanges();
    component.requestCancel(component.pendingBookings()[0]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')?.textContent).toContain('Cancel booking #1?');
    component.pendingCancelBooking.set(null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
  });
});
