import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  beforeEach(()=>{localStorage.clear();TestBed.configureTestingModule({});service=TestBed.inject(AuthService);});

  it('accepts matching mock role credentials',()=>{
    expect(service.login('Farmer','farmer@example.com','password')).toBe(true);
    expect(service.currentUser()?.role).toBe('Farmer');
  });
  it('rejects wrong mock credentials',()=>{
    expect(service.login('Farmer','farmer@example.com','wrong')).toBe(false);
    expect(service.currentUser()).toBeNull();
  });
  it('rejects credentials for mismatched role',()=>{
    expect(service.login('Owner','farmer@example.com','password')).toBe(false);
  });
  it('logout clears mock session',()=>{
    service.login('Admin','admin@example.com','password');
    service.logout();
    expect(service.currentUser()).toBeNull();
  });
  it('registers Farmer/Owner with full name and rejects Admin or duplicate registration',()=>{
    expect(service.register('Admin','newadmin@example.com','secret123','Nope')).toBe(false);
    expect(service.register('Farmer','farmer@example.com','secret123','Dup')).toBe(false);
    expect(service.register('Farmer','asha@example.com','secret123','Asha Deshmukh')).toBe(true);
    expect(service.currentUser()?.name).toBe('Asha Deshmukh');
    expect(service.register('Farmer','asha@example.com','secret123','Asha Again')).toBe(false);
  });
});
