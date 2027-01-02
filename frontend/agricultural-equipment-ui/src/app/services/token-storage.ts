import { User, UserProfileDto } from '../models/platform.models';

export const TOKEN_STORAGE_KEY = 'aes_token';
export const TOKEN_EXPIRES_STORAGE_KEY = 'aes_token_expires';
export const USER_STORAGE_KEY = 'aes_user';
const LEGACY_MOCK_KEYS = [
  'aes_mock_accounts',
  'aes_equipment',
  'aes_bookings',
  'aes_payments',
  'aes_reviews',
  'aes_disputes',
  'aes_blackouts',
  'aes_categories'
];

export function mapUserProfile(dto: UserProfileDto): User {
  return {
    id: dto.id,
    name: dto.fullName,
    fullName: dto.fullName,
    email: dto.email,
    role: dto.role,
    phoneNumber: dto.phoneNumber ?? null,
    district: dto.district ?? null,
    village: dto.village ?? null,
    isActive: dto.isActive,
    createdAt: dto.createdAt
  };
}

export function normalizeStoredUser(raw: Partial<User> | null | undefined): User | null {
  if (!raw || typeof raw.id !== 'number' || !raw.email || !raw.role) {
    return null;
  }

  const displayName = (raw.fullName || raw.name || '').trim();
  if (!displayName) {
    return null;
  }

  return {
    id: raw.id,
    name: displayName,
    fullName: displayName,
    email: raw.email,
    role: raw.role,
    phoneNumber: raw.phoneNumber ?? null,
    district: raw.district ?? null,
    village: raw.village ?? null,
    isActive: raw.isActive,
    createdAt: raw.createdAt
  };
}

export function parseJwtExpiryMs(token: string): number | null {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }

  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded)) as { exp?: unknown };
    return typeof payload.exp === 'number' && Number.isFinite(payload.exp) ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function isStoredTokenExpired(token: string | null, expiresAtIso: string | null): boolean {
  if (!token || !token.trim()) {
    return true;
  }

  const now = Date.now();
  const parts = token.split('.');
  if (parts.length === 3) {
    const jwtExpMs = parseJwtExpiryMs(token);
    if (jwtExpMs === null) {
      return true;
    }
    return now >= jwtExpMs;
  }

  if (expiresAtIso) {
    const parsedExpMs = Date.parse(expiresAtIso);
    if (Number.isFinite(parsedExpMs)) {
      return now >= parsedExpMs;
    }
  }

  return false;
}

export function clearAuthStorage(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(TOKEN_EXPIRES_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
  for (const key of LEGACY_MOCK_KEYS) {
    localStorage.removeItem(key);
  }
}
