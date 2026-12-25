import { inject } from '@angular/core';
import { CanActivateFn, Router, ActivatedRouteSnapshot } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../services/auth.service';

export const rolesGuard: CanActivateFn = (route: ActivatedRouteSnapshot) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const requiredRoles = (route.data?.['roles'] as string[] | undefined) ?? [];

  return auth.ensureSessionReady().pipe(
    map((ready) => {
      if (!ready) return router.parseUrl('/login');
      if (!requiredRoles.length) return true;

      // Conservar exactamente las reglas de acceso de la ruta.
      if (auth.hasRole('ADMIN_GENERAL') || auth.hasAnyRole(requiredRoles)) return true;
      return router.parseUrl('/unauthorized');
    }),
  );
};
