import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  ApiResponse,
  CreateDisputeRequestDto,
  DisputeDto,
  DisputeStatus,
  UpdateDisputeRequestDto
} from '../models/platform.models';
import { unwrapApiResponse } from './api-utils';

@Injectable({ providedIn: 'root' })
export class DisputeService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/api/disputes`;

  create(payload: CreateDisputeRequestDto): Observable<DisputeDto> {
    const evidenceUrls = (payload.evidenceUrls ?? [])
      .map(u => u.trim())
      .filter(Boolean);

    const body: CreateDisputeRequestDto = {
      bookingId: Number(payload.bookingId),
      reason: payload.reason.trim(),
      evidenceUrls: evidenceUrls.length > 0 ? evidenceUrls : null
    };

    return this.http.post<ApiResponse<DisputeDto>>(this.baseUrl, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to submit dispute.'))
    );
  }

  getMyDisputes(): Observable<DisputeDto[]> {
    return this.http.get<ApiResponse<DisputeDto[]>>(`${this.baseUrl}/my`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load your disputes.'))
    );
  }

  getById(id: number): Observable<DisputeDto> {
    return this.http.get<ApiResponse<DisputeDto>>(`${this.baseUrl}/${id}`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load dispute details.'))
    );
  }

  getAllForAdmin(status?: DisputeStatus | ''): Observable<DisputeDto[]> {
    let params = new HttpParams();
    if (status) {
      params = params.set('status', status);
    }

    return this.http.get<ApiResponse<DisputeDto[]>>(this.baseUrl, { params }).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load disputes.'))
    );
  }

  updateDispute(id: number, payload: UpdateDisputeRequestDto): Observable<DisputeDto> {
    const body: UpdateDisputeRequestDto = {
      status: payload.status,
      resolutionNotes: payload.resolutionNotes?.trim() || null
    };

    return this.http.patch<ApiResponse<DisputeDto>>(`${this.baseUrl}/${id}`, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to update dispute.'))
    );
  }
}
