import type { Catalog } from '../../../../shared/interfaces/general-interfaces';
import type { DateRangeValue } from '../../../../shared/ui/input-date/input-date';
import type { AbstractControl, ValidationErrors } from '@angular/forms';
import type { ArrivalGroup, AttendanceTardinessUiFilters, AttendanceArrivalStatus } from './attendance-tardiness.interfaces';

export function arrivalDayRange(date: string): DateRangeValue {
  return { startDate: date, endDate: date };
}

export function isArrivalCivilDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validateArrivalDateRange(control: AbstractControl): ValidationErrors | null {
  const value = control.value as DateRangeValue | null;
  if (!value) return null;
  if (typeof value !== 'object' || Array.isArray(value)) return { dateRangeInvalid: true };
  const { startDate, endDate } = value;
  if ((startDate != null && !isArrivalCivilDate(startDate)) || (endDate != null && !isArrivalCivilDate(endDate))) {
    return { dateRangeInvalid: true };
  }
  return startDate && endDate && startDate > endDate ? { dateRangeOrder: true } : null;
}

export function normalizeArrivalIds(values: unknown): number[] {
  if (!Array.isArray(values)) return [];
  return [...new Set(values
    .map(value => typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value)) ? Number(value) : NaN)
    .filter(value => Number.isSafeInteger(value) && value > 0 && value <= 4294967295))];
}

export function normalizeArrivalEmployees(values: unknown): Catalog[] {
  if (!Array.isArray(values)) return [];
  const result = new Map<number, Catalog>();
  for (const value of values) {
    if (!value || typeof value !== 'object' || typeof value.name !== 'string' || !value.name.trim()) continue;
    const [id] = normalizeArrivalIds([value.id]);
    if (id) result.set(id, { id, name: value.name.trim() });
  }
  return [...result.values()];
}

export function arrivalStatusForGroup(status: unknown, group: ArrivalGroup): AttendanceArrivalStatus | null {
  if (group === 'pending') return status === 'pending' ? status : null;
  return status === 'on_time' || status === 'tardy' || status === 'rest' ? status : null;
}

/** Restaura v2 o migra los datos v1 que tienen un ID exacto; nunca adivina un empleado por nombre. */
export function restoreArrivalFilters(saved: unknown, today: string): {
  group: ArrivalGroup;
  filters: AttendanceTardinessUiFilters;
} {
  const v = saved && typeof saved === 'object' ? saved as Record<string, unknown> : {};
  const date = v['dateRange'] as Partial<DateRangeValue> | null | undefined;
  const oldDate = v['workDate'];
  let range = arrivalDayRange(today);
  if (date && typeof date === 'object') {
    const startDate = date.startDate ?? null;
    const endDate = date.endDate ?? null;
    if ((startDate || endDate) &&
        (startDate === null || (isArrivalCivilDate(startDate) && startDate <= today)) &&
        (endDate === null || (isArrivalCivilDate(endDate) && endDate <= today)) &&
        (!startDate || !endDate || startDate <= endDate)) {
      range = { startDate, endDate };
    }
  } else if (isArrivalCivilDate(oldDate) && oldDate <= today) {
    range = arrivalDayRange(oldDate);
  }

  const employees = Array.isArray(v['employees'])
    ? normalizeArrivalEmployees(v['employees'])
    : normalizeArrivalEmployees([{ id: v['employeeId'], name: v['employeeName'] }]);
  const areas = normalizeArrivalIds(Array.isArray(v['areas']) ? v['areas'] : [v['employeeAreaId']]);
  const group: ArrivalGroup = v['arrivalGroup'] === 'confirmed' ||
    (v['arrivalGroup'] !== 'pending' && ['on_time', 'tardy', 'rest'].includes(String(v['status'])))
    ? 'confirmed' : 'pending';
  const sortable = new Set(['employee_name', 'area', 'work_date', 'arrival_time', 'arrival_status',
    'tardiness_minutes', 'tardiness_discount', 'tardiness_reason']);
  const sorts = Array.isArray(v['sorts']) ? v['sorts'].filter(item =>
    item && sortable.has(item.key) && (item.direction === 'asc' || item.direction === 'desc')) : [];
  const limit = [5, 10, 25, 50].includes(Number(v['limit'])) ? Number(v['limit']) : 5;
  return { group, filters: { dateRange: range, employees, areas, status: arrivalStatusForGroup(v['status'], group),
    page: 1, limit, sorts } };
}
