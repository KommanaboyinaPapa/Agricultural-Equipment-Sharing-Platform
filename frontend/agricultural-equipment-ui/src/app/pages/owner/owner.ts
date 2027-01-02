import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription, catchError, finalize, forkJoin, of } from 'rxjs';
import {
  AvailabilityBlockDto,
  AvailabilityBlockType,
  Booking,
  Category,
  DashboardFilterDto,
  DisputeDto,
  Equipment,
  EquipmentImageDto,
  EquipmentImplementInputDto,
  HandoverLogDto,
  OwnerDashboardDto,
  PaymentRecordDto,
  RentalUnit
} from '../../models/platform.models';
import { ANDHRA_PRADESH_DISTRICTS, isAndhraPradeshDistrict } from '../../constants/districts';
import { extractHttpErrorMessage, resolveAssetUrl } from '../../services/api-utils';
import { AuthService } from '../../services/auth.service';
import { AvailabilityService } from '../../services/availability.service';
import { BookingService } from '../../services/booking.service';
import { CategoryService } from '../../services/category.service';
import { DashboardService } from '../../services/dashboard.service';
import { DisputeService } from '../../services/dispute.service';
import { EquipmentService } from '../../services/equipment.service';
import { PaymentService } from '../../services/payment.service';
import { BookingTimeline } from '../../shared/booking-timeline/booking-timeline';
import {
  applyEquipmentImageFallback,
  resolveCategoryIconClass,
  resolveEquipmentDisplayImage,
  statusPillClass
} from '../../shared/media-utils';

interface OwnerEquipmentForm {
  id: number;
  name: string;
  categoryId: number;
  district: string;
  locationDetails: string;
  rentalUnit: RentalUnit;
  baseRent: number;
  operatorFee: number;
  deposit: number;
  image: string;
  brandModel: string;
  capacity: string;
  description: string;
  available: boolean;
  specifications: Record<string, string>;
  powerSpec: string;
  fuelSpec: string;
  galleryImages: EquipmentImageDto[];
  galleryImageUrls: string[];
  newGalleryUrl: string;
  implementsList: EquipmentImplementInputDto[];
  newImplName: string;
  newImplType: string;
  newImplSpec: string;
  newImplIncluded: boolean;
  newImplRate: number;
}

export interface OwnerConfirmRequest {
  title: string;
  message: string;
  detail?: string;
  confirmLabel: string;
  confirmVariant: 'danger' | 'warning' | 'success';
  action: () => void;
}

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, BookingTimeline],
  templateUrl: './owner.html',
  styleUrl: './owner.css'
})
export class Owner implements OnInit, OnDestroy {
  private readonly equipmentService = inject(EquipmentService);
  private readonly categoryService = inject(CategoryService);
  private readonly availabilityService = inject(AvailabilityService);
  private readonly bookingService = inject(BookingService);
  private readonly paymentService = inject(PaymentService);
  private readonly disputeService = inject(DisputeService);
  private readonly dashboardService = inject(DashboardService);
  private readonly auth = inject(AuthService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly subs = new Subscription();

  tab = 'overview';

  readonly dashboard = signal<OwnerDashboardDto | null>(null);
  readonly loadingDashboard = signal(true);
  readonly dashboardError = signal('');
  readonly districts = ANDHRA_PRADESH_DISTRICTS;
  readonly isApDistrict = isAndhraPradeshDistrict;
  filterStartDate = '';
  filterEndDate = '';
  filterDistrict = '';

  readonly equipment = signal<Equipment[]>([]);
  readonly categories = signal<Category[]>([]);
  readonly loadingEquipment = signal(true);
  readonly savingEquipment = signal(false);
  readonly busyEquipmentId = signal<number | null>(null);
  readonly equipmentError = signal('');

  readonly blackouts = signal<AvailabilityBlockDto[]>([]);
  readonly loadingBlackouts = signal(true);
  readonly savingBlackout = signal(false);
  readonly busyBlackoutId = signal<number | null>(null);
  readonly blackoutError = signal('');

  readonly bookings = signal<Booking[]>([]);
  readonly loadingBookings = signal(true);
  readonly bookingsError = signal('');
  readonly busyBookingId = signal<number | null>(null);
  readonly selectedBooking = signal<Booking | null>(null);
  readonly selectedInspections = signal<HandoverLogDto[]>([]);
  readonly selectedBookingPayments = signal<PaymentRecordDto[]>([]);
  readonly savingInspection = signal(false);
  readonly settlingDeposit = signal(false);
  readonly decisionReasonById: Record<number, string> = {};

  readonly actionMessage = signal('');
  readonly actionError = signal('');
  readonly pendingConfirm = signal<OwnerConfirmRequest | null>(null);

  readonly resolveImage = resolveAssetUrl;
  readonly resolveDisplayPhoto = resolveEquipmentDisplayImage;
  readonly resolveCategoryIcon = resolveCategoryIconClass;
  readonly failedThumbKeys = signal<Set<string>>(new Set());
  readonly statusClass = statusPillClass;
  readonly uploadingImage = signal(false);
  readonly updatingGallery = signal(false);
  readonly disputes = signal<DisputeDto[]>([]);
  readonly loadingDisputes = signal(true);
  readonly disputesError = signal('');
  readonly selectedDispute = signal<DisputeDto | null>(null);
  readonly submittingDispute = signal(false);
  disputeBooking = 0;
  disputeReason = '';
  disputeEvidenceInput = '';

  editing: OwnerEquipmentForm | null = null;
  blackoutEquipmentId = 0;
  blackoutStart = '';
  blackoutEnd = '';
  blackoutType: AvailabilityBlockType = 'Maintenance';
  blackoutReason = 'Maintenance';
  editingBlackout: AvailabilityBlockDto | null = null;

  handoverBooking: Booking | null = null;
  handoverMeter: number | null = null;
  handoverCondition: 'Good' | 'Fair' | 'Poor' = 'Good';
  handoverNotes = '';

  returnBooking: Booking | null = null;
  returnMeter: number | null = null;
  returnCondition: 'Good' | 'Fair' | 'Poor' | 'Damaged' = 'Good';
  damageReported = false;
  damageDescription = '';
  lateFee = 0;
  adjustment = 0;
  adjustmentReason = '';

  settlementBooking: Booking | null = null;
  settlementDeduction: number | null = null;
  settlementReason = '';

  month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

  readonly pendingVerificationCount = computed(() =>
    this.equipment().filter(e => e.status === 'Pending').length
  );
  readonly pendingBookingRequests = computed(() =>
    this.bookings().filter(b => b.status === 'Pending')
  );
  readonly approvedEarningsCount = computed(() =>
    this.bookings().filter(b => b.status === 'Completed').length
  );
  readonly totalActiveDeposits = computed(() =>
    this.bookings()
      .filter(b => b.status === 'Approved' || b.status === 'InUse' || b.status === 'Returned')
      .reduce((s, b) => s + b.deposit, 0)
  );
  readonly isAnyConfirmBusy = computed(
    () =>
      this.busyEquipmentId() !== null ||
      this.busyBlackoutId() !== null ||
      this.busyBookingId() !== null
  );

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.pendingConfirm() && !this.isAnyConfirmBusy()) {
      this.pendingConfirm.set(null);
    }
  }

  selectTab(nextTab: string): void {
    this.tab = nextTab;
    this.cdr.markForCheck();
  }

  openAddEquipment(): void {
    this.selectTab('equipment');
    this.startAdd();
  }

  requestConfirm(req: OwnerConfirmRequest): void {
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

  isEarnedBooking(b: Booking): boolean {
    return b.status === 'InUse' || b.status === 'Returned' || b.status === 'Completed';
  }

  bookingEarnedAmount(b: Booking): number {
    if (!this.isEarnedBooking(b)) return 0;
    return b.baseRent + b.operatorFee + (b.additionalCharges ?? 0) + (b.adjustment ?? 0);
  }

  disputeStatusLabel(status: string): string {
    return status === 'UnderReview' ? 'In Review' : status;
  }

  formatInr(amount: number): string {
    return amount.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }

  openBookingInTab(b: Booking): void {
    this.selectTab('bookings');
    this.selectedBooking.set(b);
    this.refreshSelectedArtifacts(b.id);
  }

  readonly earnings = computed(() =>
    this.dashboard()?.totalEarnings
    ?? this.bookings()
      .filter(b => b.status === 'InUse' || b.status === 'Returned' || b.status === 'Completed')
      .reduce((s, b) => s + b.baseRent + b.operatorFee + (b.additionalCharges ?? 0) + (b.adjustment ?? 0), 0)
  );

  ngOnInit(): void {
    this.loadDashboard();
    this.loadOwnedEquipment();
    this.loadAvailabilityBlocks();
    this.loadBookings();
    this.loadDisputes();
    this.subs.add(
      this.categoryService.getCategories(true).subscribe({
        next: cats => {
          this.categories.set(cats);
          if (this.editing && !this.editing.categoryId && cats.length > 0) {
            this.editing.categoryId = cats[0].id;
          }
        },
        error: () => { /* Category errors surface when saving listings. */ }
      })
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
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

    this.dashboardService.getOwnerDashboard(filter)
      .pipe(finalize(() => this.loadingDashboard.set(false)))
      .subscribe({
        next: data => this.dashboard.set(data),
        error: err => this.dashboardError.set(extractHttpErrorMessage(err, 'Unable to load owner dashboard.'))
      });
  }

  resetDashboardFilter(): void {
    this.filterStartDate = '';
    this.filterEndDate = '';
    this.filterDistrict = '';
    this.dashboardError.set('');
    this.loadDashboard();
  }

  loadOwnedEquipment(): void {
    this.loadingEquipment.set(true);
    this.equipmentError.set('');

    this.equipmentService.getOwned()
      .pipe(finalize(() => this.loadingEquipment.set(false)))
      .subscribe({
        next: items => {
          this.equipment.set(items);
          const ownedIds = new Set(items.map(e => e.id));
          if (items.length > 0 && !ownedIds.has(Number(this.blackoutEquipmentId))) {
            this.blackoutEquipmentId = items[0].id;
          }
        },
        error: err => {
          this.equipmentError.set(extractHttpErrorMessage(err, 'Unable to load your equipment listings.'));
        }
      });
  }

  loadAvailabilityBlocks(): void {
    this.loadingBlackouts.set(true);
    this.blackoutError.set('');

    this.availabilityService.getMyBlocks()
      .pipe(finalize(() => this.loadingBlackouts.set(false)))
      .subscribe({
        next: blocks => this.blackouts.set(blocks),
        error: err => this.blackoutError.set(extractHttpErrorMessage(err, 'Unable to load maintenance blackout ranges.'))
      });
  }

  loadBookings(): void {
    this.loadingBookings.set(true);
    this.bookingsError.set('');

    this.bookingService.getOwnerBookings()
      .pipe(finalize(() => this.loadingBookings.set(false)))
      .subscribe({
        next: items => {
          this.bookings.set(items);
          const selected = this.selectedBooking();
          if (selected) {
            const refreshed = items.find(b => b.id === selected.id) ?? null;
            this.selectedBooking.set(refreshed);
            if (refreshed) {
              this.refreshSelectedArtifacts(refreshed.id);
            }
          }
        },
        error: err => this.bookingsError.set(extractHttpErrorMessage(err, 'Unable to load owner booking requests.'))
      });
  }

  loadDisputes(): void {
    this.loadingDisputes.set(true);
    this.disputesError.set('');
    this.disputeService.getMyDisputes()
      .pipe(finalize(() => this.loadingDisputes.set(false)))
      .subscribe({
        next: list => this.disputes.set(list),
        error: err => this.disputesError.set(extractHttpErrorMessage(err, 'Unable to load disputes.'))
      });
  }

  viewDispute(d: DisputeDto): void {
    if (this.selectedDispute()?.id === d.id) {
      this.selectedDispute.set(null);
      return;
    }
    this.selectedDispute.set(d);
    this.disputeService.getById(d.id).subscribe({
      next: detail => this.selectedDispute.set(detail),
      error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to load dispute details.'))
    });
  }

  submitDispute(): void {
    if (this.submittingDispute()) return;
    this.clearAlerts();

    const bookingId = Number(this.disputeBooking);
    const reason = this.disputeReason.trim();
    if (!bookingId || reason.length < 5) {
      this.actionError.set('Select a booking and enter a dispute reason (at least 5 characters).');
      return;
    }

    const evidenceUrls = this.disputeEvidenceInput
      .split(/[\n,]+/)
      .map(u => u.trim())
      .filter(Boolean);

    for (const url of evidenceUrls) {
      if (!url.startsWith('/') && !/^https?:\/\//i.test(url)) {
        this.actionError.set(`Invalid evidence URL: '${url}'. Use an HTTP/HTTPS URL or relative path starting with /.`);
        return;
      }
    }

    this.submittingDispute.set(true);
    this.disputeService.create({ bookingId, reason, evidenceUrls })
      .pipe(finalize(() => this.submittingDispute.set(false)))
      .subscribe({
        next: created => {
          this.disputeBooking = 0;
          this.disputeReason = '';
          this.disputeEvidenceInput = '';
          this.actionMessage.set(`Dispute #${created.id} submitted for admin review.`);
          this.loadDisputes();
          this.loadDashboard();
        },
        error: err => {
          this.actionError.set(extractHttpErrorMessage(err, 'Unable to submit dispute.'));
        }
      });
  }

  onImageFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file || !this.editing || this.uploadingImage()) {
      return;
    }

    this.clearAlerts();
    this.uploadingImage.set(true);
    this.equipmentService.uploadImage(file)
      .pipe(finalize(() => {
        this.uploadingImage.set(false);
        if (input) input.value = '';
      }))
      .subscribe({
        next: uploaded => {
          if (this.editing) {
            this.editing.image = uploaded.imageUrl;
            if (!this.editing.galleryImageUrls.includes(uploaded.imageUrl)) {
              this.editing.galleryImageUrls = [uploaded.imageUrl, ...this.editing.galleryImageUrls];
            }
          }
          this.actionMessage.set(`Image '${uploaded.fileName}' uploaded cleanly.`);
        },
        error: err => {
          this.actionError.set(extractHttpErrorMessage(err, 'Unable to upload equipment image.'));
        }
      });
  }

  onGalleryFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file || !this.editing || this.uploadingImage() || this.updatingGallery()) {
      return;
    }

    this.clearAlerts();
    if (this.editing.id > 0) {
      this.updatingGallery.set(true);
      const listingId = this.editing.id;
      this.equipmentService.uploadGalleryImage(listingId, file, this.editing.galleryImages.length === 0)
        .pipe(finalize(() => {
          this.updatingGallery.set(false);
          if (input) input.value = '';
        }))
        .subscribe({
          next: updated => {
            this.syncEditingGalleryFromEquipment(updated);
            this.replaceOrPrependEquipment(updated);
            this.actionMessage.set('Gallery image uploaded.');
          },
          error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to upload gallery image.'))
        });
      return;
    }

    this.uploadingImage.set(true);
    this.equipmentService.uploadImage(file)
      .pipe(finalize(() => {
        this.uploadingImage.set(false);
        if (input) input.value = '';
      }))
      .subscribe({
        next: uploaded => {
          if (!this.editing) return;
          if (!this.editing.image) {
            this.editing.image = uploaded.imageUrl;
          }
          if (!this.editing.galleryImageUrls.includes(uploaded.imageUrl)) {
            this.editing.galleryImageUrls = [...this.editing.galleryImageUrls, uploaded.imageUrl];
          }
          this.actionMessage.set(`Gallery photo '${uploaded.fileName}' added to draft.`);
        },
        error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to upload gallery image.'))
      });
  }

  addGalleryUrl(): void {
    if (!this.editing || this.updatingGallery()) return;
    const url = this.editing.newGalleryUrl.trim();
    if (!url) return;
    if (!url.startsWith('/') && !/^https?:\/\//i.test(url)) {
      this.actionError.set('Image URL must be an HTTP/HTTPS URL or a relative asset path starting with /.');
      return;
    }

    this.clearAlerts();
    if (this.editing.id > 0) {
      this.updatingGallery.set(true);
      this.equipmentService.addGalleryImage(this.editing.id, {
        imageUrl: url,
        isPrimary: this.editing.galleryImages.length === 0
      })
        .pipe(finalize(() => this.updatingGallery.set(false)))
        .subscribe({
          next: updated => {
            if (this.editing) this.editing.newGalleryUrl = '';
            this.syncEditingGalleryFromEquipment(updated);
            this.replaceOrPrependEquipment(updated);
            this.actionMessage.set('Gallery image added.');
          },
          error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to add gallery image.'))
        });
      return;
    }

    if (!this.editing.image) {
      this.editing.image = url;
    }
    if (!this.editing.galleryImageUrls.includes(url)) {
      this.editing.galleryImageUrls = [...this.editing.galleryImageUrls, url];
    }
    this.editing.newGalleryUrl = '';
  }

  setPrimaryGalleryImage(url: string, imageId?: number): void {
    if (!this.editing || this.updatingGallery()) return;
    this.clearAlerts();
    if (this.editing.id > 0 && imageId) {
      this.updatingGallery.set(true);
      this.equipmentService.setPrimaryImage(this.editing.id, imageId)
        .pipe(finalize(() => this.updatingGallery.set(false)))
        .subscribe({
          next: updated => {
            this.syncEditingGalleryFromEquipment(updated);
            this.replaceOrPrependEquipment(updated);
            this.actionMessage.set('Primary image updated.');
          },
          error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to update primary image.'))
        });
      return;
    }
    this.editing.image = url;
  }

  moveGalleryImage(index: number, delta: number): void {
    if (!this.editing || this.updatingGallery()) return;
    if (this.editing.id > 0) {
      const list = [...this.editing.galleryImages];
      const nextIdx = index + delta;
      if (nextIdx < 0 || nextIdx >= list.length) return;
      [list[index], list[nextIdx]] = [list[nextIdx], list[index]];
      this.updatingGallery.set(true);
      this.equipmentService.reorderImages(this.editing.id, list.map(i => i.id))
        .pipe(finalize(() => this.updatingGallery.set(false)))
        .subscribe({
          next: updated => {
            this.syncEditingGalleryFromEquipment(updated);
            this.replaceOrPrependEquipment(updated);
          },
          error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to reorder gallery images.'))
        });
      return;
    }

    const urls = [...this.editing.galleryImageUrls];
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= urls.length) return;
    [urls[index], urls[nextIdx]] = [urls[nextIdx], urls[index]];
    this.editing.galleryImageUrls = urls;
  }

  removeGalleryImage(index: number, imageId?: number): void {
    if (!this.editing || this.updatingGallery()) return;
    this.clearAlerts();
    if (this.editing.id > 0 && imageId) {
      this.updatingGallery.set(true);
      this.equipmentService.deleteGalleryImage(this.editing.id, imageId)
        .pipe(finalize(() => this.updatingGallery.set(false)))
        .subscribe({
          next: updated => {
            this.syncEditingGalleryFromEquipment(updated);
            this.replaceOrPrependEquipment(updated);
            this.actionMessage.set('Gallery image removed.');
          },
          error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to remove gallery image.'))
        });
      return;
    }

    const removed = this.editing.galleryImageUrls[index];
    this.editing.galleryImageUrls = this.editing.galleryImageUrls.filter((_, idx) => idx !== index);
    if (this.editing.image === removed) {
      this.editing.image = this.editing.galleryImageUrls[0] ?? '';
    }
  }

  addImplementToForm(): void {
    if (!this.editing) return;
    const name = this.editing.newImplName.trim();
    const implementType = this.editing.newImplType.trim();
    const spec = this.editing.newImplSpec.trim();
    const additionalRate = Number(this.editing.newImplRate || 0);
    if (name.length < 2 || implementType.length < 2) {
      this.actionError.set('Implement name and type must each be at least 2 characters.');
      return;
    }
    if (!this.editing.newImplIncluded && additionalRate < 0) {
      this.actionError.set('Implement additional rate cannot be negative.');
      return;
    }

    this.clearAlerts();
    this.editing.implementsList = [
      ...this.editing.implementsList,
      {
        name,
        implementType,
        specification: spec || null,
        isIncludedInRate: this.editing.newImplIncluded,
        additionalRate: this.editing.newImplIncluded ? 0 : additionalRate
      }
    ];
    this.editing.newImplName = '';
    this.editing.newImplType = '';
    this.editing.newImplSpec = '';
    this.editing.newImplIncluded = true;
    this.editing.newImplRate = 0;
  }

  removeImplementFromForm(index: number): void {
    if (!this.editing) return;
    this.editing.implementsList = this.editing.implementsList.filter((_, idx) => idx !== index);
  }

  onThumbImageError(event: Event, key: string, category?: string | null, name?: string | null): void {
    applyEquipmentImageFallback(event, category, name, () => {
      const next = new Set(this.failedThumbKeys());
      next.add(key);
      this.failedThumbKeys.set(next);
    });
  }

  onEditorImageError(event: Event): void {
    const categoryName = this.categories().find(c => c.id === Number(this.editing?.categoryId))?.name;
    applyEquipmentImageFallback(event, categoryName, this.editing?.name);
  }

  private syncEditingGalleryFromEquipment(updated: Equipment): void {
    if (!this.editing || this.editing.id !== updated.id) return;
    this.editing.galleryImages = [...(updated.images ?? [])];
    this.editing.image = updated.image ?? '';
  }

  equipmentById(id: number): Equipment | undefined {
    return this.equipment().find(e => e.id === id);
  }

  get calendarDays(): (Date | null)[] {
    const y = this.month.getFullYear();
    const m = this.month.getMonth();
    const count = new Date(y, m + 1, 0).getDate();
    const offset = new Date(y, m, 1).getDay();
    const days: Array<Date | null> = Array(offset).fill(null);
    for (let d = 1; d <= count; d++) days.push(new Date(y, m, d));
    while (days.length % 7) days.push(null);
    return days;
  }

  monthLabel(): string {
    return this.month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }

  moveMonth(delta: number): void {
    this.month = new Date(this.month.getFullYear(), this.month.getMonth() + delta, 1);
  }

  isBlackout(date: Date | null): boolean {
    if (!date) return false;
    const key = this.localDate(date);
    const targetId = Number(this.blackoutEquipmentId);
    return this.blackouts().some(b => b.equipmentId === targetId && key >= b.startDate && key <= b.endDate);
  }

  private localDate(d: Date): string {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  startAdd(): void {
    this.clearAlerts();
    const defaultCategoryId = this.categories()[0]?.id ?? 0;
    const profileDistrict = this.auth.currentUser()?.district;
    const defaultDistrict = isAndhraPradeshDistrict(profileDistrict) ? profileDistrict! : '';
    this.editing = {
      id: 0,
      name: '',
      categoryId: defaultCategoryId,
      district: defaultDistrict,
      locationDetails: '',
      rentalUnit: 'Daily',
      baseRent: 1000,
      operatorFee: 300,
      deposit: 3000,
      image: '',
      brandModel: '',
      capacity: '',
      description: '',
      available: true,
      specifications: {},
      powerSpec: '',
      fuelSpec: '',
      galleryImages: [],
      galleryImageUrls: [],
      newGalleryUrl: '',
      implementsList: [],
      newImplName: '',
      newImplType: '',
      newImplSpec: '',
      newImplIncluded: true,
      newImplRate: 0
    };
  }

  edit(item: Equipment): void {
    this.clearAlerts();
    if (item.status === 'Archived') {
      this.actionError.set('Archived equipment listings cannot be edited.');
      return;
    }

    const matchedCategory = item.categoryId
      ?? this.categories().find(c => c.name.toLowerCase() === item.category.toLowerCase())?.id
      ?? this.categories()[0]?.id
      ?? 0;

    this.editing = {
      id: item.id,
      name: item.name,
      categoryId: matchedCategory,
      district: item.district,
      locationDetails: item.locationDetails ?? '',
      rentalUnit: item.rentalUnit ?? 'Daily',
      baseRent: item.baseRent,
      operatorFee: item.operatorFee,
      deposit: item.deposit,
      image: item.image ?? '',
      brandModel: item.specifications['Brand / Model'] ?? item.specifications['Brand'] ?? '',
      capacity: item.specifications['Capacity'] ?? item.specifications['Horsepower / Capacity'] ?? '',
      description: item.description,
      available: item.available,
      specifications: { ...item.specifications },
      powerSpec: item.specifications['Power'] ?? '',
      fuelSpec: item.specifications['Fuel'] ?? '',
      galleryImages: [...(item.images ?? [])],
      galleryImageUrls: (item.images ?? []).map(i => i.imageUrl),
      newGalleryUrl: '',
      implementsList: (item.implements ?? []).map(m => ({
        name: m.name,
        implementType: m.implementType,
        specification: m.specification ?? null,
        isIncludedInRate: m.isIncludedInRate,
        additionalRate: m.additionalRate
      })),
      newImplName: '',
      newImplType: '',
      newImplSpec: '',
      newImplIncluded: true,
      newImplRate: 0
    };
  }

  save(): void {
    if (!this.editing || this.savingEquipment()) return;
    this.clearAlerts();

    const name = this.editing.name.trim();
    const district = this.editing.district.trim();
    const description = this.editing.description.trim();
    const resolvedCategoryId = Number(this.editing.categoryId || this.categories()[0]?.id || 0);
    if (resolvedCategoryId > 0 && this.editing.categoryId !== resolvedCategoryId) {
      this.editing.categoryId = resolvedCategoryId;
    }
    const categoryId = resolvedCategoryId;
    const baseRent = Number(this.editing.baseRent);
    const operatorFee = Number(this.editing.operatorFee);
    const deposit = Number(this.editing.deposit);
    const image = this.editing.image.trim();

    if (name.length < 2 || district.length < 2 || description.length < 5 || categoryId <= 0) {
      this.actionError.set('Enter a valid name, category, district, and description (at least 5 characters).');
      return;
    }
    if (baseRent <= 0 || operatorFee < 0 || deposit < 0) {
      this.actionError.set('Base rent must be positive and fees/deposit cannot be negative.');
      return;
    }
    if (image && !image.startsWith('/') && !/^https?:\/\//i.test(image)) {
      this.actionError.set('Image URL must be an HTTP/HTTPS URL or a relative path starting with /.');
      return;
    }

    const specs: Record<string, string> = { ...this.editing.specifications };
    if (this.editing.powerSpec.trim()) specs['Power'] = this.editing.powerSpec.trim();
    else delete specs['Power'];
    if (this.editing.fuelSpec.trim()) specs['Fuel'] = this.editing.fuelSpec.trim();
    else delete specs['Fuel'];
    if (this.editing.brandModel.trim()) specs['Brand / Model'] = this.editing.brandModel.trim();
    else delete specs['Brand / Model'];
    if (this.editing.capacity.trim()) specs['Capacity'] = this.editing.capacity.trim();
    else delete specs['Capacity'];

    const basePayload = {
      name,
      categoryId,
      district,
      locationDetails: this.editing.locationDetails.trim() || null,
      rentalUnit: this.editing.rentalUnit,
      baseRent,
      operatorFee,
      deposit,
      image: image || null,
      description,
      specifications: specs,
      ...(this.editing.id === 0 && this.editing.galleryImageUrls.length > 0
        ? { galleryImageUrls: this.editing.galleryImageUrls }
        : {}),
      ...(this.editing.implementsList.length > 0 || this.editing.id > 0
        ? { implements: this.editing.implementsList }
        : {})
    };

    this.savingEquipment.set(true);
    const isEdit = this.editing.id > 0;
    const req$ = isEdit
      ? this.equipmentService.update(this.editing.id, { ...basePayload, available: this.editing.available })
      : this.equipmentService.create(basePayload);

    req$
      .pipe(finalize(() => this.savingEquipment.set(false)))
      .subscribe({
        next: saved => {
          this.replaceOrPrependEquipment(saved);
          this.editing = null;
          this.actionMessage.set(
            isEdit
              ? 'Listing updated successfully.'
              : 'Listing created and submitted for admin verification.'
          );
          this.loadDashboard();
        },
        error: err => {
          this.actionError.set(extractHttpErrorMessage(err, 'Unable to save equipment listing.'));
        }
      });
  }

  toggle(item: Equipment): void {
    if (this.busyEquipmentId() !== null || item.status === 'Archived') return;
    this.clearAlerts();
    this.busyEquipmentId.set(item.id);

    this.equipmentService.setAvailability(item.id, !item.available)
      .pipe(finalize(() => this.busyEquipmentId.set(null)))
      .subscribe({
        next: updated => {
          this.replaceOrPrependEquipment(updated);
          this.actionMessage.set(updated.available ? 'Listing resumed.' : 'Listing paused.');
          this.loadDashboard();
        },
        error: err => {
          this.actionError.set(extractHttpErrorMessage(err, 'Unable to update availability status.'));
        }
      });
  }

  confirmArchive(item: Equipment): void {
    if (this.busyEquipmentId() !== null || item.status === 'Archived') return;
    this.requestConfirm({
      title: `Archive "${item.name}"?`,
      message: 'Archived listings are removed from public search and become read-only.',
      detail: 'Archiving is blocked if pending, approved, or active bookings exist.',
      confirmLabel: 'Confirm archive',
      confirmVariant: 'danger',
      action: () => this.archive(item)
    });
  }

  archive(item: Equipment): void {
    if (this.busyEquipmentId() !== null || item.status === 'Archived') return;
    this.clearAlerts();
    this.busyEquipmentId.set(item.id);

    this.equipmentService.archive(item.id)
      .pipe(finalize(() => this.busyEquipmentId.set(null)))
      .subscribe({
        next: archived => {
          this.replaceOrPrependEquipment(archived);
          this.actionMessage.set('Listing archived.');
          this.loadDashboard();
        },
        error: err => {
          this.actionError.set(extractHttpErrorMessage(err, 'Unable to archive equipment listing.'));
        }
      });
  }

  saveBlackout(): void {
    if (this.savingBlackout()) return;
    this.clearAlerts();

    if (!this.blackoutStart || !this.blackoutEnd || this.blackoutEnd < this.blackoutStart) {
      this.actionError.set('Enter a valid blackout date range.');
      return;
    }
    const reason = this.blackoutReason.trim();
    if (reason.length < 2) {
      this.actionError.set('Reason must be at least 2 characters long.');
      return;
    }
    const targetId = Number(this.blackoutEquipmentId);
    if (!this.editingBlackout && !this.equipment().some(e => e.id === targetId)) {
      this.actionError.set('Select an equipment listing first.');
      return;
    }

    this.savingBlackout.set(true);
    const req$ = this.editingBlackout
      ? this.availabilityService.updateBlock(this.editingBlackout.id, {
          startDate: this.blackoutStart,
          endDate: this.blackoutEnd,
          blockType: this.blackoutType,
          reason
        })
      : this.availabilityService.createBlock({
          equipmentId: targetId,
          startDate: this.blackoutStart,
          endDate: this.blackoutEnd,
          blockType: this.blackoutType,
          reason
        });

    req$
      .pipe(finalize(() => this.savingBlackout.set(false)))
      .subscribe({
        next: () => {
          this.resetBlackout();
          this.actionMessage.set('Availability blackout saved.');
          this.loadAvailabilityBlocks();
          this.loadDashboard();
        },
        error: err => {
          this.actionError.set(extractHttpErrorMessage(err, 'Unable to save availability blackout.'));
        }
      });
  }

  editBlackout(b: AvailabilityBlockDto): void {
    this.clearAlerts();
    this.editingBlackout = b;
    this.blackoutEquipmentId = b.equipmentId;
    this.blackoutStart = b.startDate;
    this.blackoutEnd = b.endDate;
    this.blackoutType = b.blockType;
    this.blackoutReason = b.reason;
  }

  confirmDeleteBlackout(b: AvailabilityBlockDto): void {
    if (this.busyBlackoutId() !== null) return;
    this.requestConfirm({
      title: 'Delete blackout block?',
      message: `Remove ${b.blockType} block (${b.startDate} to ${b.endDate}) for ${b.equipmentName || this.equipmentById(b.equipmentId)?.name || 'this equipment'}?`,
      confirmLabel: 'Confirm delete',
      confirmVariant: 'danger',
      action: () => this.deleteBlackout(b)
    });
  }

  deleteBlackout(b: AvailabilityBlockDto): void {
    if (this.busyBlackoutId() !== null) return;
    this.clearAlerts();
    this.busyBlackoutId.set(b.id);

    this.availabilityService.deleteBlock(b.id)
      .pipe(finalize(() => this.busyBlackoutId.set(null)))
      .subscribe({
        next: msg => {
          this.actionMessage.set(msg);
          if (this.editingBlackout?.id === b.id) {
            this.resetBlackout();
          }
          this.loadAvailabilityBlocks();
          this.loadDashboard();
        },
        error: err => {
          this.actionError.set(extractHttpErrorMessage(err, 'Unable to delete blackout block.'));
        }
      });
  }

  resetBlackout(): void {
    this.editingBlackout = null;
    this.blackoutStart = '';
    this.blackoutEnd = '';
    this.blackoutType = 'Maintenance';
    this.blackoutReason = 'Maintenance';
  }

  viewBookingDetails(b: Booking): void {
    if (this.selectedBooking()?.id === b.id) {
      this.selectedBooking.set(null);
      this.selectedInspections.set([]);
      this.selectedBookingPayments.set([]);
      return;
    }
    this.selectedBooking.set(b);
    this.refreshSelectedArtifacts(b.id);
  }

  private refreshSelectedArtifacts(bookingId: number): void {
    forkJoin({
      booking: this.bookingService.getById(bookingId),
      inspections: this.bookingService.getInspections(bookingId).pipe(catchError(() => of([] as HandoverLogDto[]))),
      payments: this.paymentService.getBookingPayments(bookingId).pipe(catchError(() => of([] as PaymentRecordDto[])))
    }).subscribe({
      next: ({ booking, inspections, payments }) => {
        this.selectedBooking.set(booking);
        this.selectedInspections.set(inspections);
        this.selectedBookingPayments.set(payments);
      },
      error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to load booking details.'))
    });
  }

  approve(b: Booking): void {
    if (this.busyBookingId() !== null) return;
    this.clearAlerts();
    this.busyBookingId.set(b.id);

    this.bookingService.approve(b.id)
      .pipe(finalize(() => this.busyBookingId.set(null)))
      .subscribe({
        next: () => {
          this.actionMessage.set(`Booking #${b.id} approved.`);
          this.loadBookings();
          this.loadDashboard();
        },
        error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to approve booking.'))
      });
  }

  confirmReject(b: Booking): void {
    if (this.busyBookingId() !== null || b.status !== 'Pending') return;
    const reason = this.decisionReasonById[b.id]?.trim();
    this.requestConfirm({
      title: `Reject booking #${b.id}?`,
      message: `Reject ${b.farmerName}'s request for ${b.equipmentName} (${b.startDate} to ${b.endDate}).`,
      detail: reason ? `Reason: "${reason}"` : 'No rejection reason entered.',
      confirmLabel: 'Confirm reject',
      confirmVariant: 'danger',
      action: () => this.reject(b)
    });
  }

  reject(b: Booking): void {
    if (this.busyBookingId() !== null) return;
    this.clearAlerts();
    this.busyBookingId.set(b.id);

    const reason = this.decisionReasonById[b.id]?.trim() || null;
    this.bookingService.reject(b.id, reason)
      .pipe(finalize(() => this.busyBookingId.set(null)))
      .subscribe({
        next: () => {
          this.actionMessage.set(`Booking #${b.id} rejected.`);
          this.loadBookings();
          this.loadDashboard();
        },
        error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to reject booking.'))
      });
  }

  confirmCancelBooking(b: Booking): void {
    if (this.busyBookingId() !== null || (b.status !== 'Pending' && b.status !== 'Approved')) return;
    const reason = this.decisionReasonById[b.id]?.trim();
    this.requestConfirm({
      title: `Cancel booking #${b.id}?`,
      message: `Cancel the ${b.status.toLowerCase()} booking for ${b.equipmentName} (Farmer: ${b.farmerName}).`,
      detail: reason ? `Reason: "${reason}"` : 'No cancellation reason entered.',
      confirmLabel: 'Confirm cancel',
      confirmVariant: 'danger',
      action: () => this.cancelBooking(b)
    });
  }

  cancelBooking(b: Booking): void {
    if (this.busyBookingId() !== null) return;
    this.clearAlerts();
    this.busyBookingId.set(b.id);

    const reason = this.decisionReasonById[b.id]?.trim() || null;
    this.bookingService.cancel(b.id, reason)
      .pipe(finalize(() => this.busyBookingId.set(null)))
      .subscribe({
        next: () => {
          this.actionMessage.set(`Booking #${b.id} cancelled.`);
          this.loadBookings();
          this.loadDashboard();
        },
        error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to cancel booking.'))
      });
  }

  openHandover(b: Booking): void {
    this.clearAlerts();
    this.returnBooking = null;
    this.settlementBooking = null;
    this.handoverBooking = b;
    this.handoverMeter = null;
    this.handoverNotes = '';
    this.handoverCondition = 'Good';
  }

  submitHandover(): void {
    if (!this.handoverBooking || this.handoverMeter === null || this.savingInspection()) return;
    this.clearAlerts();

    const meter = Number(this.handoverMeter);
    if (!Number.isFinite(meter) || meter < 0) {
      this.actionError.set('Meter reading cannot be negative.');
      return;
    }

    this.savingInspection.set(true);
    const targetId = this.handoverBooking.id;
    this.bookingService.recordHandover(targetId, {
      meterReading: meter,
      condition: this.handoverCondition,
      notes: this.handoverNotes.trim() || null
    })
      .pipe(finalize(() => this.savingInspection.set(false)))
      .subscribe({
        next: () => {
          this.handoverBooking = null;
          this.actionMessage.set(`Handover inspection completed for booking #${targetId}.`);
          this.loadBookings();
          this.loadDashboard();
        },
        error: err => this.actionError.set(extractHttpErrorMessage(err, 'Handover requires an approved booking.'))
      });
  }

  openReturn(b: Booking): void {
    this.clearAlerts();
    this.handoverBooking = null;
    this.settlementBooking = null;
    this.returnBooking = b;
    this.returnMeter = null;
    this.returnCondition = 'Good';
    this.damageReported = false;
    this.damageDescription = '';
    this.lateFee = 0;
    this.adjustment = 0;
    this.adjustmentReason = '';
  }

  submitReturn(): void {
    if (!this.returnBooking || this.returnMeter === null || this.savingInspection()) return;
    this.clearAlerts();

    const meter = Number(this.returnMeter);
    if (!Number.isFinite(meter) || meter < 0) {
      this.actionError.set('Return meter reading cannot be negative.');
      return;
    }
    if (this.returnBooking.handover && meter < this.returnBooking.handover.meterReading) {
      this.actionError.set('Return meter reading cannot be less than handover reading.');
      return;
    }
    if (Number(this.lateFee) < 0) {
      this.actionError.set('Late fee cannot be negative.');
      return;
    }
    if (this.damageReported && !this.damageDescription.trim()) {
      this.actionError.set('Enter damage details when damage is reported.');
      return;
    }

    this.savingInspection.set(true);
    const targetId = this.returnBooking.id;
    this.bookingService.recordReturnInspection(targetId, {
      meterReading: meter,
      condition: this.returnCondition,
      damageReported: this.damageReported,
      damageDescription: this.damageDescription.trim() || null,
      lateFee: Number(this.lateFee),
      adjustment: Number(this.adjustment),
      adjustmentReason: this.adjustmentReason.trim() || null
    })
      .pipe(finalize(() => this.savingInspection.set(false)))
      .subscribe({
        next: () => {
          this.returnBooking = null;
          this.loadBookings();
          this.loadDashboard();
          if (this.selectedBooking()?.id === targetId) {
            this.refreshSelectedArtifacts(targetId);
          }
          this.bookingService.getById(targetId).subscribe({
            next: refreshed => {
              if (refreshed.status === 'Completed') {
                this.actionMessage.set(`Return inspection saved. Booking #${targetId} automatically completed after final payment settlement.`);
              } else {
                this.actionMessage.set(`Return inspection saved for booking #${targetId}. Status is Returned until final payment settlement is completed.`);
              }
            },
            error: () => this.actionMessage.set(`Return inspection saved for booking #${targetId}.`)
          });
        },
        error: err => this.actionError.set(extractHttpErrorMessage(err, 'Return inspection requires an in-use booking.'))
      });
  }

  openSettlement(b: Booking): void {
    this.clearAlerts();
    this.handoverBooking = null;
    this.returnBooking = null;
    this.settlementBooking = b;
    this.settlementDeduction = null;
    this.settlementReason = '';
  }

  submitDepositSettlement(): void {
    if (!this.settlementBooking || this.settlingDeposit()) return;
    this.clearAlerts();

    if (this.settlementDeduction !== null && Number(this.settlementDeduction) < 0) {
      this.actionError.set('Deduction amount cannot be negative.');
      return;
    }
    if (this.settlementDeduction !== null && Number(this.settlementDeduction) > this.settlementBooking.deposit) {
      this.actionError.set('Deduction amount cannot exceed the booking security deposit.');
      return;
    }

    this.settlingDeposit.set(true);
    const bookingId = this.settlementBooking.id;
    this.paymentService.settleDeposit({
      bookingId,
      deductionAmount: this.settlementDeduction,
      reason: this.settlementReason.trim() || null
    })
      .pipe(finalize(() => this.settlingDeposit.set(false)))
      .subscribe({
        next: settlement => {
          this.settlementBooking = null;
          this.loadBookings();
          this.loadDashboard();
          if (this.selectedBooking()?.id === bookingId) {
            this.refreshSelectedArtifacts(bookingId);
          }
          this.bookingService.getById(bookingId).subscribe({
            next: refreshed => {
              const autoNote = refreshed.status === 'Completed'
                ? ` Booking #${bookingId} is now Completed.`
                : '';
              this.actionMessage.set(
                `Deposit settlement (${settlement.status}, ref ${settlement.transactionReference}) recorded: refundable ₹${settlement.amount}, deduction ₹${settlement.depositPortion}.${autoNote}`
              );
            },
            error: () => this.actionMessage.set(
              `Deposit settlement (${settlement.status}, ref ${settlement.transactionReference}) recorded: refundable ₹${settlement.amount}, deduction ₹${settlement.depositPortion}.`
            )
          });
        },
        error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to settle security deposit.'))
      });
  }

  private replaceOrPrependEquipment(updated: Equipment): void {
    const current = this.equipment();
    const exists = current.some(e => e.id === updated.id);
    const next = exists
      ? current.map(e => (e.id === updated.id ? updated : e))
      : [updated, ...current];
    this.equipment.set(next);
    if (!this.blackoutEquipmentId && next.length > 0) {
      this.blackoutEquipmentId = next[0].id;
    }
  }

  private clearAlerts(): void {
    this.actionMessage.set('');
    this.actionError.set('');
  }
}
