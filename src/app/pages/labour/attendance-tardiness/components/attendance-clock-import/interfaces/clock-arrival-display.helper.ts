import type { ClockStagedRow } from './attendance-clock-import.interfaces';

export interface ClockArrivalDisplay {
  scheduled_arrival_label: string;
  tardiness_label: string;
  discount_label: string;
}

const currency = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
export function formatClockDiscount(value: number | string | null | undefined): string {
  if (value == null || value === '') return '—';
  const amount = Number(value);
  return Number.isFinite(amount) ? currency.format(amount) : '—';
}

export function getClockArrivalDisplay(row: ClockStagedRow): ClockArrivalDisplay {
  const issues = row.issues;
  const applied = row.status === 'applied' ? issues?.application_audit?.current : null;
  const arrivalApplied = row.status === 'applied' && row.decision === 'import_arrival';
  // A different approved mark cannot reuse the preview for the original mark.
  const differentMark = !!row.approved_arrival_time && row.approved_arrival_time !== row.original_arrival_time;
  const usePreview = (row.status === 'pending' || row.status === 'conflict' || row.status === 'ready')
    && !differentMark && (!row.decision || row.decision === 'import_arrival');
  const scheduled = arrivalApplied ? applied?.scheduled_arrival_time_snapshot : issues?.scheduled_arrival_time;
  const minutes = arrivalApplied ? applied?.tardiness_minutes : usePreview ? issues?.preview_tardiness_minutes : null;
  const discount = arrivalApplied ? applied?.tardiness_discount : usePreview ? issues?.preview_tardiness_discount : null;
  return {
    scheduled_arrival_label: scheduled ?? '—',
    tardiness_label: minutes == null ? '—' : `${minutes} min`,
    discount_label: formatClockDiscount(discount),
  };
}
