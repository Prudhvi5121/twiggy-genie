import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterModule, Router } from '@angular/router';
import { catchError, of } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../shared/services/auth.service';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule],
  templateUrl: './register.component.html',
  styleUrls: ['./register.component.scss']
})
export class RegisterComponent {
  error = '';
  success = '';
  showPassword = false;
  passwordStrengthLabel = 'Enter a password';
  passwordStrengthClass = '';
  form: FormGroup;

  constructor(private fb: FormBuilder, private auth: AuthService, private router: Router) {
    this.form = this.fb.group({
      name: ['', Validators.required],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(8)]],
      agreed: [false, Validators.requiredTrue]
    });

    this.form.get('password')?.valueChanges.subscribe((value: string) => {
      this.updatePasswordStrength(value || '');
    });
  }

  togglePassword(): void {
    this.showPassword = !this.showPassword;
  }

  updatePasswordStrength(value: string): void {
    if (!value) {
      this.passwordStrengthLabel = 'Enter a password';
      this.passwordStrengthClass = '';
      return;
    }

    const strong = /(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.{8,})/.test(value);
    const medium = /(?=.*[a-zA-Z])(?=.*\d).{6,}/.test(value);

    if (strong) {
      this.passwordStrengthLabel = 'Strong password';
      this.passwordStrengthClass = 'strong';
    } else if (medium) {
      this.passwordStrengthLabel = 'Medium password';
      this.passwordStrengthClass = 'medium';
    } else {
      this.passwordStrengthLabel = 'Weak password';
      this.passwordStrengthClass = 'weak';
    }
  }

  submit(): void {
    if (this.form.invalid) {
      this.error = 'Please complete all fields and agree to the terms.';
      return;
    }

    this.error = '';
    const { name, email, password } = this.form.value;

    this.auth.register(name, email, password).pipe(
      catchError((error: HttpErrorResponse) => {
        this.error = error.error?.error || 'Registration failed. Please try again with a different email.';
        return of(null);
      })
    ).subscribe((result) => {
      if (!result) {
        return;
      }
      this.success = 'Account created successfully. Redirecting ...';
      setTimeout(() => this.router.navigate(['/student']), 1200);
    });
  }

  signInWithGoogle(): void {
    this.error = '';
    this.success = '';

    this.auth.signInWithGoogle().pipe(
      catchError(() => {
        this.error = 'Google sign-in failed. Please try again.';
        return of(null);
      })
    ).subscribe((result) => {
      if (!result) {
        return;
      }
      this.router.navigate(['/student']);
    });
  }
}
