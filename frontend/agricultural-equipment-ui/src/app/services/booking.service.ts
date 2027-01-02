import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  ApiResponse,
  Booking,
  BookingDecisionRequestDto,
  BookingPriceBreakdownDto,
  BookingStatus,
  CreateBookingRequestDto,
  CreateHandoverRequestDto,
  CreateReturnInspectionRequestDto,
  HandoverLogDto,
  PagedResult,
  PaymentRecordDto
} from '../models/platform.models';
import { unwrapApiResponse } from './api-utils';

@Injectable({ providedIn: 'root' })
export class BookingService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/api/bookings`;

  getPriceBreakdown(
    equipmentId: number,
    startDate?: string,
    endDate?: string,
    includeOperator = false,
    startDateTime?: string,
    endDateTime?: string
  ): Observable<BookingPriceBreakdownDto> {
    let params = new HttpParams()
      .set('equipmentId', String(equipmentId))
      .set('includeOperator', String(includeOperator));

    if (startDateTime && endDateTime) {
      params = params.set('startDateTime', startDateTime).set('endDateTime', endDateTime);
    } else if (startDate && endDate) {
      params = params.set('startDate', startDate).set('endDate', endDate);
    }

    return this.http.get<ApiResponse<BookingPriceBreakdownDto>>(`${this.baseUrl}/price-breakdown`, { params }).pipe(
      map(res => unwrapApiResponse(res, 'Unable to calculate price breakdown.'))
    );
  }

  createBooking(payload: CreateBookingRequestDto): Observable<Booking> {
    const body: CreateBookingRequestDto = {
      equipmentId: Number(payload.equipmentId),
      operator: Boolean(payload.operator)
    };
    if (payload.startDate) body.startDate = payload.startDate;
    if (payload.endDate) body.endDate = payload.endDate;
    if (payload.startDateTime) body.startDateTime = payload.startDateTime;
    if (payload.endDateTime) body.endDateTime = payload.endDateTime;

    return this.http.post<ApiResponse<Booking>>(this.baseUrl, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to submit booking request.'))
    );
  }

  getById(id: number): Observable<Booking> {
    return this.http.get<ApiResponse<Booking>>(`${this.baseUrl}/${id}`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load booking details.'))
    );
  }

  getFarmerBookings(): Observable<Booking[]> {
    return this.http.get<ApiResponse<Booking[]>>(`${this.baseUrl}/farmer`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load your bookings.'))
    );
  }

  getOwnerBookings(): Observable<Booking[]> {
    return this.http.get<ApiResponse<Booking[]>>(`${this.baseUrl}/owner`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load owner booking requests.'))
    );
  }

  getAllForAdmin(): Observable<Booking[]> {
    return this.http.get<ApiResponse<Booking[]>>(`${this.baseUrl}/admin`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load all bookings.'))
    );
  }

  getPagedForAdmin(
    status?: BookingStatus | '',
    page = 1,
    pageSize = 20
  ): Observable<PagedResult<Booking>> {
    let params = new HttpParams()
      .set('page', String(page))
      .set('pageSize', String(pageSize));
    if (status) {
      params = params.set('status', status);
    }

    return this.http.get<ApiResponse<PagedResult<Booking>>>(`${this.baseUrl}/admin/paged`, { params }).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load paged bookings.'))
    );
  }

  approve(id: number): Observable<Booking> {
    return this.http.post<ApiResponse<Booking>>(`${this.baseUrl}/${id}/approve`, {}).pipe(
      map(res => unwrapApiResponse(res, 'Unable to approve booking.'))
    );
  }

  reject(id: number, reason?: string | null): Observable<Booking> {
    const body: BookingDecisionRequestDto = { reason: reason?.trim() || null };
    return this.http.post<ApiResponse<Booking>>(`${this.baseUrl}/${id}/reject`, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to reject booking.'))
    );
  }

  cancel(id: number, reason?: string | null): Observable<Booking> {
    const body: BookingDecisionRequestDto = { reason: reason?.trim() || null };
    return this.http.post<ApiResponse<Booking>>(`${this.baseUrl}/${id}/cancel`, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to cancel booking.'))
    );
  }

  complete(id: number): Observable<Booking> {
    return this.http.post<ApiResponse<Booking>>(`${this.baseUrl}/${id}/complete`, {}).pipe(
      map(res => unwrapApiResponse(res, 'Unable to complete booking.'))
    );
  }

  recordHandover(bookingId: number, payload: CreateHandoverRequestDto): Observable<HandoverLogDto> {
    const body: CreateHandoverRequestDto = {
      meterReading: Number(payload.meterReading),
      condition: payload.condition,
      notes: payload.notes?.trim() || null
    };

    return this.http.post<ApiResponse<HandoverLogDto>>(`${this.baseUrl}/${bookingId}/handover`, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to record handover inspection.'))
    );
  }

  recordReturnInspection(bookingId: number, payload: CreateReturnInspectionRequestDto): Observable<HandoverLogDto> {
    const body: CreateReturnInspectionRequestDto = {
      meterReading: Number(payload.meterReading),
      condition: payload.condition,
      damageReported: Boolean(payload.damageReported),
      damageDescription: payload.damageDescription?.trim() || null,
      lateFee: Number(payload.lateFee),
      adjustment: Number(payload.adjustment),
      adjustmentReason: payload.adjustmentReason?.trim() || null
    };

    return this.http.post<ApiResponse<HandoverLogDto>>(`${this.baseUrl}/${bookingId}/return-inspection`, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to record return inspection.'))
    );
  }

  getInspections(bookingId: number): Observable<HandoverLogDto[]> {
    return this.http.get<ApiResponse<HandoverLogDto[]>>(`${this.baseUrl}/${bookingId}/inspections`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load inspection history.'))
    );
  }

  getBookingPayments(bookingId: number): Observable<PaymentRecordDto[]> {
    return this.http.get<ApiResponse<PaymentRecordDto[]>>(`${this.baseUrl}/${bookingId}/payments`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load booking payments.'))
    );
  }
}
