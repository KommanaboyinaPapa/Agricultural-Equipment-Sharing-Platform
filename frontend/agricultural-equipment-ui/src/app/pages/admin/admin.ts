import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import {
  AdminDashboardDto,
  Booking,
  BookingStatus,
  Category,
  DashboardFilterDto,
  DisputeDto,
  DisputeStatus,
  Equipment,
  EquipmentVerificationStatus,
  PaymentRecordDto
} from '../../models/platform.models';
import { ANDHRA_PRADESH_DISTRICTS, isAndhraPradeshDistrict } from '../../constants/districts';
import { AdminService } from '../../services/admin.service';
import { extractHttpErrorMessage } from '../../services/api-utils';
import { BookingService } from '../../services/booking.service';
import { DashboardService } from '../../services/dashboard.service';
import { PaymentService } from '../../services/payment.service';
import {
  applyEquipmentImageFallback,
  resolveCategoryIconClass,
  resolveEquipmentDisplayImage,
  statusPillClass
} from '../../shared/media-utils';

export interface AdminConfirmRequest {
  title: string;
  message: string;
  detail?: string;
  confirmLabel: string;
  confirmVariant: 'success' | 'danger' | 'warning';
  action: () => void;
}

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin.html',
  styleUrl: './admin.css'
})
export class Admin implements OnInit {
  readonly adminService = inject(AdminService);
  private readonly bookingService = inject(BookingService);
  private readonly paymentService = inject(PaymentService);
  private readonly dashboardService = inject(DashboardService);
  private readonly cdr = inject(ChangeDetectorRef);
  readonly statusClass = statusPillClass;
  readonly resolveDisplayPhoto = resolveEquipmentDisplayImage;
  readonly resolveCategoryIcon = resolveCategoryIconClass;
  readonly failedThumbKeys = signal<Set<string>>(new Set());

  tab = 'overview';

  readonly dashboard = signal<AdminDashboardDto | null>(null);
  readonly loadingDashboard = signal(true);
  readonly dashboardError = signal('');
  readonly districts = ANDHRA_PRADESH_DISTRICTS;
  readonly isApDistrict = isAndhraPradeshDistrict;
  filterStartDate = '';
  filterEndDate = '';
  filterDistrict = '';

  readonly pageSizeOptions = [10, 20, 50];

  readonly equipment = signal<Equipment[]>([]);
  readonly pendingPreview = signal<Equipment[]>([]);
  readonly pendingTotalCount = signal(0);
  readonly equipmentPage = signal(1);
  readonly equipmentPageSize = signal(20);
  readonly equipmentTotalCount = signal(0);
  readonly equipmentTotalPages = signal(1);
  readonly equipmentLoaded = signal(false);

  readonly categories = signal<Category[]>([]);
  readonly disputes = signal<DisputeDto[]>([]);

  readonly bookings = signal<Booking[]>([]);
  readonly bookingsPage = signal(1);
  readonly bookingsPageSize = signal(20);
  readonly bookingsTotalCount = signal(0);
  readonly bookingsTotalPages = signal(1);

  readonly payments = signal<PaymentRecordDto[]>([]);
  readonly paymentsPage = signal(1);
  readonly paymentsPageSize = signal(20);
  readonly paymentsTotalCount = signal(0);
  readonly paymentsTotalPages = signal(1);

  readonly statusFilter = signal<EquipmentVerificationStatus | ''>('');
  readonly disputeStatusFilter = signal<DisputeStatus | ''>('');
  readonly bookingStatusFilter = signal<BookingStatus | ''>('');
  readonly paymentTypeFilter = signal<string>('');
  readonly selectedDispute = signal<DisputeDto | null>(null);
  readonly selectedAdminBooking = signal<Booking | null>(null);

  readonly loadingEquipment = signal(false);
  readonly loadingPendingPreview = signal(true);
  readonly loadingCategories = signal(true);
  readonly loadingDisputes = signal(true);
  readonly loadingBookings = signal(false);
  readonly loadingPayments = signal(false);
  readonly equipmentError = signal('');
  readonly categoriesError = signal('');
  readonly disputesError = signal('');
  readonly bookingsError = signal('');
  readonly paymentsError = signal('');
  readonly bookingsLoaded = signal(false);
  readonly paymentsLoaded = signal(false);
  readonly busyEquipmentId = signal<number | null>(null);
  readonly busyDisputeId = signal<number | null>(null);
  readonly busyBookingId = signal<number | null>(null);
  readonly savingCategory = signal(false);

  readonly actionMessage = signal('');
  readonly actionError = signal('');
  readonly pendingConfirm = signal<AdminConfirmRequest | null>(null);

  readonly pending = computed(() => this.pendingPreview());
  readonly pendingPreviewCount = computed(() => Math.min(4, this.pendingPreview().length));
  readonly dashPendingCount = computed(() => this.dashboard()?.pendingEquipmentVerifications ?? this.pendingTotalCount());
  readonly dashApprovedCount = computed(() => this.dashboard()?.approvedEquipment ?? 0);
  readonly dashActiveListingsCount = computed(() => this.dashboard()?.activeListings ?? this.dashApprovedCount());
  readonly dashRejectedCount = computed(() => this.dashboard()?.rejectedEquipment ?? 0);
  readonly dashArchivedCount = computed(() => this.dashboard()?.archivedEquipment ?? 0);
  readonly totalAllEquipmentCount = computed(
    () => this.dashPendingCount() + this.dashApprovedCount() + this.dashRejectedCount() + this.dashArchivedCount()
  );
  readonly approvedCount = computed(() => this.dashApprovedCount());
  readonly rejectedCount = computed(() => this.dashRejectedCount());
  readonly archivedCount = computed(() => this.dashArchivedCount());
  readonly dashRejectedBookingsCount = computed(() => this.dashboard()?.rejectedBookings ?? 0);
  readonly dashCancelledBookingsCount = computed(() => this.dashboard()?.cancelledBookings ?? 0);
  readonly dashWindowDays = computed(() => this.dashboard()?.utilizationWindowDays ?? 30);
  readonly hasActiveFilter = computed(() => Boolean(this.filterStartDate || this.filterEndDate || this.filterDistrict.trim()));
  readonly trackedApDistricts = computed(() =>
    (this.dashboard()?.districtUtilization ?? []).filter(d => isAndhraPradeshDistrict(d.district))
  );
  readonly trackedLegacyDistricts = computed(() =>
    (this.dashboard()?.districtUtilization ?? []).filter(d => !isAndhraPradeshDistrict(d.district))
  );
  readonly legacyDistrictNames = computed(() =>
    this.trackedLegacyDistricts().map(d => d.district).join(', ')
  );
  readonly filteredEquipment = computed(() => this.equipment());
  readonly filteredDisputes = computed(() => {
    const filter = this.disputeStatusFilter();
    return filter ? this.disputes().filter(d => d.status === filter) : this.disputes();
  });
  readonly filteredBookings = computed(() => this.bookings());
  readonly filteredPayments = computed(() => this.payments());
  readonly paidBookingVolume = computed(() =>
    this.payments()
      .filter(p => p.paymentType === 'BookingPayment' && p.status === 'Paid')
      .reduce((sum, p) => sum + p.amount, 0)
  );
  readonly paidBookingRentalTotal = computed(() =>
    this.payments()
      .filter(p => p.paymentType === 'BookingPayment' && p.status === 'Paid')
      .reduce((sum, p) => sum + this.paymentRentalAmount(p), 0)
  );
  readonly depositRefundVolume = computed(() =>
    this.payments()
      .filter(p => p.paymentType === 'DepositRefund' || p.paymentType === 'DepositSettlement')
      .reduce((sum, p) => sum + p.amount, 0)
  );
  readonly isAnyConfirmBusy = computed(
    () =>
      this.busyEquipmentId() !== null ||
      this.busyBookingId() !== null ||
      this.busyDisputeId() !== null ||
      this.savingCategory()
  );

  verificationNotes: Record<number, string> = {};
  disputeStatusById: Record<number, DisputeStatus> = {};
  disputeNotesById: Record<number, string> = {};
  bookingCancelReasonById: Record<number, string> = {};

  newCategoryName = '';
  newCategoryIcon = 'bi-grid';
  newCategoryDescription = '';

  editingCategory: { id: number; name: string; icon: string; description: string; isActive: boolean } | null = null;

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.pendingConfirm()) {
      this.cancelConfirmation();
    }
  }

  ngOnInit(): void {
    this.loadDashboard();
    this.loadPendingPreview();
    this.loadCategories();
    this.loadDisputes();
  }

  selectTab(nextTab: string): void {
    this.tab = nextTab;
    this.cdr.markForCheck();
    if (nextTab === 'verification' && !this.equipmentLoaded()) {
      this.loadEquipment();
    }
    if (nextTab === 'bookings' && !this.bookingsLoaded()) {
      this.loadBookings();
    }
    if (nextTab === 'payments' && !this.paymentsLoaded()) {
      this.loadPayments();
    }
  }

  openPendingVerificationQueue(): void {
    this.statusFilter.set('Pending');
    this.equipmentPage.set(1);
    this.tab = 'verification';
    this.cdr.markForCheck();
    this.loadEquipment();
  }

  requestConfirm(req: AdminConfirmRequest): void {
    this.pendingConfirm.set(req);
  }

  cancelConfirmation(): void {
    if (this.isAnyConfirmBusy()) return;
    this.pendingConfirm.set(null);
  }

  executeConfirmation(): void {
    const req = this.pendingConfirm();
    if (!req || this.isAnyConfirmBusy()) return;
    this.pendingConfirm.set(null);
    req.action();
  }

  loadBookings(): void {
    this.loadingBookings.set(true);
    this.bookingsError.set('');
    this.bookingService.getPagedForAdmin(this.bookingStatusFilter(), this.bookingsPage(), this.bookingsPageSize())
      .pipe(finalize(() => this.loadingBookings.set(false)))
      .subscribe({
        next: result => {
          this.bookings.set(result.items);
          this.bookingsTotalCount.set(result.totalCount);
          this.bookingsPage.set(result.page);
          this.bookingsPageSize.set(result.pageSize);
          this.bookingsTotalPages.set(result.totalPages);
          this.bookingsLoaded.set(true);
        },
        error: err => this.bookingsError.set(extractHttpErrorMessage(err, 'Unable to load platform bookings.'))
      });
  }

  setBookingStatusFilter(status: BookingStatus | ''): void {
    this.bookingStatusFilter.set(status);
    this.bookingsPage.set(1);
    this.loadBookings();
  }

  goToBookingsPage(page: number): void {
    const target = Math.max(1, Math.min(this.bookingsTotalPages(), page));
    if (target === this.bookingsPage()) return;
    this.bookingsPage.set(target);
    this.loadBookings();
  }

  setBookingsPageSize(size: number | string): void {
    this.bookingsPageSize.set(Number(size));
    this.bookingsPage.set(1);
    this.loadBookings();
  }

  loadPayments(): void {
    this.loadingPayments.set(true);
    this.paymentsError.set('');
    this.paymentService.getPagedForAdmin(this.paymentTypeFilter(), this.paymentsPage(), this.paymentsPageSize())
      .pipe(finalize(() => this.loadingPayments.set(false)))
      .subscribe({
        next: result => {
          this.payments.set(result.items);
          this.paymentsTotalCount.set(result.totalCount);
          this.paymentsPage.set(result.page);
          this.paymentsPageSize.set(result.pageSize);
          this.paymentsTotalPages.set(result.totalPages);
          this.paymentsLoaded.set(true);
        },
        error: err => this.paymentsError.set(extractHttpErrorMessage(err, 'Unable to load payment records.'))
      });
  }

  setPaymentTypeFilter(type: string): void {
    this.paymentTypeFilter.set(type);
    this.paymentsPage.set(1);
    this.loadPayments();
  }

  goToPaymentsPage(page: number): void {
    const target = Math.max(1, Math.min(this.paymentsTotalPages(), page));
    if (target === this.paymentsPage()) return;
    this.paymentsPage.set(target);
    this.loadPayments();
  }

  setPaymentsPageSize(size: number | string): void {
    this.paymentsPageSize.set(Number(size));
    this.paymentsPage.set(1);
    this.loadPayments();
  }

  confirmCancelAdminBooking(b: Booking): void {
    if (this.busyBookingId() !== null || (b.status !== 'Pending' && b.status !== 'Approved')) return;
    const reason = this.bookingCancelReasonById[b.id]?.trim();
    this.requestConfirm({
      title: `Cancel booking #${b.id}?`,
      message: `This will cancel the ${b.status.toLowerCase()} reservation for ${b.equipmentName} (Farmer: ${b.farmerName}).`,
      detail: reason ? `Cancellation note: "${reason}"` : 'No cancellation note entered.',
      confirmLabel: 'Confirm cancel',
      confirmVariant: 'danger',
      action: () => this.cancelAdminBooking(b)
    });
  }

  cancelAdminBooking(b: Booking): void {
    if (this.busyBookingId() !== null) return;
    this.clearAlerts();
    this.busyBookingId.set(b.id);
    const reason = this.bookingCancelReasonById[b.id]?.trim() || null;

    this.bookingService.cancel(b.id, reason)
      .pipe(finalize(() => this.busyBookingId.set(null)))
      .subscribe({
        next: updated => {
          this.bookings.set(this.bookings().map(x => (x.id === updated.id ? updated : x)));
          if (this.selectedAdminBooking()?.id === updated.id) {
            this.selectedAdminBooking.set(updated);
          }
          this.actionMessage.set(`Booking #${updated.id} cancelled by admin.`);
          this.loadDashboard();
          if (this.bookingStatusFilter()) {
            this.loadBookings();
          }
        },
        error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to cancel booking.'))
      });
  }

  viewAdminBooking(b: Booking): void {
    this.selectedAdminBooking.set(this.selectedAdminBooking()?.id === b.id ? null : b);
  }

  loadDashboard(): void {
    if (this.filterStartDate && this.filterEndDate && this.filterEndDate < this.filterStartDate) {
      this.dashboardError.set('Filter end date must be on or after start date.');
      return;
    }

    this.loadingDashboard.set(true);
    this.dashboardError.set('');
    const filter: DashboardFilterDto = {
      startDate: this.filterStartDate || undefined,
      endDate: this.filterEndDate || undefined,
      district: this.filterDistrict.trim() || undefined
    };

    this.dashboardService.getAdminDashboard(filter)
      .pipe(finalize(() => this.loadingDashboard.set(false)))
      .subscribe({
        next: data => this.dashboard.set(data),
        error: err => this.dashboardError.set(extractHttpErrorMessage(err, 'Unable to load admin dashboard statistics.'))
      });
  }

  resetDashboardFilter(): void {
    this.filterStartDate = '';
    this.filterEndDate = '';
    this.filterDistrict = '';
    this.dashboardError.set('');
    this.loadDashboard();
  }

  loadPendingPreview(): void {
    this.loadingPendingPreview.set(true);
    this.equipmentError.set('');
    this.adminService.getEquipmentPaged('Pending', 1, 4)
      .pipe(finalize(() => this.loadingPendingPreview.set(false)))
      .subscribe({
        next: result => {
          this.pendingPreview.set(result.items);
          this.pendingTotalCount.set(result.totalCount);
        },
        error: err => this.equipmentError.set(extractHttpErrorMessage(err, 'Unable to load equipment listings.'))
      });
  }

  loadEquipment(): void {
    this.loadingEquipment.set(true);
    this.equipmentError.set('');
    this.adminService.getEquipmentPaged(this.statusFilter(), this.equipmentPage(), this.equipmentPageSize())
      .pipe(finalize(() => this.loadingEquipment.set(false)))
      .subscribe({
        next: result => {
          this.equipment.set(result.items);
          this.equipmentTotalCount.set(result.totalCount);
          this.equipmentPage.set(result.page);
          this.equipmentPageSize.set(result.pageSize);
          this.equipmentTotalPages.set(result.totalPages);
          this.equipmentLoaded.set(true);
        },
        error: err => this.equipmentError.set(extractHttpErrorMessage(err, 'Unable to load equipment listings.'))
      });
  }

  setEquipmentStatusFilter(status: EquipmentVerificationStatus | ''): void {
    this.statusFilter.set(status);
    this.equipmentPage.set(1);
    this.loadEquipment();
  }

  goToEquipmentPage(page: number): void {
    const target = Math.max(1, Math.min(this.equipmentTotalPages(), page));
    if (target === this.equipmentPage()) return;
    this.equipmentPage.set(target);
    this.loadEquipment();
  }

  setEquipmentPageSize(size: number | string): void {
    this.equipmentPageSize.set(Number(size));
    this.equipmentPage.set(1);
    this.loadEquipment();
  }

  loadCategories(): void {
    this.loadingCategories.set(true);
    this.categoriesError.set('');
    this.adminService.getCategories(false)
      .pipe(finalize(() => this.loadingCategories.set(false)))
      .subscribe({
        next: cats => this.categories.set(cats),
        error: err => this.categoriesError.set(extractHttpErrorMessage(err, 'Unable to load categories.'))
      });
  }

  loadDisputes(): void {
    this.loadingDisputes.set(true);
    this.disputesError.set('');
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
        error: err => this.disputesError.set(extractHttpErrorMessage(err, 'Unable to load disputes.'))
      });
  }

  confirmVerify(item: Equipment, status: 'Approved' | 'Rejected'): void {
    if (this.busyEquipmentId() !== null || item.status === 'Archived' || item.status === status) return;
    const note = this.verificationNotes[item.id]?.trim();
    const verb = status === 'Approved' ? 'Approve' : 'Reject';
    this.requestConfirm({
      title: `${verb} "${item.name}"?`,
      message: `Change verification status from ${item.status} to ${status} for this ${item.category} listing in ${item.district} (Owner: ${item.ownerName}).`,
      detail: note ? `Verification note: "${note}"` : 'No verification note provided.',
      confirmLabel: `Confirm ${verb.toLowerCase()}`,
      confirmVariant: status === 'Approved' ? 'success' : 'danger',
      action: () => this.verify(item, status)
    });
  }

  verify(item: Equipment, status: 'Approved' | 'Rejected'): void {
    if (this.busyEquipmentId() !== null || item.status === 'Archived' || item.status === status) return;
    this.clearAlerts();
    this.busyEquipmentId.set(item.id);

    const notes = this.verificationNotes[item.id]?.trim() || null;
    this.adminService.verifyEquipment(item.id, { status, notes })
      .pipe(finalize(() => this.busyEquipmentId.set(null)))
      .subscribe({
        next: updated => {
          this.equipment.set(this.equipment().map(e => (e.id === updated.id ? updated : e)));
          this.pendingPreview.set(this.pendingPreview().filter(e => e.id !== updated.id));
          if (updated.status !== 'Pending') {
            this.pendingTotalCount.set(Math.max(0, this.pendingTotalCount() - 1));
          }
          this.actionMessage.set(`Equipment listing "${updated.name}" ${updated.status.toLowerCase()}.`);
          this.loadDashboard();
          this.loadCategories();
          this.loadPendingPreview();
          if (this.equipmentLoaded() && this.statusFilter()) {
            this.loadEquipment();
          }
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

  confirmUpdateDispute(d: DisputeDto): void {
    if (this.busyDisputeId() !== null) return;
    const nextStatus = this.disputeStatusById[d.id] ?? d.status;
    const note = this.disputeNotesById[d.id]?.trim();
    this.requestConfirm({
      title: `Update dispute #${d.id}?`,
      message: `Set dispute for booking #${d.bookingId} (${d.equipmentName}) from ${this.disputeStatusLabel(d.status)} to ${this.disputeStatusLabel(nextStatus)}.`,
      detail: note ? `Resolution note: "${note}"` : 'No resolution note provided.',
      confirmLabel: 'Confirm update',
      confirmVariant: nextStatus === 'Dismissed' ? 'warning' : 'success',
      action: () => this.updateDispute(d, nextStatus)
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
          this.actionMessage.set(`Dispute #${updated.id} updated to ${this.disputeStatusLabel(updated.status)}.`);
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

    if (this.categories().some(c => c.name.trim().toLowerCase() === name.toLowerCase())) {
      this.actionError.set(`Category '${name}' already exists.`);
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

  editingCategoryActiveDependents(): number {
    if (!this.editingCategory) return 0;
    const cat = this.categories().find(c => c.id === this.editingCategory?.id);
    return this.categoryActiveDependents(cat);
  }

  confirmSaveCategoryEdit(): void {
    if (!this.editingCategory || this.savingCategory()) return;
    this.clearAlerts();

    const edit = this.editingCategory;
    const cleanName = edit.name.trim();
    if (cleanName.length < 2) {
      this.actionError.set('Category name must be at least 2 characters long.');
      return;
    }

    if (this.categories().some(c => c.id !== edit.id && c.name.trim().toLowerCase() === cleanName.toLowerCase())) {
      this.actionError.set(`Category '${cleanName}' already exists.`);
      return;
    }

    const existing = this.categories().find(c => c.id === edit.id);
    const wasActive = existing ? existing.isActive !== false : true;
    const dependents = this.categoryActiveDependents(existing);

    if (wasActive && !edit.isActive) {
      if (dependents > 0) {
        this.actionError.set(
          `Cannot deactivate '${existing?.name ?? cleanName}' because ${dependents} non-archived equipment ${dependents === 1 ? 'listing depends' : 'listings depend'} on it.`
        );
        return;
      }
      this.requestConfirm({
        title: `Deactivate category "${cleanName}"?`,
        message: 'Inactive categories are hidden from the public catalog and cannot be used for new listings.',
        detail: 'No non-archived equipment listings currently depend on this category.',
        confirmLabel: 'Confirm deactivate',
        confirmVariant: 'warning',
        action: () => this.saveCategoryEdit()
      });
      return;
    }

    if (!wasActive && edit.isActive) {
      this.requestConfirm({
        title: `Activate category "${cleanName}"?`,
        message: 'This category will become visible for owners and public catalog filters.',
        confirmLabel: 'Confirm activate',
        confirmVariant: 'success',
        action: () => this.saveCategoryEdit()
      });
      return;
    }

    this.saveCategoryEdit();
  }

  saveCategoryEdit(): void {
    if (!this.editingCategory || this.savingCategory()) return;
    this.clearAlerts();

    const cleanName = this.editingCategory.name.trim();
    if (cleanName.length < 2) {
      this.actionError.set('Category name must be at least 2 characters long.');
      return;
    }

    if (this.categories().some(c => c.id !== this.editingCategory?.id && c.name.trim().toLowerCase() === cleanName.toLowerCase())) {
      this.actionError.set(`Category '${cleanName}' already exists.`);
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
          this.categories.set(
            this.categories()
              .map(c => (c.id === updated.id ? updated : c))
              .sort((a, b) => a.name.localeCompare(b.name))
          );
          this.editingCategory = null;
          this.actionMessage.set(`Category '${updated.name}' updated.`);
          this.loadDashboard();
        },
        error: err => {
          this.actionError.set(extractHttpErrorMessage(err, 'Unable to update category.'));
        }
      });
  }

  listingCountLabel(count: number): string {
    return `${count} approved ${count === 1 ? 'listing' : 'listings'}`;
  }

  categoryActiveDependents(c: Category | null | undefined): number {
    if (!c) return 0;
    return (c.approvedCount ?? c.count ?? 0) + (c.pendingCount ?? 0) + (c.rejectedCount ?? 0);
  }

  paymentRentalAmount(p: PaymentRecordDto): number {
    if (p.paymentType !== 'BookingPayment') return 0;
    const rentAndOp = (p.bookingBaseRent ?? 0) + (p.bookingOperatorFee ?? 0);
    if (rentAndOp > 0) return rentAndOp;
    return Math.max(0, p.amount - p.depositPortion);
  }

  paymentTypeLabel(paymentType: string): string {
    switch (paymentType) {
      case 'BookingPayment':
        return 'Booking Payment';
      case 'DepositSettlement':
        return 'Deposit Settlement';
      case 'DepositRefund':
        return 'Deposit Refund';
      default:
        return paymentType;
    }
  }

  paymentTypeBadgeClass(paymentType: string): string {
    switch (paymentType) {
      case 'BookingPayment':
        return 'badge bg-success-subtle text-success';
      case 'DepositRefund':
        return 'badge bg-info-subtle text-info-emphasis';
      case 'DepositSettlement':
        return 'badge bg-warning-subtle text-warning-emphasis';
      default:
        return 'badge bg-secondary-subtle text-secondary';
    }
  }

  disputeStatusLabel(status: string): string {
    return status === 'UnderReview' ? 'In Review' : status;
  }

  onThumbImageError(event: Event, key: string, category?: string | null, name?: string | null): void {
    applyEquipmentImageFallback(event, category, name, () => {
      const next = new Set(this.failedThumbKeys());
      next.add(key);
      this.failedThumbKeys.set(next);
    });
  }

  formatInr(amount: number): string {
    return amount.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }

  private clearAlerts(): void {
    this.actionMessage.set('');
    this.actionError.set('');
  }
}
