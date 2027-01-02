import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  ApiResponse,
  AvailabilityBlockDto,
  AvailabilityCheckResultDto,
  CreateAvailabilityBlockRequestDto,
  UpdateAvailabilityBlockRequestDto
} from '../models/platform.models';
import { unwrapApiResponse } from './api-utils';

@Injectable({ providedIn: 'root' })
export class AvailabilityService {
  private readonly http = inject(HttpClient);
  private readonly availabilityUrl = `${environment.apiBaseUrl}/api/availability`;
  private readonly equipmentUrl = `${environment.apiBaseUrl}/api/equipment`;

  getEquipmentBlocks(equipmentId: number): Observable<AvailabilityBlockDto[]> {
    return this.http.get<ApiResponse<AvailabilityBlockDto[]>>(`${this.equipmentUrl}/${equipmentId}/availability-blocks`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load equipment maintenance blocks.'))
    );
  }

  checkAvailability(
    equipmentId: number,
    startDate?: string,
    endDate?: string,
    startDateTime?: string,
    endDateTime?: string
  ): Observable<AvailabilityCheckResultDto> {
    let params = new HttpParams();
    if (startDateTime && endDateTime) {
      params = params.set('startDateTime', startDateTime).set('endDateTime', endDateTime);
    } else if (startDate && endDate) {
      params = params.set('startDate', startDate).set('endDate', endDate);
    }

    return this.http.get<ApiResponse<AvailabilityCheckResultDto>>(`${this.equipmentUrl}/${equipmentId}/availability/check`, { params }).pipe(
      map(res => unwrapApiResponse(res, 'Unable to check equipment availability.'))
    );
  }

  getMyBlocks(): Observable<AvailabilityBlockDto[]> {
    return this.http.get<ApiResponse<AvailabilityBlockDto[]>>(`${this.availabilityUrl}/mine`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load maintenance blackout periods.'))
    );
  }

  createBlock(payload: CreateAvailabilityBlockRequestDto): Observable<AvailabilityBlockDto> {
    const body: CreateAvailabilityBlockRequestDto = {
      equipmentId: Number(payload.equipmentId),
      startDate: payload.startDate,
      endDate: payload.endDate,
      blockType: payload.blockType,
      reason: payload.reason.trim()
    };

    return this.http.post<ApiResponse<AvailabilityBlockDto>>(this.availabilityUrl, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to create availability block.'))
    );
  }

  updateBlock(id: number, payload: UpdateAvailabilityBlockRequestDto): Observable<AvailabilityBlockDto> {
    const body: UpdateAvailabilityBlockRequestDto = {
      startDate: payload.startDate,
      endDate: payload.endDate,
      blockType: payload.blockType,
      reason: payload.reason.trim()
    };

    return this.http.put<ApiResponse<AvailabilityBlockDto>>(`${this.availabilityUrl}/${id}`, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to update availability block.'))
    );
  }

  deleteBlock(id: number): Observable<string> {
    return this.http.delete<ApiResponse<unknown>>(`${this.availabilityUrl}/${id}`).pipe(
      map(res => {
        if (!res.success) {
          throw new Error(res.message || 'Unable to delete availability block.');
        }
        return res.message || 'Availability block deleted.';
      })
    );
  }
}
