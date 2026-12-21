import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterModule, Router } from '@angular/router';
import { CartService } from '../../shared/services/cart.service';
import { OrderService } from '../../shared/services/order.service';
import { AuthService } from '../../shared/services/auth.service';
import { Order } from '../../shared/models/order.model';
import { InrCurrencyPipe } from '../../shared/pipes/currency-inr.pipe';

@Component({
  selector: 'app-checkout',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule, InrCurrencyPipe],
  templateUrl: './checkout.component.html',
  styleUrls: ['./checkout.component.scss']
})
export class CheckoutComponent {
  paymentMethods = ['Pay at Stall', 'Online'] as const;
  successMessage = '';
  errorMessage = '';
  loading = false;
  form: FormGroup;

  constructor(private fb: FormBuilder, private cart: CartService, private order: OrderService, private auth: AuthService, private router: Router) {
    this.form = this.fb.group({
      paymentMethod: ['Pay at Stall', Validators.required]
    });
    this.cart.refreshCart().subscribe();
  }

  get items() {
    return this.cart.items();
  }

  get total() {
    return this.cart.total();
  }

  submit(): void {
    if (this.loading) {
      return;
    }

    this.errorMessage = '';
    if (!this.auth.currentUserValue) {
      this.router.navigate(['/login']);
      return;
    }

    if (!this.items.length) {
      return;
    }

    const paymentMethod = this.form.controls['paymentMethod'].value as Order['paymentMethod'];
    this.loading = true;
    this.order.placeOrder(this.items, paymentMethod).subscribe({
      next: (order) => {
        this.cart.reset();
        this.successMessage = `Order placed successfully. Your pickup code is ${order.pickupCode}.`;
        this.loading = false;
        this.router.navigate(['/student/orders']);
      },
      error: (error) => {
        this.loading = false;
        this.errorMessage = error.error?.message ?? 'Unable to place your order. Please try again.';
      }
    });
  }
}
