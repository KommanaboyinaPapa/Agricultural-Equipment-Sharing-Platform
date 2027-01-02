import { Component } from '@angular/core'; import { RouterLink } from '@angular/router';
@Component({
  standalone: true,
  imports: [RouterLink],
  selector: 'app-footer',
  templateUrl: './footer.html',
  styleUrl: './footer.css'
})
export class Footer {}
