import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';

const foodPhotos: Array<[RegExp, string]> = [
  [/\b(dosa|idli|uttapam|sambar|vada|upma)\b/i, 'dosa.jpg'],
  [/\b(fried rice)\b/i, 'fried-rice.jpg'],
  [/\b(biryani|biriyani|pulao)\b/i, 'indian-biryani.jpg'],
  [/\b(pizza|flatbread)\b/i, 'pizza.jpg'],
  [/\b(burger|hamburger)\b/i, 'burger.jpg'],
  [/\b(noodle|chow mein|hakka|manchurian|momo|dumpling)\b/i, 'noodles.jpg'],
  [/\b(fish|seafood|crab|prawn|shrimp)\b/i, 'seafood.jpg'],
  [/\b(fry|fries|potato)\b/i, 'fries.jpg'],
  [/\b(samosa|chaat|pakora|pakoda)\b/i, 'samosa.jpg'],
  [/\b(smoothie|shake|lassi|juice|milkshake)\b/i, 'smoothie.jpg'],
  [/\b(cocktail|mocktail|drink|beverage|coffee|tea)\b/i, 'cocktail.jpg'],
  [/\b(cake|brownie|chocolate|ice cream|icecream|desserts?|sweets?|jamun|rasmalai)\b/i, 'chocolate-dessert.jpg'],
  [/\b(salad)\b/i, 'salad.jpg'],
  [/\b(grill|tandoor|kebab|kabab|tikka|chicken|fish|meat)\b/i, 'grilled-chicken.jpg'],
  [/\b(pancake|waffle|french toast|omelette|omelet)\b/i, 'pancakes.jpg'],
  [/\b(paneer|butter masala|makhani)\b/i, 'paneer-curry.jpg'],
  [/\b(curry|masala|dal|daal|thali|indian|roti|naan|paratha|bhaji|khichdi)\b/i, 'indian-meal.jpg'],
  [/\b(roll|wrap|sandwich|frankie)\b/i, 'grilled-food.jpg'],
  [/\b(chinese)\b/i, 'noodles.jpg'],
  [/\b(breakfast)\b/i, 'pancakes.jpg']
];

@Component({
  selector: 'app-food-image',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="food-photo" [class.photo-loaded]="loaded" [class.photo-failed]="failed">
      <div class="photo-skeleton" aria-hidden="true"></div>
      <img
        *ngIf="!failed"
        [src]="source"
        [alt]="name"
        [attr.loading]="loading"
        decoding="async"
        (load)="loaded = true"
        (error)="failed = true"
      />
      <div *ngIf="failed" class="photo-fallback" role="img" [attr.aria-label]="name">
        <span aria-hidden="true">🍽️</span>
        <strong>{{ name }}</strong>
      </div>
    </div>
  `,
  styleUrls: ['./food-image.component.scss']
})
export class FoodImageComponent {
  @Input({ required: true }) name = '';
  @Input() category = '';
  @Input() image = '';
  @Input() loading: 'lazy' | 'eager' = 'lazy';

  loaded = false;
  failed = false;

  get source(): string {
    if (this.image) return this.image;
    const text = `${this.name} ${this.category}`;
    const match = foodPhotos.find(([pattern]) => pattern.test(text));
    return `/food-photos/${match?.[1] ?? 'vegetable-curry.jpg'}`;
  }
}
