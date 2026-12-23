import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../shared/services/auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const isAuthRequest = /\/api\/auth\/(login|demo|register)(?:\?|$)/.test(req.url);
  const token = isAuthRequest ? null : auth.authToken;
  const headers = token ? req.headers.set('Authorization', `Bearer ${token}`) : req.headers;
  const authReq = req.clone({ headers });
  return next(authReq).pipe(catchError((error: unknown) => {
    const message = error instanceof HttpErrorResponse ? error.error?.error : null;
    if (token && error instanceof HttpErrorResponse && error.status === 401 &&
        (message === 'Invalid user' || message === 'Invalid or expired bearer token')) {
      auth.invalidateSession(token);
    }
    return throwError(() => error);
  }));
};
