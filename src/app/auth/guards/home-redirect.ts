import { inject } from '@angular/core';
import { RedirectFunction, Router, UrlTree } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { resolveHomeRoute, resolveTreasuryHomeRoute } from '../helpers/home-route';

function resolveRedirect(
  resolveRoute: (roles: readonly string[] | null | undefined) => string | null,
): UrlTree {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.validateSession(false)) {
    return router.parseUrl('/login');
  }

  return router.parseUrl(resolveRoute(auth.currentUser()?.roles) ?? '/unauthorized');
}

export const homeRedirect: RedirectFunction = () => resolveRedirect(resolveHomeRoute);

export const treasuryHomeRedirect: RedirectFunction = () =>
  resolveRedirect(resolveTreasuryHomeRoute);
