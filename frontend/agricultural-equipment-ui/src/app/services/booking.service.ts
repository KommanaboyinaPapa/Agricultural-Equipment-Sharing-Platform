import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  ApiResponse,
  Booking,
  BookingDecisionRequestDto,
  BookingPriceBreakdownDto,
  CreateBookingRequestDto,
  CreateHandoverRequestDto,
  CreateReturnInspectionRequestDto,
  HandoverLogDto,
  PaymentRecordDto
} from '../models/platform.models';
import { unwrapApiResponse } from './api-utils';

@Injectable({ providedIn: 'root' })
export class BookingService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/api/bookings`;

  getPriceBreakdown(
    equipmentId: number,
    startDate: string,
    endDate: string,
    includeOperator = false
  ): Observable<BookingPriceBreakdownDto> {
    const params = new HttpParams()
      .set('equipmentId', String(equipmentId))
      .set('startDate', startDate)
      .set('endDate', endDate)
      .set('includeOperator', String(includeOperator));

    return this.http.get<ApiResponse<BookingPriceBreakdownDto>>(`${this.baseUrl}/price-breakdown`, { params }).pipe(
      map(res => unwrapApiResponse(res, 'Unable to calculate price breakdown.'))
    );
  }

  createBooking(payload: CreateBookingRequestDto): Observable<Booking> {
    const body: CreateBookingRequestDto = {
      equipmentId: Number(payload.equipmentId),
      startDate: payload.startDate,
      endDate: payload.endDate,
      operator: Boolean(payload.operator)
    };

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
