import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, map, of, tap, throwError, timeout } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  ApiResponse,
  AuthResponseDto,
  ChangePasswordRequestDto,
  LoginRequestDto,
  RegisterRequestDto,
  Role,
  UpdateProfileRequestDto,
  User,
  UserProfileDto
} from '../models/platform.models';
import { extractHttpErrorMessage, unwrapApiResponse } from './api-utils';
import {
  TOKEN_EXPIRES_STORAGE_KEY,
  TOKEN_STORAGE_KEY,
  USER_STORAGE_KEY,
  clearAuthStorage,
  isStoredTokenExpired,
  mapUserProfile,
  normalizeStoredUser
} from './token-storage';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly authUrl = `${environment.apiBaseUrl}/api/auth`;

  readonly currentUser = signal<User | null>(this.restoreSession());

  initializeSession(timeoutMs = 8000): Observable<User | null> {
    if (!this.getToken()) {
      return of(null);
    }

    return this.getMe().pipe(
      timeout(timeoutMs),
      catchError((err: unknown) => {
        if (err instanceof HttpErrorResponse && (err.status === 401 || err.status === 403)) {
          this.clearSession();
        }
        return of(null);
      })
    );
  }

  register(payload: RegisterRequestDto): Observable<User> {
    if ((payload.role as string) === 'Admin') {
      return throwError(() => new Error('Self-registration is permitted only for Farmer or Owner accounts.'));
    }

    const requestBody: RegisterRequestDto = {
      fullName: payload.fullName.trim(),
      email: payload.email.trim(),
      password: payload.password,
      role: payload.role,
      phoneNumber: payload.phoneNumber?.trim() || null,
      district: payload.district?.trim() || null,
      village: payload.village?.trim() || null
    };

    return this.http.post<ApiResponse<AuthResponseDto>>(`${this.authUrl}/register`, requestBody).pipe(
      map(res => this.extractData(res, 'Registration failed.')),
      map(auth => this.persistSession(auth))
    );
  }

  login(payload: LoginRequestDto): Observable<User> {
    const requestBody: LoginRequestDto = {
      email: payload.email.trim(),
      password: payload.password,
      role: payload.role ?? null
    };

    return this.http.post<ApiResponse<AuthResponseDto>>(`${this.authUrl}/login`, requestBody).pipe(
      map(res => this.extractData(res, 'Login failed.')),
      map(auth => this.persistSession(auth))
    );
  }

  logout(): Observable<void> {
    const token = this.getToken();
    if (!token) {
      this.clearSession();
      return of(void 0);
    }

    return this.http.post<ApiResponse<unknown>>(`${this.authUrl}/logout`, {}).pipe(
      catchError(() => of(null)),
      finalize(() => this.clearSession()),
      map(() => void 0)
    );
  }

  getMe(): Observable<User> {
    return this.http.get<ApiResponse<UserProfileDto>>(`${this.authUrl}/me`).pipe(
      map(res => this.extractData(res, 'Unable to load profile.')),
      map(profile => this.persistUser(mapUserProfile(profile)))
    );
  }

  updateProfile(payload: UpdateProfileRequestDto): Observable<User> {
    const requestBody: UpdateProfileRequestDto = {
      fullName: payload.fullName.trim(),
      phoneNumber: payload.phoneNumber?.trim() || null,
      district: payload.district?.trim() || null,
      village: payload.village?.trim() || null
    };

    return this.http.put<ApiResponse<UserProfileDto>>(`${this.authUrl}/profile`, requestBody).pipe(
      map(res => this.extractData(res, 'Unable to update profile.')),
      map(profile => this.persistUser(mapUserProfile(profile)))
    );
  }

  changePassword(payload: ChangePasswordRequestDto): Observable<string> {
    return this.http.put<ApiResponse<unknown>>(`${this.authUrl}/password`, payload).pipe(
      tap(res => {
        if (res.success) {
          this.clearSession();
        }
      }),
      map(res => {
        if (!res.success) {
          throw new Error(res.message || 'Unable to change password.');
        }
        return res.message || 'Password changed successfully. Please log in again.';
      })
    );
  }

  getToken(): string | null {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    const expiresAt = localStorage.getItem(TOKEN_EXPIRES_STORAGE_KEY);
    if (!token || isStoredTokenExpired(token, expiresAt)) {
      if (token || expiresAt || localStorage.getItem(USER_STORAGE_KEY)) {
        this.clearSession();
      }
      return null;
    }
    return token;
  }

  isLoggedIn(): boolean {
    return !!this.getToken() && !!this.currentUser();
  }

  hasRole(role: Role): boolean {
    return this.isLoggedIn() && this.currentUser()?.role === role;
  }

  clearSession(): void {
    clearAuthStorage();
    this.currentUser.set(null);
  }

  extractErrorMessage(err: unknown, fallback: string): string {
    return extractHttpErrorMessage(err, fallback);
  }

  private extractData<T>(res: ApiResponse<T>, fallbackMessage: string): T {
    return unwrapApiResponse(res, fallbackMessage);
  }

  private persistSession(auth: AuthResponseDto): User {
    localStorage.setItem(TOKEN_STORAGE_KEY, auth.token);
    localStorage.setItem(TOKEN_EXPIRES_STORAGE_KEY, auth.expiresAt);
    return this.persistUser(mapUserProfile(auth.user));
  }

  private persistUser(user: User): User {
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    this.currentUser.set(user);
    return user;
  }

  private restoreSession(): User | null {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    const expiresAt = localStorage.getItem(TOKEN_EXPIRES_STORAGE_KEY);
    if (!token || isStoredTokenExpired(token, expiresAt)) {
      clearAuthStorage();
      return null;
    }

    try {
      const parsed = JSON.parse(localStorage.getItem(USER_STORAGE_KEY) || 'null') as Partial<User> | null;
      const user = normalizeStoredUser(parsed);
      if (!user) {
        clearAuthStorage();
        return null;
      }
      return user;
    } catch {
      clearAuthStorage();
      return null;
    }
  }
}
