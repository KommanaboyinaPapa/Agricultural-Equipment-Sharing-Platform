import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  AddEquipmentImageRequestDto,
  ApiResponse,
  CreateEquipmentRequestDto,
  Equipment,
  EquipmentImageUploadDto,
  EquipmentReviewDto,
  EquipmentSearchQueryDto,
  EquipmentVerificationStatus,
  PagedResult,
  UpdateEquipmentAvailabilityStatusDto,
  UpdateEquipmentRequestDto,
  VerifyEquipmentRequestDto
} from '../models/platform.models';
import { unwrapApiResponse } from './api-utils';

@Injectable({ providedIn: 'root' })
export class EquipmentService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/api/equipment`;

  searchPublic(query: EquipmentSearchQueryDto = {}): Observable<PagedResult<Equipment>> {
    let params = new HttpParams();

    if (query.query?.trim()) params = params.set('query', query.query.trim());
    if (query.categoryId !== undefined && query.categoryId !== null) params = params.set('categoryId', String(query.categoryId));
    if (query.category?.trim()) params = params.set('category', query.category.trim());
    if (query.district?.trim()) params = params.set('district', query.district.trim());
    if (query.minPrice !== undefined && query.minPrice !== null) params = params.set('minPrice', String(query.minPrice));
    if (query.maxPrice !== undefined && query.maxPrice !== null) params = params.set('maxPrice', String(query.maxPrice));
    if (query.startDate?.trim()) params = params.set('startDate', query.startDate.trim());
    if (query.endDate?.trim()) params = params.set('endDate', query.endDate.trim());
    if (query.availableOnly !== undefined && query.availableOnly !== null) params = params.set('availableOnly', String(query.availableOnly));
    if (query.hasOperator !== undefined && query.hasOperator !== null) params = params.set('hasOperator', String(query.hasOperator));
    if (query.rentalUnit?.trim()) params = params.set('rentalUnit', query.rentalUnit.trim());
    if (query.sort?.trim()) params = params.set('sort', query.sort.trim());
    if (query.page !== undefined) params = params.set('page', String(query.page));
    if (query.pageSize !== undefined) params = params.set('pageSize', String(query.pageSize));

    return this.http.get<ApiResponse<PagedResult<Equipment>>>(this.baseUrl, { params }).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load equipment catalog.'))
    );
  }

  getById(id: number): Observable<Equipment> {
    return this.http.get<ApiResponse<Equipment>>(`${this.baseUrl}/${id}`).pipe(
      map(res => unwrapApiResponse(res, 'Equipment listing not found.'))
    );
  }

  getOwned(): Observable<Equipment[]> {
    return this.http.get<ApiResponse<Equipment[]>>(`${this.baseUrl}/mine`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load your equipment listings.'))
    );
  }

  getAllForAdmin(status?: EquipmentVerificationStatus | ''): Observable<Equipment[]> {
    let params = new HttpParams();
    if (status) {
      params = params.set('status', status);
    }

    return this.http.get<ApiResponse<Equipment[]>>(`${this.baseUrl}/admin`, { params }).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load equipment listings for verification.'))
    );
  }

  getPagedForAdmin(
    status?: EquipmentVerificationStatus | '',
    page = 1,
    pageSize = 20
  ): Observable<PagedResult<Equipment>> {
    let params = new HttpParams()
      .set('page', String(page))
      .set('pageSize', String(pageSize));
    if (status) {
      params = params.set('status', status);
    }

    return this.http.get<ApiResponse<PagedResult<Equipment>>>(`${this.baseUrl}/admin/paged`, { params }).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load equipment listings for verification.'))
    );
  }

  create(payload: CreateEquipmentRequestDto): Observable<Equipment> {
    const body = this.normalizePayload(payload);
    return this.http.post<ApiResponse<Equipment>>(this.baseUrl, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to create equipment listing.'))
    );
  }

  update(id: number, payload: UpdateEquipmentRequestDto): Observable<Equipment> {
    const body: UpdateEquipmentRequestDto = {
      ...this.normalizePayload(payload),
      available: payload.available
    };

    return this.http.put<ApiResponse<Equipment>>(`${this.baseUrl}/${id}`, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to update equipment listing.'))
    );
  }

  setAvailability(id: number, available: boolean): Observable<Equipment> {
    const body: UpdateEquipmentAvailabilityStatusDto = { available };
    return this.http.patch<ApiResponse<Equipment>>(`${this.baseUrl}/${id}/availability`, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to update equipment availability.'))
    );
  }

  archive(id: number): Observable<Equipment> {
    return this.http.delete<ApiResponse<Equipment>>(`${this.baseUrl}/${id}`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to archive equipment listing.'))
    );
  }

  verify(id: number, payload: VerifyEquipmentRequestDto): Observable<Equipment> {
    const body: VerifyEquipmentRequestDto = {
      status: payload.status,
      notes: payload.notes?.trim() || null
    };

    return this.http.patch<ApiResponse<Equipment>>(`${this.baseUrl}/${id}/verify`, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to verify equipment listing.'))
    );
  }

  getReviews(id: number): Observable<EquipmentReviewDto[]> {
    return this.http.get<ApiResponse<EquipmentReviewDto[]>>(`${this.baseUrl}/${id}/reviews`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load equipment reviews.'))
    );
  }

  uploadImage(file: File): Observable<EquipmentImageUploadDto> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<ApiResponse<EquipmentImageUploadDto>>(`${this.baseUrl}/upload-image`, formData).pipe(
      map(res => unwrapApiResponse(res, 'Unable to upload equipment image.'))
    );
  }

  uploadGalleryImage(id: number, file: File, isPrimary = false): Observable<Equipment> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('isPrimary', String(isPrimary));
    return this.http.post<ApiResponse<Equipment>>(`${this.baseUrl}/${id}/images/upload`, formData).pipe(
      map(res => unwrapApiResponse(res, 'Unable to upload gallery image.'))
    );
  }

  addGalleryImage(id: number, payload: AddEquipmentImageRequestDto): Observable<Equipment> {
    const body: AddEquipmentImageRequestDto = {
      imageUrl: payload.imageUrl.trim(),
      isPrimary: Boolean(payload.isPrimary)
    };
    return this.http.post<ApiResponse<Equipment>>(`${this.baseUrl}/${id}/images`, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to attach gallery image.'))
    );
  }

  setPrimaryImage(id: number, imageId: number): Observable<Equipment> {
    return this.http.patch<ApiResponse<Equipment>>(`${this.baseUrl}/${id}/images/${imageId}/primary`, {}).pipe(
      map(res => unwrapApiResponse(res, 'Unable to set primary image.'))
    );
  }

  reorderImages(id: number, imageIds: number[]): Observable<Equipment> {
    return this.http.patch<ApiResponse<Equipment>>(`${this.baseUrl}/${id}/images/reorder`, { imageIds }).pipe(
      map(res => unwrapApiResponse(res, 'Unable to reorder gallery images.'))
    );
  }

  deleteGalleryImage(id: number, imageId: number): Observable<Equipment> {
    return this.http.delete<ApiResponse<Equipment>>(`${this.baseUrl}/${id}/images/${imageId}`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to delete gallery image.'))
    );
  }

  private normalizePayload(payload: CreateEquipmentRequestDto): CreateEquipmentRequestDto {
    const specs: Record<string, string> = {};
    if (payload.specifications) {
      for (const [key, val] of Object.entries(payload.specifications)) {
        const cleanKey = key.trim();
        const cleanVal = String(val ?? '').trim();
        if (cleanKey && cleanVal) {
          specs[cleanKey] = cleanVal;
        }
      }
    }

    const body: CreateEquipmentRequestDto = {
      name: payload.name.trim(),
      categoryId: Number(payload.categoryId),
      district: payload.district.trim(),
      locationDetails: payload.locationDetails?.trim() || null,
      baseRent: Number(payload.baseRent),
      operatorFee: Number(payload.operatorFee),
      deposit: Number(payload.deposit),
      image: payload.image?.trim() || null,
      rentalUnit: payload.rentalUnit || 'Daily',
      description: payload.description.trim(),
      specifications: specs
    };

    if (payload.galleryImageUrls && payload.galleryImageUrls.length > 0) {
      body.galleryImageUrls = payload.galleryImageUrls.map(u => u.trim()).filter(Boolean);
    }
    if (payload.implements !== undefined) {
      body.implements = (payload.implements ?? []).map(m => ({
        name: m.name.trim(),
        implementType: m.implementType.trim(),
        specification: m.specification?.trim() || null,
        isIncludedInRate: Boolean(m.isIncludedInRate),
        additionalRate: m.isIncludedInRate ? 0 : Number(m.additionalRate || 0)
      }));
    }

    return body;
  }
}
