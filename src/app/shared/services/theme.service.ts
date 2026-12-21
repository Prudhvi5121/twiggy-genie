import { Injectable, signal, WritableSignal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private _theme: WritableSignal<'light' | 'dark'> = signal<'light' | 'dark'>(
    (typeof window !== 'undefined' && (window.localStorage.getItem('theme') as 'light' | 'dark' | null)) || this.getSystemTheme()
  );

  constructor() {
    this.applyTheme(this._theme());
  }

  theme() {
    return this._theme();
  }

  isDark() {
    return this._theme() === 'dark';
  }

  toggle() {
    const next: 'light' | 'dark' = this._theme() === 'dark' ? 'light' : 'dark';
    this._theme.set(next);
    this.applyTheme(next);
  }

  private applyTheme(theme: 'light' | 'dark') {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset['theme'] = theme;
      document.documentElement.style.colorScheme = theme;
    }

    try {
      window.localStorage.setItem('theme', theme);
    } catch {}
  }

  private getSystemTheme(): 'light' | 'dark' {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return 'dark';
    }

    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
}
