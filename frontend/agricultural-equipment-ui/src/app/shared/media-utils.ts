import { resolveAssetUrl } from '../services/api-utils';

const LEGACY_DEMO_PHOTO_MAP: Record<string, string> = {
  '/images/tractor.svg': '/images/photos/tractor-tillage.jpg',
  '/images/harvester.svg': '/images/photos/combine-harvester.jpg',
  '/images/tiller.svg': '/images/photos/rotary-tiller.jpg',
  '/images/sprayer.svg': '/images/photos/boom-sprayer.jpg'
};

/** Resolve an appropriate category photo when an item lacks one or uses a legacy SVG illustration. */
export function resolveCategoryEquipmentPhoto(category?: string | null, name?: string | null): string {
  const cat = (category ?? '').toLowerCase();
  const title = (name ?? '').toLowerCase();
  const hint = `${cat} ${title}`;

  if (/(irrigation|pump)/.test(hint)) {
    return '/images/photos/irrigation-pump.jpg';
  }
  if (/(mist|orchard)\s*.*sprayer|sprayer.*(mist|orchard)/.test(hint)) {
    return '/images/photos/orchard-sprayer.jpg';
  }
  if (/(sprayer|boom)/.test(hint)) {
    return '/images/photos/boom-sprayer.jpg';
  }
  if (/(thresher)/.test(hint)) {
    return '/images/photos/thresher.jpg';
  }
  if (/(seed\s*drill|zero-till.*drill|drill)/.test(hint)) {
    return '/images/photos/seed-drill.jpg';
  }
  if (/(harvester|harvest|combine)/.test(hint)) {
    return '/images/photos/combine-harvester.jpg';
  }
  if (/(rotavator)/.test(hint)) {
    return '/images/photos/rotary-tiller.jpg';
  }
  if (/(power\s*tiller|tiller|cultivator|plough)/.test(hint)) {
    return '/images/photos/power-tiller.jpg';
  }
  if (/(swaraj|solis|mahindra\s+arjun)/.test(title)) {
    return '/images/photos/tractor-utility.jpg';
  }
  return '/images/photos/tractor-tillage.jpg';
}

/** Return a category-specific Bootstrap Icon class for image-error fallback panels. */
export function resolveCategoryIconClass(category?: string | null, name?: string | null): string {
  const hint = `${category ?? ''} ${name ?? ''}`.toLowerCase();
  if (/(irrigation|pump)/.test(hint)) {
    return 'bi-droplet-fill';
  }
  if (/(sprayer|mist|boom)/.test(hint)) {
    return 'bi-moisture';
  }
  if (/(harvester|harvest|combine)/.test(hint)) {
    return 'bi-grid-3x3';
  }
  if (/(thresher)/.test(hint)) {
    return 'bi-cpu';
  }
  if (/(rotavator)/.test(hint)) {
    return 'bi-disc';
  }
  if (/(seed\s*drill|drill)/.test(hint)) {
    return 'bi-ui-checks-grid';
  }
  if (/(tiller|cultivator|plough)/.test(hint)) {
    return 'bi-gear-wide-connected';
  }
  return 'bi-truck';
}

/**
 * Strip unwanted numeric timestamps or E2E/batch ID suffixes from visible card titles
 * while keeping genuine agricultural machinery model codes (e.g. 575 DI, 5050D, 8HP, 600L).
 */
export function cleanEquipmentDisplayName(rawName?: string | null): string {
  const original = (rawName ?? '').trim();
  if (!original) {
    return '';
  }

  let cleaned = original
    .replace(/\s+(?:[-–—#]\s*)?\d{6,}(?:-[a-z0-9]+)*$/i, '')
    .replace(/\s+(?:[-–—]\s*)?(?:#\d+|(?:ID|Ref|Code)\s*[:#-]?\s*[A-Za-z0-9-]+|\(\d{2,}\))$/i, '')
    .replace(/\s+-\s*\d{3,}$/, '')
    .trim();

  return cleaned || original;
}

/** Resolve API/static image URLs and upgrade built-in legacy SVG demo illustrations to real photography. */
export function resolveEquipmentDisplayImage(
  rawImage?: string | null,
  category?: string | null,
  name?: string | null,
  preferCategoryPhoto = false
): string | null {
  const resolved = resolveAssetUrl(rawImage);
  if (!resolved) {
    return preferCategoryPhoto ? resolveCategoryEquipmentPhoto(category, name) : null;
  }

  const mappedLegacy = LEGACY_DEMO_PHOTO_MAP[resolved];
  if (mappedLegacy) {
    if (preferCategoryPhoto) {
      if (resolved === '/images/tractor.svg' && category && !/tractor/i.test(category)) {
        return resolveCategoryEquipmentPhoto(category, category);
      }
      if (resolved === '/images/tiller.svg' || resolved === '/images/sprayer.svg') {
        return resolveCategoryEquipmentPhoto(category, name);
      }
    }
    return mappedLegacy;
  }

  return resolved;
}

/**
 * Two-stage image error fallback:
 * 1) Replace a broken image URL with the best category-specific photo once.
 * 2) Invoke onExhausted (to switch to a category icon panel) if the category photo also fails.
 */
export function applyEquipmentImageFallback(
  event: Event,
  category?: string | null,
  name?: string | null,
  onExhausted?: () => void
): void {
  const img = event.target as HTMLImageElement | null;
  if (!img) {
    onExhausted?.();
    return;
  }

  const fallbackUrl = resolveCategoryEquipmentPhoto(category, name);
  const currentSrc = img.getAttribute('src') ?? '';
  if (img.dataset['agriFallbackApplied'] === '1' || currentSrc === fallbackUrl) {
    onExhausted?.();
    return;
  }

  img.dataset['agriFallbackApplied'] = '1';
  img.src = fallbackUrl;
}

/** Semantic pill CSS classes aligned to the AgriShare Forest/Gold palette. */
export function statusPillClass(status?: string | null): string {
  switch ((status ?? '').trim().toLowerCase()) {
    case 'approved':
    case 'completed':
    case 'paid':
    case 'resolved':
    case 'available':
      return 'agri-status-pill agri-chip-sage';
    case 'pending':
    case 'underreview':
      return 'agri-status-pill agri-chip-gold';
    case 'inuse':
      return 'agri-status-pill bg-primary-subtle text-primary border border-primary-subtle';
    case 'returned':
    case 'depositsettled':
    case 'refunded':
      return 'agri-status-pill bg-info-subtle text-info-emphasis border border-info-subtle';
    case 'rejected':
    case 'failed':
    case 'damaged':
    case 'open':
      return 'agri-status-pill bg-danger-subtle text-danger border border-danger-subtle';
    default:
      return 'agri-status-pill bg-secondary-subtle text-secondary border border-secondary-subtle';
  }
}
