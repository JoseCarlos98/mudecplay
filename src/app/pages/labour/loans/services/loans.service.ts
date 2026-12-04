import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of, switchMap, throwError } from 'rxjs';
import { environment } from '../../../../../environments/environment';
import {
  CreateLoanDto, CreateLoanRepaymentDto, DisburseLoanDto, FinanceActionResponse, EmployeeLoanDto,
  LoansFilters, LoansPagedResponse, RepaymentsFilters, RepaymentsPagedResponse,
} from '../interfaces/loans-interfaces';

@Injectable({ providedIn: 'root' })
export class LoansService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/employee-finance/loans`;

  getLoans(filters: LoansFilters): Observable<LoansPagedResponse> {
    let params = new HttpParams()
      .set('page', String(filters.page))
      .set('limit', String(filters.limit));
    if (filters.employee_id) params = params.set('employee_id', String(filters.employee_id));
    if (filters.employee_ids?.length) params = params.set('employee_ids', filters.employee_ids.join(','));
    if (filters.employee_name?.trim()) params = params.set('employee_name', filters.employee_name.trim());
    if (filters.status) params = params.set('status', filters.status);
    if (filters.requested_from) params = params.set('requested_from', filters.requested_from);
    if (filters.requested_to) params = params.set('requested_to', filters.requested_to);
    if (filters.sorts?.length) {
      params = params.set('sort', filters.sorts.map((x) => `${x.key}:${x.direction}`).join(','));
    }
    return this.http.get<LoansPagedResponse>(this.url, { params });
  }

  /** Consulta el préstamo exacto sin depender de los filtros de la tabla principal. */
  getLoanSnapshot(id: string, employeeId: number): Observable<EmployeeLoanDto> {
    const limit = 100;
    const loadPage = (page: number): Observable<EmployeeLoanDto> =>
      this.getLoans({ page, limit, employee_id: employeeId,
        sorts: [{ key: 'id', direction: 'asc' }] }).pipe(
        switchMap(response => {
          const loan = response.data.find(row => String(row.id) === String(id));
          if (loan) return of(loan);
          if (page * limit < response.meta.total) return loadPage(page + 1);
          return throwError(() => new Error('No se encontró el préstamo solicitado.'));
        }),
      );
    return loadPage(1);
  }

  getRepayments(id: string, filters: RepaymentsFilters): Observable<RepaymentsPagedResponse> {
    let params = new HttpParams()
      .set('page', String(filters.page))
      .set('limit', String(filters.limit));
    if (filters.status) params = params.set('status', filters.status);
    if (filters.source) params = params.set('source', filters.source);
    if (filters.applied_from) params = params.set('applied_from', filters.applied_from);
    if (filters.applied_to) params = params.set('applied_to', filters.applied_to);
    if (filters.sorts?.length) {
      params = params.set('sort', filters.sorts.map((x) => `${x.key}:${x.direction}`).join(','));
    }
    return this.http.get<RepaymentsPagedResponse>(`${this.url}/${encodeURIComponent(id)}/repayments`, { params });
  }

  createLoan(body: CreateLoanDto): Observable<FinanceActionResponse> {
    return this.http.post<FinanceActionResponse>(this.url, body);
  }
  disburseLoan(id: string, body: DisburseLoanDto): Observable<FinanceActionResponse> {
    return this.http.patch<FinanceActionResponse>(`${this.url}/${encodeURIComponent(id)}/disburse`, body);
  }
  cancelLoan(id: string, cancellationReason: string): Observable<FinanceActionResponse> {
    return this.http.patch<FinanceActionResponse>(`${this.url}/${encodeURIComponent(id)}/cancel`, {
      cancellation_reason: cancellationReason,
    });
  }
  recordManualRepayment(id: string, body: CreateLoanRepaymentDto): Observable<FinanceActionResponse> {
    return this.http.post<FinanceActionResponse>(`${this.url}/${encodeURIComponent(id)}/repayments`, body);
  }
  reverseManualRepayment(id: string, repaymentId: string, reversalReason: string): Observable<FinanceActionResponse> {
    return this.http.patch<FinanceActionResponse>(
      `${this.url}/${encodeURIComponent(id)}/repayments/${encodeURIComponent(repaymentId)}/reverse`,
      { reversal_reason: reversalReason },
    );
  }
}
