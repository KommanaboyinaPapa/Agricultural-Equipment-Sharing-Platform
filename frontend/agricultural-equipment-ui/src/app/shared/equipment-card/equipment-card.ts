import { CommonModule } from '@angular/common';
import { Component, Input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Equipment } from '../../models/platform.models';
import {
  applyEquipmentImageFallback,
  cleanEquipmentDisplayName,
  resolveCategoryIconClass,
  resolveEquipmentDisplayImage
} from '../media-utils';

@Component({
  standalone: true,
  imports: [CommonModule, RouterLink],
  selector: 'app-equipment-card',
  styleUrl: './equipment-card.css',
  templateUrl: './equipment-card.html'
})
export class EquipmentCard {
  private _item?: Equipment;

  @Input() set item(value: Equipment | undefined) {
    this._item = value;
    this.imageFailed.set(false);
  }
  get item(): Equipment | undefined {
    return this._item;
  }

  @Input() ctaLabel = 'View details';
  @Input() ctaVariant: 'solid' | 'outline' = 'solid';
  @Input() cleanDisplayTitle = false;
  @Input() preferCategoryPhoto = false;

  readonly imageFailed = signal(false);

  get displayName(): string {
    return this.cleanDisplayTitle
      ? cleanEquipmentDisplayName(this._item?.name)
      : (this._item?.name ?? '');
  }

  get fallbackIcon(): string {
    return resolveCategoryIconClass(this._item?.category, this._item?.name);
  }

  get resolvedPhoto(): string | null {
    return resolveEquipmentDisplayImage(
      this._item?.image,
      this._item?.category,
      this._item?.name,
      this.preferCategoryPhoto
    );
  }

  onImageError(event: Event): void {
    applyEquipmentImageFallback(event, this._item?.category, this._item?.name, () => {
      this.imageFailed.set(true);
    });
  }
}
