import { HttpClient, HttpParams } from '@angular/common/http';

import { Injectable } from '@angular/core';

import * as entity from '../interfaces/employees-interfaces';

import { Observable } from 'rxjs';

import { environment } from '../../../../../environments/environment';

import { ApiSuccess, Catalog, PaginatedResponse } from '../../../../shared/interfaces/general-interfaces';

import { appendArray, setScalar } from '../../../../shared/helpers/general-helpers';

@Injectable({

  providedIn: 'root',

})

export class EmployeesService {

  private apiUrl = `${environment.apiUrl}/employees`;

  private employeeAreasApiUrl = `${environment.apiUrl}/employee-areas`;

  constructor(private readonly http: HttpClient) { }

  getEmployees(

    filters?: entity.FiltersEmployees,

  ): Observable<PaginatedResponse<entity.EmployeeResponseDto>> {

    const url = `${this.apiUrl}`;

    let params = new HttpParams();

    if (filters) {

      params = setScalar(params, 'page', filters.page);

      params = setScalar(params, 'limit', filters.limit);

      params = appendArray(params, 'employee_ids', filters.employee_ids);

      params = setScalar(params, 'employee_id', filters.employee_id);

      params = appendArray(params, 'employee_area_ids', filters.employee_area_ids);

      params = setScalar(params, 'full_name', filters.full_name?.trim());

      params = setScalar(params, 'curp', filters.curp?.trim());

      params = setScalar(params, 'employee_area_id', filters.employee_area_id);

      params = setScalar(params, 'employment_status', filters.employment_status);

      if (filters.sorts?.length) {

        const sort = filters.sorts

          .map((item) => `${item.key}:${item.direction}`)

          .join(',');

        params = setScalar(params, 'sort', sort);

      }

    }

    return this.http.get<PaginatedResponse<entity.EmployeeResponseDto>>(url, { params });

  }

  getById(id: number): Observable<entity.EmployeeResponseDto> {

    const url = `${this.apiUrl}/${id}`;

    return this.http.get<entity.EmployeeResponseDto>(url);

  }

  getWorkSchedules(id: number): Observable<entity.EmployeeWorkSchedulesResponseDto> {
    return this.http.get<entity.EmployeeWorkSchedulesResponseDto>(`${this.apiUrl}/${id}/work-schedules`);
  }

  createWorkSchedule(id: number, payload: entity.CreateEmployeeWorkScheduleDto): Observable<ApiSuccess> {
    return this.http.post<ApiSuccess>(`${this.apiUrl}/${id}/work-schedules`, payload);
  }

  getRestSchedules(id: number): Observable<entity.EmployeeRestSchedulesResponseDto> {
    return this.http.get<entity.EmployeeRestSchedulesResponseDto>(`${this.apiUrl}/${id}/rest-schedules`);
  }

  createRestSchedule(id: number, payload: entity.CreateEmployeeRestScheduleDto): Observable<ApiSuccess> {
    return this.http.post<ApiSuccess>(`${this.apiUrl}/${id}/rest-schedules`, payload);
  }

  /** Consulta el saldo oficial; los importes se calculan en el backend. */
  getVacationBalance(id: number): Observable<entity.EmployeeVacationBalanceDto> {
    const url = `${this.apiUrl}/${id}/vacation-balance`;
    return this.http.get<entity.EmployeeVacationBalanceDto>(url);
  }

  create(formData: entity.CreateEmployee): Observable<ApiSuccess> {

    const url = `${this.apiUrl}`;

    return this.http.post<ApiSuccess>(url, formData);

  }

  update(id: number, formData: entity.PatchEmployee): Observable<ApiSuccess> {

    const url = `${this.apiUrl}/${id}`;

    return this.http.patch<ApiSuccess>(url, formData);

  }

  remove(id: number): Observable<ApiSuccess> {

    const url = `${this.apiUrl}/${id}`;

    return this.http.delete<ApiSuccess>(url);

  }

  getCatalog(search?: string): Observable<Catalog[]> {

    const url = `${this.apiUrl}/catalog`;

    let params = new HttpParams();

    params = setScalar(params, 'search', search?.trim());

    return this.http.get<Catalog[]>(url, { params });

  }

  getEmployeeAreasCatalog(search?: string): Observable<Catalog[]> {

    const url = `${this.employeeAreasApiUrl}/catalog`;

    let params = new HttpParams();

    params = setScalar(params, 'search', search?.trim());

    return this.http.get<Catalog[]>(url, { params });

  }

}
