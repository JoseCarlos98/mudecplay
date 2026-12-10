import { inject, Injectable, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, catchError, of, tap } from 'rxjs';
import { AuthUser, LoginResponse } from '../interfaces/auth.interface';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  // Cambia keys para MudecPlay
  private readonly TOKEN_KEY = 'mudecplay_token';
  private readonly USER_KEY = 'mudecplay_user';

  currentUser = signal<AuthUser | null>(null);
  isLoggedIn = computed(() => !!this.getToken() && !!this.currentUser());

  constructor() {
    window.addEventListener('storage', (event) => {
      if (
        event.storageArea !== localStorage ||
        (event.key !== this.TOKEN_KEY && event.key !== null)
      ) {
        return;
      }

      if (!this.getToken()) {
        this.currentUser.set(null);
        void this.router.navigateByUrl('/login');
        return;
      }

      window.location.reload();
    });

    const token = this.getToken();
    const storedUser = localStorage.getItem(this.USER_KEY);

    if (token && storedUser) {
      this.currentUser.set(JSON.parse(storedUser) as AuthUser);
      return;
    }

    if (token) {
      this.me().subscribe();
    }
  }

  login(email: string, password: string): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(`${environment.apiUrl}/auth/login`, { email, password })
      .pipe(
        tap((res) => {
          localStorage.setItem(this.TOKEN_KEY, res.access_token);
          localStorage.setItem(this.USER_KEY, JSON.stringify(res.user));
          this.currentUser.set(res.user);
        }),
      );
  }

  me(): Observable<AuthUser> {
    return this.http.get<AuthUser>(`${environment.apiUrl}/auth/me`).pipe(
      tap((user) => {
        this.currentUser.set(user);
        localStorage.setItem(this.USER_KEY, JSON.stringify(user));
      }),
      catchError(() => {
        this.logout();
        return of(null as any);
      }),
    );
  }

  logout(): void {
    localStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.USER_KEY);
    this.currentUser.set(null);
    this.router.navigateByUrl('/login');
  }

  getToken(): string | null {
    return localStorage.getItem(this.TOKEN_KEY);
  }

  hasRole(role: string): boolean {
    const roles = this.currentUser()?.roles ?? [];
    return roles.includes('ADMIN_GENERAL') || roles.includes(role);
  }

  hasAnyRole(required: string[]): boolean {
    const roles = this.currentUser()?.roles ?? [];
    if (roles.includes('ADMIN_GENERAL')) return true;
    return required.some((r) => roles.includes(r));
  }

}
