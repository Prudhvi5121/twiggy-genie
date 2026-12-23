import { Component, signal, computed, ViewChild, ElementRef, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../shared/services/auth.service';
import { CartService } from '../../shared/services/cart.service';
import { apiUrl } from '../../core/api-url';
import { InrCurrencyPipe } from '../../shared/pipes/currency-inr.pipe';
import { FoodImageComponent } from '../../shared/components/food-image/food-image.component';

interface FoodRecommendation {
  id: string;
  name: string;
  price: number;
  rating: number;
  etaMinutes: number;
  restaurant: {
    id: string;
    name: string;
    rating: number;
    deliveryEtaMinutes: number;
  };
}

interface ChatMessage {
  role: 'assistant' | 'user';
  text: string;
  dishes?: FoodRecommendation[];
  safetyWarnings?: string[];
  isError?: boolean;
}

interface ChatResponse {
  conversationId: string;
  message: string;
  dishes?: FoodRecommendation[];
  safetyWarnings?: string[];
}

const foodSafetyWarnings = [
  'Allergen data covers listed items only; ingredients and cross-contamination are not documented.',
  'Jain status is based on the explicit dataset flag, not ingredient verification.'
];

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterModule, InrCurrencyPipe, FoodImageComponent],
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.scss']
})
export class HomeComponent {
  @ViewChild('messageList') messageList?: ElementRef<HTMLDivElement>;
  @ViewChild('cartToggle') cartToggle?: ElementRef<HTMLButtonElement>;
  message = signal('');
  loading = signal(false);
  cartLoading = signal(true);
  addingDishId = signal<string | null>(null);
  smallScreen = signal(false);
  cartOpen = signal(false);
  conversationId: string | null = null;
  conversationError = signal('');
  cartError = signal('');
  hasStartedChat = computed(() => this.messages().some((message) => message.role === 'user'));
  private readonly welcomeMessage = 'Tell me a dish, budget, or diet. I’ll find options and can add your choice to the cart.';
  messages = signal<ChatMessage[]>([
    {
      role: 'assistant',
      text: this.welcomeMessage
    }
  ]);
  suggestions = [
    'Vegetarian meals under ₹300',
    'A spicy Jain meal',
    'Food ready in 30 minutes',
    'Show my cart'
  ];

  constructor(
    public auth: AuthService,
    private http: HttpClient,
    public cart: CartService
  ) {
    this.updateCartDrawerBreakpoint();
    this.restoreConversation();
    this.refreshCart();
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.updateCartDrawerBreakpoint();
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.smallScreen() && this.cartOpen()) this.closeCart();
  }

  private updateCartDrawerBreakpoint(): void {
    const isSmallScreen = typeof window !== 'undefined' &&
      window.matchMedia('(max-width: 1052px)').matches;
    this.smallScreen.set(isSmallScreen);
    if (!isSmallScreen) this.cartOpen.set(false);
  }

  toggleCart(): void {
    this.cartOpen.update((open) => !open);
  }

  closeCart(): void {
    this.cartOpen.set(false);
    this.cartToggle?.nativeElement.focus();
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
    this.scrollToLatest();
    this.conversationId ||= this.createId();
    localStorage.setItem(this.conversationStorageKey(), this.conversationId);
    this.http.post<ChatResponse>(apiUrl('/api/agent/chat'), {
      message: text,
      conversationId: this.conversationId,
      requestId: this.createId()
    }).subscribe({
      next: (result) => {
        this.conversationId = result.conversationId;
        localStorage.setItem(this.conversationStorageKey(), result.conversationId);
        const hasFoodResults = Boolean(result.dishes?.length);
        this.messages.update((messages) => [...messages, {
          role: 'assistant',
          text: result.message,
          ...(hasFoodResults
            ? {
              dishes: result.dishes,
              safetyWarnings: result.safetyWarnings?.length
                ? result.safetyWarnings
                : foodSafetyWarnings
            }
            : {})
        }]);
        this.loading.set(false);
        this.refreshCart();
        this.scrollToLatest();
      },
      error: (error) => {
        this.messages.update((messages) => [...messages, {
          role: 'assistant',
          text: this.getErrorMessage(error, 'I could not send that. Please try again.'),
          isError: true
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
    this.http.get<{ messages: ChatMessage[] }>(
      apiUrl(`/api/agent/conversations/${encodeURIComponent(savedId)}`)
    ).subscribe({
      next: (conversation) => {
        const latest = this.messages();
        const restored = conversation.messages.length
          ? conversation.messages.map((savedMessage) => savedMessage.dishes?.length
            ? {
              ...savedMessage,
              safetyWarnings: savedMessage.safetyWarnings?.length
                ? savedMessage.safetyWarnings
                : foodSafetyWarnings
            }
            : savedMessage)
          : [{ role: 'assistant' as const, text: this.welcomeMessage }];
        this.messages.set(latest.length > 1 ? [...restored, ...latest.slice(1)] : restored);
        this.scrollToLatest();
      },
      error: (error) => {
        if (error.status === 404) {
          localStorage.removeItem(this.conversationStorageKey());
          this.conversationId = null;
        } else {
          this.conversationError.set(
            this.getErrorMessage(error, 'Unable to restore the previous conversation.')
          );
        }
      }
    });
  }

  private refreshCart(): void {
    this.cartLoading.set(true);
    this.cartError.set('');
    this.cart.refreshCart().subscribe({
      next: () => this.cartLoading.set(false),
      error: (error) => {
        this.cartLoading.set(false);
        this.cartError.set(this.getErrorMessage(error, 'Could not load your cart. Please try again.'));
      }
    });
  }

  private getErrorMessage(error: HttpErrorResponse, fallback: string): string {
    const message = error.error?.error;
    return typeof message === 'string' && message.trim() ? message : fallback;
  }

  private scrollToLatest(): void {
    setTimeout(() => {
      const element = this.messageList?.nativeElement;
      if (element) element.scrollTo({ top: element.scrollHeight, behavior: 'smooth' });
    });
  }

  addDish(dishId: string, dishName: string): void {
    if (this.addingDishId()) return;
    this.addingDishId.set(dishId);
    this.cart.addItem(dishId).subscribe({
      next: () => {
        this.messages.update((messages) => [...messages, {
          role: 'assistant',
          text: `${dishName} was added to your cart.`
        }]);
        this.addingDishId.set(null);
      },
      error: (error) => {
        this.cartError.set(this.getErrorMessage(error, 'Unable to add that dish.'));
        this.addingDishId.set(null);
      }
    });
  }

  changeQuantity(dishId: string, quantity: number): void {
    this.cart.updateQuantity(dishId, quantity).subscribe({
      error: (error) => this.cartError.set(this.getErrorMessage(error, 'Unable to update the cart quantity.'))
    });
  }

  removeDish(dishId: string): void {
    this.cart.removeItem(dishId).subscribe({
      error: (error) => this.cartError.set(this.getErrorMessage(error, 'Unable to remove that dish.'))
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
