import type { RoleCode } from '../../../auth/interfaces/auth.interface';

// Rutas existentes. La agrupación es únicamente de navegación, no de acceso.
export const TREASURY_BANK_MOVEMENTS_ROUTE = '/tesoreria/movimientos-bancarios';
export const TREASURY_BANK_IMPORTS_ROUTE = '/tesoreria/importaciones';
export const TREASURY_BANK_UPLOAD_ROUTE = '/tesoreria/cargar-movimientos';
export const TREASURY_IMPORT_RESULT_NAVIGATION = 'treasury-import-result';

// Mismos roles que las rutas anteriores. ADMIN_GENERAL conserva acceso
// por rolesGuard y PermissionsService, sin agregar permisos a otros roles.
export const TREASURY_BANK_MOVEMENTS_ROLES: RoleCode[] = [
  'TESORERIA_MOVIMIENTOS_BANCARIOS_CONSULTOR',
  'TESORERIA_MOVIMIENTOS_BANCARIOS_IMPORTADOR',
  'TESORERIA_CUENTAS_POR_COBRAR_EDITOR',
];
export const TREASURY_BANK_IMPORTS_ROLES: RoleCode[] = [
  'TESORERIA_MOVIMIENTOS_BANCARIOS_CONSULTOR',
  'TESORERIA_MOVIMIENTOS_BANCARIOS_IMPORTADOR',
];
export const TREASURY_BANK_UPLOAD_ROLES: RoleCode[] = [
  'TESORERIA_MOVIMIENTOS_BANCARIOS_IMPORTADOR',
];

export type TreasuryBankTabId = 'movimientos' | 'importaciones';

export interface TreasuryBankTabConfig {
  id: TreasuryBankTabId;
  route: string;
  label: string;
  icon: string;
  roles: RoleCode[];
}

export const TREASURY_BANK_TABS: TreasuryBankTabConfig[] = [
  {
    id: 'movimientos',
    label: 'Movimientos',
    icon: 'receipt_long',
    route: TREASURY_BANK_MOVEMENTS_ROUTE,
    roles: TREASURY_BANK_MOVEMENTS_ROLES,
  },
  {
    id: 'importaciones',
    label: 'Historial de importaciones',
    icon: 'history',
    route: TREASURY_BANK_IMPORTS_ROUTE,
    roles: TREASURY_BANK_IMPORTS_ROLES,
  },
];

// Solo para identificar la opción activa del sidebar; no redirige ninguna URL.
export function treasuryBankMenuPath(path: string): string {
  return [TREASURY_BANK_UPLOAD_ROUTE, TREASURY_BANK_IMPORTS_ROUTE].some(
    route => path === route || path.startsWith(route + '/'),
  ) ? TREASURY_BANK_MOVEMENTS_ROUTE : path;
}

// No aceptar URLs externas ni rutas arbitrarias en el regreso del formulario.
export function treasuryBankReturnRoute(origin: string | null): string {
  return origin === 'importaciones'
    ? TREASURY_BANK_IMPORTS_ROUTE
    : TREASURY_BANK_MOVEMENTS_ROUTE;
}
