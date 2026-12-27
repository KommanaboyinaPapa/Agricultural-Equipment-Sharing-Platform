import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  AdminDashboardDto,
  ApiResponse,
  DashboardFilterDto,
  FarmerDashboardDto,
  OwnerDashboardDto
} from '../models/platform.models';
import { unwrapApiResponse } from './api-utils';

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/api/dashboards`;

  getFarmerDashboard(filter: DashboardFilterDto = {}): Observable<FarmerDashboardDto> {
    return this.http.get<ApiResponse<FarmerDashboardDto>>(`${this.baseUrl}/farmer`, {
      params: this.buildFilterParams(filter)
    }).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load farmer dashboard.'))
    );
  }

  getOwnerDashboard(filter: DashboardFilterDto = {}): Observable<OwnerDashboardDto> {
    return this.http.get<ApiResponse<OwnerDashboardDto>>(`${this.baseUrl}/owner`, {
      params: this.buildFilterParams(filter)
    }).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load owner dashboard.'))
    );
  }

  getAdminDashboard(filter: DashboardFilterDto = {}): Observable<AdminDashboardDto> {
    return this.http.get<ApiResponse<AdminDashboardDto>>(`${this.baseUrl}/admin`, {
      params: this.buildFilterParams(filter)
    }).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load admin dashboard.'))
    );
  }

  private buildFilterParams(filter: DashboardFilterDto): HttpParams {
    let params = new HttpParams();
    if (filter.startDate?.trim()) params = params.set('startDate', filter.startDate.trim());
    if (filter.endDate?.trim()) params = params.set('endDate', filter.endDate.trim());
    if (filter.district?.trim()) params = params.set('district', filter.district.trim());
    return params;
  }
}
