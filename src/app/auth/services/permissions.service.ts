import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth.service';
import { RoleCode } from '../interfaces/auth.interface';

@Injectable({ providedIn: 'root' })
export class PermissionsService {
  private auth = inject(AuthService);

  get roles(): RoleCode[] {
    return (this.auth.currentUser()?.roles ?? []) as RoleCode[];
  }

  isAdmin(): boolean {
    return this.auth.hasRole('ADMIN_GENERAL');
  }

  hasRole(role: RoleCode): boolean {
    return this.auth.hasRole(role);
  }

  hasAnyRole(required: RoleCode[]): boolean {
    // Conservar el contrato: una lista vacía no exige ningún rol.
    if (!required?.length) return true;
    return this.auth.hasAnyRole(required);
  }
}
