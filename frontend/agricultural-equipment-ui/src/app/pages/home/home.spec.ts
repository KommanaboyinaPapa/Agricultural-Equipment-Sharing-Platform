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
});
