import { HttpClient, HttpParams } from '@angular/common/http';

import { Injectable } from '@angular/core';

import { Observable } from 'rxjs';

import * as entity from '../interfaces/attendance-tardiness.interfaces';

import { environment } from '../../../../../environments/environment';

import { ApiSuccess, Catalog } from '../../../../shared/interfaces/general-interfaces';

@Injectable({

  providedIn: 'root',

})

export class AttendanceTardinessService {

  private readonly apiUrl = `${environment.apiUrl}/employee-attendances`;

  private readonly employeeAreasApiUrl = `${environment.apiUrl}/employee-areas`;

  constructor(private readonly http: HttpClient) { }

  getAttendances(

    filters?: entity.AttendanceTardinessFilters,

  ): Observable<entity.AttendanceTardinessPage<entity.EmployeeAttendanceResponseDto>> {

    let params = new HttpParams().set('scope', 'arrivals');

    if (filters) {

      if (filters.arrival_group) params = params.set('arrival_group', filters.arrival_group);

      if (filters.page != null) {

        params = params.set('page', String(filters.page));

      }

      if (filters.limit != null) {

        params = params.set('limit', String(filters.limit));

      }

      if (filters.work_date) {

        params = params.set('work_date', filters.work_date);

      }

      if (filters.work_date_from) params = params.set('work_date_from', filters.work_date_from);
      if (filters.work_date_to) params = params.set('work_date_to', filters.work_date_to);
      if (filters.employee_ids?.length) {
        params = params.set('employee_ids', filters.employee_ids.join(','));
      }
      if (filters.employee_area_ids?.length) {
        params = params.set('employee_area_ids', filters.employee_area_ids.join(','));
      }

      if (filters.employee_id != null) params = params.set('employee_id', String(filters.employee_id));

      if (filters.employee_name?.trim()) {

        params = params.set('employee_name', filters.employee_name.trim());

      }

      if (filters.employee_area_id != null) {

        params = params.set(

          'employee_area_id',

          String(filters.employee_area_id),

        );

      }

      if (filters.arrival_status) {

        params = params.set('arrival_status', filters.arrival_status);

      }

      if (filters.status) {

        params = params.set('status', filters.status);

      }

      if (filters.sorts?.length) {

        const sort = filters.sorts

          .map((item) => `${item.key}:${item.direction}`)

          .join(',');

        params = params.set('sort', sort);

      }

    }

    return this.http.get<

      entity.AttendanceTardinessPage<entity.EmployeeAttendanceResponseDto>

    >(this.apiUrl, { params });

  }

  getArrivalSchedule(id: number): Observable<entity.AttendanceArrivalScheduleDto> {
    return this.http.get<entity.AttendanceArrivalScheduleDto>(`${this.apiUrl}/${id}/arrival-schedule`);
  }

  upsertArrival(

    id: number,

    payload: entity.UpsertEmployeeAttendanceArrivalDto,

  ): Observable<ApiSuccess> {

    return this.http.patch<ApiSuccess>(`${this.apiUrl}/${id}/arrival`, payload);

  }

  /** Ajusta solo el retardo; la hora de llegada permanece igual. */
  updateTardiness(
    id: number,
    payload: entity.UpdateEmployeeAttendanceTardinessDto,
  ): Observable<ApiSuccess> {
    return this.http.patch<ApiSuccess>(
      `${this.apiUrl}/${id}/tardiness`,
      payload,
    );
  }

  getEmployeeAreasCatalog(search?: string): Observable<Catalog[]> {

    let params = new HttpParams();

    if (search?.trim()) {

      params = params.set('search', search.trim());

    }

    return this.http.get<Catalog[]>(

      `${this.employeeAreasApiUrl}/catalog`,

      { params },

    );

  }

}
