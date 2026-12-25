import { inject } from '@angular/core';
import { RedirectFunction, Router, UrlTree } from '@angular/router';
import { map, Observable } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { resolveHomeRoute, resolveTreasuryHomeRoute } from '../helpers/home-route';

function resolveRedirect(
  resolveRoute: (roles: readonly string[] | null | undefined) => string | null,
): Observable<UrlTree> {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.ensureSessionReady().pipe(
    map((ready) => {
      if (!ready) return router.parseUrl('/login');
      return router.parseUrl(resolveRoute(auth.currentUser()?.roles) ?? '/unauthorized');
    }),
  );
}

export const homeRedirect: RedirectFunction = () => resolveRedirect(resolveHomeRoute);

export const treasuryHomeRedirect: RedirectFunction = () =>
  resolveRedirect(resolveTreasuryHomeRoute);
