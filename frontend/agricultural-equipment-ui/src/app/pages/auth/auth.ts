import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, finalize } from 'rxjs';
import { Role, SelfRegisterRole } from '../../models/platform.models';
import { ANDHRA_PRADESH_DISTRICTS } from '../../constants/districts';
import {
  PASSWORD_POLICY_MESSAGE,
  PASSWORD_POLICY_PATTERN,
  PHONE_PATTERN,
  PHONE_VALIDATION_MESSAGE
} from '../../constants/validation';
import { AuthService } from '../../services/auth.service';

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './auth.html',
  styleUrl: './auth.css'
})
export class Auth implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private subs = new Subscription();

  readonly mode = signal<'login' | 'register'>('login');
  readonly authError = signal('');
  readonly statusMessage = signal('');
  readonly submitting = signal(false);
  readonly districts = ANDHRA_PRADESH_DISTRICTS;

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
    password: ['', [Validators.required, Validators.maxLength(100)]],
    role: ['Farmer' as Role, [Validators.required]],
    phoneNumber: ['', [Validators.maxLength(30)]],
    district: ['', [Validators.maxLength(100)]],
    village: ['', [Validators.maxLength(120)]]
  });

  constructor() {
    this.syncModeFromRoute();
  }

  ngOnInit(): void {
    this.subs.add(
      this.route.url.subscribe(() => this.syncModeFromRoute())
    );
    this.subs.add(
      this.route.queryParamMap.subscribe(params => {
        const reason = params.get('reason');
        if (reason === 'session-expired') {
          this.statusMessage.set('Your session has expired. Please log in again.');
        } else if (reason === 'password-changed') {
          this.statusMessage.set('Password changed successfully. Please log in with your new password.');
        }
      })
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  setMode(next: 'login' | 'register'): void {
    this.mode.set(next);
    this.authError.set('');
    this.statusMessage.set('');
    if (next === 'register' && this.form.controls.role.value === 'Admin') {
      this.form.patchValue({ role: 'Farmer' });
    }
  }

  submit(): void {
    if (this.submitting()) {
      return;
    }

    const currentMode = this.mode();
    const cleanName = this.form.controls.name.value.trim();
    const cleanEmail = this.form.controls.email.value.trim();
    const password = this.form.controls.password.value;
    const role = this.form.controls.role.value;

    this.authError.set('');
    this.statusMessage.set('');

    if (currentMode === 'register' && cleanName.length < 2) {
      this.authError.set('Enter a valid full name (at least 2 characters).');
      return;
    }

    if (this.form.controls.email.invalid || !cleanEmail) {
      this.authError.set('Enter a valid email address.');
      return;
    }

    if (currentMode === 'register') {
      if (!PASSWORD_POLICY_PATTERN.test(password)) {
        this.authError.set(PASSWORD_POLICY_MESSAGE);
        return;
      }
      const cleanPhone = this.form.controls.phoneNumber.value.trim();
      if (cleanPhone && !PHONE_PATTERN.test(cleanPhone)) {
        this.authError.set(PHONE_VALIDATION_MESSAGE);
        return;
      }
      if (role === 'Admin') {
        this.form.patchValue({ role: 'Farmer' });
        this.authError.set('Self-registration is permitted only for Farmer or Owner accounts.');
        return;
      }
    } else if (!password) {
      this.authError.set('Password is required.');
      return;
    }

    this.submitting.set(true);

    const request$ = currentMode === 'register'
      ? this.auth.register({
          fullName: cleanName,
          email: cleanEmail,
          password,
          role: role as SelfRegisterRole,
          phoneNumber: this.form.controls.phoneNumber.value.trim() || null,
          district: this.form.controls.district.value.trim() || null,
          village: this.form.controls.village.value.trim() || null
        })
      : this.auth.login({
          email: cleanEmail,
          password,
          role
        });

    request$
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: user => {
          const target = user.role === 'Owner' ? '/owner' : user.role === 'Admin' ? '/admin' : '/farmer';
          void this.router.navigate([target]);
        },
        error: err => {
          const fallback = currentMode === 'register'
            ? 'Registration failed. Please check your details and try again.'
            : 'Invalid email, password, or selected role.';
          this.authError.set(this.auth.extractErrorMessage(err, fallback));
        }
      });
  }

  private syncModeFromRoute(): void {
    const next = this.route.snapshot.routeConfig?.path === 'register' ? 'register' : 'login';
    if (this.mode() !== next) {
      this.setMode(next);
    }
  }
}
