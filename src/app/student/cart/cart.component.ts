import { Component, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { CartService } from '../../shared/services/cart.service';
import { InrCurrencyPipe } from '../../shared/pipes/currency-inr.pipe';
import { FoodImageComponent } from '../../shared/components/food-image/food-image.component';

@Component({
  selector: 'app-cart',
  standalone: true,
  imports: [CommonModule, RouterModule, InrCurrencyPipe, FoodImageComponent],
  templateUrl: './cart.component.html',
  styleUrls: ['./cart.component.scss']
})
export class CartComponent {
  loading = false;

  constructor(private cart: CartService) {
    this.cart.refreshCart().subscribe();
  }

  get items() {
    return this.cart.items;
  }

  get subtotal() {
    return this.cart.subtotal;
  }

  get total() {
    return this.cart.total;
  }

  get deliveryFee() { return this.cart.deliveryFee; }
  get taxes() { return this.cart.taxes; }

  increase(itemId: string): void {
    const item = this.items().find((item) => item.id === itemId);
    if (item) {
      this.loading = true;
      this.cart.updateQuantity(itemId, item.quantity + 1).subscribe({ complete: () => (this.loading = false) });
    }
  }

  decrease(itemId: string): void {
    const item = this.items().find((item) => item.id === itemId);
    if (item && item.quantity > 1) {
      this.loading = true;
      this.cart.updateQuantity(itemId, item.quantity - 1).subscribe({ complete: () => (this.loading = false) });
    }
  }

  remove(itemId: string): void {
    this.loading = true;
    this.cart.removeItem(itemId).subscribe({ complete: () => (this.loading = false) });
  }
}
