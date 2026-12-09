/** GET /payroll/periods paginado y POST /payroll/periods (NestJS). */
export type PayrollPeriodStatus = 'open' | 'closed';

export type PayrollPeriodSortKey = 'id' | 'week_start' | 'pay_date' | 'status';
export type PayrollSortDirection = 'asc' | 'desc';

export interface PayrollPeriodDto {
  id: string;
  week_start: string;
  week_end: string;
  overtime_start: string;
  overtime_end: string;
  pay_date: string;
  status: PayrollPeriodStatus;
  current_run_status?: PayrollRunStatus | null;
  created_by_user_id: number;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PayrollPeriodFilters {
  page: number;
  limit: number;
  week_from?: string;
  week_to?: string;
  status?: PayrollPeriodStatus;
  period_id?: string;
  sort?: PayrollPeriodSortKey;
  direction?: PayrollSortDirection;
}

export interface PayrollPeriodSort {
  key: PayrollPeriodSortKey;
  direction: PayrollSortDirection;
}

export interface PayrollPeriodSummary {
  open_count: number;
  closed_count: number;
}

export interface PayrollPeriodsPagedResponse {
  data: PayrollPeriodDto[];
  meta: {
    total: number;
    page: number;
    limit: number;
  };
  summary: PayrollPeriodSummary;
}

/** Registrar un periodo NO genera un borrador, autorización o pago. */
export interface CreatePayrollPeriodResponse {
  id: string;
  week_start: string;
  week_end: string;
  overtime_start: string;
  overtime_end: string;
  pay_date: string;
  status: 'open';
}

/** POST /payroll/periods/:id/calculate: genera/actualiza un borrador; no paga. */
export interface PayrollCalculationResponse {
  run_id: string;
  period_id: string;
  status: 'draft';
  version: number;
  employees: number;
  warnings: unknown;
  total_net: string;
  message: string;
}


/** Consultar ejecuciones de un período: GET /payroll/periods/:id/runs. */
export type PayrollRunStatus = 'draft' | 'approved' | 'closed' | 'voided';

export interface PayrollRunListItem {
  id: string;
  period_id: string;
  version: number;
  status: PayrollRunStatus;
  created_at: string;
  approved_by_user_id: number | null;
  approved_by_employee_id: number | null;
  approved_by_name_snapshot: string | null;
  approved_at: string | null;
  closed_at: string | null;
}

/** Contrato existente de GET /payroll/runs/:id/preview. */
export interface PayrollRunPreview {
  run: {
    id: string;
    version: number;
    status: PayrollRunStatus;
    approved_by_user_id: number | null;
    approved_by_user_name?: string | null;
    approved_by_employee_id: number | null;
    approved_by_name_snapshot: string | null;
    approved_at: string | null;
    closed_at: string | null;
  };
  period: PayrollPeriodDto;
  summary: {
    employees: number;
    earnings: string;
    deductions: string;
    net: string;
    warnings: number;
    loan_deductions_are_provisional: boolean;
  };
  employees: PayrollPreviewEmployee[];
}

export interface PayrollPreviewEmployee {
  id: number;
  name: string;
  weekly_salary: string;
  paid_days: number | string;
  earnings: string;
  deductions: string;
  net: string;
  warnings: unknown[];
  warning_details?: PayrollWarningView[];
  concepts: PayrollPreviewConcept[];
}

export interface PayrollPreviewConcept {
  code: string;
  direction: string;
  amount: string;
  source_module: string | null;
  source_record_id: string | null;
  source_date: string | null;
  description: string | null;
  quantity: number | string | null;
  line_key: string;
  is_removed?: boolean;
  loan_is_provisional?: boolean | null;
  loan_repayment_id?: string | null;
}


/** Préstamo ACTIVO elegible para descuento propuesto en un run draft. */
export interface PayrollLoanForDeduction {
  id: string;
  employee_id: number;
  principal_amount: string;
  remaining_balance: string;
  reserved_amount: string;
  reserved_other_runs: string;
  available_balance: string;
  current_deduction: string;
  max_deduction: string;
  disbursed_on: string | null;
}

/** PATCH /payroll/runs/:id/loan-deductions. El 0 elimina la propuesta del préstamo. */
export interface SetPayrollLoanDeductionDto {
  employee_id: number;
  loan_id: string;
  amount: string;
}

export interface SetPayrollLoanDeductionResponse {
  run_id: string;
  loan_id: string;
  planned_deduction: string;
  previous_deduction: string;
  remaining_balance: string;
  reserved_amount: string;
  available_balance: string;
  message: string;
}

/** POST /payroll/runs/:id/approve. La confirmación y razón son obligatorias si hay advertencias. */
export interface ApprovePayrollRunDto {
  authorized_by_employee_id: number;
  confirm_warnings?: boolean;
  reason?: string;
}

export interface ApprovePayrollRunResponse {
  id: string;
  status: 'closed';
  period_status: 'closed';
  approved_by_user_id: number;
  approved_by_employee_id: number;
  approved_by_name_snapshot: string;
  approved_at: string;
  closed_by_user_id: number;
  closed_at: string;
  source_claims: number;
  loan_repayments: { count: number; total_amount: string };
  message: string;
}

/** Catálogo independiente de Nómina; no reutiliza autorizadores de O.C. */
export interface PayrollAuthorizerEmployee {
  id: number;
  name: string;
  full_name: string;
  position: string;
  employee_area: { id: number; name: string } | null;
}

export interface PayrollAuthorizerDto {
  id: number;
  employee_id: number;
  employee_name: string;
  employee: PayrollAuthorizerEmployee;
  is_active: boolean;
  created_by_user_id: number;
  updated_by_user_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface CreatePayrollAuthorizerDto {
  employee_id: number;
}

export interface CreatePayrollAuthorizerResponse {
  success: boolean;
  message: string;
  data: PayrollAuthorizerDto;
}

export interface DeactivatePayrollAuthorizerResponse {
  id: number;
  success: boolean;
  message: string;
}


export type PayrollCorrectionScope = 'payroll_only' | 'source_and_payroll';

export interface PayrollLabourExtraSourceChanges {
  extra_id: string;
  kind: 'overtime' | 'sunday';
  project_id: number;
  extra_amount: string;
  expense_id: number;
  expense_amount: string;
  expense_item_id: number;
  item_amount: string;
  item_base_amount: string;
  updated_by_user_id: number | null;
}

export interface PayrollCompensationSourceChanges {
  compensation_id: string;
  compensation_amount: string;
  employee_id: number;
  effective_date: string;
  status: 'approved' | 'cancelled';
  updated_by_user_id: number | null;
}

export interface PayrollLoanSourceChanges {
  loan_id: string;
  employee_id: number;
  repayment_id: string | null;
  source_reference: string;
  repayment_amount: string;
  repayment_status: 'applied' | 'reversed' | 'none';
  applied_on: string | null;
  reversed_at: string | null;
  reversed_by_user_id: number | null;
  reversal_reason: string | null;
  remaining_balance: string;
  reserved_other_runs: string;
  available_balance: string;
  loan_status: 'active' | 'settled';
  updated_by_user_id: number | null;
  deduction_amount: string;
}

export type PayrollCorrectionSourceChanges =
  | PayrollLabourExtraSourceChanges
  | PayrollCompensationSourceChanges
  | PayrollLoanSourceChanges;

export interface CorrectPayrollConceptDto {
  employee_id: number;
  line_key: string;
  expected_amount: string;
  new_amount: string;
  reason: string;
  request_id: string;
  correction_scope?: PayrollCorrectionScope;
}

export interface PayrollCorrectionSnapshot {
  employee_id: number;
  result_id: string;
  line_id: string | null;
  line_key: string;
  concept_code: string;
  amount: string;
  earnings: string;
  deductions: string;
  net: string;
  operation?: PayrollConceptOperation;
  paid_days?: string | number;
  correction_scope?: PayrollCorrectionScope;
  source_changes?: PayrollCorrectionSourceChanges | null;
  line_snapshot?: { description?: string } | null;
}

export interface PayrollCorrectionResult
  extends PayrollCorrectionSnapshot {
  run_id: string;
  period_id: string;
  previous_amount: string;
  request_id: string;
  status: 'closed';
}

export interface CorrectPayrollConceptResponse
  extends PayrollCorrectionResult {
  replayed: boolean;
  message: string;
}

export interface PayrollCorrectionHistoryItem {
  operation?: PayrollConceptOperation;
  id: string;
  run_id: string;
  reason: string;
  before: PayrollCorrectionSnapshot;
  after: PayrollCorrectionResult;
  performed_by_user_id: number;
  performed_by_user_name?: string | null;
  created_at: string;
}

export type PayrollConceptOperation = 'add' | 'update' | 'remove';
export type PayrollAddConceptCode = 'COMPENSATION' | 'OVERTIME' | 'SUNDAY_WORKED' | 'LOAN_PLANNED_DEDUCTION' | 'TARDINESS_DEDUCTION' | 'ABSENCE_DEDUCTION';
export interface PayrollClosedConceptCandidate {
  concept_code: PayrollAddConceptCode;
  source_record_id: string | null;
  description: string;
  source_date: string | null;
  amount: string | null;
  max_amount: string | null;
}
export interface PayrollClosedConceptCandidates {
  candidates: PayrollClosedConceptCandidate[];
  warnings: string[];
}
export interface AddClosedPayrollConceptDto {
  employee_id: number;
  concept_code: PayrollAddConceptCode;
  source_record_id?: string;
  amount: string;
  reason: string;
  request_id: string;
}
export interface RemoveClosedPayrollConceptDto {
  employee_id: number;
  line_key: string;
  expected_amount: string;
  correction_scope: PayrollCorrectionScope;
  reason: string;
  request_id: string;
}

export type PayrollWarningTarget = 'attendance' | 'tardiness' | 'overtime' | 'sunday' | 'compensation' | 'employee';
export interface PayrollWarningAction {
  target: PayrollWarningTarget;
  date?: string;
  status?: 'pending' | 'authorized';
  view?: 'unassigned' | 'cancelled';
  record_id?: string;
}
export interface PayrollWarningView {
  code: string;
  severity: 'blocking' | 'info';
  message: string;
  date?: string;
  action?: PayrollWarningAction;
  future?: boolean;
  needs_recalculation?: boolean;
}
