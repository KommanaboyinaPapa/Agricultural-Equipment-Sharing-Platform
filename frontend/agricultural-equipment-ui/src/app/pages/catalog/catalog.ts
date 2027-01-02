import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Subject, Subscription, catchError, debounceTime, of, switchMap, tap } from 'rxjs';
import { Category, Equipment, EquipmentSearchQueryDto, EquipmentSortOption, RentalUnit } from '../../models/platform.models';
import { ANDHRA_PRADESH_DISTRICTS } from '../../constants/districts';
import { extractHttpErrorMessage, resolveAssetUrl } from '../../services/api-utils';
import { CategoryService } from '../../services/category.service';
import { EquipmentService } from '../../services/equipment.service';
import { EquipmentCard } from '../../shared/equipment-card/equipment-card';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, EquipmentCard],
  selector: 'app-catalog',
  templateUrl: './catalog.html',
  styleUrl: './catalog.css'
})
export class Catalog implements OnInit, OnDestroy {
  private readonly equipmentService = inject(EquipmentService);
  private readonly categoryService = inject(CategoryService);
  private readonly route = inject(ActivatedRoute);

  private readonly subs = new Subscription();
  private readonly searchTrigger$ = new Subject<void>();

  readonly items = signal<Equipment[]>([]);
  readonly categories = signal<Category[]>([]);
  readonly totalCount = signal(0);
  readonly totalPages = signal(1);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly filterError = signal('');
  readonly resolveImage = resolveAssetUrl;
  readonly failedImages = signal<Set<number>>(new Set());
  readonly districts = ANDHRA_PRADESH_DISTRICTS;

  query = '';
  category = '';
  district = '';
  minPrice: number | null = null;
  maxPrice: number | null = null;
  startDate = '';
  endDate = '';
  availability = '';
  operatorFilter: '' | 'true' | 'false' = '';
  rentalUnit: '' | RentalUnit = '';
  sort: EquipmentSortOption = 'rating';
  page = 1;
  readonly pageSize = 6;

  ngOnInit(): void {
    this.subs.add(
      this.categoryService.getCategories(true).subscribe({
        next: list => this.categories.set(list),
        error: () => { /* Category list is optional for displaying catalog results. */ }
      })
    );

    this.subs.add(
      this.searchTrigger$
        .pipe(
          debounceTime(180),
          tap(() => {
            this.error.set('');
          }),
          switchMap(() => {
            const validationError = this.validateFilters();
            if (validationError) {
              this.filterError.set(validationError);
              this.loading.set(false);
              return of(null);
            }

            this.filterError.set('');
            this.loading.set(true);

            return this.equipmentService.searchPublic(this.buildSearchQuery()).pipe(
              catchError(err => {
                this.error.set(extractHttpErrorMessage(err, 'Unable to load equipment catalog.'));
                return of(null);
              })
            );
          })
        )
        .subscribe(result => {
          this.loading.set(false);
          if (result) {
            this.items.set(result.items);
            this.totalCount.set(result.totalCount);
            this.totalPages.set(Math.max(1, result.totalPages));
            this.page = result.page;
          }
        })
    );

    this.subs.add(
      this.route.queryParams.subscribe(params => {
        this.query = params['q'] || '';
        this.district = params['district'] || '';
        this.category = params['category'] || '';
        this.page = 1;
        this.loadCatalog();
      })
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  onFilterChange(): void {
    this.page = 1;
    this.loadCatalog();
  }

  goToPage(nextPage: number): void {
    if (nextPage < 1 || nextPage > this.totalPages() || nextPage === this.page) {
      return;
    }
    this.page = nextPage;
    this.loadCatalog();
  }

  clearFilters(): void {
    this.query = '';
    this.category = '';
    this.district = '';
    this.minPrice = null;
    this.maxPrice = null;
    this.startDate = '';
    this.endDate = '';
    this.availability = '';
    this.operatorFilter = '';
    this.rentalUnit = '';
    this.sort = 'rating';
    this.page = 1;
    this.filterError.set('');
    this.loadCatalog();
  }

  loadCatalog(): void {
    this.searchTrigger$.next();
  }

  markImageFailed(id: number): void {
    const next = new Set(this.failedImages());
    next.add(id);
    this.failedImages.set(next);
  }

  get pageNumbers(): number[] {
    return Array.from({ length: this.totalPages() }, (_, idx) => idx + 1);
  }

  private validateFilters(): string | null {
    if (this.minPrice !== null && this.minPrice < 0) {
      return 'Minimum price cannot be negative.';
    }
    if (this.maxPrice !== null && this.maxPrice < 0) {
      return 'Maximum price cannot be negative.';
    }
    if (this.minPrice !== null && this.maxPrice !== null && Number(this.maxPrice) < Number(this.minPrice)) {
      return 'Max price must be greater than or equal to min price.';
    }

    const hasStart = Boolean(this.startDate);
    const hasEnd = Boolean(this.endDate);
    if (hasStart !== hasEnd) {
      return 'Select both start and end dates to filter by availability dates.';
    }
    if (hasStart && hasEnd && this.endDate < this.startDate) {
      return 'End date must be on or after start date.';
    }

    return null;
  }

  private buildSearchQuery(): EquipmentSearchQueryDto {
    let availableOnly: boolean | null = null;
    if (this.availability === 'Available') availableOnly = true;
    else if (this.availability === 'Unavailable') availableOnly = false;

    return {
      query: this.query.trim() || undefined,
      category: this.category.trim() || undefined,
      district: this.district.trim() || undefined,
      minPrice: this.minPrice !== null && String(this.minPrice) !== '' ? Number(this.minPrice) : null,
      maxPrice: this.maxPrice !== null && String(this.maxPrice) !== '' ? Number(this.maxPrice) : null,
      startDate: this.startDate || undefined,
      endDate: this.endDate || undefined,
      availableOnly,
      hasOperator: this.operatorFilter === 'true' ? true : this.operatorFilter === 'false' ? false : undefined,
      rentalUnit: this.rentalUnit || undefined,
      sort: this.sort,
      page: this.page,
      pageSize: this.pageSize
    };
  }
}
