import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { authGuard } from '../guards/auth.guard';
import { roleGuard } from '../guards/role.guard';
import { jwtInterceptor } from '../interceptors/jwt.interceptor';
import { Role } from '../models/platform.models';
import { PASSWORD_POLICY_PATTERN, PHONE_PATTERN } from '../constants/validation';
import { AuthService } from './auth.service';

function createJwtWithExp(expOffsetSeconds: number): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).replace(/=/g, '');
  const exp = Math.floor(Date.now() / 1000) + expOffsetSeconds;
  const payload = btoa(JSON.stringify({ sub: '10', exp })).replace(/=/g, '');
  return `${header}.${payload}.signature`;
}

describe('AuthService, jwtInterceptor, and guards', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;
  let router: Router;
  const baseUrl = `${environment.apiBaseUrl}/api/auth`;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'login', children: [] },
          { path: 'farmer', children: [] },
          { path: 'owner', children: [] }
        ]),
        provideHttpClient(withInterceptors([jwtInterceptor])),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('registers Farmer via POST /api/auth/register and stores JWT and normalized user', async () => {
    const token = createJwtWithExp(3600);
    const registerPromise = firstValueFrom(
      service.register({
        fullName: 'Asha Deshmukh',
        email: 'asha@example.com',
        password: 'Password123',
        role: 'Farmer',
        district: 'Guntur',
        village: 'Pedakakani'
      })
    );

    const req = httpMock.expectOne(`${baseUrl}/register`);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(req.request.body).toEqual({
      fullName: 'Asha Deshmukh',
      email: 'asha@example.com',
      password: 'Password123',
      role: 'Farmer',
      phoneNumber: null,
      district: 'Guntur',
      village: 'Pedakakani'
    });

    req.flush({
      success: true,
      message: 'Registration successful.',
      data: {
        token,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        user: {
          id: 10,
          fullName: 'Asha Deshmukh',
          email: 'asha@example.com',
          role: 'Farmer',
          phoneNumber: null,
          district: 'Guntur',
          village: 'Pedakakani',
          isActive: true,
          createdAt: '2026-12-27T10:00:00Z'
        }
      }
    });

    const user = await registerPromise;
    expect(user.id).toBe(10);
    expect(user.name).toBe('Asha Deshmukh');
    expect(user.fullName).toBe('Asha Deshmukh');
    expect(user.village).toBe('Pedakakani');
    expect(localStorage.getItem('aes_token')).toBe(token);
    expect(service.isLoggedIn()).toBe(true);
    expect(service.hasRole('Farmer')).toBe(true);
  });

  it('blocks Admin self-registration on client without calling backend', async () => {
    await expect(
      firstValueFrom(
        service.register({
          fullName: 'Invalid Admin',
          email: 'bad@example.com',
          password: 'Password123',
          role: 'Admin' as unknown as 'Farmer'
        })
      )
    ).rejects.toThrow(/Farmer or Owner/i);

    httpMock.expectNone(`${baseUrl}/register`);
  });

  it('logs in via POST /api/auth/login and supports getMe, updateProfile, changePassword, and logout', async () => {
    const token = createJwtWithExp(3600);
    const loginPromise = firstValueFrom(
      service.login({
        email: 'owner@example.com',
        password: 'Password123',
        role: 'Owner'
      })
    );

    const loginReq = httpMock.expectOne(`${baseUrl}/login`);
    expect(loginReq.request.method).toBe('POST');
    expect(loginReq.request.headers.has('Authorization')).toBe(false);
    loginReq.flush({
      success: true,
      message: 'Login successful.',
      data: {
        token,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        user: {
          id: 22,
          fullName: 'Vikram Shinde',
          email: 'owner@example.com',
          role: 'Owner',
          phoneNumber: null,
          district: 'Visakhapatnam',
          isActive: true,
          createdAt: '2026-12-27T10:00:00Z'
        }
      }
    });

    await loginPromise;
    expect(service.hasRole('Owner')).toBe(true);

    // GET /api/auth/me attaches Bearer token
    const mePromise = firstValueFrom(service.getMe());
    const meReq = httpMock.expectOne(`${baseUrl}/me`);
    expect(meReq.request.method).toBe('GET');
    expect(meReq.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    meReq.flush({
      success: true,
      message: 'Authenticated user retrieved.',
      data: {
        id: 22,
        fullName: 'Vikram Shinde',
        email: 'owner@example.com',
        role: 'Owner',
        phoneNumber: '+91 9876500000',
        district: 'Visakhapatnam',
        isActive: true,
        createdAt: '2026-12-27T10:00:00Z'
      }
    });
    const me = await mePromise;
    expect(me.phoneNumber).toBe('+91 9876500000');

    // PUT /api/auth/profile updates signal
    const profilePromise = firstValueFrom(
      service.updateProfile({
        fullName: 'Vikram S. Shinde',
        phoneNumber: '+91 9876511111',
        district: 'East Godavari',
        village: 'Rajanagaram'
      })
    );
    const profileReq = httpMock.expectOne(`${baseUrl}/profile`);
    expect(profileReq.request.method).toBe('PUT');
    expect(profileReq.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    expect(profileReq.request.body).toEqual({
      fullName: 'Vikram S. Shinde',
      phoneNumber: '+91 9876511111',
      district: 'East Godavari',
      village: 'Rajanagaram'
    });
    profileReq.flush({
      success: true,
      message: 'Profile updated successfully.',
      data: {
        id: 22,
        fullName: 'Vikram S. Shinde',
        email: 'owner@example.com',
        role: 'Owner',
        phoneNumber: '+91 9876511111',
        district: 'East Godavari',
        village: 'Rajanagaram',
        isActive: true,
        createdAt: '2026-12-27T10:00:00Z'
      }
    });
    const updated = await profilePromise;
    expect(updated.fullName).toBe('Vikram S. Shinde');
    expect(service.currentUser()?.district).toBe('East Godavari');
    expect(service.currentUser()?.village).toBe('Rajanagaram');

    // POST /api/auth/logout sends Bearer token and clears local storage
    const logoutPromise = firstValueFrom(service.logout());
    const logoutReq = httpMock.expectOne(`${baseUrl}/logout`);
    expect(logoutReq.request.method).toBe('POST');
    expect(logoutReq.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    logoutReq.flush({ success: true, message: 'Logged out successfully.' });
    await logoutPromise;

    expect(localStorage.getItem('aes_token')).toBeNull();
    expect(localStorage.getItem('aes_user')).toBeNull();
    expect(service.isLoggedIn()).toBe(false);
  });

  it('clears session when changePassword succeeds because backend invalidates TokenVersion', async () => {
    const token = createJwtWithExp(3600);
    localStorage.setItem('aes_token', token);
    localStorage.setItem('aes_token_expires', new Date(Date.now() + 3600_000).toISOString());
    localStorage.setItem(
      'aes_user',
      JSON.stringify({ id: 5, name: 'Farmer', fullName: 'Farmer', email: 'f@example.com', role: 'Farmer' })
    );
    service.currentUser.set({
      id: 5,
      name: 'Farmer',
      fullName: 'Farmer',
      email: 'f@example.com',
      role: 'Farmer'
    });

    const changePromise = firstValueFrom(
      service.changePassword({
        currentPassword: 'Password123',
        newPassword: 'NewPassword123'
      })
    );

    const req = httpMock.expectOne(`${baseUrl}/password`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    req.flush({
      success: true,
      message: 'Password changed successfully. Please log in again.'
    });

    const msg = await changePromise;
    expect(msg).toContain('Password changed');
    expect(localStorage.getItem('aes_token')).toBeNull();
    expect(service.currentUser()).toBeNull();
  });

  it('rejects expired JWTs and clears stale storage on 401 protected response', async () => {
    const expiredJwt = createJwtWithExp(-60);
    localStorage.setItem('aes_token', expiredJwt);
    localStorage.setItem('aes_token_expires', new Date(Date.now() - 60_000).toISOString());
    localStorage.setItem(
      'aes_user',
      JSON.stringify({ id: 1, name: 'Old', fullName: 'Old', email: 'old@example.com', role: 'Farmer' })
    );

    expect(service.getToken()).toBeNull();
    expect(service.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('aes_user')).toBeNull();

    // Valid token that server rejects with 401 (e.g. revoked TokenVersion)
    const activeToken = createJwtWithExp(3600);
    localStorage.setItem('aes_token', activeToken);
    localStorage.setItem('aes_token_expires', new Date(Date.now() + 3600_000).toISOString());
    localStorage.setItem(
      'aes_user',
      JSON.stringify({ id: 1, name: 'User', fullName: 'User', email: 'u@example.com', role: 'Farmer' })
    );
    service.currentUser.set({
      id: 1,
      name: 'User',
      fullName: 'User',
      email: 'u@example.com',
      role: 'Farmer'
    });

    const navigateSpy = vi.spyOn(router, 'navigate');
    const mePromise = firstValueFrom(service.getMe()).catch(err => err);
    const meReq = httpMock.expectOne(`${baseUrl}/me`);
    meReq.flush(
      { success: false, message: 'Token revoked.', errorCode: 'UNAUTHORIZED' },
      { status: 401, statusText: 'Unauthorized' }
    );
    await mePromise;

    expect(service.currentUser()).toBeNull();
    expect(localStorage.getItem('aes_token')).toBeNull();
    expect(navigateSpy).toHaveBeenCalledWith(['/login'], { queryParams: { reason: 'session-expired' } });
  });

  it('enforces authGuard and roleGuard for Farmer, Owner, and Admin', () => {
    const runAuthGuard = () =>
      TestBed.runInInjectionContext(() => authGuard({} as never, {} as never));
    const runRoleGuard = (role: Role) =>
      TestBed.runInInjectionContext(() => roleGuard(role)({} as never, {} as never));

    // Unauthenticated redirects to /login
    const unauthedResult = runAuthGuard();
    expect(unauthedResult instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(unauthedResult as UrlTree)).toBe('/login');

    // Authenticated Farmer
    const token = createJwtWithExp(3600);
    localStorage.setItem('aes_token', token);
    localStorage.setItem('aes_token_expires', new Date(Date.now() + 3600_000).toISOString());
    service.currentUser.set({
      id: 1,
      name: 'Ravi Kumar',
      fullName: 'Ravi Kumar',
      email: 'farmer@example.com',
      role: 'Farmer'
    });

    expect(runAuthGuard()).toBe(true);
    expect(runRoleGuard('Farmer')).toBe(true);

    const ownerDenied = runRoleGuard('Owner');
    expect(ownerDenied instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(ownerDenied as UrlTree)).toBe('/');

    const adminDenied = runRoleGuard('Admin');
    expect(adminDenied instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(adminDenied as UrlTree)).toBe('/');
  });

  it('initializeSession times out gracefully without hanging or clearing stored token', async () => {
    const token = createJwtWithExp(3600);
    localStorage.setItem('aes_token', token);
    localStorage.setItem('aes_token_expires', new Date(Date.now() + 3600_000).toISOString());
    localStorage.setItem(
      'aes_user',
      JSON.stringify({ id: 5, name: 'Ravi', fullName: 'Ravi', email: 'ravi@example.com', role: 'Farmer' })
    );

    const initPromise = firstValueFrom(service.initializeSession(25));
    const meReq = httpMock.expectOne(`${baseUrl}/me`);
    const result = await initPromise;

    expect(result).toBeNull();
    expect(meReq.cancelled).toBe(true);
    expect(localStorage.getItem('aes_token')).toBe(token);
  });

  it('shared validation patterns reject punctuation-only phones and weak passwords', () => {
    expect(PHONE_PATTERN.test('+91 98480-11223')).toBe(true);
    expect(PHONE_PATTERN.test('(040) 2345678')).toBe(true);
    expect(PHONE_PATTERN.test('-------')).toBe(false);
    expect(PHONE_PATTERN.test('(((())))')).toBe(false);
    expect(PHONE_PATTERN.test('12345678901234567')).toBe(false);
    expect(PHONE_PATTERN.test('abc123')).toBe(false);

    expect(PASSWORD_POLICY_PATTERN.test('StrongPass1')).toBe(true);
    expect(PASSWORD_POLICY_PATTERN.test('Pass@123')).toBe(true);
    expect(PASSWORD_POLICY_PATTERN.test('short1A')).toBe(false);
    expect(PASSWORD_POLICY_PATTERN.test('alllowercase1')).toBe(false);
    expect(PASSWORD_POLICY_PATTERN.test('ALLUPPERCASE1')).toBe(false);
    expect(PASSWORD_POLICY_PATTERN.test('NoDigitsHere')).toBe(false);
  });
});
