/** Vista previa de interfaz; NestJS conserva el cálculo definitivo. */
export const ARRIVAL_TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export const ARRIVAL_TOLERANCE_MINUTES = 10;

export function isArrivalTime(value: unknown): value is string {
  return typeof value === 'string' && ARRIVAL_TIME_PATTERN.test(value);
}

export function previewTardinessMinutes(arrival: unknown, scheduled: unknown): number | null {
  if (!isArrivalTime(arrival) || !isArrivalTime(scheduled)) return null;
  const toMinutes = (time: string): number => {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
  };
  const elapsed = toMinutes(arrival) - toMinutes(scheduled);
  return elapsed <= ARRIVAL_TOLERANCE_MINUTES ? 0 : elapsed;
}

export function previewTardinessDiscount(dailySalary: number | null | undefined, minutes: number | null): number | null {
  if (minutes === null || dailySalary == null || !Number.isFinite(dailySalary) || dailySalary < 0) return null;
  return Number(((dailySalary / 8 / 60) * minutes).toFixed(2));
}
