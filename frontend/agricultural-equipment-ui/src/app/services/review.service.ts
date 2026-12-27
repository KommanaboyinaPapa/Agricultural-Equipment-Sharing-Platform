import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  ApiResponse,
  CreateReviewRequestDto,
  EquipmentReviewDto
} from '../models/platform.models';
import { unwrapApiResponse } from './api-utils';

@Injectable({ providedIn: 'root' })
export class ReviewService {
  private readonly http = inject(HttpClient);
  private readonly reviewsUrl = `${environment.apiBaseUrl}/api/reviews`;
  private readonly equipmentUrl = `${environment.apiBaseUrl}/api/equipment`;

  submitReview(payload: CreateReviewRequestDto): Observable<EquipmentReviewDto> {
    const body: CreateReviewRequestDto = {
      bookingId: Number(payload.bookingId),
      rating: Number(payload.rating),
      comment: payload.comment.trim()
    };

    return this.http.post<ApiResponse<EquipmentReviewDto>>(this.reviewsUrl, body).pipe(
      map(res => unwrapApiResponse(res, 'Unable to submit review.'))
    );
  }

  getMyReviews(): Observable<EquipmentReviewDto[]> {
    return this.http.get<ApiResponse<EquipmentReviewDto[]>>(`${this.reviewsUrl}/my`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load your reviews.'))
    );
  }

  getEquipmentReviews(equipmentId: number): Observable<EquipmentReviewDto[]> {
    return this.http.get<ApiResponse<EquipmentReviewDto[]>>(`${this.equipmentUrl}/${equipmentId}/reviews`).pipe(
      map(res => unwrapApiResponse(res, 'Unable to load equipment reviews.'))
    );
  }
}
