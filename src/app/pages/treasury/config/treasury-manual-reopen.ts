import type {
  TreasuryBankMovement,
  TreasuryBankMovementType,
} from '../interfaces/treasury.interfaces';

type ReopenMovement = Pick<
  TreasuryBankMovement,
  'id' | 'movement_type' | 'status' | 'manual_closed_amount'
>;

// Una reversa puede liberar parte del movimiento sin deshacer el cierre manual.
export function canReopenManualBalance(
  movement: ReopenMovement | null | undefined,
  expectedType: TreasuryBankMovementType,
): movement is ReopenMovement & { status: 'manually_closed' | 'partially_matched' } {
  if (!movement?.id || movement.movement_type !== expectedType) {
    return false;
  }

  const closed = Number(movement.manual_closed_amount);
  return (
    (movement.status === 'manually_closed' || movement.status === 'partially_matched') &&
    Number.isFinite(closed) &&
    closed > 0
  );
}
