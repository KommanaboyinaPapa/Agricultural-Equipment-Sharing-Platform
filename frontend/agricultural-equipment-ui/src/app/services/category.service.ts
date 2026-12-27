import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  ApiResponse,
  Category,
  CreateCategoryRequestDto,
  UpdateCategoryRequestDto
} from '../models/platform.models';
import { unwrapApiResponse } from './api-utils';

@Injectable({ providedIn: 'root' })
export class CategoryService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/api/categories`;

  getCategories(activeOnly = true): Observable<Category[]> {
    const params = new HttpParams().set('activeOnly', String(activeOnly));
    return this.http.get<ApiResponse<Category[]>>(this.baseUrl, { params }).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load equipment categories.'))
    );
  }

  createCategory(payload: CreateCategoryRequestDto): Observable<Category> {
    const body: CreateCategoryRequestDto = {
      name: payload.name.trim(),
      icon: payload.icon?.trim() || null,
      description: payload.description?.trim() || null
    };

    return this.http.post<ApiResponse<Category>>(this.baseUrl, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to create category.'))
    );
  }

  updateCategory(id: number, payload: UpdateCategoryRequestDto): Observable<Category> {
    const body: UpdateCategoryRequestDto = {
      name: payload.name.trim(),
      icon: payload.icon?.trim() || null,
      description: payload.description?.trim() || null,
      isActive: payload.isActive
    };

    return this.http.put<ApiResponse<Category>>(`${this.baseUrl}/${id}`, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to update category.'))
    );
  }
}
