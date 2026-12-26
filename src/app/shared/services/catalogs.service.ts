import { inject, Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Catalog } from '../interfaces/general-interfaces';
import { map, Observable, of } from 'rxjs';

// Opción explícita para filtros por nombre, incluso si el producto de un
// lote histórico ya no existe en el catálogo operativo.
export const PRODUCT_TEXT_FILTER_PREFIX = 'product-text:';

export function productTextFilterOption(term: string): Catalog {
  const text = term.trim();
  return {
    id: PRODUCT_TEXT_FILTER_PREFIX + text,
    name: `Buscar texto: ${text}`,
  };
}

export interface MeasurementUnitCatalogResponse {
  id: number;
  name: string;
  code: string;
  abbreviation: string | null;
  is_active: boolean;
  display_name: string;
}


export interface ExpenseConceptSuggestionResponse {
  mappingId: number;
  conceptName: string;
  normalizedConcept: string;

  classification: {
    id: number;
    name: string;
  };
}

export interface ExpenseConceptCatalog extends Catalog {
  normalizedConcept: string;

  classification: {
    id: number;
    name: string;
  };
}

@Injectable({ providedIn: 'root' })
export class CatalogsService {
  private apiUrl = `${environment.apiUrl}`;
  private readonly http = inject(HttpClient);

  suppliersCatalog(searchTerm: string = ''): Observable<Catalog[]> {
    const url = `${this.apiUrl}/suppliers/catalog`;
    let params = new HttpParams();

    if (searchTerm) params = params.set('search', searchTerm);

    return this.http.get<Catalog[]>(url, { params });
  }

  productsCatalog(searchTerm: string = ''): Observable<Catalog[]> {
    const url = `${this.apiUrl}/products/catalog`;
    let params = new HttpParams();

    if (searchTerm) params = params.set('search', searchTerm);

    return this.http.get<Catalog[]>(url, { params });
  }

  productsFilterCatalog(searchTerm: string = ''): Observable<Catalog[]> {
    const term = searchTerm.trim();
    if (!term) return of([]);

    const textOption = productTextFilterOption(term);
    // Mantener la búsqueda histórica de un solo carácter sin descargar
    // una lista potencialmente enorme del catálogo.
    if (term.length < 2) return of([textOption]);

    return this.productsCatalog(term).pipe(
      map((products) => [textOption, ...(products ?? [])]),
    );
  }

  expenseConceptsCatalog(
    searchTerm: string = '',
  ): Observable<ExpenseConceptCatalog[]> {

    const url =
      `${this.apiUrl}/expense-classifications/concept-suggestions`;

    let params =
      new HttpParams();

    if (searchTerm?.trim()) {
      params = params.set(
        'search',
        searchTerm.trim(),
      );
    }

    return this.http
      .get<ExpenseConceptSuggestionResponse[]>(
        url,
        {
          params,
        },
      )
      .pipe(
        map((rows) =>
          rows.map((row) => ({
            id:
              row.mappingId,

            name:
              row.conceptName,

            normalizedConcept:
              row.normalizedConcept,

            classification:
              row.classification,
          })),
        ),
      );
  }

  projectsCatalog(
    searchTerm: string = '',
    extraParams?: Record<string, any>,
  ): Observable<Catalog[]> {
    const url = `${this.apiUrl}/projects/catalog`;
    let params = new HttpParams();

    if (searchTerm?.trim()) {
      params = params.set('search', searchTerm.trim());
    }

    if (extraParams) {
      for (const [key, value] of Object.entries(extraParams)) {
        // El catálogo operativo de proyectos siempre debe traer solo abiertos.
        // Los cerrados solo se consultan desde la tabla de proyectos.
        if (key === 'statusProject') continue;

        if (value === undefined || value === null) continue;
        if (typeof value === 'string' && value.trim() === '') continue;

        if (Array.isArray(value)) {
          for (const v of value) {
            if (v === undefined || v === null) continue;
            params = params.append(key, String(v));
          }
        } else {
          params = params.set(key, String(value));
        }
      }
    }

    return this.http.get<Catalog[]>(url, { params });
  }

  responsibleCatalog(searchTerm: string = ''): Observable<Catalog[]> {
    const url = `${this.apiUrl}/responsibles/catalog`;
    let params = new HttpParams();

    if (searchTerm) params = params.set('search', searchTerm);

    return this.http.get<Catalog[]>(url, { params });
  }

  clientsCatalog(searchTerm: string = ''): Observable<Catalog[]> {
    const url = `${this.apiUrl}/clients/catalog`;
    let params = new HttpParams();

    if (searchTerm) params = params.set('search', searchTerm);

    return this.http.get<Catalog[]>(url, { params });
  }

  statusExpenseCatalog(): Observable<Catalog[]> {
    return this.http.get<Catalog[]>(`${this.apiUrl}/status-expense/catalog`);
  }

  areasSuppliersCatalog(): Observable<Catalog[]> {
    return this.http.get<Catalog[]>(`${this.apiUrl}/areas/catalog`);
  }

  rolesCatalog(): Observable<Catalog[]> {
    return this.http.get<Catalog[]>(`${this.apiUrl}/roles/catalog`);
  }

  measurementUnitsCatalog(searchTerm: string = ''): Observable<Catalog[]> {
    const url = `${this.apiUrl}/measurement-units`;
    let params = new HttpParams();

    if (searchTerm?.trim()) {
      params = params.set('search', searchTerm.trim());
    }

    return this.http
      .get<MeasurementUnitCatalogResponse[]>(url, { params })
      .pipe(
        map((units) =>
          units.map((unit) => ({
            id: unit.id,
            name: unit.display_name || unit.name,
          })),
        ),
      );
  }

  purchaseOrderRequesterCandidatesCatalog(
    searchTerm: string = '',
  ): Observable<Catalog[]> {
    const url = `${this.apiUrl}/purchase-orders/requesters/candidates`;
    let params = new HttpParams();

    if (searchTerm?.trim()) {
      params = params.set('search', searchTerm.trim());
    }

    return this.http.get<any[]>(url, { params }).pipe(
      map((rows) =>
        (rows ?? []).map((row) => ({
          id: row.id,
          name:
            row.name ??
            row.full_name ??
            row.employee_name ??
            'Empleado sin nombre',
        })),
      ),
    );
  }

  purchaseOrderAuthorizerCandidatesCatalog(searchTerm: string = ''): Observable<Catalog[]> {
    const url = `${this.apiUrl}/purchase-orders/authorizers/candidates`;

    let params = new HttpParams();

    if (searchTerm?.trim()) {
      params = params.set('search', searchTerm.trim());
    }

    return this.http.get<any[]>(url, { params }).pipe(
      map((rows) =>
        (rows ?? []).map((row) => ({
          id: row.id,
          name: row.name ?? row.full_name ?? row.employee_name ?? 'Empleado sin nombre',
        })),
      ),
    );
  }

  // =========================================================
  // TESORERÍA
  // =========================================================

  treasuryCompaniesCatalog(): Observable<Catalog[]> {
    const url = `${this.apiUrl}/treasury/companies`;

    return this.http.get<any[]>(url).pipe(
      map((rows) =>
        (rows ?? [])
          .filter((row) => row.is_active)
          .map((row) => ({
            id: row.id,
            name: row.name,
          })),
      ),
    );
  }

  treasuryBanksCatalog(): Observable<Catalog[]> {
    const url = `${this.apiUrl}/treasury/banks`;

    return this.http.get<any[]>(url).pipe(
      map((rows) =>
        (rows ?? [])
          .filter((row) => row.is_active)
          .map((row) => ({
            id: row.id,
            name: row.name,
          })),
      ),
    );
  }

  // =========================================================
  // TESORERÍA
  // =========================================================

  treasuryBankAccountsCatalog(onlyActive: boolean = true): Observable<Catalog[]> {
    const url = `${this.apiUrl}/treasury/bank-accounts`;

    let params = new HttpParams();

    if (onlyActive) {
      params = params.set('is_active', 'true');
    }

    return this.http.get<any[]>(url, { params }).pipe(
      map((rows) =>
        (rows ?? []).map((row) => {
          const companyName = row.company?.name ?? 'Sin empresa';
          const bankName = row.bank?.name ?? 'Sin banco';
          const alias = row.alias ?? 'Sin alias';
          const accountIdentifier =
            row.account_identifier ?? row.accountIdentifier ?? 'Sin cuenta';

          return {
            id: row.id,
            name: `${companyName} · ${bankName} · ${alias} · ${accountIdentifier}`,
          };
        }),
      ),
    );
  }


  employeesCatalog(searchTerm: string = ''): Observable<Catalog[]> {
    const url = `${this.apiUrl}/employees/catalog`;
    let params = new HttpParams();

    if (searchTerm?.trim()) {
      params = params.set('search', searchTerm.trim());
    }

    return this.http.get<Catalog[]>(url, { params });
  }

  payrollAuthorizerCandidatesCatalog(
    searchTerm: string = '',
  ): Observable<Catalog[]> {
    const url = `${this.apiUrl}/payroll/authorizers/candidates`;

    let params = new HttpParams();

    if (searchTerm?.trim()) {
      params = params.set('search', searchTerm.trim());
    }

    return this.http.get<any[]>(url, { params }).pipe(
      map((rows) =>
        (rows ?? []).map((row) => ({
          id: row.id,
          name:
            row.name ??
            row.full_name ??
            row.employee_name ??
            'Empleado sin nombre',
        })),
      ),
    );
  }


}