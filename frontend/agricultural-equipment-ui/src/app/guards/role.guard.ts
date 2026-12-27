import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Role } from '../models/platform.models';
import { AuthService } from '../services/auth.service';

export const roleGuard = (role: Role): CanActivateFn => () =>
  inject(AuthService).hasRole(role) ? true : inject(Router).createUrlTree(['/']);
