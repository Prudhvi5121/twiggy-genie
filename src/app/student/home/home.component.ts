import { Component, computed, signal, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { MenuService } from '../../shared/services/menu.service';
import { AuthService } from '../../shared/services/auth.service';
import { CartService } from '../../shared/services/cart.service';
import { apiUrl } from '../../core/api-url';
import { FoodItem } from '../../shared/models/food.model';
import { InrCurrencyPipe } from '../../shared/pipes/currency-inr.pipe';
import { FoodImageComponent } from '../../shared/components/food-image/food-image.component';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterModule, InrCurrencyPipe, FoodImageComponent],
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
  conversationId: string | null = null;
  cartError = signal('');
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
    this.restoreConversation();
    this.cart.refreshCart().subscribe({
      error: (error) => this.cartError.set(error.error?.error || 'Unable to load your live cart.')
    });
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
    this.conversationId ||= this.createId();
    localStorage.setItem(this.conversationStorageKey(), this.conversationId);
    this.http.post<any>(apiUrl('/api/agent/chat'), {
      message: text,
      conversationId: this.conversationId,
      requestId: this.createId()
    }).subscribe({
      next: (result) => {
        this.conversationId = result.conversationId;
        localStorage.setItem(this.conversationStorageKey(), result.conversationId);
        this.messages.update((messages) => [...messages, {
          role: 'assistant',
          text: result.message,
          trace: result.trace
        }]);
        this.loading.set(false);
        this.cart.refreshCart().subscribe({
          error: (error) => this.cartError.set(error.error?.error || 'Chat completed, but the live cart could not be refreshed.')
        });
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

  private conversationStorageKey(): string {
    return `twiggy-genie-conversation:${this.auth.currentUserValue?.id || 'guest'}`;
  }

  private createId(): string {
    return globalThis.crypto?.randomUUID?.() ||
      'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
        const random = Math.random() * 16 | 0;
        return (character === 'x' ? random : (random & 0x3 | 0x8)).toString(16);
      });
  }

  private restoreConversation(): void {
    const savedId = localStorage.getItem(this.conversationStorageKey());
    if (!savedId) return;
    this.conversationId = savedId;
    this.http.get<any>(apiUrl(`/api/agent/conversations/${encodeURIComponent(savedId)}`)).subscribe({
      next: (conversation) => {
        const latest = this.messages();
        const restored = conversation.messages.length
          ? conversation.messages
          : [{ role: 'assistant' as const, text: 'Tell me what you feel like eating. I’ll search, check your dietary preferences and allergens, and prepare a safe cart.' }];
        this.messages.set(latest.length > 1 ? [...restored, ...latest.slice(1)] : restored);
        this.scrollToLatest();
      },
      error: (error) => {
        if (error.status === 404) {
          localStorage.removeItem(this.conversationStorageKey());
          this.conversationId = null;
        } else {
          this.cartError.set(error.error?.error || 'Unable to restore the previous conversation.');
        }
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
        this.cartError.set(error.error?.error || 'Unable to add that dish.');
      }
    });
  }

  changeQuantity(dishId: string, quantity: number): void {
    this.cart.updateQuantity(dishId, quantity).subscribe({
      error: (error) => this.cartError.set(error.error?.error || 'Unable to update the cart quantity.')
    });
  }

  removeDish(dishId: string): void {
    this.cart.removeItem(dishId).subscribe({
      error: (error) => this.cartError.set(error.error?.error || 'Unable to remove that dish.')
    });
  }

  preview(): void {
    this.message.set('Preview my order');
    this.send();
  }

  logout(): void {
    this.auth.logout();
  }
}
