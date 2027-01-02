import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Auth } from './auth';

describe('Auth component accessibility and validation', () => {
  let component: Auth;
  let fixture: ComponentFixture<Auth>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Auth],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();

    fixture = TestBed.createComponent(Auth);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders semantic h1 heading in both login and register modes', () => {
    const loginH1 = fixture.nativeElement.querySelector('h1') as HTMLHeadingElement | null;
    expect(loginH1).not.toBeNull();
    expect(loginH1?.textContent?.trim()).toBe('Welcome back');

    component.setMode('register');
    fixture.detectChanges();

    const registerH1 = fixture.nativeElement.querySelector('h1') as HTMLHeadingElement | null;
    expect(registerH1).not.toBeNull();
    expect(registerH1?.textContent?.trim()).toBe('Create your account');
  });

  it('rejects weak passwords and punctuation-only phone numbers during registration only', () => {
    component.setMode('register');
    component.form.patchValue({
      name: 'Kiran Kumar',
      email: 'kiran@example.com',
      password: 'weak',
      role: 'Farmer',
      phoneNumber: ''
    });
    component.submit();
    expect(component.authError()).toContain('8-100 characters');

    component.form.patchValue({
      password: 'StrongPass1',
      phoneNumber: '-------'
    });
    component.submit();
    expect(component.authError()).toContain('7-15 digits');
  });
});
