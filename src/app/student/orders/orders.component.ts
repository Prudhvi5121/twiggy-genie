import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import * as QRCode from 'qrcode';
import { OrderService } from '../../shared/services/order.service';
import { AuthService } from '../../shared/services/auth.service';
import { Order, OrderStatus } from '../../shared/models/order.model';
import { InrCurrencyPipe } from '../../shared/pipes/currency-inr.pipe';

@Component({
  selector: 'app-orders',
  standalone: true,
  imports: [CommonModule, RouterModule, InrCurrencyPipe],
  templateUrl: './orders.component.html',
  styleUrls: ['./orders.component.scss']
})
export class OrdersComponent {
  statusSteps: OrderStatus[] = ['Pending', 'Accepted', 'Preparing', 'Ready', 'Completed'];
  qrCodeMap = signal<Record<string, string>>({});

  constructor(private order: OrderService, public auth: AuthService) {
    this.order.refreshOrders().subscribe();
  }

  get orders() {
    const email = this.auth.currentUserValue?.email;
    const orders = email ? this.order.getByStudent(email) : [];
    orders.forEach((order) => this.ensureQrCode(order));
    return orders;
  }

  private async ensureQrCode(order: Order): Promise<void> {
    const map = this.qrCodeMap();
    if (map[order.id]) {
      return;
    }
    const url = await QRCode.toDataURL(`${order.id}:${order.pickupCode}`);
    this.qrCodeMap.set({ ...map, [order.id]: url });
  }

  getProgressClass(order: Order, step: OrderStatus): string {
    const currentIndex = this.statusSteps.indexOf(order.status);
    const stepIndex = this.statusSteps.indexOf(step);
    return stepIndex <= currentIndex ? 'active' : '';
  }

}
