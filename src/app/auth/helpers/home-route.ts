/**
 * Destinos de inicio en el mismo orden de prioridad que utilizaba Login.
 * Solo se consideran módulos que ya existen y cuentan con rutas protegidas.
 */
const ROLE_HOME_ROUTES = [
  ['ADMIN_GENERAL', '/gastos'],
  ['GASTOS_EDITOR', '/gastos'],
  ['ALMACEN_EDITOR', '/almacen'],
  ['CUENTAS_POR_COBRAR_EDITOR', '/cuentas-por-cobrar'],
  ['TESORERIA_CUENTAS_BANCARIAS_EDITOR', '/tesoreria/cuentas-bancarias'],
  ['TESORERIA_MOVIMIENTOS_BANCARIOS_IMPORTADOR', '/tesoreria/cargar-movimientos'],
  ['TESORERIA_MOVIMIENTOS_BANCARIOS_CONSULTOR', '/tesoreria/movimientos-bancarios'],
  ['TESORERIA_CUENTAS_POR_PAGAR_EDITOR', '/tesoreria/cuentas-por-pagar'],
  ['TESORERIA_CUENTAS_POR_COBRAR_EDITOR', '/tesoreria/cuentas-por-cobrar'],
  ['ORDENES_COMPRA_EDITOR', '/ordenes-compra'],
  ['ORDENES_COMPRA_PROYECTO_EDITOR', '/ordenes-compra'],
  ['ORDENES_COMPRA_PROYECTO_AUTORIZADOR', '/ordenes-compra'],
  ['ORDENES_COMPRA_TICKETS_SUBIDOR', '/ordenes-compra/subir-ticket-gasto'],
  ['ORDENES_COMPRA_FOTOS_SIN_GASTO_EDITOR', '/ordenes-compra/fotos-sin-gasto'],
  ['REPORTES_EMISOR', '/reportes'],
  ['EMPLEADOS_EDITOR', '/mano-de-obra/empleados'],
  ['ASISTENCIA_EDITOR', '/mano-de-obra/asistencia-diaria'],
  ['LLEGADAS_RETARDOS_EDITOR', '/mano-de-obra/llegadas-retardos'],
  ['HORAS_EXTRA_AUTORIZADOR', '/mano-de-obra/horas-extras'],
  ['PRESTAMOS_EDITOR', '/mano-de-obra/prestamos'],
  ['COMPENSACIONES_EDITOR', '/mano-de-obra/compensaciones'],
  ['NOMINA_EDITOR', '/mano-de-obra/nomina'],
  ['PROVEEDORES_EDITOR', '/proveedores'],
  ['PROYECTOS_EDITOR', '/proyectos'],
  ['CLIENTES_EDITOR', '/clientes'],
  ['RESPONSABLES_EDITOR', '/responsables'],
  ['PRODUCTOS_EDITOR', '/productos'],
  ['HOMOLOGACION_GASTOS_EDITOR', '/homologacion-gastos'],
  ['USUARIOS_EDITOR', '/usuarios'],
  ['AREAS_EDITOR', '/areas'],
  ['AREAS_EMPLEADOS_EDITOR', '/areas-empleados'],
] as const;

export function resolveHomeRoute(roles: readonly string[] | null | undefined): string | null {
  const userRoles = Array.isArray(roles) ? roles : [];
  return ROLE_HOME_ROUTES.find(([role]) => userRoles.includes(role))?.[1] ?? null;
}

/** En las rutas de respaldo de Tesorería, preferir un módulo de esa sección. */
export function resolveTreasuryHomeRoute(roles: readonly string[] | null | undefined): string | null {
  const userRoles = Array.isArray(roles) ? roles : [];
  const isAdmin = userRoles.includes('ADMIN_GENERAL');
  return ROLE_HOME_ROUTES.find(([role, route]) =>
    route.startsWith('/tesoreria/') && (isAdmin || userRoles.includes(role)),
  )?.[1] ?? resolveHomeRoute(userRoles);
}
