/** Contratos del endpoint POST /employee-attendances/imports/preview (DEV). */

export type ClockImportReviewStatus =
  | 'blocked'
  | 'manual_review'
  | 'ready_for_approval'
  | 'no_change';

export type ClockMarkIssue =
  | 'missing_marks'
  | 'incomplete_marks'
  | 'multiple_marks'
  | 'sunday_worked'
  | null;

export interface ClockImportReviewSummary {
  blocked: number;
  manual_review: number;
  ready_for_approval: number;
  no_change: number;
}

export interface ClockImportPreviewRow {
  row_index: number;
  source_sheet: string;
  source_row_number: number;
  clock_employee_number: string;
  clock_employee_name: string;
  clock_department: string;
  work_date: string;
  original_marks: string[];
  arrival_time: string | null;
  departure_time: string | null;
  issue: ClockMarkIssue;
  employee_id: number | null;
  employee_name: string | null;
  mapping_status: 'linked' | 'unlinked';
  scheduled_arrival_time: string | null;
  existing_attendance_id: number | null;
  existing_attendance_status: string | null;
  existing_arrival_time: string | null;
  preview_tardiness_minutes: number | null;
  preview_daily_salary: number | null;
  preview_salary_source: 'attendance_snapshot' | 'current_weekly_salary' | null;
  preview_tardiness_discount: number | null;
  review_status: ClockImportReviewStatus;
  review_code: string;
  review_message: string;
}

export interface ClockImportPreviewResponse {
  period_start: string;
  period_end: string;
  employees_count: number;
  rows_count: number;
  linked_employees_count: number;
  unlinked_employees_count: number;
  review_summary: ClockImportReviewSummary;
  rows: ClockImportPreviewRow[];
}

/** GET /employee-attendances/imports?page=&limit=. Historial de cargas guardadas. */
export interface ClockImportHistoryItem {
  id: number;
  file_name: string;
  imported_by_user_id: number;
  status: 'processing' | 'completed' | 'partial' | 'failed';
  total_rows: number;
  pending_rows: number;
  skipped_rows: number;
  created_rows: number;
  updated_rows: number;
  applied_rows: number;
  error_rows: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface ClockImportHistoryResult {
  page: number;
  limit: number;
  total: number;
  imports: ClockImportHistoryItem[];
}

/** Vinculación permanente obtenida de GET /employee-attendances/clock-mappings. */
export interface ClockEmployeeMapping {
  id: number;
  clock_employee_number: string;
  employee_id: number;
  employee_name: string | null;
}

export interface ClockMappingSaveResult {
  id: number;
  success: boolean;
  message: string;
}

export interface ClockWorkerGroup {
  clock_employee_number: string;
  clock_employee_name: string;
  clock_department: string;
  records: number;
  employee_id: number | null;
  employee_name: string | null;
}

/** POST /employee-attendances/imports/stage. Aplica automáticamente llegadas elegibles. */

export interface ClockAutomaticApplyResult {
  eligible_rows: number;
  applied_rows: number;
  blocked_rows: number;
  applied_row_ids: number[];
  blocked: Array<{
    row_id: number;
    reason: string;
  }>;
  message: string;
}

export interface ClockAutomaticProcessingSummary {
  eligible_rows: number;
  applied_rows: number;
  blocked_rows: number;
  morning_arrivals: ClockAutomaticApplyResult;
  project_assigned_arrivals: ClockAutomaticApplyResult;
}

export interface ClockImportStageResult {
  import_id: number;
  status: string;
  file_sha256: string;
  total_rows: number;
  pending_rows: number;
  skipped_rows: number;
  applied_rows: number;
  blocked_rows: number;
  manual_review_rows: number;
  awaiting_approval_rows: number;
  automatic_processing: ClockAutomaticProcessingSummary;
  message: string;
}


export interface ClockImportRowIssues {
  issue?: ClockMarkIssue;
  review_status?: ClockImportReviewStatus;
  review_code?: string;
  review_message?: string;
  clock_department?: string;
  scheduled_arrival_time?: string | null;
  application_audit?: {
    current?: {
      arrival_time?: string | null;
      scheduled_arrival_time_snapshot?: string | null;
      tardiness_minutes?: number | null;
      tardiness_discount?: number | string | null;
    } | null;
  };
  preview_tardiness_minutes?: number | null;
  preview_daily_salary?: number | null;
  preview_tardiness_discount?: number | null;
  decision_recorded_at?: string | null;
  [key: string]: unknown;
}

export interface ClockStagedRow {
  id: number;
  row_index: number;
  clock_employee_number: string | null;
  clock_employee_name: string | null;
  employee_id: number | null;
  attendance_id: number | null;
  work_date: string | null;
  original_arrival_time: string | null;
  original_departure_time: string | null;
  original_marks: string[];
  issues: ClockImportRowIssues | null;
  approved_arrival_time: string | null;
  decision: 'import_arrival' | 'confirm_absence' | 'skip' | null;
  status: 'pending' | 'conflict' | 'ready' | 'applied' | 'skipped' | 'error';
  resolution_note: string | null;
  reviewed_by_user_id: number | null;
  decision_recorded_at: string | null;
  processed_at: string | null;
}

/** GET /employee-attendances/imports/:id/rows?page=&limit=. */
export interface ClockStagedRowsResult {
  import_id: number;
  status: string;
  file_name: string;
  total_rows: number;
  pending_rows: number;
  skipped_rows: number;
  applied_rows: number;
  page: number;
  limit: number;
  total: number;
  rows: ClockStagedRow[];
}

export interface ClockImportReconcileResult {
  import_id: number;
  status: string;
  total_rows: number;
  reconciled_rows: number;
  changed_rows: number;
  protected_rows: number;
  pending_rows: number;
  skipped_rows: number;
  message: string;
}

/** Adaptación para el componente app-data-table. */
export interface ClockStagedTableRow extends ClockStagedRow {
  worker_label: string;
  employee_label: string;
  marks_label: string;
  scheduled_arrival_label: string;
  tardiness_label: string;
  discount_label: string;
  review_label: string;
  status_label: string;
}

/** PATCH imports/:id/rows/:rowId/decision. No aplica asistencias. */
export type ClockRowDecision = 'import_arrival' | 'confirm_absence' | 'skip';

export interface ClockSaveDecisionPayload {
  decision: ClockRowDecision;
  approved_arrival_time?: string | null;
  resolution_note?: string | null;
}

export interface ClockDecisionResult {
  import_id: number;
  row_id: number;
  row_index: number;
  employee_id: number | null;
  work_date: string | null;
  decision: ClockRowDecision;
  approved_arrival_time: string | null;
  resolution_note: string | null;
  status: 'ready' | 'skipped';
  reviewed_by_user_id: number;
  decision_recorded_at: string;
  pending_rows: number;
  skipped_rows: number;
  message: string;
}

/** GET imports/:id/apply-preview. Solo lectura: no reserva la aprobación. */
export interface ClockApplyPreflightRow {
  row_id: number;
  row_index: number;
  employee_id: number | null;
  work_date: string | null;
  decision: ClockRowDecision | null;
  status: ClockStagedRow['status'];
  approved_arrival_time: string | null;
  current_attendance_id: number | null;
  readiness: 'eligible' | 'blocked' | 'skipped' | 'already_applied';
  reason_code: string;
  reason: string;
}

export interface ClockApplyPreflightResult {
  import_id: number;
  import_status: string;
  total_decisions: number;
  eligible_rows: number;
  blocked_rows: number;
  skipped_rows: number;
  already_applied_rows: number;
  rows: ClockApplyPreflightRow[];
  message: string;
}

/** POST imports/:id/rows/:rowId/apply. Escribe UNA asistencia tras revalidarla. */
export interface ClockApplyRowResult {
  import_id: number;
  row_id: number;
  attendance_id: number;
  decision: 'import_arrival' | 'confirm_absence';
  status: 'applied';
  attendance_created: boolean;
  applied_by_user_id: number;
  processed_at: string;
  tardiness_minutes: number | null;
  tardiness_discount: number | null;
  pending_rows: number;
  message: string;
}

/** Respuestas de los endpoints de aprobación/aplicación por lotes (máx. 25 IDs por petición). */
export interface ClockBulkBlockedRow {
  row_id: number;
  reason: string;
}

export interface ClockBulkResult {
  import_id: number;
  requested_rows: number;
  blocked_rows: number;
  approved_rows?: number;
  applied_rows?: number;
  approved_row_ids?: number[];
  applied_row_ids?: number[];
  blocked: ClockBulkBlockedRow[];
  message: string;
}
