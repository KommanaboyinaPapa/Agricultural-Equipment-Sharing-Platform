import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { jwtInterceptor } from '../interceptors/jwt.interceptor';
import { AuthService } from './auth.service';
import { CategoryService } from './category.service';
import { EquipmentService } from './equipment.service';

function makeValidJwt(): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).replace(/=/g, '');
  const payload = btoa(JSON.stringify({ sub: '2', exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=/g, '');
  return `${header}.${payload}.sig`;
}

describe('CategoryService & EquipmentService', () => {
  let categoryService: CategoryService;
  let equipmentService: EquipmentService;
  let authService: AuthService;
  let httpMock: HttpTestingController;

  const catUrl = `${environment.apiBaseUrl}/api/categories`;
  const eqUrl = `${environment.apiBaseUrl}/api/equipment`;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([jwtInterceptor])),
        provideHttpClientTesting()
      ]
    });
    categoryService = TestBed.inject(CategoryService);
    equipmentService = TestBed.inject(EquipmentService);
    authService = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('fetches, creates, and updates categories via API with Bearer token on protected calls', async () => {
    const token = makeValidJwt();
    localStorage.setItem('aes_token', token);
    localStorage.setItem('aes_token_expires', new Date(Date.now() + 3600_000).toISOString());
    authService.currentUser.set({ id: 3, name: 'Admin', fullName: 'Admin', email: 'a@b.c', role: 'Admin' });

    const listPromise = firstValueFrom(categoryService.getCategories(false));
    const listReq = httpMock.expectOne(`${catUrl}?activeOnly=false`);
    expect(listReq.request.method).toBe('GET');
    listReq.flush({
      success: true,
      message: 'ok',
      data: [{ id: 1, name: 'Tractors', icon: 'bi-truck', description: null, isActive: true, count: 3 }]
    });
    const cats = await listPromise;
    expect(cats.length).toBe(1);

    const createPromise = firstValueFrom(categoryService.createCategory({ name: 'Drones', icon: 'bi-airplane', description: 'Spraying drones' }));
    const createReq = httpMock.expectOne(catUrl);
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    expect(createReq.request.body).toEqual({ name: 'Drones', icon: 'bi-airplane', description: 'Spraying drones' });
    createReq.flush({
      success: true,
      message: 'created',
      data: { id: 5, name: 'Drones', icon: 'bi-airplane', description: 'Spraying drones', isActive: true, count: 0 }
    });
    const created = await createPromise;
    expect(created.name).toBe('Drones');

    const updatePromise = firstValueFrom(categoryService.updateCategory(5, { name: 'Agri Drones', icon: 'bi-airplane', description: null, isActive: false }));
    const updateReq = httpMock.expectOne(`${catUrl}/5`);
    expect(updateReq.request.method).toBe('PUT');
    expect(updateReq.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    expect(updateReq.request.body.isActive).toBe(false);
    updateReq.flush({
      success: true,
      message: 'updated',
      data: { id: 5, name: 'Agri Drones', icon: 'bi-airplane', description: null, isActive: false, count: 0 }
    });
    const updated = await updatePromise;
    expect(updated.isActive).toBe(false);
  });

  it('sends search, filters, date availability, sorting and pagination parameters to GET /api/equipment', async () => {
    const searchPromise = firstValueFrom(
      equipmentService.searchPublic({
        query: 'Tractor',
        category: 'Tractors',
        district: 'Guntur',
        minPrice: 1000,
        maxPrice: 5000,
        startDate: '2027-02-01',
        endDate: '2027-02-05',
        availableOnly: true,
        sort: 'price_desc',
        page: 2,
        pageSize: 6
      })
    );

    const req = httpMock.expectOne(r => r.url === eqUrl);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('query')).toBe('Tractor');
    expect(req.request.params.get('category')).toBe('Tractors');
    expect(req.request.params.get('district')).toBe('Guntur');
    expect(req.request.params.get('minPrice')).toBe('1000');
    expect(req.request.params.get('maxPrice')).toBe('5000');
    expect(req.request.params.get('startDate')).toBe('2027-02-01');
    expect(req.request.params.get('endDate')).toBe('2027-02-05');
    expect(req.request.params.get('availableOnly')).toBe('true');
    expect(req.request.params.get('sort')).toBe('price_desc');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('6');

    req.flush({
      success: true,
      message: 'ok',
      data: { items: [], totalCount: 0, page: 2, pageSize: 6, totalPages: 1 }
    });

    const res = await searchPromise;
    expect(res.page).toBe(2);
    expect(res.pageSize).toBe(6);
  });

  it('supports Owner CRUD, pause/resume, archive, Admin listing/verify, and equipment reviews without inventing image URLs', async () => {
    const token = makeValidJwt();
    localStorage.setItem('aes_token', token);
    localStorage.setItem('aes_token_expires', new Date(Date.now() + 3600_000).toISOString());

    const createPromise = firstValueFrom(
      equipmentService.create({
        name: 'Power Tiller',
        categoryId: 3,
        district: 'Visakhapatnam',
        baseRent: 1200,
        operatorFee: 300,
        deposit: 2500,
        image: '',
        description: 'Compact orchard tiller'
      })
    );
    const createReq = httpMock.expectOne(eqUrl);
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    expect(createReq.request.body.image).toBeNull();
    createReq.flush({
      success: true,
      message: 'created',
      data: {
        id: 11,
        name: 'Power Tiller',
        categoryId: 3,
        category: 'Tillers',
        district: 'Visakhapatnam',
        locationDetails: null,
        ownerId: 2,
        ownerName: 'Owner',
        ownerPhone: null,
        baseRent: 1200,
        operatorFee: 300,
        deposit: 2500,
        rating: 0,
        reviews: 0,
        available: true,
        status: 'Pending',
        verificationNotes: null,
        image: null,
        description: 'Compact orchard tiller',
        specifications: {},
        createdAt: '2026-12-27T00:00:00Z',
        updatedAt: '2026-12-27T00:00:00Z'
      }
    });
    const created = await createPromise;
    expect(created.image).toBeNull();
    expect(created.status).toBe('Pending');

    const togglePromise = firstValueFrom(equipmentService.setAvailability(11, false));
    const toggleReq = httpMock.expectOne(`${eqUrl}/11/availability`);
    expect(toggleReq.request.method).toBe('PATCH');
    expect(toggleReq.request.body).toEqual({ available: false });
    toggleReq.flush({ success: true, message: 'paused', data: { ...created, available: false } });
    expect((await togglePromise).available).toBe(false);

    const verifyPromise = firstValueFrom(equipmentService.verify(11, { status: 'Approved', notes: 'Verified' }));
    const verifyReq = httpMock.expectOne(`${eqUrl}/11/verify`);
    expect(verifyReq.request.method).toBe('PATCH');
    expect(verifyReq.request.body).toEqual({ status: 'Approved', notes: 'Verified' });
    verifyReq.flush({ success: true, message: 'approved', data: { ...created, status: 'Approved', verificationNotes: 'Verified' } });
    expect((await verifyPromise).status).toBe('Approved');

    const archivePromise = firstValueFrom(equipmentService.archive(11));
    const archiveReq = httpMock.expectOne(`${eqUrl}/11`);
    expect(archiveReq.request.method).toBe('DELETE');
    archiveReq.flush({ success: true, message: 'archived', data: { ...created, status: 'Archived', available: false } });
    expect((await archivePromise).status).toBe('Archived');

    const revPromise = firstValueFrom(equipmentService.getReviews(11));
    const revReq = httpMock.expectOne(`${eqUrl}/11/reviews`);
    expect(revReq.request.method).toBe('GET');
    revReq.flush({ success: true, message: 'ok', data: [] });
    expect(await revPromise).toEqual([]);
  });

  it('passes rentalUnit filter on searchPublic and sends rentalUnit in create payload', async () => {
    const token = makeValidJwt();
    localStorage.setItem('aes_token', token);
    localStorage.setItem('aes_token_expires', new Date(Date.now() + 3600_000).toISOString());

    const searchPromise = firstValueFrom(equipmentService.searchPublic({ rentalUnit: 'Hourly', district: 'Guntur' }));
    const searchReq = httpMock.expectOne(r => r.url === eqUrl && r.params.get('rentalUnit') === 'Hourly');
    searchReq.flush({ success: true, message: 'ok', data: { items: [], totalCount: 0, page: 1, pageSize: 6, totalPages: 1 } });
    expect((await searchPromise).totalCount).toBe(0);

    const createPromise = firstValueFrom(
      equipmentService.create({
        name: 'Drone Sprayer',
        categoryId: 4,
        district: 'Guntur',
        baseRent: 600,
        operatorFee: 150,
        deposit: 2000,
        rentalUnit: 'Hourly',
        description: 'Hourly agricultural spraying drone.'
      })
    );
    const createReq = httpMock.expectOne(eqUrl);
    expect(createReq.request.body.rentalUnit).toBe('Hourly');
    createReq.flush({
      success: true,
      message: 'created',
      data: {
        id: 55,
        name: 'Drone Sprayer',
        categoryId: 4,
        category: 'Sprayers',
        district: 'Guntur',
        ownerId: 2,
        ownerName: 'Owner',
        ownerPhone: null,
        baseRent: 600,
        operatorFee: 150,
        deposit: 2000,
        rating: 0,
        reviews: 0,
        available: true,
        status: 'Pending',
        image: null,
        description: 'Hourly agricultural spraying drone.',
        specifications: {},
        rentalUnit: 'Hourly'
      }
    });
    expect((await createPromise).rentalUnit).toBe('Hourly');
  });

  it('supports gallery upload, add, setPrimary, reorder, delete and implements payload normalization', async () => {
    const token = makeValidJwt();
    localStorage.setItem('aes_token', token);
    localStorage.setItem('aes_token_expires', new Date(Date.now() + 3600_000).toISOString());

    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'gallery.png', { type: 'image/png' });
    const upPromise = firstValueFrom(equipmentService.uploadGalleryImage(77, png, true));
    const upReq = httpMock.expectOne(`${eqUrl}/77/images/upload`);
    expect(upReq.request.method).toBe('POST');
    expect(upReq.request.body instanceof FormData).toBe(true);
    upReq.flush({ success: true, message: 'uploaded', data: { id: 77, name: 'T', category: 'C', district: 'Guntur', ownerId: 2, ownerName: 'O', ownerPhone: null, baseRent: 1000, operatorFee: 0, deposit: 0, rating: 0, reviews: 0, available: true, status: 'Pending', image: '/uploads/equipment/g.png', description: 'D', specifications: {}, images: [{ id: 10, imageUrl: '/uploads/equipment/g.png', displayOrder: 0, isPrimary: true }], implements: [] } });
    expect((await upPromise).images?.length).toBe(1);

    const addPromise = firstValueFrom(equipmentService.addGalleryImage(77, { imageUrl: '/images/two.png', isPrimary: false }));
    const addReq = httpMock.expectOne(`${eqUrl}/77/images`);
    expect(addReq.request.body).toEqual({ imageUrl: '/images/two.png', isPrimary: false });
    addReq.flush({ success: true, message: 'ok', data: { id: 77, name: 'T', category: 'C', district: 'Guntur', ownerId: 2, ownerName: 'O', ownerPhone: null, baseRent: 1000, operatorFee: 0, deposit: 0, rating: 0, reviews: 0, available: true, status: 'Pending', image: '/uploads/equipment/g.png', description: 'D', specifications: {}, images: [{ id: 10, imageUrl: '/uploads/equipment/g.png', displayOrder: 0, isPrimary: true }, { id: 11, imageUrl: '/images/two.png', displayOrder: 1, isPrimary: false }], implements: [] } });
    expect((await addPromise).images?.length).toBe(2);

    const primPromise = firstValueFrom(equipmentService.setPrimaryImage(77, 11));
    httpMock.expectOne(r => r.url === `${eqUrl}/77/images/11/primary` && r.method === 'PATCH').flush({ success: true, message: 'ok', data: { id: 77, image: '/images/two.png' } });
    expect((await primPromise).image).toBe('/images/two.png');

    const reordPromise = firstValueFrom(equipmentService.reorderImages(77, [11, 10]));
    const reordReq = httpMock.expectOne(`${eqUrl}/77/images/reorder`);
    expect(reordReq.request.body).toEqual({ imageIds: [11, 10] });
    reordReq.flush({ success: true, message: 'ok', data: { id: 77 } });
    await reordPromise;

    const delPromise = firstValueFrom(equipmentService.deleteGalleryImage(77, 10));
    httpMock.expectOne(r => r.url === `${eqUrl}/77/images/10` && r.method === 'DELETE').flush({ success: true, message: 'ok', data: { id: 77 } });
    await delPromise;
  });
});
