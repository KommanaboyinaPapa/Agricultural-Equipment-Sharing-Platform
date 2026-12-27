import { HttpErrorResponse } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { ApiResponse } from '../models/platform.models';

export function resolveAssetUrl(url: string | null | undefined): string | null {
  const clean = url?.trim();
  if (!clean) {
    return null;
  }
  if (/^https?:\/\//i.test(clean) || clean.startsWith('data:')) {
    return clean;
  }
  if (clean.startsWith('/uploads/')) {
    return `${environment.apiBaseUrl}${clean}`;
  }
  return clean;
}

export function unwrapApiResponse<T>(res: ApiResponse<T>, fallbackMessage: string): T {
  if (!res.success || res.data === null || res.data === undefined) {
    throw new Error(res.message || fallbackMessage);
  }
  return res.data;
}

export function extractHttpErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) {
      return 'Unable to reach the server. Please verify the API is running.';
    }

    const body = err.error;
    if (body && typeof body === 'object') {
      const apiBody = body as {
        message?: unknown;
        errors?: unknown;
        title?: unknown;
      };

      if (Array.isArray(apiBody.errors) && apiBody.errors.length > 0) {
        return apiBody.errors.map(String).join(' ');
      }

      if (apiBody.errors && typeof apiBody.errors === 'object' && !Array.isArray(apiBody.errors)) {
        const collected = Object.values(apiBody.errors as Record<string, unknown>)
          .flatMap(v => (Array.isArray(v) ? v : [v]))
          .map(String);
        if (collected.length > 0) {
          return collected.join(' ');
        }
      }

      if (typeof apiBody.message === 'string' && apiBody.message.trim()) {
        return apiBody.message;
      }

      if (typeof apiBody.title === 'string' && apiBody.title.trim()) {
        return apiBody.title;
      }
    }

    if (typeof body === 'string' && body.trim()) {
      return body;
    }
  }

  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }

  return fallback;
}
