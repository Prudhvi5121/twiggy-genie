import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { User } from '../models/user.model';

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
    return this.http.post<{ token: string; user: User }>('/api/auth/login', { email, password }).pipe(
      tap((result) => this.persistSession(result.user, result.token))
    );
  }

  loginWithEmailPassword(email: string, password: string): Observable<{ token: string; user: User }> {
    return this.login(email, password);
  }

  register(name: string, email: string, password: string): Observable<{ token: string; user: User }> {
    return this.http.post<{ token: string; user: User }>('/api/auth/register', { name, email, password }).pipe(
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

  forgotPassword(email: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>('/api/auth/forgot-password', { email });
  }

  private persistSession(user: User, token: string): void {
    this.token.set(token);
    this.currentUser.set({ ...user, role: 'student' });
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...user, role: 'student' }));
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
