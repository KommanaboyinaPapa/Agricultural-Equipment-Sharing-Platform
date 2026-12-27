import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription, catchError, finalize, forkJoin, map, of, switchMap } from 'rxjs';
import {
  AvailabilityBlockDto,
  AvailabilityCheckResultDto,
  Booking,
  BookingPriceBreakdownDto,
  Equipment,
  EquipmentReviewDto
} from '../../models/platform.models';
import { extractHttpErrorMessage, resolveAssetUrl } from '../../services/api-utils';
import { AuthService } from '../../services/auth.service';
import { AvailabilityService } from '../../services/availability.service';
import { BookingService } from '../../services/booking.service';
import { EquipmentService } from '../../services/equipment.service';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './equipment-detail.html'
})
export class EquipmentDetail implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly equipmentService = inject(EquipmentService);
  private readonly availabilityService = inject(AvailabilityService);
  private readonly bookingService = inject(BookingService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly subs = new Subscription();

  readonly item = signal<Equipment | undefined>(undefined);
  readonly reviews = signal<EquipmentReviewDto[]>([]);
  readonly availabilityBlocks = signal<AvailabilityBlockDto[]>([]);
  readonly availabilityCheck = signal<AvailabilityCheckResultDto | null>(null);
  readonly breakdown = signal<BookingPriceBreakdownDto | null>(null);
  readonly createdBooking = signal<Booking | null>(null);

  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly resolveImage = resolveAssetUrl;
  readonly imageFailed = signal(false);
  readonly checkingAvailability = signal(false);
  readonly submittingBooking = signal(false);
  readonly message = signal('');
  readonly isSuccessMessage = signal(false);

  days = 1;
  operator = false;
  startDate = '';
  endDate = '';

  ngOnInit(): void {
    this.subs.add(
      this.route.paramMap.subscribe(params => {
        const id = Number(params.get('id'));
        if (!Number.isFinite(id) || id <= 0) {
          this.item.set(undefined);
          this.loading.set(false);
          return;
        }
        this.fetchDetails(id);
      })
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  fetchDetails(id: number): void {
    this.loading.set(true);
    this.loadError.set('');
    this.imageFailed.set(false);
    this.availabilityCheck.set(null);
    this.breakdown.set(null);
    this.createdBooking.set(null);
    this.message.set('');

    this.equipmentService.getById(id)
      .pipe(
        switchMap(equipment =>
          forkJoin({
            reviews: this.equipmentService.getReviews(equipment.id).pipe(catchError(() => of([] as EquipmentReviewDto[]))),
            blocks: this.availabilityService.getEquipmentBlocks(equipment.id).pipe(catchError(() => of([] as AvailabilityBlockDto[])))
          }).pipe(
            map(({ reviews, blocks }) => ({ equipment, reviews, blocks }))
          )
        ),
        finalize(() => this.loading.set(false))
      )
      .subscribe({
        next: ({ equipment, reviews, blocks }) => {
          this.item.set(equipment);
          this.reviews.set(reviews);
          this.availabilityBlocks.set(blocks);
        },
        error: err => {
          this.item.set(undefined);
          this.reviews.set([]);
          this.availabilityBlocks.set([]);
          this.loadError.set(extractHttpErrorMessage(err, 'Equipment listing not found.'));
        }
      });
  }

  updateDates(): void {
    this.createdBooking.set(null);
    this.message.set('');
    this.isSuccessMessage.set(false);

    if (!this.startDate || !this.endDate) {
      this.days = 1;
      this.availabilityCheck.set(null);
      this.breakdown.set(null);
      return;
    }

    const [sy, sm, sd] = this.startDate.split('-').map(Number);
    const [ey, em, ed] = this.endDate.split('-').map(Number);
    const startUtc = Date.UTC(sy, sm - 1, sd);
    const endUtc = Date.UTC(ey, em - 1, ed);

    if (endUtc < startUtc) {
      this.days = 1;
      this.availabilityCheck.set({
        isAvailable: false,
        reason: 'End date must be on or after the start date.',
        blockedRanges: []
      });
      this.breakdown.set(null);
      return;
    }

    this.days = Math.floor((endUtc - startUtc) / 86400000) + 1;
    this.runAvailabilityAndPriceCheck();
  }

  onOperatorChange(): void {
    if (this.startDate && this.endDate && this.endDate >= this.startDate) {
      this.runAvailabilityAndPriceCheck();
    }
  }

  runAvailabilityAndPriceCheck(): void {
    const current = this.item();
    if (!current || !this.startDate || !this.endDate) {
      return;
    }
    if (this.endDate < this.startDate) {
      this.availabilityCheck.set({
        isAvailable: false,
        reason: 'End date must be on or after the start date.',
        blockedRanges: []
      });
      return;
    }

    this.checkingAvailability.set(true);
    forkJoin({
      availability: this.availabilityService.checkAvailability(current.id, this.startDate, this.endDate),
      breakdown: this.bookingService.getPriceBreakdown(current.id, this.startDate, this.endDate, this.operator)
    })
      .pipe(finalize(() => this.checkingAvailability.set(false)))
      .subscribe({
        next: ({ availability, breakdown }) => {
          this.availabilityCheck.set(availability);
          this.breakdown.set(breakdown);
          this.days = breakdown.days;
        },
        error: err => {
          this.availabilityCheck.set(null);
          this.message.set(extractHttpErrorMessage(err, 'Unable to verify availability for selected dates.'));
          this.isSuccessMessage.set(false);
        }
      });
  }

  get base(): number {
    return this.breakdown()?.baseRent ?? (this.item()?.baseRent || 0) * this.days;
  }

  get operatorFee(): number {
    return this.breakdown()?.operatorFee ?? (this.operator ? (this.item()?.operatorFee || 0) * this.days : 0);
  }

  get total(): number {
    return this.breakdown()?.total ?? (this.base + this.operatorFee + (this.item()?.deposit || 0));
  }

  request(): void {
    if (this.submittingBooking()) return;

    if (!this.auth.isLoggedIn()) {
      void this.router.navigate(['/login']);
      return;
    }
    if (!this.auth.hasRole('Farmer')) {
      this.message.set('Only Farmer accounts can submit booking requests.');
      this.isSuccessMessage.set(false);
      return;
    }
    const current = this.item();
    if (!current) return;
    if (!current.available || current.status !== 'Approved') {
      this.message.set('This equipment is currently unavailable for booking.');
      this.isSuccessMessage.set(false);
      return;
    }
    if (!this.startDate || !this.endDate) {
      this.message.set('Start and end dates are required.');
      this.isSuccessMessage.set(false);
      return;
    }
    if (this.endDate < this.startDate) {
      this.message.set('End date must be on or after the start date.');
      this.isSuccessMessage.set(false);
      return;
    }

    this.message.set('');
    this.isSuccessMessage.set(false);
    this.createdBooking.set(null);
    this.submittingBooking.set(true);

    this.bookingService.createBooking({
      equipmentId: current.id,
      startDate: this.startDate,
      endDate: this.endDate,
      operator: this.operator
    })
      .pipe(finalize(() => this.submittingBooking.set(false)))
      .subscribe({
        next: booking => {
          this.createdBooking.set(booking);
          this.isSuccessMessage.set(true);
          this.message.set(`Booking request #${booking.id} submitted successfully (${booking.status}). Total ₹${booking.total}.`);
          this.runAvailabilityAndPriceCheck();
        },
        error: err => {
          this.isSuccessMessage.set(false);
          this.message.set(extractHttpErrorMessage(err, 'Booking request could not be created.'));
        }
      });
  }
}
