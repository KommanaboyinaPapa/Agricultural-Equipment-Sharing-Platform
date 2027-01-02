import { Component, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../services/auth.service';

@Component({
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  selector: 'app-navbar',
  templateUrl: './navbar.html',
  styleUrl: './navbar.css'
})
export class Navbar {
  readonly loggingOut = signal(false);
  readonly menuOpen = signal(false);

  constructor(public auth: AuthService, private router: Router) {}

  toggleMenu(): void {
    this.menuOpen.update(open => !open);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }

  logout(): void {
    if (this.loggingOut()) {
      return;
    }

    this.closeMenu();
    this.loggingOut.set(true);
    this.auth.logout()
      .pipe(finalize(() => this.loggingOut.set(false)))
      .subscribe(() => {
        void this.router.navigate(['/login']);
      });
  }
}
