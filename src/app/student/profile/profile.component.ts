import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../shared/services/auth.service';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule],
  templateUrl: './profile.component.html',
  styleUrls: ['./profile.component.scss']
})
export class ProfileComponent {
  form: FormGroup;
  saving = false;
  message = '';
  error = '';
  readonly cities = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
  readonly diets = [
    { value: 'veg', label: 'Vegetarian' },
    { value: 'jain', label: 'Jain' },
    { value: 'eggetarian', label: 'Eggetarian' },
    { value: 'nonveg', label: 'Non-vegetarian' }
  ];

  constructor(public auth: AuthService, private fb: FormBuilder) {
    this.form = this.fb.group({
      name: ['', [Validators.required, Validators.minLength(2)]],
      diet: ['veg', Validators.required],
      allergens: [''],
      city: ['Bengaluru', Validators.required],
      budget: [500, [Validators.required, Validators.min(1)]],
      address: ['']
    });
    this.auth.getProfile().subscribe({
      next: (profile) => {
        const allergens = JSON.parse(profile.profile?.allergens || '[]') as string[];
        this.form.patchValue({
          name: profile.name || '',
          diet: profile.profile?.diet || 'veg',
          allergens: allergens.join(', '),
          city: profile.profile?.city || 'Bengaluru',
          budget: profile.profile?.budget || 500,
          address: profile.profile?.address || ''
        });
      },
      error: () => this.error = 'Unable to load your saved profile.'
    });
  }

  save(): void {
    if (this.form.invalid) {
      this.error = 'Complete the required profile fields.';
      return;
    }
    this.saving = true;
    this.message = '';
    this.error = '';
    const value = this.form.value;
    const allergens = String(value.allergens || '')
      .split(',')
      .map((item: string) => item.trim())
      .filter(Boolean);
    this.auth.updateProfile({
      name: value.name,
      diet: value.diet,
      allergens,
      city: value.city,
      budget: Number(value.budget),
      address: value.address
    }).subscribe({
      next: (profile) => {
        this.saving = false;
        this.message = 'Profile preferences saved.';
        const user = this.auth.currentUserValue;
        if (user) {
          const updated = { ...user, name: value.name };
          this.auth.currentUser.set(updated);
          localStorage.setItem('twiggy_user', JSON.stringify(updated));
        }
      },
      error: (error) => {
        this.saving = false;
        this.error = error.error?.error || 'Unable to save your profile.';
      }
    });
  }
}
