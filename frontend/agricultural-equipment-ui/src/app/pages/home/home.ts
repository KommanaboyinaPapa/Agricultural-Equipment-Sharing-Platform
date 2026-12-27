import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import { Category, Equipment } from '../../models/platform.models';
import { ANDHRA_PRADESH_DISTRICTS } from '../../constants/districts';
import { extractHttpErrorMessage, resolveAssetUrl } from '../../services/api-utils';
import { CategoryService } from '../../services/category.service';
import { EquipmentService } from '../../services/equipment.service';

@Component({
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  selector: 'app-home',
  templateUrl: './home.html',
  styleUrl: './home.css'
})
export class Home implements OnInit {
  private readonly categoryService = inject(CategoryService);
  private readonly equipmentService = inject(EquipmentService);
  private readonly router = inject(Router);

  readonly categories = signal<Category[]>([]);
  readonly equipment = signal<Equipment[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly resolveImage = resolveAssetUrl;
  readonly failedImages = signal<Set<number>>(new Set());
  readonly districts = ANDHRA_PRADESH_DISTRICTS;

  query = '';
  district = '';

  ngOnInit(): void {
    this.loadData();
  }

  loadData(): void {
    this.loading.set(true);
    this.error.set('');

    forkJoin({
      categories: this.categoryService.getCategories(true),
      featured: this.equipmentService.searchPublic({ sort: 'rating', page: 1, pageSize: 3 })
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ categories, featured }) => {
          this.categories.set(categories);
          this.equipment.set(featured.items);
        },
        error: err => {
          this.error.set(extractHttpErrorMessage(err, 'Unable to load equipment listings right now.'));
        }
      });
  }

  markImageFailed(id: number): void {
    const next = new Set(this.failedImages());
    next.add(id);
    this.failedImages.set(next);
  }

  search(): void {
    const queryParams: Record<string, string> = {};
    if (this.query.trim()) queryParams['q'] = this.query.trim();
    if (this.district.trim()) queryParams['district'] = this.district.trim();
    void this.router.navigate(['/equipment'], { queryParams });
  }
}
