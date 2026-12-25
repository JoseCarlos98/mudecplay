/** Contratos HTTP de src/modules/labour-extra (NestJS). */

export type LabourExtraKind = 'overtime' | 'sunday';

export type LabourExtraStatus = 'pending' | 'authorized' | 'cancelled';

export interface LabourExtraSortItem {
  key: string;
  direction: 'asc' | 'desc';
}

export interface LabourExtraFilters {
  page: number;
  limit: number;
  work_date?: string;
  work_date_from?: string;
  work_date_to?: string;
  employee_area_ids?: number[];
  employee_name?: string; // Compatibilidad con búsquedas existentes.
  employee_ids?: number[];
  employee_area_id?: number;
  project_id?: number; // Compatibilidad con filtro singular anterior.
  project_ids?: number[];
  status?: LabourExtraStatus;
  sorts?: LabourExtraSortItem[];
}

export interface LabourExtraSummary {
  pending_count: number;
  authorized_count: number;
  registered_count: number;
  registered_minutes: number;
  non_cancelled_count: number;
  non_cancelled_minutes: number;
  amount_total: number;
}

export interface LabourExtraPaginatedResponse {
  data: LabourExtraRecordDto[];
  meta: { total: number; page: number; limit: number };
  summary: LabourExtraSummary;
}


/**
 * GET /labour-extra/overtime y GET /labour-extra/sunday.

 * El backend devuelve data, meta y summary con consultas paginadas.

 * El id es string porque proviene de BIGINT.

 */

export interface LabourExtraRecordDto {

  id: string;

  kind: LabourExtraKind;

  employee_id: number;
  employee_name: string | null;
  employee_area_name: string | null;

  project_id: number;
  project_name: string | null;

  attendance_id: number | null;

  work_date: string; // YYYY-MM-DD

  status: LabourExtraStatus;

  worked_until: string | null; // HH:mm:ss, para domingo

  sunday_payment_choice: 'hours' | 'day' | null; // elección explícita para las 12:00

  extra_days_snapshot: number | string | null;

  overtime_hours: number | null;

  overtime_minutes: number | null;

  amount_snapshot: number; // ya calculado por el backend

  generated_expense_id: number | null;

  created_by_user_id: number;

  authorized_by_user_id: number | null;

  authorized_by_user_name?: string | null;

  authorized_at: string | null;

}

/** POST /labour-extra/overtime. No se envían importes ni salarios desde Angular. */

export interface CreateLabourOvertimeDto {

  employee_id: number;

  project_id: number;

  work_date: string; // YYYY-MM-DD

  overtime_hours: number;

  overtime_minutes?: number; // 0..59, 0 por defecto en backend

}

/** POST /labour-extra/sunday. El backend determina el importe y las fracciones. */

export interface CreateLabourSundayDto {

  employee_id: number;

  project_id: number;

  work_date: string; // domingo, YYYY-MM-DD

  worked_until: string; // HH:mm (ej. 16:30)

  sunday_payment_choice?: 'hours' | 'day'; // obligatorio si worked_until === '12:00'

}

export interface CreatedLabourOvertimeDto {

  id: string;

  employee_id: number;

  project_id: number;

  attendance_id: number | null;

  work_date: string;

  overtime_hours: number;

  overtime_minutes: number;

  weekly_salary_snapshot: number;

  daily_salary_snapshot: number;

  hourly_salary_snapshot: number;

  amount_snapshot: number;

  status: LabourExtraStatus;

  generated_expense_id: number | null;

  message: string;

}

export interface CreatedLabourSundayDto {

  id: string;

  kind: LabourExtraKind;

  employee_id: number;

  project_id: number;

  attendance_id: number | null;

  work_date: string;

  worked_until: string;

  sunday_payment_choice: 'hours' | 'day' | null;

  extra_days_snapshot: number | string | null;

  extra_minutes: number;

  amount_snapshot: number;

  status: LabourExtraStatus;

  generated_expense_id: null;

  message: string;

}

/** PATCH /labour-extra/{overtime|sunday}/:id/authorize. */

export interface AuthorizedLabourExtraDto {

  id: string;

  status: LabourExtraStatus;

  authorized_by_user_id: number;

  authorized_at: string;

  generated_expense_id: number;

  amount_snapshot: number;

  message: string;

}

export interface CancelLabourExtraDto {

  cancellation_reason: string; // entre 5 y 255 caracteres

}

/** PATCH /labour-extra/{overtime|sunday}/:id/cancel (solo PENDING). */

export interface CancelledLabourExtraDto {

  id: string;

  status: LabourExtraStatus;

  message: string;

}

/** PATCH /labour-extra/{overtime|sunday}/:id/reverse (solo AUTHORIZED, sujeto a bloqueos). */

export interface ReversedLabourExtraDto {

  id: string;

  status: LabourExtraStatus;

  generated_expense_id: number;

  expense_is_deleted: boolean;

  cancelled_by_user_id: number;

  cancelled_at: string;

  cancellation_reason: string;

  message: string;

}
