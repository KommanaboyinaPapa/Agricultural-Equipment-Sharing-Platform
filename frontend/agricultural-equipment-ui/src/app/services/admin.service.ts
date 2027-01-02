import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  Category,
  CreateCategoryRequestDto,
  DisputeDto,
  DisputeStatus,
  Equipment,
  EquipmentVerificationStatus,
  PagedResult,
  UpdateCategoryRequestDto,
  UpdateDisputeRequestDto,
  VerifyEquipmentRequestDto
} from '../models/platform.models';
import { CategoryService } from './category.service';
import { DisputeService } from './dispute.service';
import { EquipmentService } from './equipment.service';

@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly equipmentService = inject(EquipmentService);
  private readonly categoryService = inject(CategoryService);
  private readonly disputeService = inject(DisputeService);

  getEquipment(status?: EquipmentVerificationStatus | ''): Observable<Equipment[]> {
    return this.equipmentService.getAllForAdmin(status);
  }

  getEquipmentPaged(
    status?: EquipmentVerificationStatus | '',
    page = 1,
    pageSize = 20
  ): Observable<PagedResult<Equipment>> {
    return this.equipmentService.getPagedForAdmin(status, page, pageSize);
  }

  verifyEquipment(id: number, payload: VerifyEquipmentRequestDto): Observable<Equipment> {
    return this.equipmentService.verify(id, payload);
  }

  getCategories(activeOnly = false): Observable<Category[]> {
    return this.categoryService.getCategories(activeOnly);
  }

  createCategory(payload: CreateCategoryRequestDto): Observable<Category> {
    return this.categoryService.createCategory(payload);
  }

  updateCategory(id: number, payload: UpdateCategoryRequestDto): Observable<Category> {
    return this.categoryService.updateCategory(id, payload);
  }

  getDisputes(status?: DisputeStatus | ''): Observable<DisputeDto[]> {
    return this.disputeService.getAllForAdmin(status);
  }

  getDisputeById(id: number): Observable<DisputeDto> {
    return this.disputeService.getById(id);
  }

  updateDispute(id: number, payload: UpdateDisputeRequestDto): Observable<DisputeDto> {
    return this.disputeService.updateDispute(id, payload);
  }
}
