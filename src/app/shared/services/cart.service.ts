import { Injectable, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, switchMap, tap } from 'rxjs';
import { CartItem } from '../models/food.model';

@Injectable({ providedIn: 'root' })
export class CartService {
  private itemsSignal = signal<CartItem[]>([]);

  readonly items = this.itemsSignal;
  readonly subtotal = computed(() => this.itemsSignal().reduce((sum, item) => sum + item.price * item.quantity, 0));
  readonly total = computed(() => this.subtotal());

  constructor(private http: HttpClient) {}

  refreshCart(): Observable<any> {
    return this.http.get<any>('/api/cart').pipe(tap((cart) => {
      this.itemsSignal.set(cart.items.map((item: any) => ({
        id: item.dishId,
        itemId: item.dishId,
        name: item.name,
        price: item.price,
        quantity: item.quantity,
        description: '',
        category: 'Lunch',
        rating: 4.5,
        image: '',
        availability: true
      })));
    }));
  }

  addItem(dishId: string, quantity = 1): Observable<any> {
    return this.http.post<any>('/api/cart/items', { dishId, quantity }).pipe(
      switchMap(() => this.refreshCart())
    );
  }

  updateQuantity(dishId: string, quantity: number): Observable<any> {
    return this.http.patch<any>(`/api/cart/items/${dishId}`, { quantity }).pipe(
      switchMap(() => this.refreshCart())
    );
  }

  removeItem(dishId: string): Observable<any> {
    return this.http.delete<any>(`/api/cart/items/${dishId}`).pipe(
      switchMap(() => this.refreshCart())
    );
  }

  clear(): Observable<any> {
    const items = [...this.itemsSignal()];
    if (!items.length) return this.refreshCart();
    return this.removeItem(items[0].itemId || items[0].id).pipe(
      switchMap(() => this.clear())
    );
  }

  reset(): void {
    this.itemsSignal.set([]);
  }
}
