import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { OrderService } from '../../shared/services/order.service';
import { OrderStatus } from '../../shared/models/order.model';
import { InrCurrencyPipe } from '../../shared/pipes/currency-inr.pipe';

@Component({
  selector: 'app-owner-orders',
  standalone: true,
  imports: [CommonModule, RouterModule, InrCurrencyPipe],
  templateUrl: './orders.component.html',
  styleUrls: ['./orders.component.scss']
})
export class OrdersComponent {
  statuses: OrderStatus[] = ['Pending', 'Accepted', 'Preparing', 'Ready', 'Completed', 'Rejected'];

  constructor(public order: OrderService) {
    this.order.refreshOrders().subscribe();
  }

  get orders() {
    return this.order.getAll();
  }

  update(orderId: string, status: OrderStatus): void {
    this.order.updateStatus(orderId, status).subscribe();
  }
}
