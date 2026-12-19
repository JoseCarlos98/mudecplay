import { DestroyRef, inject, Injectable, NgZone, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, catchError, defer, finalize, map, of, shareReplay, tap } from 'rxjs';
import { AuthUser, LoginResponse } from '../interfaces/auth.interface';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private snackBar = inject(MatSnackBar);
  private destroyRef = inject(DestroyRef);
  private ngZone = inject(NgZone);

  private readonly TOKEN_KEY = 'mudecplay_token';
  private readonly USER_KEY = 'mudecplay_user';
  private readonly MAX_TIMEOUT = 2_147_483_647;
  private expirationTimer: ReturnType<typeof setTimeout> | undefined;
  private sessionRecovery: { token: string; result$: Observable<boolean> } | null = null;

  currentUser = signal<AuthUser | null>(null);
  isLoggedIn = computed(() => !!this.currentUser() && this.isTokenValid(this.getToken()));

  constructor() {
    window.addEventListener('storage', this.onStorage);
    window.addEventListener('focus', this.onResume);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.destroyRef.onDestroy(() => {
      this.clearExpirationTimer();
      window.removeEventListener('storage', this.onStorage);
      window.removeEventListener('focus', this.onResume);
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    });

    const token = this.getToken();
    if (!token) return;

    // No hidratar un usuario cuya sesión ya venció. El guard puede limpiar
    // la sesión durante la navegación inicial; el timer cubre las demás rutas.
    this.scheduleExpiration(token);
    if (!this.isTokenValid(token)) return;

    const storedUser = localStorage.getItem(this.USER_KEY);
    if (storedUser) {
      try {
        const user: unknown = JSON.parse(storedUser);
        if (this.isAuthUser(user)) {
          this.currentUser.set(user);
          return;
        }
      } catch {
        // Si el usuario almacenado está dañado, recuperarlo desde /auth/me.
      }
    }

    // Esperar a que Angular termine de crear AuthService antes de usar HTTP.
    // El interceptor también inyecta este servicio.
    queueMicrotask(() => {
      if (this.getToken() === token && this.isTokenValid(token) && !this.currentUser()) {
        this.ensureSessionReady().subscribe();
      }
    });
  }

  /**
   * Valida la sesión inmediatamente cuando el usuario ya está cargado.
   * Si falta, todos los guards comparten una recuperación para el token vigente.
   */
  ensureSessionReady(): Observable<boolean> {
    return defer(() => {
      const token = this.getToken();
      if (!token || !this.validateSession(false)) return of(false);
      if (this.isAuthUser(this.currentUser())) return of(true);

      if (this.sessionRecovery?.token === token) {
        return this.sessionRecovery.result$;
      }

      const result$: Observable<boolean> = this.me().pipe(
        map(() => {
          // Una sesión cerrada o reemplazada no se puede recuperar con datos viejos.
          if (this.getToken() !== token || !this.validateSession(false)) return false;
          if (this.isAuthUser(this.currentUser())) return true;

          // No autorizar una respuesta sin la estructura esperada del usuario.
          this.logout();
          return false;
        }),
        finalize(() => {
          if (this.sessionRecovery?.result$ === result$) {
            this.sessionRecovery = null;
          }
        }),
        // Si una navegación se cancela, la siguiente puede esperar la misma petición.
        shareReplay({ bufferSize: 1, refCount: false }),
      );

      this.sessionRecovery = { token, result$ };
      return result$;
    });
  }

  private isAuthUser(value: unknown): value is AuthUser {
    if (!value || typeof value !== 'object') return false;
    const user = value as Partial<AuthUser>;
    return typeof user.id === 'number' && Number.isInteger(user.id) && user.id > 0
      && typeof user.name === 'string'
      && typeof user.lastName === 'string'
      && typeof user.email === 'string'
      && Array.isArray(user.roles)
      && user.roles.every((role) => typeof role === 'string');
  }

  login(email: string, password: string): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(`${environment.apiUrl}/auth/login`, { email, password })
      .pipe(
        tap((res) => {
          localStorage.setItem(this.TOKEN_KEY, res.access_token);
          localStorage.setItem(this.USER_KEY, JSON.stringify(res.user));
          this.currentUser.set(res.user);
          this.scheduleExpiration(res.access_token);
        }),
      );
  }

  me(): Observable<AuthUser> {
    const token = this.getToken();
    return this.http.get<AuthUser>(`${environment.apiUrl}/auth/me`).pipe(
      tap((user) => {
        // Una respuesta antigua no debe restaurar una sesión cerrada.
        if (!token || this.getToken() !== token || !this.isTokenValid(token)) return;
        if (!this.isAuthUser(user)) return;
        this.currentUser.set(user);
        localStorage.setItem(this.USER_KEY, JSON.stringify(user));
      }),
      catchError(() => {
        // El interceptor puede haber cerrado ya la sesión por un 401.
        if (token && this.getToken() === token) this.logout();
        return of(null as any);
      }),
    );
  }

  logout(): void {
    this.clearSession();
    this.redirectToLogin();
  }

  getToken(): string | null {
    return localStorage.getItem(this.TOKEN_KEY);
  }

  /** Validación de vigencia local; la firma sigue validándose en el backend. */
  validateSession(redirect = true): boolean {
    const token = this.getToken();
    if (!token) return false;
    if (this.isTokenValid(token)) return true;

    this.invalidateSession(token, 'Tu sesión ha expirado. Vuelve a iniciar sesión.', redirect);
    return false;
  }

  /** Solo la petición o el timer de la sesión vigente pueden cerrarla. */
  invalidateSession(
    expectedToken: string | null,
    message: string,
    redirect = true,
  ): void {
    if (!expectedToken || this.getToken() !== expectedToken) return;

    // Limpiar primero: las respuestas 401 concurrentes ya no encontrarán el token.
    this.clearSession();
    this.snackBar.open(message, '', {
      horizontalPosition: 'end',
      verticalPosition: 'top',
      duration: 6000,
      panelClass: ['snackbar-error'],
    });
    if (redirect) this.redirectToLogin();
  }

  private getExpirationMs(token: string): number | null {
    try {
      const parts = token.split('.');
      if (parts.length !== 3 || parts.some((part) => !part)) return null;
      const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
      const payload = JSON.parse(atob(padded)) as { exp?: unknown } | null;
      if (typeof payload?.exp !== 'number' || !Number.isFinite(payload.exp)) return null;
      const expiresAt = payload.exp * 1000;
      return Number.isSafeInteger(expiresAt) ? expiresAt : null;
    } catch {
      return null;
    }
  }

  private isTokenValid(token: string | null): boolean {
    if (!token) return false;
    const expiresAt = this.getExpirationMs(token);
    return expiresAt !== null && expiresAt > Date.now();
  }

  private scheduleExpiration(token: string): void {
    this.clearExpirationTimer();
    const expiresAt = this.getExpirationMs(token);
    const delay = expiresAt === null ? 0 : Math.max(0, expiresAt - Date.now());

    // Un timer de 24 h no debe mantener Angular esperando tareas pendientes.
    this.expirationTimer = this.ngZone.runOutsideAngular(() =>
      setTimeout(() => {
        this.expirationTimer = undefined;
        if (this.getToken() !== token) return;
        // Un timer puede despertar antes (límite del navegador) o después
        // (pestaña suspendida). Siempre comprobar exp contra la hora real.
        if (this.isTokenValid(token)) {
          this.scheduleExpiration(token);
        } else {
          this.ngZone.run(() => this.invalidateSession(
            token,
            'Tu sesión ha expirado. Vuelve a iniciar sesión.',
          ));
        }
      }, Math.min(delay, this.MAX_TIMEOUT)),
    );
  }

  private clearExpirationTimer(): void {
    if (this.expirationTimer !== undefined) {
      clearTimeout(this.expirationTimer);
      this.expirationTimer = undefined;
    }
  }

  private clearSession(): void {
    this.sessionRecovery = null;
    this.clearExpirationTimer();
    localStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.USER_KEY);
    this.currentUser.set(null);
  }

  private redirectToLogin(): void {
    if (this.router.url !== '/login') {
      void this.router.navigateByUrl('/login', { replaceUrl: true });
    }
  }

  private onResume = (): void => {
    if (this.validateSession()) {
      const token = this.getToken();
      if (token) this.scheduleExpiration(token);
    }
  };

  private onVisibilityChange = (): void => {
    if (document.visibilityState === 'visible') this.onResume();
  };

  private onStorage = (event: StorageEvent): void => {
    if (
      event.storageArea !== localStorage ||
      (event.key !== this.TOKEN_KEY && event.key !== null)
    ) {
      return;
    }

    if (!this.getToken()) {
      this.clearExpirationTimer();
      this.currentUser.set(null);
      this.redirectToLogin();
      return;
    }

    // Mantener la sincronización entre pestañas existente al cambiar de sesión.
    window.location.reload();
  };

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
