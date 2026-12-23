import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { User } from '../models/user.model';
import { apiUrl } from '../../core/api-url';

const STORAGE_KEY = 'twiggy_user';
const TOKEN_KEY = 'twiggy_token';

@Injectable({ providedIn: 'root' })
export class AuthService {
  currentUser = signal<User | null>(this.restoreUser());
  token = signal<string | null>(localStorage.getItem(TOKEN_KEY));

  constructor(private http: HttpClient, private router: Router) {}

  get currentUserValue(): User | null { return this.currentUser(); }
  get authToken(): string | null { return this.token(); }
  isLoggedIn(): boolean { return !!this.token(); }

  login(email: string, password: string): Observable<{ token: string; user: User }> {
    return this.http.post<{ token: string; user: User }>(apiUrl('/api/auth/login'), { email, password }).pipe(
      tap((result) => this.persistSession(result.user, result.token))
    );
  }

  loginWithEmailPassword(email: string, password: string): Observable<{ token: string; user: User }> {
    return this.login(email, password);
  }

  loginAsDemo(): Observable<{ token: string; user: User }> {
    return this.http.post<{ token: string; user: User }>(apiUrl('/api/auth/demo'), {}).pipe(
      tap((result) => this.persistSession(result.user, result.token))
    );
  }

  register(name: string, email: string, password: string): Observable<{ token: string; user: User }> {
    return this.http.post<{ token: string; user: User }>(apiUrl('/api/auth/register'), { name, email, password }).pipe(
      tap((result) => this.persistSession(result.user, result.token))
    );
  }

  signInWithGoogle(): Observable<{ token: string; user: User }> {
    throw new Error('Google sign-in is not configured by the Twiggy Genie backend.');
  }

  logout(): void {
    this.clearSession();
    this.router.navigate(['/login']);
  }

  invalidateSession(token: string): void {
    if (this.token() !== token) return;
    this.clearSession();
    this.router.navigate(['/login'], { queryParams: { reason: 'session-expired' } });
  }

  forgotPassword(email: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(apiUrl('/api/auth/forgot-password'), { email });
  }

  getProfile(): Observable<any> {
    return this.http.get<any>(apiUrl('/api/profile'));
  }

  updateProfile(profile: {
    name?: string;
    diet?: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
    allergens?: string[];
    city?: 'Bengaluru' | 'Mumbai' | 'Delhi' | 'Hyderabad' | 'Chennai' | 'Pune';
    budget?: number;
    address?: string;
  }): Observable<any> {
    return this.http.patch<any>(apiUrl('/api/profile'), profile);
  }

  private persistSession(user: User, token: string): void {
    this.token.set(token);
    this.currentUser.set(user);
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
  }

  private clearSession(): void {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(TOKEN_KEY);
    this.currentUser.set(null);
    this.token.set(null);
  }

  private restoreUser(): User | null {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  }
}
