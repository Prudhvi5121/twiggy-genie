import { Component, signal, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../shared/services/auth.service';
import { CartService } from '../../shared/services/cart.service';
import { apiUrl } from '../../core/api-url';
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
  message = signal('');
  loading = signal(false);
  cartLoading = signal(true);
  conversationId: string | null = null;
  conversationError = signal('');
  cartError = signal('');
  private readonly welcomeMessage = 'Tell me a dish, budget, or diet. I’ll find options and can add your choice to the cart.';
  messages = signal<Array<{ role: 'assistant' | 'user'; text: string; trace?: any[]; isError?: boolean }>>([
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
  placeholderImage = 'assets/images/placeholder.png';

  constructor(
    public auth: AuthService,
    private http: HttpClient,
    public cart: CartService
  ) {
    this.restoreConversation();
    this.refreshCart();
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
    this.scrollToLatest();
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
    this.http.get<any>(apiUrl(`/api/agent/conversations/${encodeURIComponent(savedId)}`)).subscribe({
      next: (conversation) => {
        const latest = this.messages();
        const restored = conversation.messages.length
          ? conversation.messages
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

  addDish(dishId: string): void {
    this.cart.addItem(dishId).subscribe({
      next: () => {
        this.messages.update((messages) => [...messages, {
          role: 'assistant',
          text: `${dishId} was added to your cart.`
        }]);
      },
      error: (error) => {
        this.cartError.set(this.getErrorMessage(error, 'Unable to add that dish.'));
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
