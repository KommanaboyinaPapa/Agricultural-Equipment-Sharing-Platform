import {
  applyEquipmentImageFallback,
  resolveCategoryEquipmentPhoto,
  resolveCategoryIconClass,
  resolveEquipmentDisplayImage
} from './media-utils';

describe('media-utils equipment image resolution', () => {
  it('maps every AgriShare category to a dedicated real photograph', () => {
    expect(resolveCategoryEquipmentPhoto('Tractors', 'John Deere 5050D 4WD Tractor')).toBe('/images/photos/tractor-tillage.jpg');
    expect(resolveCategoryEquipmentPhoto('Tractors', 'Mahindra Arjun Novo 605 DI-i')).toBe('/images/photos/tractor-utility.jpg');
    expect(resolveCategoryEquipmentPhoto('Harvesters', 'Kubota DC-68G Combine Harvester')).toBe('/images/photos/combine-harvester.jpg');
    expect(resolveCategoryEquipmentPhoto('Rotavators', 'Shaktiman Regular Plus 7ft Rotavator')).toBe('/images/photos/rotary-tiller.jpg');
    expect(resolveCategoryEquipmentPhoto('Tillers', 'VST Shakti 130DI Power Tiller')).toBe('/images/photos/power-tiller.jpg');
    expect(resolveCategoryEquipmentPhoto('Sprayers', 'Aspee HTP Boom Tractor Sprayer 500L')).toBe('/images/photos/boom-sprayer.jpg');
    expect(resolveCategoryEquipmentPhoto('Sprayers', 'KisanKraft 600L Mist Orchard Sprayer')).toBe('/images/photos/orchard-sprayer.jpg');
    expect(resolveCategoryEquipmentPhoto('Seed Drills', 'Dasmesh 9-Row Zero-Till Seed Drill')).toBe('/images/photos/seed-drill.jpg');
    expect(resolveCategoryEquipmentPhoto('Irrigation Pumps', 'Kirloskar 8HP Diesel Irrigation Pump')).toBe('/images/photos/irrigation-pump.jpg');
    expect(resolveCategoryEquipmentPhoto('Threshers', 'Sonalika Multi-Crop High-Output Thresher')).toBe('/images/photos/thresher.jpg');
  });

  it('upgrades legacy SVG paths cleanly according to category and equipment name', () => {
    expect(resolveEquipmentDisplayImage('/images/tiller.svg', 'Rotavators', 'Fieldking 6ft Rotavator', true)).toBe('/images/photos/rotary-tiller.jpg');
    expect(resolveEquipmentDisplayImage('/images/tiller.svg', 'Tillers', 'VST Shakti 130DI Power Tiller', true)).toBe('/images/photos/power-tiller.jpg');
    expect(resolveEquipmentDisplayImage('/images/sprayer.svg', 'Sprayers', 'KisanKraft 600L Mist Orchard Sprayer', true)).toBe('/images/photos/orchard-sprayer.jpg');
    expect(resolveEquipmentDisplayImage('/images/sprayer.svg', 'Sprayers', 'Aspee HTP Boom Tractor Sprayer 500L', true)).toBe('/images/photos/boom-sprayer.jpg');
    expect(resolveEquipmentDisplayImage('/images/harvester.svg', 'Harvesters', 'Kubota DC-68G Combine Harvester', true)).toBe('/images/photos/combine-harvester.jpg');
    expect(resolveEquipmentDisplayImage('/images/tractor.svg', 'Harvesters', 'Solis 5015 E', true)).toBe('/images/photos/combine-harvester.jpg');
    expect(resolveEquipmentDisplayImage(null, 'Seed Drills', 'Dasmesh 9-Row Zero-Till Seed Drill', true)).toBe('/images/photos/seed-drill.jpg');
    expect(resolveEquipmentDisplayImage(null, 'Threshers', 'Sonalika Multi-Crop High-Output Thresher', true)).toBe('/images/photos/thresher.jpg');
  });

  it('returns distinct Bootstrap icon classes for every category fallback', () => {
    expect(resolveCategoryIconClass('Tractors')).toBe('bi-truck');
    expect(resolveCategoryIconClass('Harvesters')).toBe('bi-grid-3x3');
    expect(resolveCategoryIconClass('Rotavators')).toBe('bi-disc');
    expect(resolveCategoryIconClass('Tillers')).toBe('bi-gear-wide-connected');
    expect(resolveCategoryIconClass('Sprayers')).toBe('bi-moisture');
    expect(resolveCategoryIconClass('Seed Drills')).toBe('bi-ui-checks-grid');
    expect(resolveCategoryIconClass('Irrigation Pumps')).toBe('bi-droplet-fill');
    expect(resolveCategoryIconClass('Threshers')).toBe('bi-cpu');
  });

  it('applies two-stage fallback before triggering exhausted callback', () => {
    const img = document.createElement('img');
    img.setAttribute('src', '/images/missing-file.png');
    let exhausted = false;

    applyEquipmentImageFallback({ target: img } as unknown as Event, 'Seed Drills', 'Dasmesh Drill', () => {
      exhausted = true;
    });
    expect(img.getAttribute('src')).toBe('/images/photos/seed-drill.jpg');
    expect(exhausted).toBe(false);

    applyEquipmentImageFallback({ target: img } as unknown as Event, 'Seed Drills', 'Dasmesh Drill', () => {
      exhausted = true;
    });
    expect(exhausted).toBe(true);
  });
});
