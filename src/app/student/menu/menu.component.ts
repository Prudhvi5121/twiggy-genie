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
  dietFilter = signal<'All' | 'veg' | 'egg' | 'nonveg'>('All');
  maxPrice = signal<number | null>(null);
  minRating = signal<number | null>(null);
  maxEta = signal<number | null>(null);
  sortBy = signal<'popular' | 'price-low' | 'price-high' | 'fastest'>('popular');
  readonly categories = computed(() => ['All', ...Array.from(new Set(this.menuItems().map((item) => item.category))).sort()]);
  readonly featuredItems = computed(() => [...this.menuItems()].filter((item) => item.availability).sort((a, b) => Number(Boolean(b.isSpecial)) - Number(Boolean(a.isSpecial)) || b.rating - a.rating).slice(0, 5));
  readonly heroItem = computed(() => this.featuredItems()[0]);
  readonly cartCount = computed(() => this.cart.items().reduce((total, item) => total + item.quantity, 0));
  readonly filteredMenu = computed(() => {
    const items = this.menuItems().filter((item) => {
    const query = this.search().trim().toLowerCase();
      const matchesQuery = item.name.toLowerCase().includes(query) || item.description.toLowerCase().includes(query) || item.category.toLowerCase().includes(query);
      const matchesCategory = this.category() === 'All' || item.category === this.category();
      const matchesDiet = this.dietFilter() === 'All' || this.dietType(item) === this.dietFilter();
      const matchesPrice = this.maxPrice() === null || item.price <= this.maxPrice()!;
      const matchesRating = this.minRating() === null || item.rating >= this.minRating()!;
      const matchesEta = this.maxEta() === null || (item.prepMinutes || 0) <= this.maxEta()!;
      return matchesQuery && matchesCategory && matchesDiet && matchesPrice && matchesRating && matchesEta;
    });
    const sorted = [...items];
    if (this.sortBy() === 'price-low') sorted.sort((a, b) => a.price - b.price);
    if (this.sortBy() === 'price-high') sorted.sort((a, b) => b.price - a.price);
    if (this.sortBy() === 'fastest') sorted.sort((a, b) => (a.prepMinutes || 0) - (b.prepMinutes || 0));
    if (this.sortBy() === 'popular') sorted.sort((a, b) => b.rating - a.rating);
    return sorted;
  });
  readonly visibleMenu = computed(() => this.filteredMenu().slice(0, this.visibleCount()));

  constructor(private menuService: MenuService, public cart: CartService, private route: ActivatedRoute) {
    this.menuService.getMenu().subscribe((items) => this.menuItems.set(items));
    this.route.queryParamMap.subscribe((params) => this.category.set(params.get('category') || 'All'));
    this.cart.refreshCart().subscribe({ error: () => this.cart.reset() });
    try {
      const saved = JSON.parse(localStorage.getItem('twiggy-favourites') || '[]') as string[];
      this.favourites.set(new Set(saved));
    } catch {
      this.favourites.set(new Set());
    }
  }

  addToCart(item: FoodItem): void { this.cart.addItem(item.id, 1).subscribe(); }
  loadMore(): void { this.visibleCount.update((count) => count + 24); }
  selectCategory(category: string): void { this.category.set(category); this.visibleCount.set(24); }
  clearFilters(): void {
    this.search.set('');
    this.category.set('All');
    this.dietFilter.set('All');
    this.maxPrice.set(null);
    this.minRating.set(null);
    this.maxEta.set(null);
    this.sortBy.set('popular');
    this.visibleCount.set(24);
  }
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
  toggleFavourite(itemId: string): void {
    this.favourites.update((current) => {
      const next = new Set(current);
      next.has(itemId) ? next.delete(itemId) : next.add(itemId);
      localStorage.setItem('twiggy-favourites', JSON.stringify([...next]));
      return next;
    });
  }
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
