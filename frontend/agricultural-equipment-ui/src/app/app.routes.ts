import { Routes } from '@angular/router';
import { authGuard } from './guards/auth.guard';
import { roleGuard } from './guards/role.guard';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/home/home').then(m => m.Home) },
  { path: 'equipment', loadComponent: () => import('./pages/catalog/catalog').then(m => m.Catalog) },
  { path: 'equipment/:id', loadComponent: () => import('./pages/equipment-detail/equipment-detail').then(m => m.EquipmentDetail) },
  { path: 'login', loadComponent: () => import('./pages/auth/auth').then(m => m.Auth) },
  { path: 'register', loadComponent: () => import('./pages/auth/auth').then(m => m.Auth) },
  { path: 'profile', loadComponent: () => import('./pages/profile/profile').then(m => m.Profile), canActivate: [authGuard] },
  { path: 'farmer', loadComponent: () => import('./pages/farmer/farmer').then(m => m.Farmer), canActivate: [authGuard, roleGuard('Farmer')] },
  { path: 'owner', loadComponent: () => import('./pages/owner/owner').then(m => m.Owner), canActivate: [authGuard, roleGuard('Owner')] },
  { path: 'admin', loadComponent: () => import('./pages/admin/admin').then(m => m.Admin), canActivate: [authGuard, roleGuard('Admin')] },
  { path: '**', redirectTo: '' }
];
