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
  EquipmentImageDto,
  EquipmentReviewDto
} from '../../models/platform.models';
import { extractHttpErrorMessage, resolveAssetUrl } from '../../services/api-utils';
import {
  applyEquipmentImageFallback,
  resolveCategoryIconClass,
  resolveEquipmentDisplayImage
} from '../../shared/media-utils';
import { AuthService } from '../../services/auth.service';
import { AvailabilityService } from '../../services/availability.service';
import { BookingService } from '../../services/booking.service';
import { EquipmentService } from '../../services/equipment.service';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './equipment-detail.html',
  styleUrl: './equipment-detail.css'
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
  readonly resolveDisplayPhoto = resolveEquipmentDisplayImage;
  readonly resolveCategoryIcon = resolveCategoryIconClass;
  readonly imageFailed = signal(false);
  readonly activeImageUrl = signal<string | null>(null);
  readonly checkingAvailability = signal(false);
  readonly submittingBooking = signal(false);
  readonly message = signal('');
  readonly isSuccessMessage = signal(false);

  days = 1;
  hours = 1;
  operator = false;
  startDate = '';
  endDate = '';
  startDateTime = '';
  endDateTime = '';

  isHourly(): boolean {
    return this.item()?.rentalUnit === 'Hourly';
  }

  galleryImages(): EquipmentImageDto[] {
    const current = this.item();
    if (!current) return [];
    if (current.images && current.images.length > 0) {
      return current.images;
    }
    return current.image ? [{ id: 0, imageUrl: current.image, displayOrder: 0, isPrimary: true }] : [];
  }

  displayedImageUrl(): string | null {
    return this.activeImageUrl() ?? this.item()?.image ?? null;
  }

  selectGalleryImage(url: string): void {
    this.activeImageUrl.set(url);
    this.imageFailed.set(false);
  }

  onDetailImageError(event: Event): void {
    const current = this.item();
    applyEquipmentImageFallback(event, current?.category, current?.name, () => {
      this.imageFailed.set(true);
    });
  }

  onThumbImageError(event: Event): void {
    const current = this.item();
    applyEquipmentImageFallback(event, current?.category, current?.name);
  }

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
          const gallery = equipment.images ?? [];
          const initialUrl = gallery.find(i => i.isPrimary)?.imageUrl ?? equipment.image ?? gallery[0]?.imageUrl ?? null;
          this.activeImageUrl.set(initialUrl);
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

    if (this.isHourly()) {
      if (!this.startDateTime || !this.endDateTime) {
        this.hours = 1;
        this.availabilityCheck.set(null);
        this.breakdown.set(null);
        return;
      }

      const startMs = Date.parse(this.startDateTime);
      const endMs = Date.parse(this.endDateTime);
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
        this.hours = 1;
        this.availabilityCheck.set({
          isAvailable: false,
          reason: 'End date/time must be after the start date/time.',
          blockedRanges: []
        });
        this.breakdown.set(null);
        return;
      }

      const computedHours = Math.round(((endMs - startMs) / 3600000) * 100) / 100;
      if (computedHours < 1) {
        this.hours = computedHours;
        this.availabilityCheck.set({
          isAvailable: false,
          reason: 'Minimum hourly rental duration is 1 hour.',
          blockedRanges: []
        });
        this.breakdown.set(null);
        return;
      }

      this.hours = computedHours;
      this.runAvailabilityAndPriceCheck();
      return;
    }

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
    if (this.isHourly()) {
      if (this.startDateTime && this.endDateTime && this.hours >= 1) {
        this.runAvailabilityAndPriceCheck();
      }
      return;
    }
    if (this.startDate && this.endDate && this.endDate >= this.startDate) {
      this.runAvailabilityAndPriceCheck();
    }
  }

  runAvailabilityAndPriceCheck(): void {
    const current = this.item();
    if (!current) return;

    if (this.isHourly()) {
      if (!this.startDateTime || !this.endDateTime) return;
      const startMs = Date.parse(this.startDateTime);
      const endMs = Date.parse(this.endDateTime);
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
        this.availabilityCheck.set({
          isAvailable: false,
          reason: 'End date/time must be after the start date/time.',
          blockedRanges: []
        });
        return;
      }

      const computedHours = Math.round(((endMs - startMs) / 3600000) * 100) / 100;
      if (computedHours < 1) {
        this.availabilityCheck.set({
          isAvailable: false,
          reason: 'Minimum hourly rental duration is 1 hour.',
          blockedRanges: []
        });
        return;
      }

      this.checkingAvailability.set(true);
      forkJoin({
        availability: this.availabilityService.checkAvailability(current.id, undefined, undefined, this.startDateTime, this.endDateTime),
        breakdown: this.bookingService.getPriceBreakdown(current.id, undefined, undefined, this.operator, this.startDateTime, this.endDateTime)
      })
        .pipe(finalize(() => this.checkingAvailability.set(false)))
        .subscribe({
          next: ({ availability, breakdown }) => {
            this.availabilityCheck.set(availability);
            this.breakdown.set(breakdown);
            this.hours = breakdown.durationUnits ?? this.hours;
          },
          error: err => {
            this.availabilityCheck.set(null);
            this.message.set(extractHttpErrorMessage(err, 'Unable to verify availability for selected hours.'));
            this.isSuccessMessage.set(false);
          }
        });
      return;
    }

    if (!this.startDate || !this.endDate) {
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
    const units = this.isHourly() ? this.hours : this.days;
    return this.breakdown()?.baseRent ?? Math.round((this.item()?.baseRent || 0) * units * 100) / 100;
  }

  get operatorFee(): number {
    const units = this.isHourly() ? this.hours : this.days;
    return this.breakdown()?.operatorFee ?? (this.operator ? Math.round((this.item()?.operatorFee || 0) * units * 100) / 100 : 0);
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

    if (this.isHourly()) {
      if (!this.startDateTime || !this.endDateTime) {
        this.message.set('Start and end date/time are required.');
        this.isSuccessMessage.set(false);
        return;
      }
      const startMs = Date.parse(this.startDateTime);
      const endMs = Date.parse(this.endDateTime);
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
        this.message.set('End date/time must be after the start date/time.');
        this.isSuccessMessage.set(false);
        return;
      }
      if ((endMs - startMs) / 3600000 < 1) {
        this.message.set('Minimum hourly rental duration is 1 hour.');
        this.isSuccessMessage.set(false);
        return;
      }
    } else {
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
    }

    this.message.set('');
    this.isSuccessMessage.set(false);
    this.createdBooking.set(null);
    this.submittingBooking.set(true);

    const payload = this.isHourly()
      ? {
          equipmentId: current.id,
          startDateTime: this.startDateTime,
          endDateTime: this.endDateTime,
          operator: this.operator
        }
      : {
          equipmentId: current.id,
          startDate: this.startDate,
          endDate: this.endDate,
          operator: this.operator
        };

    this.bookingService.createBooking(payload)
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
