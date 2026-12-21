import { Component, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MenuService } from '../../shared/services/menu.service';
import { CartService } from '../../shared/services/cart.service';
import { FoodItem } from '../../shared/models/food.model';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { InrCurrencyPipe } from '../../shared/pipes/currency-inr.pipe';
import { FoodImageComponent } from '../../shared/components/food-image/food-image.component';

@Component({
  selector: 'app-menu',
  standalone: true,
  imports: [CommonModule, RouterModule, InrCurrencyPipe, FoodImageComponent],
  templateUrl: './menu.component.html',
  styleUrls: ['./menu.component.scss']
})
export class MenuComponent {
  search = signal('');
  category = signal('All');
  menuItems = signal<FoodItem[]>([]);
  favourites = signal<Set<string>>(new Set());
  visibleCount = signal(24);
  readonly categories = computed(() => ['All', ...Array.from(new Set(this.menuItems().map((item) => item.category))).sort()]);
  readonly featuredItems = computed(() => [...this.menuItems()].filter((item) => item.availability).sort((a, b) => Number(Boolean(b.isSpecial)) - Number(Boolean(a.isSpecial)) || b.rating - a.rating).slice(0, 5));
  readonly heroItem = computed(() => this.featuredItems()[0]);
  readonly cartCount = computed(() => this.cart.items().reduce((total, item) => total + item.quantity, 0));
  readonly filteredMenu = computed(() => this.menuItems().filter((item) => {
    const query = this.search().trim().toLowerCase();
    return (item.name.toLowerCase().includes(query) || item.description.toLowerCase().includes(query) || item.category.toLowerCase().includes(query))
      && (this.category() === 'All' || item.category === this.category());
  }));
  readonly visibleMenu = computed(() => this.filteredMenu().slice(0, this.visibleCount()));

  constructor(private menuService: MenuService, public cart: CartService, private route: ActivatedRoute) {
    this.menuService.getMenu().subscribe((items) => this.menuItems.set(items));
    this.route.queryParamMap.subscribe((params) => this.category.set(params.get('category') || 'All'));
    this.cart.refreshCart().subscribe({ error: () => this.cart.reset() });
  }

  addToCart(item: FoodItem): void { this.cart.addItem(item.id, 1).subscribe(); }
  loadMore(): void { this.visibleCount.update((count) => count + 24); }
  selectCategory(category: string): void { this.category.set(category); this.visibleCount.set(24); }
  trackById(_index: number, item: FoodItem): string { return item.id; }
  dietType(item: FoodItem): 'veg' | 'nonveg' | 'egg' {
    const type = (item.vegType || item.description.match(/^(veg|nonveg|egg)\s*[•·-]/i)?.[1] || '').toLowerCase();
    if (type === 'nonveg' || /\b(chicken|mutton|lamb|beef|pork|fish|crab|prawn|shrimp|seafood)\b/i.test(item.name)) return 'nonveg';
    if (type === 'egg' || /\begg\b/i.test(item.name)) return 'egg';
    return 'veg';
  }
  dietLabel(item: FoodItem): string {
    const type = this.dietType(item);
    return type === 'nonveg' ? 'Non-vegetarian' : type === 'egg' ? 'Contains egg' : 'Vegetarian';
  }
  descriptionText(item: FoodItem): string {
    return /^(veg|nonveg|egg|jain)\s*[•·-]/i.test(item.description) ? '' : item.description;
  }
  toggleFavourite(itemId: string): void { this.favourites.update((current) => { const next = new Set(current); next.has(itemId) ? next.delete(itemId) : next.add(itemId); return next; }); }
  isFavourite(itemId: string): boolean { return this.favourites().has(itemId); }

  categoryIcon(category: string): string {
    const icons: Record<string, string> = {
      All: '✦', Breakfast: '◉', Lunch: '◈', Snacks: '✧', Drinks: '◌', Desserts: '✳',
      Beverages: '◌', 'Milk Shakes': '◌', Mocktails: '◌', Chaat: '◈', Chinese: '◇',
      'South Indian': '◉', 'Main Course': '◈', 'Rice & Pulao': '◈', 'Paneer Special': '◇'
    };
    return icons[category] ?? '◈';
  }
}
