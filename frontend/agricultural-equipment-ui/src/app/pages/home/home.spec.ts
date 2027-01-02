import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ANDHRA_PRADESH_DISTRICTS } from '../../constants/districts';
import { environment } from '../../../environments/environment';
import { Home } from './home';

describe('Home', () => {
  let component: Home;
  let fixture: ComponentFixture<Home>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(Home);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('loads categories and featured equipment from the API', async () => {
    fixture.detectChanges();

    const catReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/categories?activeOnly=true`);
    expect(catReq.request.method).toBe('GET');
    catReq.flush({
      success: true,
      message: 'Categories retrieved.',
      data: [{ id: 1, name: 'Tractors', icon: 'bi-truck', description: null, isActive: true, count: 2 }]
    });

    const eqReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment?sort=rating&page=1&pageSize=3`);
    expect(eqReq.request.method).toBe('GET');
    eqReq.flush({
      success: true,
      message: 'Equipment listings retrieved.',
      data: {
        items: [
          {
            id: 10,
            name: 'Mahindra 575 DI Tractor',
            categoryId: 1,
            category: 'Tractors',
            district: 'Guntur',
            locationDetails: null,
            ownerId: 2,
            ownerName: 'Suresh Patil',
            ownerPhone: '+91 9876543210',
            baseRent: 2200,
            operatorFee: 600,
            deposit: 8000,
            rating: 4.8,
            reviews: 5,
            available: true,
            status: 'Approved',
            verificationNotes: null,
            image: '/images/tractor.svg',
            description: 'Reliable tractor',
            specifications: {},
            createdAt: '2026-12-27T00:00:00Z',
            updatedAt: '2026-12-27T00:00:00Z'
          }
        ],
        totalCount: 1,
        page: 1,
        pageSize: 3,
        totalPages: 1
      }
    });

    await fixture.whenStable();
    fixture.detectChanges();
    expect(component).toBeTruthy();
    expect(component.categories().length).toBe(1);
    expect(component.equipment().length).toBe(1);

    const el = fixture.nativeElement as HTMLElement;
    const districtOptions = Array.from(el.querySelectorAll('select[name="district"] option')).map(o => o.textContent?.trim());
    expect(districtOptions.length).toBe(29);
    expect(districtOptions).toContain('Markapuram');
    expect(districtOptions).toContain('Polavaram');
    expect(districtOptions).not.toContain('Nashik');
    expect(districtOptions).not.toContain('Pune');
    expect(districtOptions).not.toContain('Nagpur');
    expect(districtOptions.slice(1)).toEqual([...ANDHRA_PRADESH_DISTRICTS]);

    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    component.district = 'Markapuram';
    component.search();
    expect(navSpy).toHaveBeenCalledWith(['/equipment'], { queryParams: { district: 'Markapuram' } });
  });

  it('formats category count grammar, fixes missing/mismatched card images, and cleans unwanted suffixes on homepage cards', async () => {
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/api/categories?activeOnly=true`).flush({
      success: true,
      message: 'ok',
      data: [
        { id: 1, name: 'Irrigation Pumps', icon: 'bi-droplet', description: null, isActive: true, count: 1 },
        { id: 2, name: 'Rotavators', icon: 'bi-disc', description: null, isActive: true, count: 0 },
        { id: 3, name: 'Harvesters', icon: 'bi-grid-3x3', description: null, isActive: true, count: 2 }
      ]
    });

    httpMock.expectOne(`${environment.apiBaseUrl}/api/equipment?sort=rating&page=1&pageSize=3`).flush({
      success: true,
      message: 'ok',
      data: {
        items: [
          {
            id: 64,
            name: 'Kirloskar 8HP Diesel Irrigation Pump',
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
            description: 'Diesel water pump',
            specifications: {}
          },
          {
            id: 45,
            name: 'Solis 5015 E 1798380273387-2-0-9qyfg',
            categoryId: 2,
            category: 'Harvesters',
            district: 'Markapuram',
            ownerId: 3,
            ownerName: 'Suresh',
            ownerPhone: null,
            baseRent: 2400,
            operatorFee: 500,
            deposit: 7500,
            rating: 0,
            reviews: 0,
            available: true,
            status: 'Approved',
            image: '/images/tractor.svg',
            rentalUnit: 'Daily',
            description: 'Reliable machine',
            specifications: {}
          },
          {
            id: 54,
            name: 'John Deere 5050D 4WD Tractor #54',
            categoryId: 1,
            category: 'Tractors',
            district: 'Guntur',
            ownerId: 4,
            ownerName: 'Vikram',
            ownerPhone: null,
            baseRent: 2200,
            operatorFee: 500,
            deposit: 6000,
            rating: 4.9,
            reviews: 3,
            available: true,
            status: 'Approved',
            image: '/images/tractor.svg',
            rentalUnit: 'Daily',
            description: '50 HP 4WD',
            specifications: {}
          }
        ],
        totalCount: 3,
        page: 1,
        pageSize: 3,
        totalPages: 1
      }
    });

    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const text = el.textContent ?? '';
    expect(text).toContain('1 listing');
    expect(text).not.toContain('1 listings');
    expect(text).toContain('0 listings');
    expect(text).toContain('2 listings');

    expect(text).toContain('Kirloskar 8HP Diesel Irrigation Pump');
    expect(text).toContain('Solis 5015 E');
    expect(text).not.toContain('1798380273387-2-0-9qyfg');
    expect(text).toContain('John Deere 5050D 4WD Tractor');
    expect(text).not.toContain('#54');

    const cardImgs = Array.from(el.querySelectorAll('.equipment-card img.eq-card-img')) as HTMLImageElement[];
    expect(cardImgs.length).toBe(3);
    expect(cardImgs[0].getAttribute('src')).toBe('/images/photos/irrigation-pump.jpg');
    expect(cardImgs[1].getAttribute('src')).toBe('/images/photos/combine-harvester.jpg');
    expect(cardImgs[2].getAttribute('src')).toBe('/images/photos/tractor-tillage.jpg');
  });
});
