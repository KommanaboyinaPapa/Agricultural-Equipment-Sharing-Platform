import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { jwtInterceptor } from '../interceptors/jwt.interceptor';
import { DisputeService } from './dispute.service';
import { ReviewService } from './review.service';

function makeValidJwt(): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).replace(/=/g, '');
  const payload = btoa(JSON.stringify({ sub: '10', exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=/g, '');
  return `${header}.${payload}.sig`;
}

describe('Phase 5: ReviewService & DisputeService', () => {
  let reviewService: ReviewService;
  let disputeService: DisputeService;
  let httpMock: HttpTestingController;

  const revUrl = `${environment.apiBaseUrl}/api/reviews`;
  const dispUrl = `${environment.apiBaseUrl}/api/disputes`;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('aes_token', makeValidJwt());
    localStorage.setItem('aes_token_expires', new Date(Date.now() + 3600_000).toISOString());
    localStorage.setItem('aes_user', JSON.stringify({ id: 10, name: 'Ravi', fullName: 'Ravi', email: 'r@test.local', role: 'Farmer' }));

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([jwtInterceptor])),
        provideHttpClientTesting()
      ]
    });
    reviewService = TestBed.inject(ReviewService);
    disputeService = TestBed.inject(DisputeService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('submits review via POST /api/reviews and fetches farmer reviews via GET /api/reviews/my', async () => {
    const submitPromise = firstValueFrom(reviewService.submitReview({ bookingId: 88, rating: 5, comment: 'Excellent tractor!' }));
    const req = httpMock.expectOne(revUrl);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Authorization')).toContain('Bearer ');
    expect(req.request.body).toEqual({ bookingId: 88, rating: 5, comment: 'Excellent tractor!' });
    req.flush({
      success: true,
      message: 'Review submitted and rating updated.',
      data: {
        id: 1,
        bookingId: 88,
        equipmentId: 101,
        equipmentName: 'Tractor',
        farmerId: 10,
        farmerName: 'Ravi',
        rating: 5,
        comment: 'Excellent tractor!',
        createdAt: '2026-12-27T00:00:00Z'
      }
    });
    expect((await submitPromise).rating).toBe(5);

    const myPromise = firstValueFrom(reviewService.getMyReviews());
    const myReq = httpMock.expectOne(`${revUrl}/my`);
    expect(myReq.request.method).toBe('GET');
    myReq.flush({ success: true, message: 'ok', data: [] });
    expect(await myPromise).toEqual([]);
  });

  it('creates dispute with evidenceUrls, fetches my/detail/admin disputes, and updates status', async () => {
    const createPromise = firstValueFrom(
      disputeService.create({
        bookingId: 88,
        reason: 'Unexpected fuel fee',
        evidenceUrls: ['https://example.com/receipt.png']
      })
    );
    const createReq = httpMock.expectOne(dispUrl);
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.body).toEqual({
      bookingId: 88,
      reason: 'Unexpected fuel fee',
      evidenceUrls: ['https://example.com/receipt.png']
    });
    createReq.flush({
      success: true,
      message: 'Dispute submitted for admin review.',
      data: {
        id: 5,
        bookingId: 88,
        equipmentName: 'Tractor',
        raisedByUserId: 10,
        raisedByName: 'Ravi',
        reason: 'Unexpected fuel fee',
        evidenceUrls: ['https://example.com/receipt.png'],
        status: 'Open',
        resolutionNotes: null,
        resolvedByUserId: null,
        resolvedByName: null,
        createdAt: '2026-12-27T00:00:00Z',
        resolvedAt: null
      }
    });
    const created = await createPromise;
    expect(created.id).toBe(5);

    const myPromise = firstValueFrom(disputeService.getMyDisputes());
    httpMock.expectOne(`${dispUrl}/my`).flush({ success: true, message: 'ok', data: [created] });
    expect((await myPromise).length).toBe(1);

    const adminPromise = firstValueFrom(disputeService.getAllForAdmin('Open'));
    const adminReq = httpMock.expectOne(r => r.url === dispUrl && r.params.get('status') === 'Open');
    adminReq.flush({ success: true, message: 'ok', data: [created] });
    expect((await adminPromise).length).toBe(1);

    const patchPromise = firstValueFrom(disputeService.updateDispute(5, { status: 'UnderReview', resolutionNotes: 'Checking logs' }));
    const patchReq = httpMock.expectOne(`${dispUrl}/5`);
    expect(patchReq.request.method).toBe('PATCH');
    patchReq.flush({ success: true, message: 'updated', data: { ...created, status: 'UnderReview', resolutionNotes: 'Checking logs' } });
    expect((await patchPromise).status).toBe('UnderReview');
  });
});
