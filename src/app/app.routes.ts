import { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';
import { guestGuard } from './core/guest.guard';
import { ownerGuard } from './core/owner.guard';
import { studentGuard } from './core/student.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: () => import('./landing/landing.component').then((m) => m.LandingComponent) },
  { path: 'login', canMatch: [guestGuard], loadComponent: () => import('./auth/login/login.component').then((m) => m.LoginComponent) },
  { path: 'register', canMatch: [guestGuard], loadComponent: () => import('./auth/register/register.component').then((m) => m.RegisterComponent) },
  { path: 'forgot-password', canMatch: [guestGuard], loadComponent: () => import('./auth/forgot-password/forgot-password.component').then((m) => m.ForgotPasswordComponent) },
  {
    path: 'student',
    canMatch: [studentGuard],
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./student/home/home.component').then((m) => m.HomeComponent) },
      { path: 'menu', loadComponent: () => import('./student/menu/menu.component').then((m) => m.MenuComponent) },
      { path: 'cart', loadComponent: () => import('./student/cart/cart.component').then((m) => m.CartComponent) },
      { path: 'checkout', loadComponent: () => import('./student/checkout/checkout.component').then((m) => m.CheckoutComponent) },
      { path: 'orders', loadComponent: () => import('./student/orders/orders.component').then((m) => m.OrdersComponent) },
      { path: 'profile', loadComponent: () => import('./student/profile/profile.component').then((m) => m.ProfileComponent) }
    ]
  },
  {
    path: 'owner',
    canMatch: [ownerGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', loadComponent: () => import('./owner/dashboard/dashboard.component').then((m) => m.DashboardComponent) },
      { path: 'menu', loadComponent: () => import('./owner/menu/menu.component').then((m) => m.MenuComponent) },
      { path: 'orders', loadComponent: () => import('./owner/orders/orders.component').then((m) => m.OrdersComponent) }
    ]
  },
  { path: '**', redirectTo: '' }
];
