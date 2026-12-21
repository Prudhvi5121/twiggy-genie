import { inject } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { AuthService } from '../shared/services/auth.service';

export const guestGuard: CanMatchFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.isLoggedIn()) {
    const user = auth.currentUserValue;
    const redirectPath = user?.role === 'owner' ? '/owner/dashboard' : '/student';
    router.navigate([redirectPath]);
    return false;
  }

  return true;
};
