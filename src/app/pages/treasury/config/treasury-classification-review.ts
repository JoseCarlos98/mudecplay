import type { TreasuryAvailableOutflow } from '../components/treasury-accounts-payable/interfaces/treasury-accounts-payable.interfaces';
import type { TreasuryAvailableInflow } from '../components/treasury-accounts-receivable/interfaces/treasury-accounts-receivable.interfaces';

type AvailableMovement = TreasuryAvailableOutflow | TreasuryAvailableInflow;

const reviewableClassifications = {
  outflow: new Set(['transferencia_salida', 'traspaso_interno_salida', 'pago_tercero',
    'gasto_por_comprobar', 'prestamo', 'impuesto', 'caja_chica']),
  inflow: new Set(['transferencia_entrada', 'traspaso_interno_entrada', 'pago_tercero', 'prestamo']),
};

function hasReviewableClassification(row: AvailableMovement): boolean {
  return reviewableClassifications[row.movement_type]?.has(row.classification ?? '') ?? false;
}

function hasAvailableBalance(row: AvailableMovement): boolean {
  const available = Number(row.available_amount);
  return !!row.id && Number.isFinite(available) && available > 0 &&
    (row.status === 'unmatched' || row.status === 'partially_matched');
}

function isReconcilable(row: AvailableMovement): boolean {
  return row.movement_type === 'outflow' ? row.is_payable : row.is_collectable;
}

// Un parcial solo puede confirmar la clasificación que ya tiene.
// Los pendientes conservan su flujo de revisión, incluidos los traspasos internos.
export function canConfirmCurrentClassification(row: AvailableMovement): boolean {
  return hasAvailableBalance(row) && hasReviewableClassification(row) &&
    row.requires_classification_review && !row.classification_reviewed &&
    (row.status === 'unmatched' || isReconcilable(row));
}

export function movementUseBlockReason(row: AvailableMovement): string | null {
  if (!hasAvailableBalance(row)) return 'El movimiento ya no tiene saldo disponible para conciliar.';
  if (!row.classification?.trim()) {
    return row.status === 'unmatched'
      ? 'Asigna una clasificación al movimiento antes de seleccionarlo.'
      : 'Este parcial no tiene clasificación. Revisa su historial antes de continuar.';
  }
  if (!isReconcilable(row)) return 'Esta clasificación no permite conciliar el movimiento.';
  if (row.requires_classification_review || !row.classification_reviewed) {
    if (!hasReviewableClassification(row)) {
      return row.status === 'unmatched'
        ? 'Cambia la clasificación por una válida para este tipo de movimiento.'
        : 'La clasificación de este parcial requiere revisión. Consulta su historial.';
    }
    return row.status === 'partially_matched'
      ? 'Confirma la clasificación actual para usar el saldo restante.'
      : 'Primero confirma o cambia la clasificación.';
  }
  return null;
}
