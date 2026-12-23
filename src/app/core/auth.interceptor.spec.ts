import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../shared/services/auth.service';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    localStorage.setItem('twiggy_token', 'stale-token');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([])
      ]
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.removeItem('twiggy_token');
    localStorage.removeItem('twiggy_user');
  });

  it('invalidates a saved session when the backend no longer has its user', () => {
    const auth = TestBed.inject(AuthService);
    const invalidateSession = spyOn(auth, 'invalidateSession');
    TestBed.inject(HttpClient).get('/api/profile').subscribe({ error: () => undefined });

    const request = httpTesting.expectOne('/api/profile');
    expect(request.request.headers.get('Authorization')).toBe('Bearer stale-token');
    request.flush({ error: 'Invalid user' }, { status: 401, statusText: 'Unauthorized' });

    expect(invalidateSession).toHaveBeenCalledOnceWith('stale-token');
  });

  it('does not send a stale token on login requests', () => {
    const auth = TestBed.inject(AuthService);
    const invalidateSession = spyOn(auth, 'invalidateSession');
    TestBed.inject(HttpClient).post('/api/auth/login', {}).subscribe({ error: () => undefined });

    const request = httpTesting.expectOne('/api/auth/login');
    expect(request.request.headers.has('Authorization')).toBeFalse();
    request.flush({ error: 'Invalid credentials' }, { status: 401, statusText: 'Unauthorized' });

    expect(invalidateSession).not.toHaveBeenCalled();
  });
});
