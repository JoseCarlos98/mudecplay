import { Catalog } from '../../../shared/interfaces/general-interfaces';
import { RoleCode } from '../../../auth/interfaces/auth.interface';

export const ORDER_DETAIL_ROLES: RoleCode[] = [
  'ORDENES_COMPRA_EDITOR',
  'ORDENES_COMPRA_PROYECTO_EDITOR',
  'ORDENES_COMPRA_PROYECTO_AUTORIZADOR',
];

/**
 * Consulta de pendientes: los conciliadores conservan su acceso y los editores
 * de O.C. que también pueden subir tickets pueden consultarlos desde el módulo.
 * No equivale al permiso de conciliar, editar o eliminar.
 */
export function canReadPendingTickets(hasRole: (role: RoleCode) => boolean): boolean {
  return hasRole('ADMIN_GENERAL') ||
    hasRole('ORDENES_COMPRA_FOTOS_SIN_GASTO_EDITOR') ||
    (hasRole('ORDENES_COMPRA_EDITOR') && hasRole('ORDENES_COMPRA_TICKETS_SUBIDOR'));
}

export type TicketReturnTarget = 'tickets-list' | 'tickets-tab' | 'order-detail';

export interface TicketOrderContext {
  orderId: number;
  folio: string;
  project: Catalog | null;
}

export interface TicketNavigationState {
  ticketOrderContext?: TicketOrderContext | null;
  ticketReturnTarget?: TicketReturnTarget;
}

export function validTicketId(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** El estado de navegación orienta la interfaz, nunca sustituye la validación del backend. */
export function readTicketNavigationState(value: unknown): TicketNavigationState {
  if (!value || typeof value !== 'object') return {};
  const state = value as TicketNavigationState;
  const order = state.ticketOrderContext;
  const orderId = validTicketId(order?.orderId);
  const projectId = validTicketId(order?.project?.id);
  const target = state.ticketReturnTarget;
  return {
    ticketOrderContext: orderId
      ? {
        orderId,
        folio: typeof order?.folio === 'string' ? order.folio : 'O.C. #' + orderId,
        project: projectId ? {
          id: projectId,
          name: typeof order?.project?.name === 'string' ? order.project.name : 'Proyecto #' + projectId,
        } : null,
      } : null,
    ticketReturnTarget: target === 'tickets-list' || target === 'tickets-tab' || target === 'order-detail' ? target : undefined,
  };
}

export function ticketErrorMessage(error: any, fallback: string): string {
  const message = error?.error?.message;
  return Array.isArray(message) ? message.join(' · ') || fallback
    : typeof message === 'string' && message.trim() ? message : fallback;
}

/** Normaliza las selecciones de catálogo y los IDs guardados por versiones anteriores. */
export function normalizeTicketProjects(value: unknown): Catalog[] {
  if (!Array.isArray(value)) return [];
  const projects = new Map<number, Catalog>();
  for (const item of value) {
    const catalog = item && typeof item === 'object' ? item as Partial<Catalog> : null;
    const id = validTicketId(catalog ? catalog.id : item);
    if (!id || projects.has(id)) continue;
    const name = typeof catalog?.name === 'string' && catalog.name.trim()
      ? catalog.name : 'Proyecto #' + id;
    projects.set(id, { id, name });
  }
  return [...projects.values()];
}
