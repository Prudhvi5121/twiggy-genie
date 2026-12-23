import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterModule, Router } from '@angular/router';
import { catchError, of } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../shared/services/auth.service';
import { ThemeService } from '../../shared/services/theme.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss']
})
export class LoginComponent {
  readonly demoEmail = 'demo@twiggy.local';
  readonly demoPassword = 'Demo1234';
  error = '';
  success = '';
  loading = false;
  form: FormGroup;

  constructor(
    private fb: FormBuilder,
    private auth: AuthService,
    private router: Router,
    private route: ActivatedRoute,
    public theme: ThemeService
  ) {
    this.form = this.fb.group({
      identifier: [this.demoEmail, [Validators.required, Validators.email]],
      password: [this.demoPassword, [Validators.required, Validators.minLength(6)]]
    });
    if (this.route.snapshot.queryParamMap.get('reason') === 'session-expired') {
      this.error = 'Your saved session is no longer valid. Please sign in again.';
    }
  }

  submit(): void {
    if (this.form.invalid) {
      this.error = 'Please enter your email and password.';
      return;
    }

    const identifier = this.form.get('identifier')?.value?.trim();
    const password = this.form.get('password')?.value || '';

    this.error = '';
    this.success = '';
    this.loading = true;

    this.auth.loginWithEmailPassword(identifier, password).pipe(
      catchError((error: HttpErrorResponse) => {
        this.error = error.status === 401
          ? 'Invalid email or password. Register a new Twiggy Genie account if you do not have one yet.'
          : error.error?.error || 'Unable to connect to the Twiggy Genie service. Please try again.';
        this.loading = false;
        return of(null);
      })
    ).subscribe((result) => {
      this.loading = false;
      if (!result) {
        return;
      }
      const user = this.auth.currentUserValue;
      this.router.navigate([user?.role === 'owner' ? '/owner/dashboard' : '/student']);
    });
  }

  signInAsDemo(): void {
    this.form.patchValue({
      identifier: this.demoEmail,
      password: this.demoPassword
    });
    this.error = '';
    this.success = 'Demo credentials filled. Signing in...';
    this.loading = true;

    this.auth.loginAsDemo().pipe(
      catchError((error: HttpErrorResponse) => {
        this.error = error.error?.error || 'Unable to start the demo session.';
        this.success = '';
        this.loading = false;
        return of(null);
      })
    ).subscribe((result) => {
      this.loading = false;
      if (!result) return;
      this.success = 'Demo session ready';
      this.router.navigate(['/student']);
    });
  }

  signInWithGoogle(): void {
    this.error = '';
    this.success = '';
    this.loading = true;

    this.auth.signInWithGoogle().pipe(
      catchError(() => {
        this.error = 'Google sign-in failed. Please try again.';
        this.loading = false;
        return of(null);
      })
    ).subscribe((result) => {
      this.loading = false;
      if (!result) {
        return;
      }
      const user = this.auth.currentUserValue;
      this.router.navigate([user?.role === 'owner' ? '/owner/dashboard' : '/student']);
    });
  }
}
