// Roles operativos delegables por USUARIOS_EDITOR. Los roles nuevos requieren revisión explícita.
const DELEGABLE_ROLES = new Set<string>([
  'GASTOS_EDITOR',
  'REPORTES_EMISOR',
  'PROVEEDORES_EDITOR',
  'PROYECTOS_EDITOR',
  'CLIENTES_EDITOR',
  'RESPONSABLES_EDITOR',
  'PRODUCTOS_EDITOR',
  'GASTOS_XML_IMPORTADOR',
  'CUENTAS_POR_COBRAR_EDITOR',
  'CUENTAS_POR_COBRAR_XML_IMPORTADOR',
  'AREAS_EDITOR',
  'AREAS_EMPLEADOS_EDITOR',
  'ASISTENCIA_EDITOR',
  'EMPLEADOS_EDITOR',
  'LLEGADAS_RETARDOS_EDITOR',
  'HORAS_EXTRAS_EDITOR',
  'PRESTAMOS_EDITOR',
  'NOMINA_EDITOR',
  'ALMACEN_EDITOR',
  'ORDENES_COMPRA_EDITOR',
  'ORDENES_COMPRA_TICKETS_SUBIDOR',
  'ORDENES_COMPRA_FOTOS_SIN_GASTO_EDITOR',
  'TESORERIA_CUENTAS_BANCARIAS_EDITOR',
  'TESORERIA_MOVIMIENTOS_BANCARIOS_IMPORTADOR',
  'TESORERIA_MOVIMIENTOS_BANCARIOS_CONSULTOR',
  'TESORERIA_CUENTAS_POR_PAGAR_EDITOR',
  'TESORERIA_CUENTAS_POR_COBRAR_EDITOR',
  'TESORERIA_FLUJO_EFECTIVO_CONSULTOR',
  'TESORERIA_REPORTES_EMISOR',
  'ACCESO_HORARIO_LABORAL',
  'HOMOLOGACION_GASTOS_EDITOR',
  'HORAS_EXTRA_AUTORIZADOR',
  'COMPENSACIONES_EDITOR',
]);

const SCHEDULE_ROLE = 'ACCESO_HORARIO_LABORAL';

export function canManageUserRoles(actorRoles: readonly string[]): boolean {
  return actorRoles.includes('ADMIN_GENERAL') || actorRoles.includes('USUARIOS_EDITOR');
}

export function canManageTargetRoles(
  actorRoles: readonly string[], targetRoles: readonly string[],
): boolean {
  if (actorRoles.includes('ADMIN_GENERAL')) return true;
  return actorRoles.includes('USUARIOS_EDITOR') &&
    targetRoles.every((role) => DELEGABLE_ROLES.has(role)) &&
    (!actorRoles.includes(SCHEDULE_ROLE) || targetRoles.includes(SCHEDULE_ROLE));
}

export function canAssignUserRoles(
  actorRoles: readonly string[], nextRoles: readonly string[], previousRoles: readonly string[] = [],
): boolean {
  if (actorRoles.includes('ADMIN_GENERAL')) return true;
  return canManageTargetRoles(actorRoles, nextRoles) &&
    (!previousRoles.includes(SCHEDULE_ROLE) || nextRoles.includes(SCHEDULE_ROLE));
}

export function canOfferUserRole(actorRoles: readonly string[], role: string): boolean {
  return actorRoles.includes('ADMIN_GENERAL') ||
    (actorRoles.includes('USUARIOS_EDITOR') && DELEGABLE_ROLES.has(role));
}
