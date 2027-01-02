import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import {
  Booking,
  DashboardFilterDto,
  DisputeDto,
  EquipmentReviewDto,
  FarmerDashboardDto,
  HandoverLogDto,
  PaymentRecordDto
} from '../../models/platform.models';
import { ANDHRA_PRADESH_DISTRICTS } from '../../constants/districts';
import { extractHttpErrorMessage } from '../../services/api-utils';
import { AuthService } from '../../services/auth.service';
import { BookingService } from '../../services/booking.service';
import { DashboardService } from '../../services/dashboard.service';
import { DisputeService } from '../../services/dispute.service';
import { PaymentService } from '../../services/payment.service';
import { ReviewService } from '../../services/review.service';
import { BookingTimeline } from '../../shared/booking-timeline/booking-timeline';
import {
  applyEquipmentImageFallback,
  cleanEquipmentDisplayName,
  resolveCategoryIconClass,
  resolveEquipmentDisplayImage,
  statusPillClass
} from '../../shared/media-utils';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, BookingTimeline],
  templateUrl: './farmer.html',
  styleUrl: './farmer.css'
})
export class Farmer implements OnInit {
  private readonly bookingService = inject(BookingService);
  private readonly paymentService = inject(PaymentService);
  private readonly reviewService = inject(ReviewService);
  private readonly disputeService = inject(DisputeService);
  private readonly dashboardService = inject(DashboardService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);
  readonly auth = inject(AuthService);
  readonly statusClass = statusPillClass;
  readonly resolveDisplayPhoto = resolveEquipmentDisplayImage;
  readonly resolveCategoryIcon = resolveCategoryIconClass;
  readonly cleanName = cleanEquipmentDisplayName;
  readonly failedThumbKeys = signal<Set<string>>(new Set());

  tab = 'overview';
  discoveryQuery = '';
  discoveryDistrict = '';

  readonly dashboard = signal<FarmerDashboardDto | null>(null);
  readonly loadingDashboard = signal(true);
  readonly dashboardError = signal('');
  readonly districts = ANDHRA_PRADESH_DISTRICTS;
  filterStartDate = '';
  filterEndDate = '';
  filterDistrict = '';

  readonly bookings = signal<Booking[]>([]);
  readonly loadingBookings = signal(true);
  readonly bookingsError = signal('');
  readonly busyBookingId = signal<number | null>(null);
  readonly selectedBooking = signal<Booking | null>(null);
  readonly selectedInspections = signal<HandoverLogDto[]>([]);
  readonly selectedBookingPayments = signal<PaymentRecordDto[]>([]);
  readonly cancelReasonById: Record<number, string> = {};
  readonly pendingCancelBooking = signal<Booking | null>(null);

  readonly payments = signal<PaymentRecordDto[]>([]);
  readonly loadingPayments = signal(true);
  readonly paymentsError = signal('');
  readonly paying = signal(false);

  readonly reviews = signal<EquipmentReviewDto[]>([]);
  readonly loadingReviews = signal(true);
  readonly reviewsError = signal('');
  readonly submittingReview = signal(false);

  readonly disputes = signal<DisputeDto[]>([]);
  readonly loadingDisputes = signal(true);
  readonly disputesError = signal('');
  readonly submittingDispute = signal(false);
  readonly selectedDispute = signal<DisputeDto | null>(null);

  selectedPaymentBooking = 0;
  paymentMethod = 'UPI';
  simulateFailure = false;
  paymentNotes = '';

  selectedReviewBooking = 0;
  rating = 5;
  comment = '';

  disputeBooking = 0;
  disputeReason = '';
  disputeEvidenceInput = '';

  readonly actionMessage = signal('');
  readonly actionError = signal('');

  readonly pendingBookings = computed(() =>
    this.bookings().filter(b => b.status === 'Pending')
  );
  readonly pendingBookingsCount = computed(() =>
    this.dashboard()?.pendingBookings ?? this.pendingBookings().length
  );
  readonly activeRentals = computed(() =>
    this.bookings().filter(b => ['Approved', 'InUse', 'Returned'].includes(b.status))
  );
  readonly activeBookingsCount = computed(() =>
    this.dashboard()?.activeBookings ?? this.activeRentals().length
  );
  readonly approvedBookingsCount = computed(() =>
    this.bookings().filter(b => b.status === 'Approved').length
  );
  readonly cancelledBookingsCount = computed(() =>
    this.bookings().filter(b => b.status === 'Cancelled').length
  );
  readonly completedRentalsCount = computed(() =>
    this.dashboard()?.completedBookings
    ?? this.bookings().filter(b => b.status === 'Completed').length
  );
  readonly reviewedBookingIds = computed(() => new Set(this.reviews().map(r => r.bookingId)));
  readonly paidBookingIds = computed(() =>
    new Set(
      this.payments()
        .filter(p => p.paymentType === 'BookingPayment' && p.status === 'Paid')
        .map(p => p.bookingId)
    )
  );
  readonly eligibleReviewBookings = computed(() =>
    this.bookings().filter(b => b.status === 'Completed' && !this.reviewedBookingIds().has(b.id))
  );
  readonly depositsRefundedTotal = computed(() =>
    this.payments()
      .filter(p => p.paymentType === 'DepositRefund' || p.paymentType === 'DepositSettlement')
      .reduce((s, p) => s + p.amount, 0)
  );
  readonly totalSpent = computed(() => {
    const dash = this.dashboard();
    if (dash) return dash.totalSpent;
    const paid = this.payments()
      .filter(p => p.paymentType === 'BookingPayment' && p.status === 'Paid')
      .reduce((s, p) => s + p.amount, 0);
    return Math.max(0, paid - this.depositsRefundedTotal());
  });
  selectedPaymentAlreadyPaid(): boolean {
    return this.paidBookingIds().has(Number(this.selectedPaymentBooking));
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.pendingCancelBooking() && this.busyBookingId() === null) {
      this.pendingCancelBooking.set(null);
    }
  }

  ngOnInit(): void {
    this.loadDashboard();
    this.loadBookings();
    this.loadPayments();
    this.loadReviews();
    this.loadDisputes();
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

    this.dashboardService.getFarmerDashboard(filter)
      .pipe(finalize(() => this.loadingDashboard.set(false)))
      .subscribe({
        next: data => this.dashboard.set(data),
        error: err => this.dashboardError.set(extractHttpErrorMessage(err, 'Unable to load farmer dashboard.'))
      });
  }

  resetDashboardFilter(): void {
    this.filterStartDate = '';
    this.filterEndDate = '';
    this.filterDistrict = '';
    this.dashboardError.set('');
    this.loadDashboard();
  }

  refreshAll(): void {
    this.clearAlerts();
    this.loadDashboard();
    this.loadBookings();
    this.loadPayments();
    this.loadReviews();
    this.loadDisputes();
  }

  loadBookings(): void {
    this.loadingBookings.set(true);
    this.bookingsError.set('');

    this.bookingService.getFarmerBookings()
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
        error: err => {
          this.bookingsError.set(extractHttpErrorMessage(err, 'Unable to load your bookings.'));
        }
      });
  }

  loadPayments(): void {
    this.loadingPayments.set(true);
    this.paymentsError.set('');

    this.paymentService.getMyPayments()
      .pipe(finalize(() => this.loadingPayments.set(false)))
      .subscribe({
        next: list => this.payments.set(list),
        error: err => this.paymentsError.set(extractHttpErrorMessage(err, 'Unable to load payment history.'))
      });
  }

  loadReviews(): void {
    this.loadingReviews.set(true);
    this.reviewsError.set('');
    this.reviewService.getMyReviews()
      .pipe(finalize(() => this.loadingReviews.set(false)))
      .subscribe({
        next: list => this.reviews.set(list),
        error: err => this.reviewsError.set(extractHttpErrorMessage(err, 'Unable to load your reviews.'))
      });
  }

  loadDisputes(): void {
    this.loadingDisputes.set(true);
    this.disputesError.set('');
    this.disputeService.getMyDisputes()
      .pipe(finalize(() => this.loadingDisputes.set(false)))
      .subscribe({
        next: list => this.disputes.set(list),
        error: err => this.disputesError.set(extractHttpErrorMessage(err, 'Unable to load your disputes.'))
      });
  }

  viewDetails(b: Booking): void {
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

  requestCancel(b: Booking): void {
    if (this.busyBookingId() !== null || (b.status !== 'Pending' && b.status !== 'Approved')) return;
    this.pendingCancelBooking.set(b);
  }

  confirmCancel(): void {
    const target = this.pendingCancelBooking();
    if (!target || this.busyBookingId() !== null) return;
    this.pendingCancelBooking.set(null);
    this.cancel(target);
  }

  cancel(b: Booking): void {
    if (this.busyBookingId() !== null) return;
    this.clearAlerts();
    this.busyBookingId.set(b.id);

    const reason = this.cancelReasonById[b.id]?.trim() || null;
    this.bookingService.cancel(b.id, reason)
      .pipe(finalize(() => this.busyBookingId.set(null)))
      .subscribe({
        next: updated => {
          this.actionMessage.set(`Booking #${updated.id} cancelled.`);
          this.loadBookings();
          this.loadDashboard();
        },
        error: err => {
          this.actionError.set(extractHttpErrorMessage(err, 'This booking cannot be cancelled.'));
        }
      });
  }

  paySelected(): void {
    if (this.paying()) return;
    this.clearAlerts();

    const booking = this.bookings().find(b => b.id === Number(this.selectedPaymentBooking));
    if (!booking) {
      this.actionError.set('Select a booking to pay.');
      return;
    }
    if (booking.status === 'Rejected' || booking.status === 'Cancelled') {
      this.actionError.set('Rejected or cancelled bookings cannot be paid.');
      return;
    }
    if (this.paidBookingIds().has(booking.id)) {
      this.actionError.set(`Booking #${booking.id} has already been paid.`);
      return;
    }
    if (!this.paymentMethod.trim()) {
      this.actionError.set('Select a payment method.');
      return;
    }

    this.paying.set(true);
    this.paymentService.initiateMockPayment({
      bookingId: booking.id,
      method: this.paymentMethod,
      simulateFailure: this.simulateFailure,
      notes: this.paymentNotes.trim() || null
    })
      .pipe(finalize(() => this.paying.set(false)))
      .subscribe({
        next: record => {
          this.paymentNotes = '';
          this.simulateFailure = false;
          if (record.status === 'Failed') {
            this.actionError.set(`Mock payment failed (${record.transactionReference}). You may retry.`);
          } else {
            this.actionMessage.set(`Mock payment recorded (${record.transactionReference}) for ₹${this.formatInr(record.amount)}.`);
            this.selectedPaymentBooking = 0;
          }
          this.loadPayments();
          this.loadBookings();
          this.loadDashboard();
          if (this.selectedBooking()?.id === booking.id) {
            this.refreshSelectedArtifacts(booking.id);
          }
        },
        error: err => {
          this.actionError.set(extractHttpErrorMessage(err, 'Unable to process mock payment.'));
        }
      });
  }

  reviewSelected(): void {
    if (this.submittingReview()) return;
    this.clearAlerts();

    const bookingId = Number(this.selectedReviewBooking);
    const booking = this.bookings().find(b => b.id === bookingId && b.status === 'Completed');
    if (!booking) {
      this.actionError.set('Select a completed booking to review.');
      return;
    }
    if (this.reviewedBookingIds().has(bookingId)) {
      this.actionError.set('A review has already been submitted for this booking.');
      return;
    }

    const rating = Number(this.rating);
    const comment = this.comment.trim();
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      this.actionError.set('Rating must be between 1 and 5.');
      return;
    }
    if (comment.length < 3) {
      this.actionError.set('Review comment must be at least 3 characters long.');
      return;
    }

    this.submittingReview.set(true);
    this.reviewService.submitReview({ bookingId, rating, comment })
      .pipe(finalize(() => this.submittingReview.set(false)))
      .subscribe({
        next: () => {
          this.comment = '';
          this.selectedReviewBooking = 0;
          this.actionMessage.set('Review submitted and equipment rating updated.');
          this.loadReviews();
          this.loadDashboard();
        },
        error: err => {
          this.actionError.set(extractHttpErrorMessage(err, 'Review already exists or booking is not eligible.'));
        }
      });
  }

  dispute(): void {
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
          this.disputeReason = '';
          this.disputeEvidenceInput = '';
          this.disputeBooking = 0;
          this.actionMessage.set(`Dispute #${created.id} submitted for admin review.`);
          this.loadDisputes();
          this.loadDashboard();
        },
        error: err => {
          this.actionError.set(extractHttpErrorMessage(err, 'Unable to submit dispute.'));
        }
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

  selectTab(nextTab: string): void {
    this.tab = nextTab;
    this.cdr.markForCheck();
  }

  openBookingFromOverview(b: Booking): void {
    this.selectTab('bookings');
    this.selectedBooking.set(b);
    this.refreshSelectedArtifacts(b.id);
  }

  exploreEquipment(categoryKeyword?: string): void {
    const q = (categoryKeyword ?? this.discoveryQuery).trim();
    const district = this.discoveryDistrict.trim();
    void this.router.navigate(['/equipment'], {
      queryParams: {
        q: q || undefined,
        district: district || undefined
      }
    });
  }

  paymentRentalAmount(p: PaymentRecordDto): number {
    if (p.paymentType !== 'BookingPayment') return 0;
    const rentAndOp = (p.bookingBaseRent ?? 0) + (p.bookingOperatorFee ?? 0);
    if (rentAndOp > 0) return rentAndOp;
    return Math.max(0, p.amount - p.depositPortion);
  }

  paymentTypeLabel(paymentType: string): string {
    switch (paymentType) {
      case 'BookingPayment': return 'Booking Payment';
      case 'DepositSettlement': return 'Deposit Settlement';
      case 'DepositRefund': return 'Deposit Refund';
      default: return paymentType;
    }
  }

  paymentTypeBadgeClass(paymentType: string): string {
    switch (paymentType) {
      case 'BookingPayment': return 'badge bg-success-subtle text-success';
      case 'DepositRefund': return 'badge bg-info-subtle text-info-emphasis';
      case 'DepositSettlement': return 'badge bg-warning-subtle text-warning-emphasis';
      default: return 'badge bg-secondary-subtle text-secondary';
    }
  }

  disputeStatusLabel(status: string): string {
    return status === 'UnderReview' ? 'In Review' : status;
  }

  formatInr(amount: number): string {
    return amount.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }

  onThumbImageError(event: Event, key: string, category?: string | null, name?: string | null): void {
    applyEquipmentImageFallback(event, category, name, () => {
      const next = new Set(this.failedThumbKeys());
      next.add(key);
      this.failedThumbKeys.set(next);
    });
  }

  private clearAlerts(): void {
    this.actionMessage.set('');
    this.actionError.set('');
  }
}
