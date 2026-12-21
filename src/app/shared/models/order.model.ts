import { CartItem } from './food.model';

export type OrderStatus = 'Pending' | 'Accepted' | 'Preparing' | 'Ready' | 'Completed' | 'Rejected';

export interface Order {
  id: string;
  items: CartItem[];
  studentName: string;
  studentEmail: string;
  status: OrderStatus;
  total: number;
  paymentMethod: 'Pay at Stall' | 'Online';
  createdAt: string;
  pickupCode: string;
  stallName: string;
  rating?: number;
  review?: string;
}
