import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import {
  CreatePayrollPeriodResponse,
  PayrollCalculationResponse,
  PayrollPeriodFilters,
  PayrollRunListItem,
  PayrollRunPreview,
  PayrollPeriodsPagedResponse,
  PayrollLoanForDeduction,
  SetPayrollLoanDeductionDto,
  SetPayrollLoanDeductionResponse,
  ApprovePayrollRunDto,
  ApprovePayrollRunResponse,
  PayrollAuthorizerDto,
  CreatePayrollAuthorizerDto,
  CreatePayrollAuthorizerResponse,
  DeactivatePayrollAuthorizerResponse,
  CorrectPayrollConceptDto,
  CorrectPayrollConceptResponse,
  PayrollCorrectionHistoryItem,
  PayrollClosedConceptCandidates,
  AddClosedPayrollConceptDto,
  RemoveClosedPayrollConceptDto,
} from '../interfaces/payroll-interfaces';

@Injectable({ providedIn: 'root' })
export class PayrollService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/payroll`;

  /** Filtros, resumen y paginación se resuelven en NestJS. */
  getPeriods(filters: PayrollPeriodFilters): Observable<PayrollPeriodsPagedResponse> {
    let params = new HttpParams()
      .set('page', String(filters.page))
      .set('limit', String(filters.limit));

    if (filters.week_from) params = params.set('week_from', filters.week_from);
    if (filters.week_to) params = params.set('week_to', filters.week_to);
    if (filters.status) params = params.set('status', filters.status);
    if (filters.period_id) params = params.set('period_id', filters.period_id);
    if (filters.sort) params = params.set('sort', filters.sort);
    if (filters.direction) params = params.set('direction', filters.direction);

    return this.http.get<PayrollPeriodsPagedResponse>(`${this.url}/periods`, { params });
  }

  /** Body autorizado por backend: únicamente week_start (domingo YYYY-MM-DD). */
  createPeriod(week_start: string): Observable<CreatePayrollPeriodResponse> {
    return this.http.post<CreatePayrollPeriodResponse>(`${this.url}/periods`, {
      week_start,
    });
  }

  /** Calcula un borrador; no aprueba, cierra ni registra pagos. */
  calculatePeriod(periodId: string): Observable<PayrollCalculationResponse> {
    return this.http.post<PayrollCalculationResponse>(
      `${this.url}/periods/${encodeURIComponent(periodId)}/calculate`,
      {},
    );
  }

  /** Consulta solo lecturas; devuelve versiones reales del período sin suponer IDs. */
  getPeriodRuns(periodId: string): Observable<PayrollRunListItem[]> {
    return this.http.get<PayrollRunListItem[]>(
      `${this.url}/periods/${encodeURIComponent(periodId)}/runs`,
    );
  }

  /** Vista previa almacenada; NO recalcula ni cambia el estado del run. */
  getRunPreview(runId: string): Observable<PayrollRunPreview> {
    return this.http.get<PayrollRunPreview>(
      `${this.url}/runs/${encodeURIComponent(runId)}/preview`,
    );
  }


  /** Préstamos activos SOLO del trabajador incluido en un borrador. */
  getActiveLoansForRun(runId: string, employeeId: number): Observable<PayrollLoanForDeduction[]> {
    const params = new HttpParams().set('employee_id', String(employeeId));
    return this.http.get<PayrollLoanForDeduction[]>(
      `${this.url}/runs/${encodeURIComponent(runId)}/active-loans`,
      { params },
    );
  }

  /** Sustituye o retira una reserva del borrador; no genera un abono definitivo ni pago. */
  setLoanDeduction(
    runId: string,
    dto: SetPayrollLoanDeductionDto,
  ): Observable<SetPayrollLoanDeductionResponse> {
    return this.http.patch<SetPayrollLoanDeductionResponse>(
      `${this.url}/runs/${encodeURIComponent(runId)}/loan-deductions`,
      dto,
    );
  }

  /** Autoriza y cierra el borrador en una transacción; aplica abonos de préstamos sin movimientos bancarios. */
  approveRun(
    runId: string,
    dto: ApprovePayrollRunDto,
  ): Observable<ApprovePayrollRunResponse> {
    return this.http.post<ApprovePayrollRunResponse>(
      `${this.url}/runs/${encodeURIComponent(runId)}/approve`,
      dto,
    );
  }

  /** Consulta de autorizadores activos (NOMINA_EDITOR / ADMIN_GENERAL). */
  getPayrollAuthorizers(): Observable<PayrollAuthorizerDto[]> {
    return this.http.get<PayrollAuthorizerDto[]>(`${this.url}/authorizers`);
  }

  /** Alta o reactivación; exclusiva de ADMIN_GENERAL. */
  createPayrollAuthorizer(dto: CreatePayrollAuthorizerDto): Observable<CreatePayrollAuthorizerResponse> {
    return this.http.post<CreatePayrollAuthorizerResponse>(`${this.url}/authorizers`, dto);
  }

  /** Desactivación lógica por ID de autorizador, no por ID de empleado. */
  deactivatePayrollAuthorizer(id: number): Observable<DeactivatePayrollAuthorizerResponse> {
    return this.http.patch<DeactivatePayrollAuthorizerResponse>(
      `${this.url}/authorizers/${encodeURIComponent(String(id))}/deactivate`, {},
    );
  }

  /** Corrige un concepto existente de una nómina cerrada. */
  correctConcept(
    runId: string,
    dto: CorrectPayrollConceptDto,
  ): Observable<CorrectPayrollConceptResponse> {
    return this.http.patch<CorrectPayrollConceptResponse>(
      `${this.url}/runs/${encodeURIComponent(runId)}/correct-concept`,
      dto,
    );
  }

  getClosedConceptCandidates(runId: string, employeeId: number): Observable<PayrollClosedConceptCandidates> {
    const params = new HttpParams().set('employee_id', String(employeeId));
    return this.http.get<PayrollClosedConceptCandidates>(`${this.url}/runs/${encodeURIComponent(runId)}/concept-candidates`, { params });
  }

  addClosedConcept(runId: string, dto: AddClosedPayrollConceptDto): Observable<CorrectPayrollConceptResponse> {
    return this.http.post<CorrectPayrollConceptResponse>(`${this.url}/runs/${encodeURIComponent(runId)}/add-concept`, dto);
  }

  removeClosedConcept(runId: string, dto: RemoveClosedPayrollConceptDto): Observable<CorrectPayrollConceptResponse> {
    return this.http.patch<CorrectPayrollConceptResponse>(`${this.url}/runs/${encodeURIComponent(runId)}/remove-concept`, dto);
  }

  /** Consulta el historial de correcciones administrativas. */
  getCorrectionHistory(
    runId: string,
  ): Observable<PayrollCorrectionHistoryItem[]> {
    return this.http.get<PayrollCorrectionHistoryItem[]>(
      `${this.url}/runs/${encodeURIComponent(runId)}/corrections`,
    );
  }
  downloadPayrollReport(runId: string, format: 'pdf' | 'summary' | 'detail' | 'warnings', employeeId?: number): Observable<Blob> {
    const run=encodeURIComponent(runId);
    const path=employeeId !== undefined ? `runs/${run}/employees/${encodeURIComponent(String(employeeId))}/receipt.pdf` : format==='pdf' ? `runs/${run}/report.pdf` : `runs/${run}/report-${format}.csv`;
    return this.http.get(`${this.url}/${path}`,{responseType:'blob'});
  }
}
