import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { OrderService } from '../../shared/services/order.service';
import { MenuService } from '../../shared/services/menu.service';
import { AuthService } from '../../shared/services/auth.service';
import { FoodItem } from '../../shared/models/food.model';
import { InrCurrencyPipe } from '../../shared/pipes/currency-inr.pipe';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterModule, InrCurrencyPipe],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss']
})
export class DashboardComponent {
  menuItems = signal<FoodItem[]>([]);

  constructor(private order: OrderService, private menu: MenuService, public auth: AuthService) {
    this.order.refreshOrders().subscribe();
    this.menu.getMenu().subscribe((items) => this.menuItems.set(items));
  }

  get orders() {
    return this.order.getAll();
  }

  get todaysSales() {
    return this.orders.reduce((sum, order) => sum + order.total, 0);
  }

  get totalOrders() {
    return this.orders.length;
  }

  get popularFood() {
    return this.menuItems().slice(0, 3);
  }

  logout(): void {
    this.auth.logout();
  }
}
