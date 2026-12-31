import type { ColumnVariant } from '../../../shared/ui/data-table/interfaces/table-interfaces';

/** Mismos estados y tonos que los historiales de movimientos de Tesorería. */
export function treasuryMovementStatusVariant(status: string | null | undefined): ColumnVariant {
  switch (status) {
    case 'matched':
      return 'chip-success';
    case 'partially_matched':
      return 'chip-warning';
    case 'manually_closed':
      return 'chip-closed';
    case 'cancelled':
      return 'chip-danger';
    default:
      return 'chip-neutral';
  }
}
