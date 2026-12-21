export interface FoodItem {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  rating: number;
  image: string;
  availability: boolean;
  isSpecial?: boolean;
  vegType?: string;
  prepMinutes?: number;
}

export interface CartItem extends FoodItem {
  /** The menu_items primary key. `id` is the cart-row primary key. */
  itemId?: string;
  quantity: number;
}
