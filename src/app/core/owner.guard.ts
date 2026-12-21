import { inject } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { AuthService } from '../shared/services/auth.service';

export const ownerGuard: CanMatchFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const user = auth.currentUserValue;
  if (!user || user.role !== 'owner') {
    router.navigate(['/login']);
    return false;
  }
  return true;
};
