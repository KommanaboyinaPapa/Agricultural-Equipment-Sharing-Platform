import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  ApiResponse,
  DepositSettlementRequestDto,
  InitiatePaymentRequestDto,
  PagedResult,
  PaymentRecordDto
} from '../models/platform.models';
import { unwrapApiResponse } from './api-utils';

@Injectable({ providedIn: 'root' })
export class PaymentService {
  private readonly http = inject(HttpClient);
  private readonly paymentsUrl = `${environment.apiBaseUrl}/api/payments`;
  private readonly bookingsUrl = `${environment.apiBaseUrl}/api/bookings`;

  initiateMockPayment(payload: InitiatePaymentRequestDto): Observable<PaymentRecordDto> {
    const body: InitiatePaymentRequestDto = {
      bookingId: Number(payload.bookingId),
      method: payload.method.trim(),
      simulateFailure: Boolean(payload.simulateFailure),
      notes: payload.notes?.trim() || null
    };

    return this.http.post<ApiResponse<PaymentRecordDto>>(`${this.paymentsUrl}/mock`, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to process mock payment.'))
    );
  }

  settleDeposit(payload: DepositSettlementRequestDto): Observable<PaymentRecordDto> {
    const body: DepositSettlementRequestDto = {
      bookingId: Number(payload.bookingId),
      deductionAmount: payload.deductionAmount !== undefined && payload.deductionAmount !== null
        ? Number(payload.deductionAmount)
        : null,
      reason: payload.reason?.trim() || null
    };

    return this.http.post<ApiResponse<PaymentRecordDto>>(`${this.paymentsUrl}/deposit-settlement`, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to settle security deposit.'))
    );
  }

  getMyPayments(): Observable<PaymentRecordDto[]> {
    return this.http.get<ApiResponse<PaymentRecordDto[]>>(`${this.paymentsUrl}/my`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load payment history.'))
    );
  }

  getAllForAdmin(): Observable<PaymentRecordDto[]> {
    return this.http.get<ApiResponse<PaymentRecordDto[]>>(`${this.paymentsUrl}/admin`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load platform payment records.'))
    );
  }

  getPagedForAdmin(
    paymentType?: string,
    page = 1,
    pageSize = 20
  ): Observable<PagedResult<PaymentRecordDto>> {
    let params = new HttpParams()
      .set('page', String(page))
      .set('pageSize', String(pageSize));
    if (paymentType) {
      params = params.set('paymentType', paymentType);
    }

    return this.http.get<ApiResponse<PagedResult<PaymentRecordDto>>>(`${this.paymentsUrl}/admin/paged`, { params }).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load paged payment records.'))
    );
  }

  getBookingPayments(bookingId: number): Observable<PaymentRecordDto[]> {
    return this.http.get<ApiResponse<PaymentRecordDto[]>>(`${this.bookingsUrl}/${bookingId}/payments`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load booking payment records.'))
    );
  }
}
