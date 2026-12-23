import { Component, computed, signal } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs';
import { ThemeService } from './shared/services/theme.service';
import { AuthService } from './shared/services/auth.service';
import { CartService } from './shared/services/cart.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink],
  template: `
    <main class="twiggy-shell" [class.auth-shell]="isAuthPage()">
      @if (!isAuthPage()) {
      <aside class="app-sidebar">
        <a routerLink="/student" class="brand" aria-label="Twiggy Genie home">
          <span class="brand-mark">TG</span>
          <span>Twiggy Genie</span>
        </a>
        <a routerLink="/student" class="new-chat"><span>+</span> New conversation</a>
        <nav class="side-nav" aria-label="Primary navigation">
          <a routerLink="/student"><span class="nav-icon">◎</span> Genie chat</a>
          <a routerLink="/student/menu"><span class="nav-icon">⌂</span> Restaurants</a>
          <a routerLink="/student/cart"><span class="nav-icon">▢</span> Cart <span class="nav-count">{{ cartCount() }}</span></a>
          <a routerLink="/student/orders"><span class="nav-icon">◇</span> My orders</a>
          <a routerLink="/student/profile"><span class="nav-icon">○</span> Profile</a>
          <button type="button" (click)="theme.toggle()" class="theme-mobile" [attr.aria-label]="'Switch to ' + (theme.isDark() ? 'light' : 'dark') + ' mode'">
            <span class="nav-icon">{{ theme.isDark() ? '☀' : '☾' }}</span>{{ theme.isDark() ? 'Light' : 'Dark' }}
          </button>
        </nav>
        <div class="sidebar-bottom">
          <button type="button" (click)="theme.toggle()" class="side-link theme-toggle" [attr.aria-label]="'Switch to ' + (theme.isDark() ? 'light' : 'dark') + ' mode'"><span class="nav-icon">{{ theme.isDark() ? '☀' : '☾' }}</span> {{ theme.isDark() ? 'Light mode' : 'Dark mode' }}</button>
          <button type="button" (click)="auth.logout()" class="side-link"><span class="nav-icon">↗</span> Sign out</button>
        </div>
      </aside>
      }
      <section class="app-content"><router-outlet></router-outlet></section>
    </main>
  `,
  styleUrls: ['./app.scss']
})
export class App {
  protected readonly title = signal('Twiggy Genie');
  readonly isAuthPage = signal(false);
  protected readonly cartCount = computed(() => this.cart.items().reduce((total, item) => total + item.quantity, 0));
  protected readonly initials = computed(() => (this.auth.currentUserValue?.name || 'U').trim().slice(0, 1).toUpperCase());
  constructor(public theme: ThemeService, public auth: AuthService, private cart: CartService, private router: Router) {
    document.documentElement.dataset['theme'] = theme.theme();
    document.title = 'Twiggy Genie';
    const     updateAuthPage = () => {
      const path = this.router.url.split('?')[0].split('#')[0];
      this.isAuthPage.set(['/login', '/register', '/forgot-password'].includes(path));
    };
    updateAuthPage();
    this.router.events.pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd)).subscribe(updateAuthPage);
  }
}
