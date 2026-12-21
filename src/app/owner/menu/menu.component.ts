import { Component, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MenuService } from '../../shared/services/menu.service';
import { FoodItem } from '../../shared/models/food.model';
import { InrCurrencyPipe } from '../../shared/pipes/currency-inr.pipe';

@Component({
  selector: 'app-owner-menu',
  standalone: true,
  imports: [CommonModule, InrCurrencyPipe],
  templateUrl: './menu.component.html',
  styleUrls: ['./menu.component.scss']
})
export class MenuComponent {
  menu = signal<FoodItem[]>([]);
  menuItems = computed(() => this.menu());

  constructor(private menuService: MenuService) {
    this.menuService.getMenu().subscribe((items) => this.menu.set(items));
  }

  toggleAvailability(item: FoodItem): void {
    const updatedAvailability = !item.availability;
    this.menuService.updateMenuItem(item.id, { availability: updatedAvailability }).subscribe((updated) => {
      this.menu.set(this.menu().map((menuItem) => (menuItem.id === updated.id ? updated : menuItem)));
    });
  }
}
