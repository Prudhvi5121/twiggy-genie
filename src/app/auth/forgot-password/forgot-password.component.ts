import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { catchError, of } from 'rxjs';
import { AuthService } from '../../shared/services/auth.service';

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule],
  templateUrl: './forgot-password.component.html',
  styleUrls: ['./forgot-password.component.scss']
})
export class ForgotPasswordComponent {
  message = '';
  error = '';
  form: FormGroup;

  constructor(private fb: FormBuilder, private auth: AuthService) {
    this.form = this.fb.group({
      email: ['', [Validators.required, Validators.email]]
    });
  }

  submit(): void {
    this.message = '';
    this.error = '';

    if (this.form.invalid) {
      this.error = 'Enter a valid email address.';
      return;
    }

    const { email } = this.form.value;
    this.auth.forgotPassword(email).pipe(
      catchError(() => {
        this.error = 'Unable to process request at this time.';
        return of(null);
      })
    ).subscribe((response) => {
      if (response?.message) {
        this.message = response.message;
      }
    });
  }
}
