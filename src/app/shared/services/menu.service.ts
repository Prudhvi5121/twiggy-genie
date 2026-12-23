import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { FoodItem } from '../models/food.model';
import { apiUrl } from '../../core/api-url';

@Injectable({ providedIn: 'root' })
export class MenuService {
  constructor(private http: HttpClient) {}

  getMenu(): Observable<FoodItem[]> {
    return this.http.get<FoodItem[]>(apiUrl('/api/menu'));
  }

  getMenuItem(id: string): Observable<FoodItem> {
    return this.http.get<FoodItem>(apiUrl(`/api/menu/${id}`));
  }

  updateMenuItem(id: string, update: Partial<FoodItem>): Observable<FoodItem> {
    return this.http.patch<FoodItem>(apiUrl(`/api/menu/${id}`), update);
  }

  getCategories(): string[] {
    return ['All', 'Breakfast', 'Lunch', 'Snacks', 'Drinks'];
  }
}
