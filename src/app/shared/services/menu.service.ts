import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { FoodItem } from '../models/food.model';

@Injectable({ providedIn: 'root' })
export class MenuService {
  constructor(private http: HttpClient) {}

  getMenu(): Observable<FoodItem[]> {
    return this.http.get<FoodItem[]>('/api/menu');
  }

  getMenuItem(id: string): Observable<FoodItem> {
    return this.http.get<FoodItem>(`/api/menu/${id}`);
  }

  updateMenuItem(id: string, update: Partial<FoodItem>): Observable<FoodItem> {
    return this.http.patch<FoodItem>(`/api/menu/${id}`, update);
  }

  getCategories(): string[] {
    return ['All', 'Breakfast', 'Lunch', 'Snacks', 'Drinks'];
  }
}
