import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Navbar } from './navbar';

describe('Navbar', () => {
  let component: Navbar;
  let fixture: ComponentFixture<Navbar>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Navbar],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(Navbar);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create and toggle mobile navigation collapse without Bootstrap JS', async () => {
    expect(component).toBeTruthy();
    const collapseEl = fixture.nativeElement.querySelector('#nav') as HTMLElement;
    const toggleBtn = fixture.nativeElement.querySelector('button.navbar-toggler') as HTMLButtonElement;

    expect(collapseEl.classList.contains('show')).toBe(false);
    toggleBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(collapseEl.classList.contains('show')).toBe(true);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');

    component.closeMenu();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(collapseEl.classList.contains('show')).toBe(false);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
  });
});
