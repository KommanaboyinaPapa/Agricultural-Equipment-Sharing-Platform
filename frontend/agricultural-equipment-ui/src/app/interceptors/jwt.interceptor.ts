import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from '../services/auth.service';

export const jwtInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const isApiRequest = req.url.startsWith(environment.apiBaseUrl) || req.url.startsWith('/api');
  const isAnonymousAuthEndpoint = /\/api\/auth\/(login|register)(\?|$)/i.test(req.url);
  const isLogoutEndpoint = /\/api\/auth\/logout(\?|$)/i.test(req.url);

  const token = isApiRequest && !isAnonymousAuthEndpoint ? auth.getToken() : null;
  const authReq = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(authReq).pipe(
    catchError((err: unknown) => {
      if (
        err instanceof HttpErrorResponse &&
        err.status === 401 &&
        isApiRequest &&
        !isAnonymousAuthEndpoint &&
        !isLogoutEndpoint
      ) {
        auth.clearSession();
        if (!router.url.startsWith('/login')) {
          void router.navigate(['/login'], { queryParams: { reason: 'session-expired' } });
        }
      }
      return throwError(() => err);
    })
  );
};
