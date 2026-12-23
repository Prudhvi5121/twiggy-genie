import { Injectable, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, switchMap, tap } from 'rxjs';
import { Order, OrderStatus } from '../models/order.model';
import { CartItem } from '../models/food.model';
import { apiUrl } from '../../core/api-url';

@Injectable({ providedIn: 'root' })
export class OrderService {
  private ordersSignal = signal<Order[]>([]);
  orders = this.ordersSignal;
  pendingOrders = computed(() => this.ordersSignal().filter((order) => order.status === 'Pending'));
  readyOrders = computed(() => this.ordersSignal().filter((order) => order.status === 'Ready'));

  constructor(private http: HttpClient) {}

  private mapStatus(status: string): OrderStatus {
    const map: Record<string, OrderStatus> = {
      PLACED: 'Pending',
      ACCEPTED: 'Accepted',
      PREPARING: 'Preparing',
      OUT_FOR_DELIVERY: 'Ready',
      DELIVERED: 'Completed',
      CANCELLED: 'Rejected'
    };
    return map[status] || 'Pending';
  }

  private mapOrder(order: any): Order {
    return {
      id: order.id,
      items: (order.items || []).map((item: any) => ({
        id: item.dishId,
        itemId: item.dishId,
        name: item.name,
        description: '',
        price: item.price,
        quantity: item.quantity,
        category: '',
        rating: 0,
        image: '',
        availability: true
      })),
      studentName: '',
      studentEmail: '',
      status: this.mapStatus(order.status),
      total: order.total,
      paymentMethod: order.paymentMethod === 'Online' ? 'Online' : 'Pay at Stall',
      createdAt: order.createdAt,
      pickupCode: order.id.slice(-6).toUpperCase(),
      stallName: ''
    };
  }

  placeOrder(cartItems: CartItem[], paymentMethod: Order['paymentMethod']): Observable<Order> {
    return this.http.post<{ confirmationId: string }>(apiUrl('/api/orders/preview'), {}).pipe(
      switchMap((preview) => this.http.post<any>(apiUrl('/api/orders/place'), {
        confirmationId: preview.confirmationId,
        paymentMethod
      }).pipe(
        switchMap((order) => [this.mapOrder({ ...order, paymentMethod })])
      ))
    );
  }

  getOrders(): Observable<Order[]> {
    return this.http.get<Order[]>(apiUrl('/api/orders')).pipe(
      tap((orders) => this.ordersSignal.set(orders.map((order) => this.mapOrder(order))))
    );
  }

  refreshOrders(): Observable<Order[]> {
    return this.getOrders();
  }

  updateStatus(orderId: string, status: OrderStatus): Observable<Order> {
    const statusMap: Record<OrderStatus, string> = {
      Pending: 'PLACED',
      Accepted: 'ACCEPTED',
      Preparing: 'PREPARING',
      Ready: 'OUT_FOR_DELIVERY',
      Completed: 'DELIVERED',
      Rejected: 'CANCELLED'
    };
    return this.http.patch<any>(apiUrl(`/api/orders/${orderId}/status`), { status: statusMap[status] }).pipe(
      tap((updatedOrder) => {
        const mapped = this.mapOrder(updatedOrder);
        const orders = this.ordersSignal().map((order) => (order.id === mapped.id ? mapped : order));
        this.ordersSignal.set(orders);
      })
    );
  }

  submitReview(orderId: string, rating: number, review: string): Observable<{ success: boolean }> {
    return this.http.post<{ success: boolean }>(apiUrl('/api/reviews'), { orderId, rating, review });
  }

  getByStudent(email: string) {
    return this.ordersSignal().filter((order) => order.studentEmail === email);
  }

  getAll(): Order[] {
    return [...this.ordersSignal()];
  }

  setOrders(orders: Order[]) {
    this.ordersSignal.set(orders);
  }
}
