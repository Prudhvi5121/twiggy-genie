import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from '../shared/services/auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const token = auth.authToken;
  const headers = token ? req.headers.set('Authorization', `Bearer ${token}`) : req.headers;
  const authReq = req.clone({ headers });
  return next(authReq);
};
