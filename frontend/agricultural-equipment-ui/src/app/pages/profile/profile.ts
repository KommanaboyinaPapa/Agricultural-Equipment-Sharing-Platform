import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { User } from '../../models/platform.models';
import { ANDHRA_PRADESH_DISTRICTS, isAndhraPradeshDistrict } from '../../constants/districts';
import {
  PASSWORD_POLICY_MESSAGE,
  PASSWORD_POLICY_PATTERN,
  PHONE_PATTERN,
  PHONE_VALIDATION_MESSAGE
} from '../../constants/validation';
import { AuthService } from '../../services/auth.service';
import { statusPillClass } from '../../shared/media-utils';

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './profile.html',
  styleUrl: './profile.css'
})
export class Profile implements OnInit {
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly profile = signal<User | null>(this.auth.currentUser());

  readonly savingProfile = signal(false);
  readonly profileSuccess = signal('');
  readonly profileError = signal('');

  readonly changingPassword = signal(false);
  readonly passwordSuccess = signal('');
  readonly passwordError = signal('');
  readonly districts = ANDHRA_PRADESH_DISTRICTS;
  readonly isApDistrict = isAndhraPradeshDistrict;
  readonly statusClass = statusPillClass;

  initials(name?: string | null): string {
    const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'AG';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }

  readonly profileForm = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    phoneNumber: ['', [Validators.maxLength(30), Validators.pattern(PHONE_PATTERN)]],
    district: ['', [Validators.maxLength(100)]],
    village: ['', [Validators.maxLength(120)]]
  });

  readonly passwordForm = this.fb.nonNullable.group({
    currentPassword: ['', [Validators.required]],
    newPassword: ['', [Validators.required, Validators.maxLength(100), Validators.pattern(PASSWORD_POLICY_PATTERN)]],
    confirmPassword: ['', [Validators.required]]
  });

  ngOnInit(): void {
    this.loadProfile();
  }

  get dashboardRoute(): string {
    const role = this.profile()?.role ?? this.auth.currentUser()?.role;
    return role === 'Owner' ? '/owner' : role === 'Admin' ? '/admin' : '/farmer';
  }

  loadProfile(): void {
    this.loading.set(true);
    this.loadError.set('');

    this.auth.getMe()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: user => {
          this.profile.set(user);
          this.profileForm.patchValue({
            fullName: user.fullName,
            phoneNumber: user.phoneNumber ?? '',
            district: user.district ?? '',
            village: user.village ?? ''
          });
        },
        error: err => {
          this.loadError.set(this.auth.extractErrorMessage(err, 'Unable to load profile details.'));
        }
      });
  }

  saveProfile(): void {
    if (this.savingProfile()) {
      return;
    }

    this.profileSuccess.set('');
    this.profileError.set('');

    const fullName = this.profileForm.controls.fullName.value.trim();
    if (fullName.length < 2) {
      this.profileError.set('Full name must be at least 2 characters long.');
      return;
    }

    if (this.profileForm.controls.phoneNumber.value.trim() && this.profileForm.controls.phoneNumber.invalid) {
      this.profileError.set(PHONE_VALIDATION_MESSAGE);
      return;
    }

    if (this.profileForm.invalid) {
      this.profileError.set('Please check the profile fields and try again.');
      return;
    }

    this.savingProfile.set(true);
    this.auth.updateProfile({
      fullName,
      phoneNumber: this.profileForm.controls.phoneNumber.value.trim() || null,
      district: this.profileForm.controls.district.value.trim() || null,
      village: this.profileForm.controls.village.value.trim() || null
    })
      .pipe(finalize(() => this.savingProfile.set(false)))
      .subscribe({
        next: updated => {
          this.profile.set(updated);
          this.profileForm.patchValue({
            fullName: updated.fullName,
            phoneNumber: updated.phoneNumber ?? '',
            district: updated.district ?? '',
            village: updated.village ?? ''
          });
          this.profileSuccess.set('Profile updated successfully.');
        },
        error: err => {
          this.profileError.set(this.auth.extractErrorMessage(err, 'Unable to update profile.'));
        }
      });
  }

  changePassword(): void {
    if (this.changingPassword()) {
      return;
    }

    this.passwordSuccess.set('');
    this.passwordError.set('');

    const currentPassword = this.passwordForm.controls.currentPassword.value;
    const newPassword = this.passwordForm.controls.newPassword.value;
    const confirmPassword = this.passwordForm.controls.confirmPassword.value;

    if (!currentPassword) {
      this.passwordError.set('Current password is required.');
      return;
    }

    if (!PASSWORD_POLICY_PATTERN.test(newPassword)) {
      this.passwordError.set(PASSWORD_POLICY_MESSAGE);
      return;
    }

    if (newPassword !== confirmPassword) {
      this.passwordError.set('New password and confirmation do not match.');
      return;
    }

    this.changingPassword.set(true);
    this.auth.changePassword({ currentPassword, newPassword })
      .pipe(finalize(() => this.changingPassword.set(false)))
      .subscribe({
        next: message => {
          this.passwordSuccess.set(message);
          this.passwordForm.reset();
          void this.router.navigate(['/login'], { queryParams: { reason: 'password-changed' } });
        },
        error: err => {
          this.passwordError.set(this.auth.extractErrorMessage(err, 'Unable to change password.'));
        }
      });
  }
}
