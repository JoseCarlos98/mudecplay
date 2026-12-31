import { CommonModule } from '@angular/common';
import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { catchError, finalize, forkJoin, of } from 'rxjs';

// Angular Material
import { MatButtonModule } from '@angular/material/button';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';

// UI compartidos
import { TreasuryBankHeader } from '../treasury-bank-header/treasury-bank-header';
import { ModuleHeaderConfig } from '../../../../shared/ui/module-header/interfaces/module-header-interface';
import { DataTable } from '../../../../shared/ui/data-table/data-table';
import {
  ColumnsConfig,
  ColumnVariant,
  DataTableSortEvent,
} from '../../../../shared/ui/data-table/interfaces/table-interfaces';
import { SearchMultiSelect } from '../../../../shared/ui/autocomplete-multiple/autocomplete-multiple';
import { BtnsSection } from '../../../../shared/ui/btns-section/btns-section';
import { LoadingOverlay } from '../../../../shared/ui/loading-overlay/loading-overlay';

// Servicios
import { CatalogsService } from '../../../../shared/services/catalogs.service';
import { LocalStorageService } from '../../../../shared/services/local-storage.service';
import { TreasuryService } from '../../services/treasury.service';
import { TREASURY_IMPORT_RESULT_NAVIGATION } from '../../config/treasury-bank-navigation';

// Interfaces
import { Catalog } from '../../../../shared/interfaces/general-interfaces';
import * as entity from '../../interfaces/treasury.interfaces';

// =========================================================
// TESORERÍA: IMPORTACIONES BANCARIAS - CONSTANTES
// =========================================================

const TREASURY_IMPORT_FILES_FILTERS_KEY =
  'mp_treasury_import_files_filters_v1';

const HEADER_CONFIG: ModuleHeaderConfig = {
  help: {
    title: '¿Cómo funciona este módulo?',
    message: 'Consulta el resultado de cada importación de movimientos bancarios.',
    items: [
      'Para recuperar filas con errores, carga el archivo original en la misma cuenta y elige «Reintentar filas con errores».',
      'Revisa los conteos de filas insertadas, duplicadas y con errores antes de continuar con los movimientos.',
      'Puedes seleccionar varias empresas, bancos, cuentas y estatus; los filtros se combinan al buscar.',
    ],
    kind: 'info',
  },
};

const IMPORT_STATUS_OPTIONS: Catalog[] = [
  { id: 'processed', name: 'Procesado' },
  { id: 'processed_with_errors', name: 'Procesado con errores' },
  { id: 'rejected', name: 'Rechazado' },
];

// Lee también el formato v1 anterior, con una selección por campo.
type StoredImportFileFilters = Partial<entity.TreasuryImportFileUiFilters> & {
  company_id?: Catalog | number | string | null;
  bank_id?: Catalog | number | string | null;
  bank_account_id?: Catalog | number | string | null;
  status?: Catalog | string | null;
};

const COLUMNS_CONFIG: ColumnsConfig[] = [
  {
    key: 'created_at_date',
    label: 'Fecha',
    type: 'date',
    sortable: true,
    sortKey: 'created_at',
  },
  {
    key: 'company_name',
    label: 'Empresa',
    sortable: true,
    sortKey: 'company',
  },
  {
    key: 'bank_name',
    label: 'Banco',
    sortable: true,
    sortKey: 'bank',
  },
  {
    key: 'bank_account_display',
    label: 'Cuenta',
  },
  {
    key: 'original_file_name',
    label: 'Archivo',
  },
  {
    key: 'parser_label',
    label: 'Parser',
  },
  {
    key: 'status_label',
    label: 'Estatus',
    type: 'chip',
    sortable: true,
    sortKey: 'status',
    variantResolver: (
      row: entity.TreasuryImportFileTableRow,
    ) =>
      resolveImportStatusVariant(row),
  },
  {
    key: 'total_rows',
    label: 'Total',
    align: 'right',
    sortable: true,
    sortKey: 'total_rows',
  },
  {
    key: 'inserted_rows',
    label: 'Insertadas',
    align: 'right',
    sortable: true,
    sortKey: 'inserted_rows',
  },
  {
    key: 'duplicate_rows',
    label: 'Duplicadas',
    align: 'right',
    sortable: true,
    sortKey: 'duplicate_rows',
  },
  {
    key: 'error_rows',
    label: 'Errores',
    align: 'right',
    sortable: true,
    sortKey: 'error_rows',
  },
];

const DISPLAYED_COLUMNS: string[] = COLUMNS_CONFIG.map((column) => column.key);

function resolveImportStatusVariant(
  row: entity.TreasuryImportFileTableRow,
): ColumnVariant {
  switch (row.status) {
    case 'processed':
      return 'chip-success';

    case 'processed_with_errors':
      return 'chip-warning';

    case 'rejected':
      return 'chip-danger';

    default:
      return 'chip-neutral';
  }
}

@Component({
  selector: 'app-treasury-import-files',
  standalone: true,
  imports: [
    CommonModule,

    // UI
    TreasuryBankHeader,
    DataTable,
    BtnsSection,
    SearchMultiSelect,
    LoadingOverlay,

    // Angular Material
    MatPaginatorModule,
    MatButtonModule,

    // Forms
    FormsModule,
    ReactiveFormsModule,
  ],
  templateUrl: './treasury-import-files.html',
  styleUrl: './treasury-import-files.scss',
})
export class TreasuryImportFiles implements OnInit {
  // =========================================================
  // INYECCIONES
  // =========================================================

  private readonly treasuryService = inject(TreasuryService);
  private readonly catalogsService = inject(CatalogsService);
  private readonly fb = inject(FormBuilder);
  private readonly storage = inject(LocalStorageService);
  private readonly destroyRef = inject(DestroyRef);
  // El contexto de navegación es transitorio: no se persiste al recargar o volver.
  private readonly openedFromImportResult =
    inject(Router).getCurrentNavigation()?.extras.info === TREASURY_IMPORT_RESULT_NAVIGATION;

  // =========================================================
  // CONFIG UI
  // =========================================================

  readonly columnsConfig = COLUMNS_CONFIG;
  readonly displayedColumns = DISPLAYED_COLUMNS;
  readonly headerConfig = HEADER_CONFIG;

  readonly importStatusOptions = IMPORT_STATUS_OPTIONS;

  readonly loadingTable = signal(false);
  readonly loadingCatalogs = signal(false);
  sorts: entity.TreasurySortItem[] = [];

  companyOptions: Catalog[] = [];
  bankOptions: Catalog[] = [];
  bankAccountOptions: Catalog[] = [];

  // =========================================================
  // ESTADO / DATA
  // =========================================================

  filters: entity.TreasuryImportFileFilters = {
    page: 1,
    limit: 10,
    company_ids: [],
    bank_ids: [],
    bank_account_ids: [],
    statuses: [],
    sorts: [],
  };

  importFilesTableData: entity.TreasuryPaginatedResponse<entity.TreasuryImportFileTableRow> = {
    data: [],
    meta: { page: 1, limit: 10, total: 0, total_pages: 0 },
  };

  formFilters = this.fb.group({
    companies: this.fb.control<Catalog[]>([], { nonNullable: true }),
    banks: this.fb.control<Catalog[]>([], { nonNullable: true }),
    bankAccounts: this.fb.control<Catalog[]>([], { nonNullable: true }),
    statuses: this.fb.control<Catalog[]>([], { nonNullable: true }),
  });

  ngOnInit(): void {
    this.loadCatalogs();
  }

  get hasActiveFilters(): boolean {
    const form = this.formFilters.getRawValue();
    const applied = this.filters;
    return !!(
      form.companies.length || form.banks.length || form.bankAccounts.length ||
      form.statuses.length || applied.company_ids?.length ||
      applied.bank_ids?.length || applied.bank_account_ids?.length ||
      applied.statuses?.length || this.sorts.length
    );
  }

  private loadCatalogs(): void {
    this.loadingCatalogs.set(true);

    // El fallo de un catálogo no inutiliza los demás. El interceptor
    // existente muestra los errores HTTP; no duplicamos los toasts.
    forkJoin({
      companies: this.catalogsService.treasuryCompaniesCatalog().pipe(
        catchError((err) => {
          console.error('Error cargando empresas:', err);
          return of([] as Catalog[]);
        }),
      ),
      banks: this.catalogsService.treasuryBanksCatalog().pipe(
        catchError((err) => {
          console.error('Error cargando bancos:', err);
          return of([] as Catalog[]);
        }),
      ),
      bankAccounts: this.catalogsService.treasuryBankAccountsCatalog(false).pipe(
        catchError((err) => {
          console.error('Error cargando cuentas bancarias:', err);
          return of([] as Catalog[]);
        }),
      ),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingCatalogs.set(false)),
      )
      .subscribe({
        next: ({ companies, banks, bankAccounts }) => {
          this.companyOptions = companies ?? [];
          this.bankOptions = banks ?? [];
          this.bankAccountOptions = bankAccounts ?? [];
          this.restoreFiltersFromStorage();
        },
      });
  }

  searchWithFilters(): void {
    if (this.loadingTable() || this.loadingCatalogs()) return;

    const value = this.formFilters.getRawValue();
    const uiState: entity.TreasuryImportFileUiFilters = {
      company_ids: this.normalizeFilterIds(value.companies),
      bank_ids: this.normalizeFilterIds(value.banks),
      bank_account_ids: this.normalizeFilterIds(value.bankAccounts),
      statuses: this.normalizeStatuses(value.statuses),
      sorts: [...this.sorts],
      page: 1,
      limit: this.filters.limit,
    };

    this.filters = this.buildBackendFiltersFromUi(uiState);
    this.saveFiltersToStorage();
    this.loadImportFiles();
  }

  clearAllAndSearch(): void {
    if (this.loadingTable() || this.loadingCatalogs()) return;

    this.formFilters.reset({
      companies: [],
      banks: [],
      bankAccounts: [],
      statuses: [],
    }, { emitEvent: false });

    this.sorts = [];
    this.filters = {
      page: 1,
      limit: this.filters.limit,
      company_ids: [],
      bank_ids: [],
      bank_account_ids: [],
      statuses: [],
      sorts: [],
    };

    this.storage.removeItem(TREASURY_IMPORT_FILES_FILTERS_KEY);
    this.loadImportFiles();
  }

  loadImportFiles(): void {
    if (this.loadingTable()) return;

    this.loadingTable.set(true);
    this.treasuryService.getImportFiles(this.filters)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingTable.set(false)),
      )
      .subscribe({
        next: (response) => {
          this.importFilesTableData = {
            ...response,
            data: (response.data ?? []).map((row) => this.mapImportFileRow(row)),
          };
        },
        error: (err) => {
          console.error('Error cargando importaciones bancarias:', err);
          // No presentar resultados de la consulta anterior con filtros nuevos.
          this.importFilesTableData = {
            data: [],
            meta: {
              page: this.filters.page,
              limit: this.filters.limit,
              total: 0,
              total_pages: 0,
            },
          };
        },
      });
  }

  private buildBackendFiltersFromUi(
    ui: entity.TreasuryImportFileUiFilters,
  ): entity.TreasuryImportFileFilters {
    return {
      page: ui.page,
      limit: ui.limit,
      company_ids: this.normalizeFilterIds(ui.company_ids),
      bank_ids: this.normalizeFilterIds(ui.bank_ids),
      bank_account_ids: this.normalizeFilterIds(ui.bank_account_ids),
      statuses: this.normalizeStatuses(ui.statuses),
      sorts: [...ui.sorts],
    };
  }

  private mapImportFileRow(
    row: entity.TreasuryImportFile,
  ): entity.TreasuryImportFileTableRow {
    return {
      ...row,

      company_name: row.company?.name ?? null,
      bank_name: row.bank?.name ?? null,
      bank_account_display: this.getBankAccountDisplay(row),

      status_label: this.getImportStatusLabel(row.status),
      parser_label: row.parser_code?.toUpperCase() || 'Sin parser',

      created_at_date: row.created_at ?? null,

      rows_summary: `${row.inserted_rows ?? 0} insertadas / ${row.duplicate_rows ?? 0
        } duplicadas / ${row.error_rows ?? 0} errores`,

      uploaded_by_display:
        row.uploaded_by_user?.name ??
        row.uploaded_by_user?.email ??
        null,

      error_message_display: row.error_message ?? null,
    };
  }

  // =========================================================
  // PAGINACIÓN
  // =========================================================

  onPageChange(event: PageEvent): void {
    if (this.loadingTable() || this.loadingCatalogs()) return;
    this.filters.page = event.pageIndex + 1;
    this.filters.limit = event.pageSize;

    this.saveFiltersToStorage();
    this.loadImportFiles();
  }

  // =========================================================
  // ORDENAMIENTO
  // =========================================================

  onSortChange(event: DataTableSortEvent): void {
    if (this.loadingTable() || this.loadingCatalogs()) return;

    this.sorts = this.normalizeSorts(event.sorts);
    this.filters = { ...this.filters, page: 1, sorts: [...this.sorts] };

    this.saveFiltersToStorage();
    this.loadImportFiles();
  }

  // =========================================================
  // ACCIONES FOOTER-FILTROS
  // =========================================================

  onBtnsSectionAction(action: string): void {
    switch (action) {
      case 'search':
        this.searchWithFilters();
        break;

      case 'clean':
        this.clearAllAndSearch();
        break;

      default:
        break;
    }
  }

  // =========================================================
  // LOCAL STORAGE
  // =========================================================

  private restoreFiltersFromStorage(): void {
    const saved = this.storage.getItem<StoredImportFileFilters>(
      TREASURY_IMPORT_FILES_FILTERS_KEY,
    );

    if (this.openedFromImportResult) {
      // Abrir sin los filtros previos y con el orden predeterminado (más recientes primero).
      // Los filtros y la página ya se inicializan vacíos; conservar el tamaño de página.
      const savedLimit = saved?.limit ?? this.filters.limit;
      if (Number.isInteger(savedLimit) && savedLimit > 0 && savedLimit <= 100) {
        this.filters.limit = savedLimit;
      }
      this.saveFiltersToStorage();
      this.loadImportFiles();
      return;
    }

    if (!saved) {
      this.loadImportFiles();
      return;
    }

    this.sorts = this.normalizeSorts(saved.sorts);

    const savedPage = saved.page ?? 1;
    const savedLimit = saved.limit ?? this.filters.limit;

    const uiState: entity.TreasuryImportFileUiFilters = {
      company_ids: this.normalizeFilterIds(saved.company_ids ?? saved.company_id),
      bank_ids: this.normalizeFilterIds(saved.bank_ids ?? saved.bank_id),
      bank_account_ids: this.normalizeFilterIds(saved.bank_account_ids ?? saved.bank_account_id),
      statuses: this.normalizeStatuses(saved.statuses ?? saved.status),
      sorts: [...this.sorts],
      page: Number.isSafeInteger(savedPage) && savedPage > 0 ? savedPage : 1,
      limit: Number.isInteger(savedLimit) && savedLimit > 0 && savedLimit <= 100
        ? savedLimit : this.filters.limit,
    };

    this.formFilters.patchValue({
      companies: this.restoreCatalogSelections(uiState.company_ids, this.companyOptions, 'Empresa'),
      banks: this.restoreCatalogSelections(uiState.bank_ids, this.bankOptions, 'Banco'),
      bankAccounts: this.restoreCatalogSelections(uiState.bank_account_ids, this.bankAccountOptions, 'Cuenta'),
      statuses: this.restoreCatalogSelections(uiState.statuses, this.importStatusOptions, 'Estatus'),
    }, { emitEvent: false });

    this.filters = this.buildBackendFiltersFromUi(uiState);
    this.saveFiltersToStorage();
    this.loadImportFiles();
  }

  private saveFiltersToStorage(): void {
    // Persiste la consulta aplicada, no cambios sin buscar al paginar u ordenar.
    const applied = this.filters;
    const uiState: entity.TreasuryImportFileUiFilters = {
      company_ids: applied.company_ids ?? [],
      bank_ids: applied.bank_ids ?? [],
      bank_account_ids: applied.bank_account_ids ?? [],
      statuses: applied.statuses ?? [],
      sorts: [...this.sorts],
      page: applied.page,
      limit: applied.limit,
    };
    this.storage.setItem(TREASURY_IMPORT_FILES_FILTERS_KEY, uiState);
  }

  private normalizeFilterIds(value: unknown): number[] {
    const values = Array.isArray(value) ? value : [value];
    return [...new Set(values.flatMap((item) => {
      const raw = item && typeof item === 'object' && 'id' in item ? item.id : item;
      if (typeof raw !== 'number' &&
          (typeof raw !== 'string' || !/^\s*\d+\s*$/.test(raw))) return [];
      const id = Number(raw);
      return Number.isSafeInteger(id) && id > 0 && id <= 4294967295 ? [id] : [];
    }))];
  }

  private normalizeStatuses(value: unknown): entity.TreasuryImportFileStatus[] {
    const values = Array.isArray(value) ? value : [value];
    return [...new Set(values.flatMap((item) => {
      const raw = item && typeof item === 'object' && 'id' in item ? item.id : item;
      return raw === 'processed' || raw === 'processed_with_errors' || raw === 'rejected'
        ? [raw] : [];
    }))];
  }

  private normalizeSorts(value: unknown): entity.TreasurySortItem[] {
    if (!Array.isArray(value)) return [];
    const allowed = new Set(this.columnsConfig.filter((column) => column.sortable)
      .map((column) => column.sortKey ?? column.key));
    const seen = new Set<string>();
    const sorts: entity.TreasurySortItem[] = [];
    for (const item of value) {
      if (!item || typeof item.key !== 'string' || !allowed.has(item.key) ||
          seen.has(item.key) || (item.direction !== 'asc' && item.direction !== 'desc')) continue;
      seen.add(item.key);
      sorts.push({ key: item.key, direction: item.direction });
    }
    return sorts;
  }

  private restoreCatalogSelections(
    ids: (number | string)[], options: Catalog[], label: string,
  ): Catalog[] {
    const byId = new Map(options.map((option) => [String(option.id), option]));
    // No perder un filtro histórico si la cuenta/el catálogo ya no está disponible.
    return ids.map((id) => byId.get(String(id)) ?? {
      id, name: `${label} ${id} (no disponible)`,
    });
  }

  private getBankAccountDisplay(row: entity.TreasuryImportFile): string | null {
    const alias = row.bank_account?.alias?.trim();
    const identifier = row.bank_account?.account_identifier?.trim();

    if (alias && identifier) return `${alias} · ${identifier}`;
    if (alias) return alias;
    if (identifier) return identifier;

    return null;
  }

  private getImportStatusLabel(status: string | null | undefined): string {
    switch (status) {
      case 'processed':
        return 'Procesado';

      case 'processed_with_errors':
        return 'Procesado con errores';

      case 'rejected':
        return 'Rechazado';

      default:
        return 'Sin estatus';
    }
  }

}
