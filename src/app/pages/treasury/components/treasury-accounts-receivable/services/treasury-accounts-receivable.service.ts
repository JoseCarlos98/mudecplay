import {
  HttpClient,
  HttpParams,
} from '@angular/common/http';

import {
  inject,
  Injectable,
} from '@angular/core';

import {
  Observable,
} from 'rxjs';

import {
  environment,
} from '../../../../../../environments/environment';

import * as entity
  from '../interfaces/treasury-accounts-receivable.interfaces';


@Injectable({
  providedIn: 'root',
})
export class TreasuryAccountsReceivableService {

  private readonly apiUrl =
    `${environment.apiUrl}/treasury/accounts-receivable`;

  private readonly treasuryApiUrl =
    `${environment.apiUrl}/treasury`;

  private readonly http =
    inject(HttpClient);


  // =========================================================
  // CUENTAS POR COBRAR:
  // ENTRADAS BANCARIAS DISPONIBLES
  // =========================================================

  getAvailableInflows(
    filters?:
      entity.TreasuryAvailableInflowFilters,
  ): Observable<
    entity.TreasuryAvailableInflowsResponse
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
        filters.amount !== undefined &&
        filters.amount !== null
      ) {
        params =
          params.set(
            'amount',
            String(
              filters.amount,
            ),
          );
      }

      if (
        filters.search?.trim()
      ) {
        params =
          params.set(
            'search',
            filters.search.trim(),
          );
      }

      for (const item of filters.company_ids ?? []) {
        params = params.append('company_ids', String(item));
      }
      if (
        filters.company_id !== undefined &&
        filters.company_id !== null
      ) {
        params =
          params.set(
            'company_id',
            String(
              filters.company_id,
            ),
          );
      }

      for (const item of filters.bank_ids ?? []) {
        params = params.append('bank_ids', String(item));
      }
      if (
        filters.bank_id !== undefined &&
        filters.bank_id !== null
      ) {
        params =
          params.set(
            'bank_id',
            String(
              filters.bank_id,
            ),
          );
      }

      for (const item of filters.bank_account_ids ?? []) {
        params = params.append('bank_account_ids', String(item));
      }
      if (
        filters.bank_account_id !== undefined &&
        filters.bank_account_id !== null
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
        filters.date_from?.trim()
      ) {
        params =
          params.set(
            'date_from',
            filters.date_from.trim(),
          );
      }

      if (
        filters.date_to?.trim()
      ) {
        params =
          params.set(
            'date_to',
            filters.date_to.trim(),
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
      entity.TreasuryAvailableInflowsResponse
    >(
      `${this.apiUrl}/available-inflows`,
      {
        params,
      },
    );
  }

  // =========================================================
  // CUENTAS POR COBRAR:
  // OBLIGACIONES CON SALDO PENDIENTE
  // =========================================================

  getPendingReceivables(filters?: entity.TreasuryPendingReceivableFilters): Observable<entity.TreasuryPendingReceivablesResponse> {
    return this.getReceivables('pending-receivables', filters);
  }

  getRegisteredReceivables(filters: entity.TreasuryRegisteredReceivableFilters): Observable<entity.TreasuryPendingReceivablesResponse> {
    return this.getReceivables('registered-receivables', filters);
  }

  private getReceivables(
    endpoint: 'pending-receivables' | 'registered-receivables',
    filters?:
      entity.TreasuryRegisteredReceivableFilters,
  ): Observable<
    entity.TreasuryPendingReceivablesResponse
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

      if (endpoint === 'registered-receivables') {
        for (const status of filters.statuses ?? []) params = params.append('statuses', status);
      }

      // ==========================
      // IMPORTE
      // ==========================

      if (
        filters.amount !== undefined &&
        filters.amount !== null
      ) {

        params =
          params.set(
            'amount',
            String(
              filters.amount,
            ),
          );
      }

      // ==========================
      // BÚSQUEDA
      // ==========================

      if (
        filters.search?.trim()
      ) {

        params =
          params.set(
            'search',
            filters.search.trim(),
          );
      }

      // ==========================
      // PROYECTO
      // ==========================

      for (const item of filters.project_ids ?? []) {
        params = params.append('project_ids', String(item));
      }
      if (
        filters.project_id !==
        undefined &&
        filters.project_id !==
        null
      ) {

        params =
          params.set(
            'project_id',
            String(
              filters.project_id,
            ),
          );
      }

      // ==========================
      // EMPRESA
      // ==========================

      for (const item of filters.company_codes ?? []) {
        params = params.append('company_codes', String(item));
      }
      if (
        filters.company_code
          ?.trim()
      ) {

        params =
          params.set(
            'company_code',
            filters.company_code
              .trim(),
          );
      }

      // ==========================
      // FECHA DESDE
      // ==========================

      if (
        filters.date_from
          ?.trim()
      ) {

        params =
          params.set(
            'date_from',
            filters.date_from
              .trim(),
          );
      }

      // ==========================
      // FECHA HASTA
      // ==========================

      if (
        filters.date_to
          ?.trim()
      ) {

        params =
          params.set(
            'date_to',
            filters.date_to
              .trim(),
          );
      }

      // ==========================
      // ORDENAMIENTO
      // ==========================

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
      entity.TreasuryPendingReceivablesResponse
    >(
      `${this.apiUrl}/${endpoint}`,
      {
        params,
      },
    );
  }


  // =========================================================
  // CUENTAS POR COBRAR:
  // APLICAR MOVIMIENTO BANCARIO
  // =========================================================

  applyBankMovement(
    payload:
      entity.TreasuryApplyBankMovementReceivablePayload,
  ): Observable<
    entity.TreasuryApplyBankMovementReceivableResponse
  > {

    return this.http.post<
      entity.TreasuryApplyBankMovementReceivableResponse
    >(
      `${this.apiUrl}/apply-bank-movement`,
      payload,
    );
  }


  // =========================================================
  // CUENTAS POR COBRAR:
  // REVERTIR COLLECTION
  // =========================================================

  reverseCollection(
    collectionId:
      string,

    payload:
      entity.TreasuryReverseCollectionPayload,
  ): Observable<
    entity.TreasuryReverseCollectionResponse
  > {

    return this.http.patch<
      entity.TreasuryReverseCollectionResponse
    >(
      `${this.apiUrl}/collections/${collectionId}/reverse`,
      payload,
    );
  }


  // =========================================================
  // CUENTAS POR COBRAR:
  // CERRAR RESIDUAL DEL MOVIMIENTO
  // =========================================================

  manualCloseBankMovement(
    movementId:
      string,

    payload:
      entity.TreasuryReceivableManualClosePayload,
  ): Observable<
    entity.TreasuryReceivableMovementMutationResponse
  > {

    return this.http.patch<
      entity.TreasuryReceivableMovementMutationResponse
    >(
      `${this.apiUrl}/bank-movements/${movementId}/manual-close`,
      payload,
    );
  }


  // =========================================================
  // CUENTAS POR COBRAR:
  // REABRIR CIERRE MANUAL
  // =========================================================

  manualReopenBankMovement(
    movementId:
      string,

    payload:
      entity.TreasuryReceivableManualReopenPayload,
  ): Observable<
    entity.TreasuryReceivableMovementMutationResponse
  > {

    return this.http.patch<
      entity.TreasuryReceivableMovementMutationResponse
    >(
      `${this.apiUrl}/bank-movements/${movementId}/manual-reopen`,
      payload,
    );
  }


  // =========================================================
  // CUENTAS POR COBRAR:
  // HISTORIAL FINANCIERO DE UNA CxC
  // =========================================================

  getReceivableCollectionHistory(
    receivableId:
      number,
  ): Observable<
    entity.TreasuryReceivableCollectionHistoryResponse
  > {

    return this.http.get<
      entity.TreasuryReceivableCollectionHistoryResponse
    >(
      `${this.apiUrl}/receivables/${receivableId}/collection-history`,
    );
  }


  // =========================================================
  // CUENTAS POR COBRAR:
  // HISTORIAL DEL MOVIMIENTO BANCARIO
  // =========================================================

  getBankMovementHistory(
    movementId:
      string,
  ): Observable<
    entity.TreasuryReceivableBankMovementHistoryResponse
  > {

    return this.http.get<
      entity.TreasuryReceivableBankMovementHistoryResponse
    >(
      `${this.apiUrl}/bank-movements/${movementId}/history`,
    );
  }

  // =========================================================
  // MOVIMIENTOS BANCARIOS:
  // CONFIRMAR / CAMBIAR CLASIFICACIÓN
  // =========================================================

  updateBankMovementClassification(
    movementId: string,
    payload:
      entity.TreasuryUpdateBankMovementClassificationPayload,
  ): Observable<
    entity.TreasuryUpdateBankMovementClassificationResponse
  > {

    return this.http.patch<
      entity.TreasuryUpdateBankMovementClassificationResponse
    >(
      `${this.treasuryApiUrl}/bank-movements/${movementId}/classification`,
      payload,
    );
  }

  // =========================================================
  // MOVIMIENTOS BANCARIOS:
  // CLASIFICACIÓN MASIVA
  // =========================================================

  updateBankMovementsClassification(
    payload:
      entity.TreasuryUpdateBankMovementsClassificationPayload,
  ): Observable<
    entity.TreasuryUpdateBankMovementsClassificationResponse
  > {

    return this.http.patch<
      entity.TreasuryUpdateBankMovementsClassificationResponse
    >(
      `${this.treasuryApiUrl}/bank-movements/classification/bulk`,
      payload,
    );
  }


  // =========================================================
  // MOVIMIENTOS BANCARIOS:
  // CONFIRMAR CLASIFICACIONES MASIVAS
  // =========================================================

  confirmBankMovementsClassification(
    payload:
      entity.TreasuryConfirmBankMovementsClassificationPayload,
  ): Observable<
    entity.TreasuryConfirmBankMovementsClassificationResponse
  > {

    return this.http.patch<
      entity.TreasuryConfirmBankMovementsClassificationResponse
    >(
      `${this.treasuryApiUrl}/bank-movements/classification/confirm-bulk`,
      payload,
    );
  }

}

