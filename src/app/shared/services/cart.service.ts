import { Injectable, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, switchMap, tap } from 'rxjs';
import { CartItem } from '../models/food.model';
import { apiUrl } from '../../core/api-url';

@Injectable({ providedIn: 'root' })
export class CartService {
  private itemsSignal = signal<CartItem[]>([]);
  private deliveryFeeSignal = signal(0);
  private taxSignal = signal(0);
  private totalSignal = signal(0);
  private etaSignal = signal(0);

  readonly items = this.itemsSignal;
  readonly count = computed(() => this.itemsSignal().reduce((sum, item) => sum + item.quantity, 0));
  readonly subtotal = computed(() => this.itemsSignal().reduce((sum, item) => sum + item.price * item.quantity, 0));
  readonly deliveryFee = this.deliveryFeeSignal;
  readonly taxes = this.taxSignal;
  readonly total = this.totalSignal;
  readonly etaMinutes = this.etaSignal;

  constructor(private http: HttpClient) {}

  refreshCart(): Observable<any> {
    return this.http.get<any>(apiUrl('/api/cart')).pipe(
      switchMap((cart) => this.http.get<any[]>(apiUrl('/api/menu')).pipe(
        tap((menu) => {
          const menuById = new Map(menu.map((item: any) => [item.id, item]));
          this.itemsSignal.set(cart.items.map((item: any) => {
            const menuItem = menuById.get(item.dishId);
            return {
              id: item.dishId,
              itemId: item.dishId,
              name: item.name,
              price: item.price,
              quantity: item.quantity,
              description: menuItem?.description || '',
              category: menuItem?.category || 'Meal',
              rating: menuItem?.rating || 4.5,
              image: menuItem?.image || '',
              availability: menuItem?.availability !== false
            };
          }));
          this.deliveryFeeSignal.set(cart.deliveryFee);
          this.taxSignal.set(cart.taxes);
          this.totalSignal.set(cart.total);
          this.etaSignal.set(cart.etaMinutes);
        })
      ))
    );
  }

  addItem(dishId: string, quantity = 1): Observable<any> {
    return this.http.post<any>(apiUrl('/api/cart/items'), { dishId, quantity }).pipe(
      switchMap(() => this.refreshCart())
    );
  }

  updateQuantity(dishId: string, quantity: number): Observable<any> {
    return this.http.patch<any>(apiUrl(`/api/cart/items/${dishId}`), { quantity }).pipe(
      switchMap(() => this.refreshCart())
    );
  }

  removeItem(dishId: string): Observable<any> {
    return this.http.delete<any>(apiUrl(`/api/cart/items/${dishId}`)).pipe(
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
    this.deliveryFeeSignal.set(0);
    this.taxSignal.set(0);
    this.totalSignal.set(0);
    this.etaSignal.set(0);
  }
}
