import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { jwtInterceptor } from '../interceptors/jwt.interceptor';
import { BookingService } from './booking.service';
import { PaymentService } from './payment.service';

function makeValidJwt(): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).replace(/=/g, '');
  const payload = btoa(JSON.stringify({ sub: '2', exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=/g, '');
  return `${header}.${payload}.sig`;
}

describe('Phase 4: Handover, Return Inspections & Mock Payments', () => {
  let bookingService: BookingService;
  let paymentService: PaymentService;
  let httpMock: HttpTestingController;

  const bkUrl = `${environment.apiBaseUrl}/api/bookings`;
  const payUrl = `${environment.apiBaseUrl}/api/payments`;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('aes_token', makeValidJwt());
    localStorage.setItem('aes_token_expires', new Date(Date.now() + 3600_000).toISOString());
    localStorage.setItem('aes_user', JSON.stringify({ id: 2, name: 'Suresh', fullName: 'Suresh', email: 's@test.local', role: 'Owner' }));

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([jwtInterceptor])),
        provideHttpClientTesting()
      ]
    });
    bookingService = TestBed.inject(BookingService);
    paymentService = TestBed.inject(PaymentService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('records handover and return inspections with late fees and loads inspection history', async () => {
    const handoverPromise = firstValueFrom(
      bookingService.recordHandover(50, { meterReading: 120.5, condition: 'Good', notes: 'Full tank' })
    );
    const handoverReq = httpMock.expectOne(`${bkUrl}/50/handover`);
    expect(handoverReq.request.method).toBe('POST');
    expect(handoverReq.request.body).toEqual({ meterReading: 120.5, condition: 'Good', notes: 'Full tank' });
    handoverReq.flush({
      success: true,
      message: 'Handover inspection completed.',
      data: {
        id: 1,
        bookingId: 50,
        inspectorUserId: 2,
        inspectorName: 'Suresh',
        inspectionType: 'Handover',
        meterReading: 120.5,
        condition: 'Good',
        notes: 'Full tank',
        damageReported: false,
        damageDescription: null,
        lateFee: 0,
        adjustment: 0,
        adjustmentReason: null,
        inspectedAt: '2026-12-27T00:00:00Z'
      }
    });
    expect((await handoverPromise).inspectionType).toBe('Handover');

    const returnPromise = firstValueFrom(
      bookingService.recordReturnInspection(50, {
        meterReading: 150,
        condition: 'Fair',
        damageReported: true,
        damageDescription: 'Minor fender scratch',
        lateFee: 250,
        adjustment: 100,
        adjustmentReason: 'Cleaning'
      })
    );
    const returnReq = httpMock.expectOne(`${bkUrl}/50/return-inspection`);
    expect(returnReq.request.method).toBe('POST');
    expect(returnReq.request.body.lateFee).toBe(250);
    returnReq.flush({
      success: true,
      message: 'Return inspection saved.',
      data: {
        id: 2,
        bookingId: 50,
        inspectorUserId: 2,
        inspectorName: 'Suresh',
        inspectionType: 'Return',
        meterReading: 150,
        condition: 'Fair',
        notes: null,
        damageReported: true,
        damageDescription: 'Minor fender scratch',
        lateFee: 250,
        adjustment: 100,
        adjustmentReason: 'Cleaning',
        inspectedAt: '2026-12-28T00:00:00Z'
      }
    });
    expect((await returnPromise).lateFee).toBe(250);

    const logsPromise = firstValueFrom(bookingService.getInspections(50));
    const logsReq = httpMock.expectOne(`${bkUrl}/50/inspections`);
    expect(logsReq.request.method).toBe('GET');
    logsReq.flush({ success: true, message: 'ok', data: [] });
    expect(await logsPromise).toEqual([]);
  });

  it('initiates mock payment, supports simulated failures, settles deposits, and loads payment history', async () => {
    const payPromise = firstValueFrom(
      paymentService.initiateMockPayment({ bookingId: 50, method: 'UPI', simulateFailure: false, notes: 'Booking ref' })
    );
    const payReq = httpMock.expectOne(`${payUrl}/mock`);
    expect(payReq.request.method).toBe('POST');
    expect(payReq.request.body).toEqual({ bookingId: 50, method: 'UPI', simulateFailure: false, notes: 'Booking ref' });
    payReq.flush({
      success: true,
      message: 'Mock payment recorded.',
      data: {
        id: 301,
        bookingId: 50,
        equipmentName: 'Tractor',
        payerUserId: 10,
        amount: 10000,
        depositPortion: 5000,
        method: 'UPI',
        paymentType: 'BookingPayment',
        status: 'Paid',
        transactionReference: 'MOCK-TXN-1234',
        notes: 'Mock payment recorded.',
        paidAt: '2026-12-27T00:00:00Z',
        isMockPayment: true
      }
    });
    expect((await payPromise).status).toBe('Paid');

    const settlePromise = firstValueFrom(
      paymentService.settleDeposit({ bookingId: 50, deductionAmount: 350, reason: 'Late return + cleaning' })
    );
    const settleReq = httpMock.expectOne(`${payUrl}/deposit-settlement`);
    expect(settleReq.request.method).toBe('POST');
    expect(settleReq.request.body).toEqual({ bookingId: 50, deductionAmount: 350, reason: 'Late return + cleaning' });
    settleReq.flush({
      success: true,
      message: 'Security deposit settlement recorded.',
      data: {
        id: 302,
        bookingId: 50,
        equipmentName: 'Tractor',
        payerUserId: 2,
        amount: 4650,
        depositPortion: 350,
        method: 'MockDepositSettlement',
        paymentType: 'DepositSettlement',
        status: 'DepositSettled',
        transactionReference: 'MOCK-DEP-9999',
        notes: 'Late return + cleaning',
        paidAt: '2026-12-28T00:00:00Z',
        isMockPayment: true
      }
    });
    expect((await settlePromise).status).toBe('DepositSettled');

    const myPayPromise = firstValueFrom(paymentService.getMyPayments());
    const myPayReq = httpMock.expectOne(`${payUrl}/my`);
    expect(myPayReq.request.method).toBe('GET');
    myPayReq.flush({ success: true, message: 'ok', data: [] });
    expect(await myPayPromise).toEqual([]);
  });
});
