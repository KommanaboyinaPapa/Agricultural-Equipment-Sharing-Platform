import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ANDHRA_PRADESH_DISTRICTS } from '../../constants/districts';
import { environment } from '../../../environments/environment';
import { Catalog } from './catalog';

describe('Catalog component (search, filters, sorting, pagination)', () => {
  let component: Catalog;
  let fixture: ComponentFixture<Catalog>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({
      imports: [Catalog],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();

    fixture = TestBed.createComponent(Catalog);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
  });

  it('fetches paginated equipment, validates price/date filters, and supports sorting/page changes', async () => {
    fixture.detectChanges();

    const catReq = httpMock.expectOne(`${environment.apiBaseUrl}/api/categories?activeOnly=true`);
    catReq.flush({
      success: true,
      message: 'ok',
      data: [{ id: 1, name: 'Tractors', icon: 'bi-truck', description: null, isActive: true, count: 8 }]
    });

    await vi.advanceTimersByTimeAsync(200);
    const initialEqReq = httpMock.expectOne(r => r.url === `${environment.apiBaseUrl}/api/equipment`);
    expect(initialEqReq.request.params.get('page')).toBe('1');
    expect(initialEqReq.request.params.get('sort')).toBe('rating');
    initialEqReq.flush({
      success: true,
      message: 'ok',
      data: {
        items: [
          {
            id: 101,
            name: 'Mahindra 575 DI',
            categoryId: 1,
            category: 'Tractors',
            district: 'Guntur',
            locationDetails: null,
            ownerId: 2,
            ownerName: 'Suresh',
            ownerPhone: null,
            baseRent: 2200,
            operatorFee: 600,
            deposit: 8000,
            rating: 4.8,
            reviews: 4,
            available: true,
            status: 'Approved',
            verificationNotes: null,
            image: null,
            description: 'Tractor',
            specifications: {},
            createdAt: '2026-12-27T00:00:00Z',
            updatedAt: '2026-12-27T00:00:00Z'
          }
        ],
        totalCount: 8,
        page: 1,
        pageSize: 6,
        totalPages: 2
      }
    });

    expect(component.totalCount()).toBe(8);
    expect(component.totalPages()).toBe(2);

    fixture.detectChanges();
    const districtSelect = fixture.nativeElement.querySelector('#catalogDistrict') as HTMLSelectElement;
    const optionValues = Array.from(districtSelect.options).map(o => o.value).filter(Boolean);
    expect(optionValues).toEqual([...ANDHRA_PRADESH_DISTRICTS]);
    expect(optionValues).toContain('Markapuram');
    expect(optionValues).toContain('Polavaram');
    expect(optionValues).not.toContain('Nashik');
    expect(optionValues).not.toContain('Pune');
    expect(optionValues).not.toContain('Nagpur');

    // Invalid partial date filter triggers validation without issuing HTTP call
    component.startDate = '2027-02-01';
    component.endDate = '';
    component.onFilterChange();
    await vi.advanceTimersByTimeAsync(200);
    httpMock.expectNone(r => r.url === `${environment.apiBaseUrl}/api/equipment`);
    expect(component.filterError()).toContain('both start and end dates');

    // Valid district + date range + price filter + sort + page 2 triggers backend search
    component.district = 'Polavaram';
    component.endDate = '2027-02-03';
    component.minPrice = 1000;
    component.maxPrice = 3000;
    component.sort = 'price_desc';
    component.goToPage(2);
    await vi.advanceTimersByTimeAsync(200);

    const page2Req = httpMock.expectOne(r => r.url === `${environment.apiBaseUrl}/api/equipment`);
    expect(page2Req.request.params.get('district')).toBe('Polavaram');
    expect(page2Req.request.params.get('minPrice')).toBe('1000');
    expect(page2Req.request.params.get('maxPrice')).toBe('3000');
    expect(page2Req.request.params.get('startDate')).toBe('2027-02-01');
    expect(page2Req.request.params.get('endDate')).toBe('2027-02-03');
    expect(page2Req.request.params.get('sort')).toBe('price_desc');
    expect(page2Req.request.params.get('page')).toBe('2');
    page2Req.flush({
      success: true,
      message: 'ok',
      data: { items: [], totalCount: 8, page: 2, pageSize: 6, totalPages: 2 }
    });

    expect(component.filterError()).toBe('');
    expect(component.page).toBe(2);

    // Clear filters restores All districts
    component.rentalUnit = 'Hourly';
    component.onFilterChange();
    await vi.advanceTimersByTimeAsync(200);
    const hourlyReq = httpMock.expectOne(r => r.url === `${environment.apiBaseUrl}/api/equipment`);
    expect(hourlyReq.request.params.get('rentalUnit')).toBe('Hourly');
    hourlyReq.flush({ success: true, message: 'ok', data: { items: [], totalCount: 0, page: 1, pageSize: 6, totalPages: 1 } });

    component.clearFilters();
    await vi.advanceTimersByTimeAsync(200);
    const resetReq = httpMock.expectOne(r => r.url === `${environment.apiBaseUrl}/api/equipment`);
    expect(resetReq.request.params.get('district')).toBeNull();
    expect(resetReq.request.params.has('rentalUnit')).toBe(false);
    expect(component.district).toBe('');
    expect(component.rentalUnit).toBe('');
    resetReq.flush({
      success: true,
      message: 'ok',
      data: { items: [], totalCount: 0, page: 1, pageSize: 6, totalPages: 1 }
    });
  });

  it('strips generated numeric/E2E suffixes from visible catalog titles while preserving internal equipment IDs in links', async () => {
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/api/categories?activeOnly=true`).flush({
      success: true,
      message: 'ok',
      data: [{ id: 1, name: 'Tractors', icon: 'bi-truck', description: null, isActive: true, count: 2 }]
    });

    await vi.advanceTimersByTimeAsync(200);
    httpMock.expectOne(r => r.url === `${environment.apiBaseUrl}/api/equipment`).flush({
      success: true,
      message: 'ok',
      data: {
        items: [
          {
            id: 44,
            name: 'Swaraj Phase3 Tractor 1798380273278-3-0-vshnh',
            categoryId: 2,
            category: 'Harvesters',
            district: 'Polavaram',
            ownerId: 2,
            ownerName: 'Owner A',
            baseRent: 2000,
            operatorFee: 400,
            deposit: 5000,
            rating: 0,
            reviews: 0,
            available: true,
            status: 'Approved',
            image: '/images/photos/tractor-utility.jpg',
            rentalUnit: 'Daily',
            description: 'Tractor',
            specifications: {}
          },
          {
            id: 45,
            name: 'Solis 5015 E 1798380273387-2-0-9qyfg',
            categoryId: 2,
            category: 'Harvesters',
            district: 'Markapuram',
            ownerId: 2,
            ownerName: 'Owner B',
            baseRent: 2400,
            operatorFee: 400,
            deposit: 5000,
            rating: 0,
            reviews: 0,
            available: true,
            status: 'Approved',
            image: '/images/photos/tractor-utility.jpg',
            rentalUnit: 'Daily',
            description: 'Tractor',
            specifications: {}
          }
        ],
        totalCount: 2,
        page: 1,
        pageSize: 6,
        totalPages: 1
      }
    });

    fixture.detectChanges();
    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('Swaraj Phase3 Tractor');
    expect(text).toContain('Solis 5015 E');
    expect(text).not.toContain('1798380273278-3-0-vshnh');
    expect(text).not.toContain('1798380273387-2-0-9qyfg');

    const links = Array.from(fixture.nativeElement.querySelectorAll('a[href^="/equipment/"]')) as HTMLAnchorElement[];
    expect(links.map(a => a.getAttribute('href'))).toEqual(['/equipment/44', '/equipment/45']);
  });
});
