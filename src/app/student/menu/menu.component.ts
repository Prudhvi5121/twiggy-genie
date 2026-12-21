import { Component, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MenuService } from '../../shared/services/menu.service';
import { CartService } from '../../shared/services/cart.service';
import { FoodItem } from '../../shared/models/food.model';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { InrCurrencyPipe } from '../../shared/pipes/currency-inr.pipe';

@Component({ selector: 'app-menu', standalone: true, imports: [CommonModule, RouterModule, InrCurrencyPipe], templateUrl: './menu.component.html', styleUrls: ['./menu.component.scss'] })
export class MenuComponent {
  placeholderImage = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///////yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  search = signal('');
  category = signal('All');
  menuItems = signal<FoodItem[]>([]);
  favourites = signal<Set<string>>(new Set());
  readonly categories = computed(() => ['All', ...Array.from(new Set(this.menuItems().map((item) => item.category))).sort()]);
  readonly featuredItems = computed(() => [...this.menuItems()].filter((item) => item.availability).sort((a, b) => Number(Boolean(b.isSpecial)) - Number(Boolean(a.isSpecial)) || b.rating - a.rating).slice(0, 5));
  readonly heroItem = computed(() => this.featuredItems()[0]);
  readonly cartCount = computed(() => this.cart.items().reduce((total, item) => total + item.quantity, 0));
  filteredMenu = computed(() => this.menuItems().filter((item) => { const query = this.search().toLowerCase(); return (item.name.toLowerCase().includes(query) || item.description.toLowerCase().includes(query)) && (this.category() === 'All' || item.category === this.category()); }));

  constructor(private menuService: MenuService, private cart: CartService, private route: ActivatedRoute) {
    this.menuService.getMenu().subscribe((items) => this.menuItems.set(items));
    this.route.queryParamMap.subscribe((params) => this.category.set(params.get('category') || 'All'));
    this.cart.refreshCart().subscribe({ error: () => this.cart.reset() });
  }
  addToCart(item: FoodItem): void { this.cart.addItem(item.id, 1).subscribe(); }
  toggleFavourite(itemId: string): void { this.favourites.update((current) => { const next = new Set(current); next.has(itemId) ? next.delete(itemId) : next.add(itemId); return next; }); }
  isFavourite(itemId: string): boolean { return this.favourites().has(itemId); }
  onImageError(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (img && img.src !== this.placeholderImage) {
      img.src = this.placeholderImage;
      img.onerror = null;
    }
  }
  categoryIcon(category: string): string { const icons: Record<string, string> = { All: '✦', Breakfast: '🍳', Lunch: '🍔', Snacks: '🍟', Drinks: '🥤', Desserts: '🍰', Beverages: '☕', 'Milk Shakes': '🥛', Mocktails: '🍹', Chaat: '🥙', Chinese: '🥡', 'South Indian': '🥞', 'Main Course': '🍛', 'Rice & Pulao': '🍚', 'Paneer Special': '🧀' }; return icons[category] ?? '🍽️'; }
}
