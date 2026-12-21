import { inject } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { AuthService } from '../shared/services/auth.service';

export const studentGuard: CanMatchFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const user = auth.currentUserValue;

  if (!auth.isLoggedIn()) {
    router.navigate(['/login']);
    return false;
  }

  if (!user || user.role !== 'student') {
    router.navigate(['/owner/dashboard']);
    return false;
  }

  return true;
};
