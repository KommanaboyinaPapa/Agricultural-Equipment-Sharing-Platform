import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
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

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, BookingTimeline],
  templateUrl: './farmer.html'
})
export class Farmer implements OnInit {
  private readonly bookingService = inject(BookingService);
  private readonly paymentService = inject(PaymentService);
  private readonly reviewService = inject(ReviewService);
  private readonly disputeService = inject(DisputeService);
  private readonly dashboardService = inject(DashboardService);
  readonly auth = inject(AuthService);

  tab = 'overview';

  readonly dashboard = signal<FarmerDashboardDto | null>(null);
  readonly loadingDashboard = signal(true);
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

  readonly payments = signal<PaymentRecordDto[]>([]);
  readonly loadingPayments = signal(true);
  readonly paymentsError = signal('');
  readonly paying = signal(false);

  readonly reviews = signal<EquipmentReviewDto[]>([]);
  readonly loadingReviews = signal(true);
  readonly submittingReview = signal(false);

  readonly disputes = signal<DisputeDto[]>([]);
  readonly loadingDisputes = signal(true);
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

  readonly approvedBookingsCount = computed(() =>
    this.bookings().filter(b => b.status === 'Approved').length
  );
  readonly cancelledBookingsCount = computed(() =>
    this.bookings().filter(b => b.status === 'Cancelled').length
  );
  readonly activeBookingsCount = computed(() =>
    this.dashboard()?.activeBookings
    ?? this.bookings().filter(b => ['Pending', 'Approved', 'InUse', 'Returned'].includes(b.status)).length
  );
  readonly completedRentalsCount = computed(() =>
    this.dashboard()?.completedBookings
    ?? this.bookings().filter(b => b.status === 'Completed').length
  );
  readonly reviewedBookingIds = computed(() => new Set(this.reviews().map(r => r.bookingId)));
  readonly totalSpent = computed(() => {
    const dash = this.dashboard();
    if (dash) return dash.totalSpent;
    const paid = this.payments()
      .filter(p => p.paymentType === 'BookingPayment' && p.status === 'Paid')
      .reduce((s, p) => s + p.amount, 0);
    const refunded = this.payments()
      .filter(p => p.paymentType === 'DepositRefund' || p.paymentType === 'DepositSettlement')
      .reduce((s, p) => s + p.amount, 0);
    return Math.max(0, paid - refunded);
  });

  ngOnInit(): void {
    this.loadDashboard();
    this.loadBookings();
    this.loadPayments();
    this.loadReviews();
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

    this.dashboardService.getFarmerDashboard(filter)
      .pipe(finalize(() => this.loadingDashboard.set(false)))
      .subscribe({
        next: data => this.dashboard.set(data),
        error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to load farmer dashboard.'))
      });
  }

  resetDashboardFilter(): void {
    this.filterStartDate = '';
    this.filterEndDate = '';
    this.filterDistrict = '';
    this.actionError.set('');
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
    this.reviewService.getMyReviews()
      .pipe(finalize(() => this.loadingReviews.set(false)))
      .subscribe({
        next: list => this.reviews.set(list),
        error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to load your reviews.'))
      });
  }

  loadDisputes(): void {
    this.loadingDisputes.set(true);
    this.disputeService.getMyDisputes()
      .pipe(finalize(() => this.loadingDisputes.set(false)))
      .subscribe({
        next: list => this.disputes.set(list),
        error: err => this.actionError.set(extractHttpErrorMessage(err, 'Unable to load your disputes.'))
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
            this.actionMessage.set(`Mock payment recorded (${record.transactionReference}) for ₹${record.amount}.`);
          }
          this.loadPayments();
          this.loadBookings();
          this.loadDashboard();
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
          this.actionMessage.set('Review submitted and rating updated.');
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

  private clearAlerts(): void {
    this.actionMessage.set('');
    this.actionError.set('');
  }
}
