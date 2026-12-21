import { Component, computed, signal } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { ThemeService } from './shared/services/theme.service';
import { AuthService } from './shared/services/auth.service';
import { CartService } from './shared/services/cart.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink],
  template: `
    <main class="twiggy-shell">
      <aside class="app-sidebar">
        <a routerLink="/student" class="brand" aria-label="Twiggy Genie home">
          <span class="brand-mark">TG</span>
          <span>Twiggy Genie</span>
        </a>
        <a routerLink="/student" class="new-chat"><span>+</span> New conversation</a>
        <nav class="side-nav" aria-label="Primary navigation">
          <a routerLink="/student"><span class="nav-icon">◎</span> Genie chat</a>
          <a routerLink="/student/menu"><span class="nav-icon">⌂</span> Restaurants</a>
          <a routerLink="/student/orders"><span class="nav-icon">◇</span> My orders</a>
          <a routerLink="/student/profile"><span class="nav-icon">○</span> Profile</a>
        </nav>
        <div class="sidebar-bottom">
          <button type="button" (click)="theme.toggle()" class="side-link"><span class="nav-icon">◐</span> Appearance</button>
          <button type="button" (click)="auth.logout()" class="side-link"><span class="nav-icon">↗</span> Sign out</button>
        </div>
      </aside>
      <section class="app-content"><router-outlet></router-outlet></section>
    </main>
  `,
  styleUrls: ['./app.scss']
})
export class App {
  protected readonly title = signal('FoodPoint');
  protected readonly cartCount = computed(() => this.cart.items().reduce((total, item) => total + item.quantity, 0));
  protected readonly initials = computed(() => (this.auth.currentUserValue?.name || 'U').trim().slice(0, 1).toUpperCase());
  constructor(public theme: ThemeService, public auth: AuthService, private cart: CartService) { document.documentElement.dataset['theme'] = theme.theme(); }
}
