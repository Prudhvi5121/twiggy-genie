import { Component, computed, signal, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { MenuService } from '../../shared/services/menu.service';
import { AuthService } from '../../shared/services/auth.service';
import { CartService } from '../../shared/services/cart.service';
import { FoodItem } from '../../shared/models/food.model';
import { InrCurrencyPipe } from '../../shared/pipes/currency-inr.pipe';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterModule, InrCurrencyPipe],
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.scss']
})
export class HomeComponent {
  @ViewChild('messageList') messageList?: ElementRef<HTMLDivElement>;
  menuItems = signal<FoodItem[]>([]);
  search = signal('');
  selectedCategory = signal('All');
  message = signal('');
  loading = signal(false);
  messages = signal<Array<{ role: 'assistant' | 'user'; text: string; trace?: any[] }>>([
    {
      role: 'assistant',
      text: 'Tell me what you feel like eating. I’ll search, check your dietary preferences and allergens, and prepare a safe cart.'
    }
  ]);
  suggestions = [
    'Vegetarian food under ₹300',
    'A spicy Jain lunch',
    'Find something arriving in 30 minutes',
    'Show my cart'
  ];
  placeholderImage = 'assets/images/placeholder.png';

  get categories(): string[] {
    return ['All', ...this.menu.getCategories()];
  }

  featured = computed(() => this.menuItems().filter((item) => item.isSpecial));
  recommended = computed(() => this.menuItems().slice(0, 4));
  filteredMenu = computed(() => {
    const query = this.search().toLowerCase();
    return this.menuItems().filter((item) => {
      const matchesQuery = item.name.toLowerCase().includes(query) || item.description.toLowerCase().includes(query);
      const matchesCategory = this.selectedCategory() === 'All' || item.category === this.selectedCategory();
      return matchesQuery && matchesCategory;
    });
  });

  constructor(
    private menu: MenuService,
    public auth: AuthService,
    private http: HttpClient,
    public cart: CartService
  ) {
    this.menu.getMenu().subscribe((items) => this.menuItems.set(items));
    this.cart.refreshCart().subscribe({ error: () => undefined });
  }

  filterByCategory(category: string): void {
    this.selectedCategory.set(category);
  }

  onImageError(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (img && img.src !== this.placeholderImage) {
      img.src = this.placeholderImage;
      img.onerror = null;
    }
  }

  useSuggestion(prompt: string): void {
    this.message.set(prompt);
    this.send();
  }

  send(): void {
    const text = this.message().trim();
    if (!text || this.loading()) return;
    this.messages.update((messages) => [...messages, { role: 'user', text }]);
    this.message.set('');
    this.loading.set(true);
    this.http.post<any>('/api/agent/chat', { message: text }).subscribe({
      next: (result) => {
        this.messages.update((messages) => [...messages, {
          role: 'assistant',
          text: result.message,
          trace: result.trace
        }]);
        this.loading.set(false);
        this.cart.refreshCart().subscribe({ error: () => undefined });
        this.scrollToLatest();
      },
      error: (error) => {
        this.messages.update((messages) => [...messages, {
          role: 'assistant',
          text: error.error?.error || 'The Genie could not complete that request.'
        }]);
        this.loading.set(false);
        this.scrollToLatest();
      }
    });
  }

  private scrollToLatest(): void {
    setTimeout(() => {
      const element = this.messageList?.nativeElement;
      if (element) element.scrollTo({ top: element.scrollHeight, behavior: 'smooth' });
    });
  }

  addDish(dishId: string): void {
    this.cart.addItem(dishId).subscribe({
      next: () => {
        this.messages.update((messages) => [...messages, {
          role: 'assistant',
          text: `${dishId} was added to your cart.`
        }]);
      },
      error: (error) => {
        this.messages.update((messages) => [...messages, {
          role: 'assistant',
          text: error.error?.error || 'Unable to add that dish.'
        }]);
      }
    });
  }

  preview(): void {
    this.http.post<any>('/api/orders/preview', {}).subscribe({
      next: (preview) => {
        this.messages.update((messages) => [...messages, {
          role: 'assistant',
          text: `Preview ready: ₹${preview.total} payable. This is a 10-minute confirmation. Reply “confirm and place” to place the order.`,
          trace: [{ tool: 'preview_order', status: 'complete' }]
        }]);
      },
      error: (error) => {
        this.messages.update((messages) => [...messages, {
          role: 'assistant',
          text: error.error?.error || 'Unable to preview the order.'
        }]);
      }
    });
  }

  logout(): void {
    this.auth.logout();
  }
}
