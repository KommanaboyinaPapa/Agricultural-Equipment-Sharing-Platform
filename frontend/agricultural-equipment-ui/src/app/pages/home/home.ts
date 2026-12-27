import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { PlatformService } from '../../services/platform.service';
import { Category, Equipment } from '../../models/platform.models';

@Component({
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  selector: 'app-home',
  templateUrl: './home.html',
  styleUrl: './home.css'
})
export class Home {
  categories: Category[] = [];
  equipment: Equipment[] = [];
  query = '';
  district = '';
  constructor(private platform: PlatformService, private router: Router) {
    platform.equipment$.subscribe(x => this.equipment = x.filter(e => e.status === 'Approved'));
    platform.categories$.subscribe(x => this.categories = x);
  }
  search() {
    this.router.navigate(['/equipment'], { queryParams: { q: this.query, district: this.district } });
  }
}
