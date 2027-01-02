import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EquipmentCard } from './equipment-card';

describe('EquipmentCard', () => {
  let component: EquipmentCard;
  let fixture: ComponentFixture<EquipmentCard>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EquipmentCard],
      providers: [provideRouter([])]
    }).compileComponents();

    fixture = TestBed.createComponent(EquipmentCard);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create and render equipment details cleanly', async () => {
    expect(component).toBeTruthy();

    fixture.componentRef.setInput('item', {
      id: 10,
      name: 'Mahindra 575 DI Tractor',
      categoryId: 1,
      category: 'Tractors',
      district: 'Guntur',
      locationDetails: null,
      ownerId: 2,
      ownerName: 'Ramesh Naidu',
      ownerPhone: null,
      baseRent: 2200,
      operatorFee: 500,
      deposit: 6000,
      rating: 4.8,
      reviews: 4,
      available: true,
      status: 'Approved',
      image: '/images/tractor.svg',
      rentalUnit: 'Daily',
      description: 'Reliable tractor',
      specifications: {}
    });
    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Mahindra 575 DI Tractor');
    expect(text).toContain('Guntur');
    expect(component.resolvedPhoto).toBe('/images/photos/tractor-tillage.jpg');
  });

  it('uses category fallback image, category icon, and title cleanup when homepage options are enabled', async () => {
    fixture.componentRef.setInput('cleanDisplayTitle', true);
    fixture.componentRef.setInput('preferCategoryPhoto', true);
    fixture.componentRef.setInput('item', {
      id: 64,
      name: 'Kirloskar 8HP Diesel Irrigation Pump 1798380273387-2-0-abc',
      categoryId: 7,
      category: 'Irrigation Pumps',
      district: 'YSR Kadapa',
      ownerId: 2,
      ownerName: 'Ramesh',
      ownerPhone: null,
      baseRent: 900,
      operatorFee: 100,
      deposit: 1500,
      rating: 0,
      reviews: 0,
      available: true,
      status: 'Approved',
      image: null,
      rentalUnit: 'Daily',
      description: 'Diesel pump',
      specifications: {}
    });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.displayName).toBe('Kirloskar 8HP Diesel Irrigation Pump');
    expect(component.resolvedPhoto).toBe('/images/photos/irrigation-pump.jpg');
    expect(component.fallbackIcon).toBe('bi-droplet-fill');
  });
});
