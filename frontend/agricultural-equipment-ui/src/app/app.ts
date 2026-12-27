import { Component } from '@angular/core'; import { RouterOutlet } from '@angular/router'; import { Navbar } from './shared/navbar/navbar'; import { Footer } from './shared/footer/footer';
@Component({imports:[RouterOutlet,Navbar,Footer],selector:'app-root',templateUrl:'./app.html',styleUrl:'./app.css'})
export class App {}
