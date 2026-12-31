import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../../environments/environment';

import * as entity from '../interfaces/treasury.interfaces';
import { Catalog } from '../../../shared/interfaces/general-interfaces';
import { appendArray } from '../../../shared/helpers/general-helpers';

@Injectable({
  providedIn: 'root',
})
export class TreasuryService {
  private readonly apiUrl = `${environment.apiUrl}/treasury`;
  private readonly http = inject(HttpClient);

  // =========================================================
  // TESORERÍA: CUENTAS BANCARIAS
  // =========================================================

  getBankAccounts(
    filters?:
      entity.TreasuryBankAccountFilters,
  ): Observable<
    entity.TreasuryBankAccount[]
  > {

    let params =
      new HttpParams();


    if (filters) {

      if (
        filters.company_id
      ) {
        params =
          params.set(
            'company_id',
            String(
              filters.company_id,
            ),
          );
      }


      if (
        filters.bank_id
      ) {
        params =
          params.set(
            'bank_id',
            String(
              filters.bank_id,
            ),
          );
      }


      params = appendArray(params, 'company_ids', filters.company_ids);
      params = appendArray(params, 'bank_ids', filters.bank_ids);

      if (
        filters.search
          ?.trim()
      ) {
        params =
          params.set(
            'search',
            filters.search.trim(),
          );
      }


      if (
        filters.is_active !==
        undefined &&
        filters.is_active !==
        null
      ) {
        params =
          params.set(
            'is_active',
            String(
              filters.is_active,
            ),
          );
      }


      if (
        filters.sorts?.length
      ) {

        const sort =
          filters.sorts
            .map(
              (item) =>
                `${item.key}:${item.direction}`,
            )
            .join(',');


        params =
          params.set(
            'sort',
            sort,
          );
      }
    }


    return this.http.get<
      entity.TreasuryBankAccount[]
    >(
      `${this.apiUrl}/bank-accounts`,
      {
        params,
      },
    );
  }

  createBankAccount(
    payload: entity.CreateTreasuryBankAccountPayload,
  ): Observable<entity.TreasuryBankAccountSaveResponse> {
    return this.http.post<entity.TreasuryBankAccountSaveResponse>(
      `${this.apiUrl}/bank-accounts`,
      payload,
    );
  }

  updateBankAccount(
    id: number | string,
    payload: entity.UpdateTreasuryBankAccountPayload,
  ): Observable<entity.TreasuryBankAccountSaveResponse> {
    return this.http.patch<entity.TreasuryBankAccountSaveResponse>(
      `${this.apiUrl}/bank-accounts/${id}`,
      payload,
    );
  }

  deactivateBankAccount(
    id: number | string,
  ): Observable<entity.TreasuryBankAccountSaveResponse> {
    return this.http.patch<entity.TreasuryBankAccountSaveResponse>(
      `${this.apiUrl}/bank-accounts/${id}/deactivate`,
      {},
    );
  }

  // =========================================================
  // TESORERÍA: CUENTAS BANCARIAS - ELIMINAR
  // =========================================================

  deleteBankAccount(
    id: number | string,
  ): Observable<entity.TreasuryBankAccountSaveResponse> {
    return this.http.delete<entity.TreasuryBankAccountSaveResponse>(
      `${this.apiUrl}/bank-accounts/${id}`,
    );
  }


  // =========================================================
  // TESORERÍA: IMPORTACIÓN DE MOVIMIENTOS BANCARIOS
  // =========================================================

  importBankMovements(
    formData: FormData,
  ): Observable<entity.TreasuryImportBankMovementsResponse> {
    return this.http.post<entity.TreasuryImportBankMovementsResponse>(
      `${this.apiUrl}/bank-movements/import`,
      formData,
    );
  }

  getImportFiles(
    filters?: entity.TreasuryImportFileFilters,
  ): Observable<entity.TreasuryPaginatedResponse<entity.TreasuryImportFile>> {
    let params = new HttpParams();

    if (filters) {
      params = params.set('page', String(filters.page));
      params = params.set('limit', String(filters.limit));

      if (filters.company_id) {
        params = params.set('company_id', String(filters.company_id));
      }

      if (filters.bank_account_id) {
        params = params.set(
          'bank_account_id',
          String(filters.bank_account_id),
        );
      }

      if (filters.bank_id) {
        params = params.set('bank_id', String(filters.bank_id));
      }

      if (filters.status) {
        params = params.set('status', String(filters.status));
      }

      params = appendArray(params, 'company_ids', filters.company_ids);
      params = appendArray(params, 'bank_ids', filters.bank_ids);
      params = appendArray(params, 'bank_account_ids', filters.bank_account_ids);
      params = appendArray(params, 'statuses', filters.statuses);

      if (filters.sorts?.length) {

        const sort =
          filters.sorts
            .map(
              (item) =>
                `${item.key}:${item.direction}`,
            )
            .join(',');

        params =
          params.set(
            'sort',
            sort,
          );
      }
    }

    return this.http.get<
      entity.TreasuryPaginatedResponse<entity.TreasuryImportFile>
    >(`${this.apiUrl}/import-files`, { params });
  }

  // =========================================================
  // TESORERÍA: MOVIMIENTOS BANCARIOS
  // =========================================================

getBankMovements(
  filters?:
    entity.TreasuryBankMovementFilters,
): Observable<
  entity.TreasuryBankMovementsPaginatedResponse
> {

  let params =
    new HttpParams();


  if (filters) {

    params =
      params.set(
        'page',
        String(
          filters.page,
        ),
      );


    params =
      params.set(
        'limit',
        String(
          filters.limit,
        ),
      );


    if (
      filters.company_id
    ) {

      params =
        params.set(
          'company_id',
          String(
            filters.company_id,
          ),
        );
    }


    if (
      filters.bank_account_id
    ) {

      params =
        params.set(
          'bank_account_id',
          String(
            filters.bank_account_id,
          ),
        );
    }


    if (
      filters.bank_id
    ) {

      params =
        params.set(
          'bank_id',
          String(
            filters.bank_id,
          ),
        );
    }


    params = appendArray(params, 'company_ids', filters.company_ids);
    params = appendArray(params, 'bank_ids', filters.bank_ids);
    params = appendArray(params, 'bank_account_ids', filters.bank_account_ids);
    params = appendArray(params, 'statuses', filters.statuses);

    if (
      filters.date_from
    ) {

      params =
        params.set(
          'date_from',
          String(
            filters.date_from,
          ),
        );
    }


    if (
      filters.date_to
    ) {

      params =
        params.set(
          'date_to',
          String(
            filters.date_to,
          ),
        );
    }


    if (
      filters.movement_type
    ) {

      params =
        params.set(
          'movement_type',
          String(
            filters.movement_type,
          ),
        );
    }


    if (
      filters.status
    ) {

      params =
        params.set(
          'status',
          String(
            filters.status,
          ),
        );
    }


    if (
      filters.classifications
        ?.length
    ) {

      params =
        params.set(
          'classifications',
          filters.classifications
            .join(','),
        );
    }


    if (
      filters.search
        ?.trim()
    ) {

      params =
        params.set(
          'search',
          filters.search.trim(),
        );
    }


    if (
      filters.sorts
        ?.length
    ) {

      const sort =
        filters.sorts
          .map(
            (item) =>
              `${item.key}:${item.direction}`,
          )
          .join(',');


      params =
        params.set(
          'sort',
          sort,
        );
    }
  }


  return this.http.get<
    entity.TreasuryBankMovementsPaginatedResponse
  >(
    `${this.apiUrl}/bank-movements`,
    {
      params,
    },
  );
}


  // =========================================================
  // TESORERÍA: RECLASIFICACIÓN MANUAL DE MOVIMIENTOS
  // =========================================================

  updateBankMovementClassification(
    movementId: number | string,
    payload:
      entity.TreasuryUpdateBankMovementClassificationPayload,
  ): Observable<
    entity.TreasuryUpdateBankMovementClassificationResponse
  > {
    return this.http.patch<
      entity.TreasuryUpdateBankMovementClassificationResponse
    >(
      `${this.apiUrl}/bank-movements/${movementId}/classification`,
      payload,
    );
  }


  // catalog 
  getBankMovementClassifications(): Observable<
    Catalog[]
  > {
    return this.http.get<
      Catalog[]
    >(
      `${this.apiUrl}/bank-movements/classifications`,
    );
  }


}
