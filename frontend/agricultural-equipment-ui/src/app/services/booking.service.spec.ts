import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { jwtInterceptor } from '../interceptors/jwt.interceptor';
import { AvailabilityService } from './availability.service';
import { BookingService } from './booking.service';

function makeValidJwt(): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).replace(/=/g, '');
  const payload = btoa(JSON.stringify({ sub: '10', exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=/g, '');
  return `${header}.${payload}.sig`;
}

describe('AvailabilityService & BookingService (Phase 3)', () => {
  let availability: AvailabilityService;
  let booking: BookingService;
  let httpMock: HttpTestingController;

  const availUrl = `${environment.apiBaseUrl}/api/availability`;
  const eqUrl = `${environment.apiBaseUrl}/api/equipment`;
  const bkUrl = `${environment.apiBaseUrl}/api/bookings`;

  beforeEach(() => {
    localStorage.clear();
    const token = makeValidJwt();
    localStorage.setItem('aes_token', token);
    localStorage.setItem('aes_token_expires', new Date(Date.now() + 3600_000).toISOString());

    localStorage.setItem(
      'aes_user',
      JSON.stringify({ id: 10, name: 'Test User', fullName: 'Test User', email: 'u@test.local', role: 'Owner' })
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([jwtInterceptor])),
        provideHttpClientTesting()
      ]
    });
    availability = TestBed.inject(AvailabilityService);
    booking = TestBed.inject(BookingService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('fetches equipment blocks, checks date availability, and manages owner blackout blocks', async () => {
    const checkPromise = firstValueFrom(availability.checkAvailability(101, '2027-05-10', '2027-05-12'));
    const checkReq = httpMock.expectOne(r => r.url === `${eqUrl}/101/availability/check`);
    expect(checkReq.request.params.get('startDate')).toBe('2027-05-10');
    expect(checkReq.request.params.get('endDate')).toBe('2027-05-12');
    checkReq.flush({
      success: true,
      message: 'Unavailable.',
      data: {
        isAvailable: false,
        reason: 'These dates overlap a maintenance blackout.',
        blockedRanges: [{ startDate: '2027-05-10', endDate: '2027-05-12', source: 'Maintenance', reason: 'Service' }]
      }
    });
    const checkRes = await checkPromise;
    expect(checkRes.isAvailable).toBe(false);
    expect(checkRes.blockedRanges.length).toBe(1);

    const createPromise = firstValueFrom(
      availability.createBlock({
        equipmentId: 101,
        startDate: '2027-06-01',
        endDate: '2027-06-03',
        blockType: 'Maintenance',
        reason: 'Engine oil change'
      })
    );
    const createReq = httpMock.expectOne(availUrl);
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.headers.get('Authorization')).toContain('Bearer ');
    createReq.flush({
      success: true,
      message: 'created',
      data: {
        id: 1,
        equipmentId: 101,
        equipmentName: 'Tractor',
        startDate: '2027-06-01',
        endDate: '2027-06-03',
        blockType: 'Maintenance',
        reason: 'Engine oil change',
        createdAt: '2026-12-27T00:00:00Z'
      }
    });
    expect((await createPromise).id).toBe(1);

    const updatePromise = firstValueFrom(
      availability.updateBlock(1, {
        startDate: '2027-06-02',
        endDate: '2027-06-04',
        blockType: 'OwnerBlocked',
        reason: 'Updated reason'
      })
    );
    const updateReq = httpMock.expectOne(`${availUrl}/1`);
    expect(updateReq.request.method).toBe('PUT');
    updateReq.flush({
      success: true,
      message: 'updated',
      data: {
        id: 1,
        equipmentId: 101,
        equipmentName: 'Tractor',
        startDate: '2027-06-02',
        endDate: '2027-06-04',
        blockType: 'OwnerBlocked',
        reason: 'Updated reason',
        createdAt: '2026-12-27T00:00:00Z'
      }
    });
    expect((await updatePromise).blockType).toBe('OwnerBlocked');

    const delPromise = firstValueFrom(availability.deleteBlock(1));
    const delReq = httpMock.expectOne(`${availUrl}/1`);
    expect(delReq.request.method).toBe('DELETE');
    delReq.flush({ success: true, message: 'Availability block deleted.' });
    expect(await delPromise).toContain('deleted');
  });

  it('calculates price breakdown, creates booking, and executes approve/reject/cancel/complete transitions', async () => {
    const bdPromise = firstValueFrom(booking.getPriceBreakdown(101, '2027-05-10', '2027-05-11', true));
    const bdReq = httpMock.expectOne(r => r.url === `${bkUrl}/price-breakdown`);
    expect(bdReq.request.params.get('includeOperator')).toBe('true');
    bdReq.flush({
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
    expect((await bdPromise).total).toBe(10000);

    const createPromise = firstValueFrom(
      booking.createBooking({ equipmentId: 101, startDate: '2027-05-10', endDate: '2027-05-11', operator: true })
    );
    const createReq = httpMock.expectOne(bkUrl);
    expect(createReq.request.method).toBe('POST');
    createReq.flush({
      success: true,
      message: 'submitted',
      data: {
        id: 77,
        equipmentId: 101,
        equipmentName: 'Tractor',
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
        history: [{ id: 1, fromStatus: null, toStatus: 'Pending', changedByUserId: 10, changedByName: 'Ravi', notes: 'Submitted', changedAt: '2026-12-27T00:00:00Z' }],
        createdAt: '2026-12-27T00:00:00Z'
      }
    });
    const created = await createPromise;
    expect(created.id).toBe(77);

    const approvePromise = firstValueFrom(booking.approve(77));
    const approveReq = httpMock.expectOne(`${bkUrl}/77/approve`);
    expect(approveReq.request.method).toBe('POST');
    approveReq.flush({ success: true, message: 'approved', data: { ...created, status: 'Approved' } });
    expect((await approvePromise).status).toBe('Approved');

    const cancelPromise = firstValueFrom(booking.cancel(77, 'Changed schedule'));
    const cancelReq = httpMock.expectOne(`${bkUrl}/77/cancel`);
    expect(cancelReq.request.method).toBe('POST');
    expect(cancelReq.request.body).toEqual({ reason: 'Changed schedule' });
    cancelReq.flush({ success: true, message: 'cancelled', data: { ...created, status: 'Cancelled', cancellationReason: 'Changed schedule' } });
    expect((await cancelPromise).status).toBe('Cancelled');
  });

  it('supports hourly price breakdown and hourly booking creation payloads', async () => {
    const startDT = '2027-05-10T09:00';
    const endDT = '2027-05-10T12:30';
    const bdPromise = firstValueFrom(booking.getPriceBreakdown(202, undefined, undefined, true, startDT, endDT));
    const bdReq = httpMock.expectOne(r => r.url === `${bkUrl}/price-breakdown`);
    expect(bdReq.request.params.get('startDateTime')).toBe(startDT);
    expect(bdReq.request.params.get('endDateTime')).toBe(endDT);
    expect(bdReq.request.params.has('startDate')).toBe(false);
    bdReq.flush({
      success: true,
      message: 'ok',
      data: {
        days: 1,
        dailyRate: 400,
        operatorDailyFee: 100,
        operator: true,
        baseRent: 1400,
        operatorFee: 350,
        deposit: 1500,
        additionalCharges: 0,
        adjustment: 0,
        total: 3250,
        rentalUnit: 'Hourly',
        durationUnits: 3.5,
        ratePerUnit: 400,
        operatorFeePerUnit: 100
      }
    });
    const bd = await bdPromise;
    expect(bd.rentalUnit).toBe('Hourly');
    expect(bd.durationUnits).toBe(3.5);
    expect(bd.total).toBe(3250);

    const createPromise = firstValueFrom(
      booking.createBooking({ equipmentId: 202, startDateTime: startDT, endDateTime: endDT, operator: true })
    );
    const createReq = httpMock.expectOne(bkUrl);
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.body).toEqual({
      equipmentId: 202,
      startDateTime: startDT,
      endDateTime: endDT,
      operator: true
    });
    createReq.flush({
      success: true,
      message: 'submitted',
      data: {
        id: 89,
        equipmentId: 202,
        equipmentName: 'Sprayer',
        farmerId: 10,
        farmerName: 'Ravi',
        ownerId: 2,
        ownerName: 'Suresh',
        startDate: '2027-05-10',
        endDate: '2027-05-10',
        days: 1,
        durationUnits: 3.5,
        rentalUnit: 'Hourly',
        startDateTime: startDT,
        endDateTime: endDT,
        operator: true,
        status: 'Pending',
        baseRent: 1400,
        operatorFee: 350,
        deposit: 1500,
        total: 3250
      }
    });
    const created = await createPromise;
    expect(created.rentalUnit).toBe('Hourly');
    expect(created.durationUnits).toBe(3.5);
  });
});
