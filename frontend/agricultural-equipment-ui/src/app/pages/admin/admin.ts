import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import {
  AdminDashboardDto,
  Category,
  DashboardFilterDto,
  DisputeDto,
  DisputeStatus,
  Equipment,
  EquipmentVerificationStatus
} from '../../models/platform.models';
import { ANDHRA_PRADESH_DISTRICTS } from '../../constants/districts';
import { AdminService } from '../../services/admin.service';
import { extractHttpErrorMessage } from '../../services/api-utils';
import { DashboardService } from '../../services/dashboard.service';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin.html'
})
export class Admin implements OnInit {
  readonly adminService = inject(AdminService);
  private readonly dashboardService = inject(DashboardService);

  tab = 'overview';

  readonly dashboard = signal<AdminDashboardDto | null>(null);
  readonly loadingDashboard = signal(true);
  readonly districts = ANDHRA_PRADESH_DISTRICTS;
  filterStartDate = '';
  filterEndDate = '';
  filterDistrict = '';

  readonly equipment = signal<Equipment[]>([]);
  readonly categories = signal<Category[]>([]);
  readonly disputes = signal<DisputeDto[]>([]);
  readonly statusFilter = signal<EquipmentVerificationStatus | ''>('');
  readonly disputeStatusFilter = signal<DisputeStatus | ''>('');
  readonly selectedDispute = signal<DisputeDto | null>(null);

  readonly loadingEquipment = signal(true);
  readonly loadingCategories = signal(true);
  readonly loadingDisputes = signal(true);
  readonly busyEquipmentId = signal<number | null>(null);
  readonly busyDisputeId = signal<number | null>(null);
  readonly savingCategory = signal(false);

  readonly actionMessage = signal('');
  readonly actionError = signal('');

  readonly pending = computed(() => this.equipment().filter(x => x.status === 'Pending'));
  readonly filteredEquipment = computed(() => {
    const filter = this.statusFilter();
    return filter ? this.equipment().filter(e => e.status === filter) : this.equipment();
  });
  readonly filteredDisputes = computed(() => {
    const filter = this.disputeStatusFilter();
    return filter ? this.disputes().filter(d => d.status === filter) : this.disputes();
  });

  verificationNotes: Record<number, string> = {};
  disputeStatusById: Record<number, DisputeStatus> = {};
  disputeNotesById: Record<number, string> = {};

  newCategoryName = '';
  newCategoryIcon = 'bi-grid';
  newCategoryDescription = '';

  editingCategory: { id: number; name: string; icon: string; description: string; isActive: boolean } | null = null;

  ngOnInit(): void {
    this.loadDashboard();
    this.loadEquipment();
    this.loadCategories();
    this.loadDisputes();
  }

  loadDashboard(): void {
    if (this.filterStartDate && this.filterEndDate && this.filterEndDate < this.filterStartDate) {
      this.actionError.set('Filter end date must be on or after start date.');
      return;
    }

    this.loadingDashboard.set(true);
    const filter: DashboardFilterDto = {
      startDate: this.filterStartDate || undefined,
      endDate: this.filterEndDate || undefined,
      district: this.filterDistrict.trim() || undefined
    };

    this.dashboardService.getAdminDashboard(filter)
      .pipe(finalize(() => this.loadingDashboard.set(false)))
      .subscribe({
        next: data => this.dashboard.set(data),
        error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to load admin dashboard statistics.'))
      });
  }

  resetDashboardFilter(): void {
    this.filterStartDate = '';
    this.filterEndDate = '';
    this.filterDistrict = '';
    this.actionError.set('');
    this.loadDashboard();
  }

  loadEquipment(): void {
    this.loadingEquipment.set(true);
    this.adminService.getEquipment()
      .pipe(finalize(() => this.loadingEquipment.set(false)))
      .subscribe({
        next: items => this.equipment.set(items),
        error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to load equipment listings.'))
      });
  }

  loadCategories(): void {
    this.loadingCategories.set(true);
    this.adminService.getCategories(false)
      .pipe(finalize(() => this.loadingCategories.set(false)))
      .subscribe({
        next: cats => this.categories.set(cats),
        error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to load categories.'))
      });
  }

  loadDisputes(): void {
    this.loadingDisputes.set(true);
    this.adminService.getDisputes()
      .pipe(finalize(() => this.loadingDisputes.set(false)))
      .subscribe({
        next: list => {
          this.disputes.set(list);
          for (const d of list) {
            this.disputeStatusById[d.id] = d.status;
            if (d.resolutionNotes) {
              this.disputeNotesById[d.id] = d.resolutionNotes;
            }
          }
        },
        error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to load disputes.'))
      });
  }

  verify(item: Equipment, status: 'Approved' | 'Rejected'): void {
    if (this.busyEquipmentId() !== null || item.status === 'Archived') return;
    this.clearAlerts();
    this.busyEquipmentId.set(item.id);

    const notes = this.verificationNotes[item.id]?.trim() || null;
    this.adminService.verifyEquipment(item.id, { status, notes })
      .pipe(finalize(() => this.busyEquipmentId.set(null)))
      .subscribe({
        next: updated => {
          this.equipment.set(this.equipment().map(e => (e.id === updated.id ? updated : e)));
          this.actionMessage.set(`Equipment listing ${updated.status.toLowerCase()}.`);
          this.loadDashboard();
          this.loadCategories();
        },
        error: err => {
          this.actionError.set(extractHttpErrorMessage(err, 'Unable to update verification status.'));
        }
      });
  }

  viewDispute(d: DisputeDto): void {
    if (this.selectedDispute()?.id === d.id) {
      this.selectedDispute.set(null);
      return;
    }
    this.selectedDispute.set(d);
    this.adminService.getDisputeById(d.id).subscribe({
      next: detail => this.selectedDispute.set(detail),
      error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to load dispute details.'))
    });
  }

  updateDispute(d: DisputeDto, explicitStatus?: DisputeStatus): void {
    if (this.busyDisputeId() !== null) return;
    this.clearAlerts();
    this.busyDisputeId.set(d.id);

    const nextStatus = explicitStatus ?? this.disputeStatusById[d.id] ?? d.status;
    const notes = this.disputeNotesById[d.id]?.trim() || null;
    this.adminService.updateDispute(d.id, { status: nextStatus, resolutionNotes: notes })
      .pipe(finalize(() => this.busyDisputeId.set(null)))
      .subscribe({
        next: updated => {
          this.disputes.set(this.disputes().map(x => (x.id === updated.id ? updated : x)));
          this.disputeStatusById[updated.id] = updated.status;
          if (this.selectedDispute()?.id === updated.id) {
            this.selectedDispute.set(updated);
          }
          this.actionMessage.set(`Dispute #${updated.id} updated to ${updated.status}.`);
          this.loadDashboard();
        },
        error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to update dispute.'))
      });
  }

  addCategory(): void {
    if (this.savingCategory()) return;
    this.clearAlerts();

    const name = this.newCategoryName.trim();
    if (name.length < 2) {
      this.actionError.set('Category name must be at least 2 characters long.');
      return;
    }

    this.savingCategory.set(true);
    this.adminService.createCategory({
      name,
      icon: this.newCategoryIcon.trim() || null,
      description: this.newCategoryDescription.trim() || null
    })
      .pipe(finalize(() => this.savingCategory.set(false)))
      .subscribe({
        next: created => {
          this.categories.set([...this.categories(), created].sort((a, b) => a.name.localeCompare(b.name)));
          this.newCategoryName = '';
          this.newCategoryDescription = '';
          this.actionMessage.set(`Category '${created.name}' created.`);
          this.loadDashboard();
        },
        error: err => {
          this.actionError.set(extractHttpErrorMessage(err, 'Unable to create category.'));
        }
      });
  }

  startEditCategory(c: Category): void {
    this.clearAlerts();
    this.editingCategory = {
      id: c.id,
      name: c.name,
      icon: c.icon,
      description: c.description ?? '',
      isActive: c.isActive ?? true
    };
  }

  saveCategoryEdit(): void {
    if (!this.editingCategory || this.savingCategory()) return;
    this.clearAlerts();

    const cleanName = this.editingCategory.name.trim();
    if (cleanName.length < 2) {
      this.actionError.set('Category name must be at least 2 characters long.');
      return;
    }

    this.savingCategory.set(true);
    const edit = this.editingCategory;
    this.adminService.updateCategory(edit.id, {
      name: cleanName,
      icon: edit.icon.trim() || null,
      description: edit.description.trim() || null,
      isActive: edit.isActive
    })
      .pipe(finalize(() => this.savingCategory.set(false)))
      .subscribe({
        next: updated => {
          this.categories.set(this.categories().map(c => (c.id === updated.id ? updated : c)));
          this.editingCategory = null;
          this.actionMessage.set(`Category '${updated.name}' updated.`);
          this.loadDashboard();
        },
        error: err => {
          this.actionError.set(extractHttpErrorMessage(err, 'Unable to update category.'));
        }
      });
  }

  private clearAlerts(): void {
    this.actionMessage.set('');
    this.actionError.set('');
  }
}
