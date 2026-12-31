interface HistoricalBankMovementReference {
  id: string | number;
  bank_reference?: string | null;
  receipt_number?: string | null;
  tracking_key?: string | null;
}

export function getHistoricalBankMovementReference(
  movement: HistoricalBankMovementReference | null | undefined,
): string {
  if (!movement?.id) return 'Sin movimiento';

  const reference =
    movement.bank_reference?.trim() ||
    movement.receipt_number?.trim() ||
    movement.tracking_key?.trim();

  return reference
    ? `Movimiento #${movement.id} · ${reference}`
    : `Movimiento #${movement.id}`;
}
