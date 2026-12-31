import { canReopenManualBalance } from '../../config/treasury-manual-reopen';
import { treasuryMovementStatusVariant } from '../../config/treasury-status-variants';
import { CommonModule } from '@angular/common';
import { PermissionsService } from '../../../../auth/services/permissions.service';
import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { finalize, forkJoin, Observable, of, switchMap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

// Angular Material
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';

// UI compartidos
import { TreasuryBankHeader } from '../treasury-bank-header/treasury-bank-header';
import { ModuleHeaderConfig } from '../../../../shared/ui/module-header/interfaces/module-header-interface';
import { DataTable } from '../../../../shared/ui/data-table/data-table';
import {
  ColumnsConfig,
  ColumnVariant,
  DataTableActionEvent,
  DataTableExtraAction,
  DataTableSortEvent,
} from '../../../../shared/ui/data-table/interfaces/table-interfaces';
import { InputField } from '../../../../shared/ui/input-field/input-field';
import { InputSelect } from '../../../../shared/ui/input-select/input-select';
import { SearchMultiSelect } from '../../../../shared/ui/autocomplete-multiple/autocomplete-multiple';
import {
  DateRangeValue,
  InputDate,
} from '../../../../shared/ui/input-date/input-date';
import { BtnsSection } from '../../../../shared/ui/btns-section/btns-section';
import { LoadingOverlay } from '../../../../shared/ui/loading-overlay/loading-overlay';

// Servicios
import { CatalogsService } from '../../../../shared/services/catalogs.service';
import { LocalStorageService } from '../../../../shared/services/local-storage.service';
import { TreasuryService } from '../../services/treasury.service';

// Interfaces
import { Catalog } from '../../../../shared/interfaces/general-interfaces';
import * as entity from '../../interfaces/treasury.interfaces';
import { DialogService } from '../../../../shared/services/dialog.service';
import { ModalAccountsPayableManualReopen } from '../treasury-accounts-payable/components/modal-accounts-payable-manual-reopen/modal-accounts-payable-manual-reopen';
import { TreasuryBankMovementHistoryCurrentMovement, TreasuryManualReopenBankMovementModalData, TreasuryManualReopenBankMovementResponse } from '../treasury-accounts-payable/interfaces/treasury-accounts-payable.interfaces';
import { roundMoney } from '../../../../shared/helpers/general-helpers';
import { ModalBankMovementClassification } from '../treasury-accounts-payable/components/modal-bank-movement-classification/modal-bank-movement-classification';
import { ModalAccountsPayableHistory } from '../treasury-accounts-payable/components/modal-accounts-payable-history/modal-accounts-payable-history';
import { TreasuryAccountsReceivableService } from '../treasury-accounts-receivable/services/treasury-accounts-receivable.service';
import { TreasuryReceivableBankMovementHistoryResponse, TreasuryReceivableManualReopenModalData, TreasuryReceivableMovementMutationResponse } from '../treasury-accounts-receivable/interfaces/treasury-accounts-receivable.interfaces';
import { ModalAccountsReceivableManualReopen } from '../treasury-accounts-receivable/components/modal-accounts-receivable-manual-reopen/modal-accounts-receivable-manual-reopen';
import { ModalReceivableMovementHistory } from '../treasury-accounts-receivable/components/modal-receivable-movement-history/modal-receivable-movement-history';

// =========================================================
// TESORERÍA: MOVIMIENTOS BANCARIOS - CONSTANTES
// =========================================================

const TREASURY_BANK_MOVEMENTS_FILTERS_KEY =
  'mp_treasury_bank_movements_filters_v1';

const HEADER_CONFIG: ModuleHeaderConfig = {
  help: {
    title: '¿Cómo funciona este módulo?',
    message: 'Consulta las entradas y salidas bancarias importadas.',
    items: [
      'El importe original corresponde al movimiento; el disponible es el saldo que aún puede aplicarse.',
      'Las aplicaciones de pagos y cobros se gestionan en las pantallas correspondientes de Tesorería.',
      'Busca por descripción, referencia, recibo, rastreo o contraparte. Los filtros seleccionados se combinan al buscar.',
    ],
    kind: 'info',
  },
};

const MOVEMENT_TYPE_OPTIONS: Catalog[] = [
  { id: 'inflow', name: 'Entradas' },
  { id: 'outflow', name: 'Salidas' },
];

const MOVEMENT_STATUS_OPTIONS: Catalog[] = [
  { id: 'unmatched', name: 'Pendiente' },
  { id: 'partially_matched', name: 'Parcial' },
  { id: 'matched', name: 'Conciliado' },
  { id: 'classified', name: 'Clasificado' },
  { id: 'ignored', name: 'Ignorado' },
  { id: 'internal_transfer', name: 'Traspaso interno' },
  { id: 'manually_closed', name: 'Cerrado manualmente' },
  { id: 'cancelled', name: 'Cancelado' },
];

const COLUMNS_CONFIG:
  ColumnsConfig[] = [

    {
      key: 'movement_date',
      label: 'Fecha',
      type: 'date',

      sortable: true,
      sortKey: 'movement_date',
    },

    {
      key: 'movement_time',
      label: 'Hora',

      sortable: true,
      sortKey: 'movement_time',
    },

    {
      key: 'movement_type_label',
      label: 'Tipo',
      type: 'chip',

      sortable: true,
      sortKey: 'movement_type',

      variantResolver: (
        row:
          entity.TreasuryBankMovementTableRow,
      ) =>
        resolveMovementTypeVariant(
          row,
        ),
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

      sortable: true,
      sortKey: 'bank_account',
    },

    {
      key: 'description_original',
      label: 'Descripción',

      sortable: true,
      sortKey: 'description',
    },

    {
      key: 'classification_label',
      label: 'Clasificación',
      type: 'chip',
      typeVariant: 'chip-neutral',

      sortable: true,
      sortKey: 'classification',
    },

    {
      key: 'amount',
      label: 'Monto',
      type: 'money',
      align: 'right',

      sortable: true,
      sortKey: 'amount',
    },

    {
      key: 'available_amount',
      label: 'Disponible',
      type: 'money',
      align: 'right',

      sortable: true,
      sortKey: 'available_amount',
    },

    {
      key: 'status_label',
      label: 'Estatus',
      type: 'chip',

      sortable: true,
      sortKey: 'status',

      variantResolver: (
        row:
          entity.TreasuryBankMovementTableRow,
      ) =>
        resolveMovementStatusVariant(
          row,
        ),
    },
  ];
const DISPLAYED_COLUMNS: string[] = [
  ...COLUMNS_CONFIG.map(
    (column) => column.key,
  ),
  'actions',
];

function resolveMovementTypeVariant(
  row: entity.TreasuryBankMovementTableRow,
): ColumnVariant {
  return row.movement_type === 'inflow' ? 'chip-success' : 'chip-danger';
}

function resolveMovementStatusVariant(
  row: entity.TreasuryBankMovementTableRow,
): ColumnVariant {
  return treasuryMovementStatusVariant(row.status);
}

// Compatibilidad con los filtros singulares guardados antes de TES 03.
type StoredBankMovementFilters = Partial<entity.TreasuryBankMovementUiFilters> & {
  company_id?: Catalog | number | string | null;
  bank_id?: Catalog | number | string | null;
  bank_account_id?: Catalog | number | string | null;
  status?: entity.TreasuryBankMovementStatus | '';
};

@Component({
  selector: 'app-treasury-bank-movements',
  standalone: true,
  imports: [
    CommonModule,

    // UI
    TreasuryBankHeader,
    DataTable,
    BtnsSection,
    InputDate,
    InputField,
    InputSelect,
    SearchMultiSelect,
    LoadingOverlay,

    // Angular Material
    MatPaginatorModule,
    MatFormFieldModule,
    MatSelectModule,
    MatInputModule,
    MatIconModule,
    MatTableModule,
    MatButtonModule,

    // Forms
    FormsModule,
    ReactiveFormsModule,
  ],
  templateUrl: './treasury-bank-movements.html',
  styleUrl: './treasury-bank-movements.scss',
})
export class TreasuryBankMovements implements OnInit {
  // =========================================================
  // INYECCIONES
  // =========================================================

  private readonly destroyRef = inject(DestroyRef);
  private readonly treasuryService = inject(TreasuryService);
  private readonly catalogsService = inject(CatalogsService);
  private readonly fb = inject(FormBuilder);
  private readonly storage = inject(LocalStorageService);
  private readonly dialogService = inject(DialogService);
  private readonly accountsReceivableService =
    inject(
      TreasuryAccountsReceivableService,
    );
  // =========================================================
  // CONFIG UI
  // =========================================================

  readonly columnsConfig = COLUMNS_CONFIG;
  readonly displayedColumns = DISPLAYED_COLUMNS;
  readonly headerConfig = HEADER_CONFIG;

  readonly movementTypeOptions = MOVEMENT_TYPE_OPTIONS;
  readonly movementStatusOptions = MOVEMENT_STATUS_OPTIONS;

  readonly loadingTable = signal(false);
  readonly loadingCatalogs = signal(false);
  sorts:
    entity.TreasurySortItem[] = [];

  companyOptions: Catalog[] = [];
  bankOptions: Catalog[] = [];
  bankAccountOptions: Catalog[] = [];
  classificationOptions: Catalog[] = [];

  // =========================================================
  // ESTADO / DATA
  // =========================================================

  filters: entity.TreasuryBankMovementFilters = {
    page: 1,
    limit: 10,
    search: '',
    company_ids: [],
    bank_ids: [],
    bank_account_ids: [],
    date_from: null,
    date_to: null,
    classifications: [],
    movement_type: null,
    statuses: [],
    sorts: [],
  };

  bankMovementsTableData: entity.TreasuryBankMovementsTablePaginatedResponse = {
    data: [],
    meta: { page: 1, limit: 10, total: 0, total_pages: 0 },
  };

  formFilters = this.fb.group({
    dateRange: this.fb.control<DateRangeValue | null>(null),
    search: this.fb.control<string>(''),
    companies: this.fb.control<Catalog[]>([], { nonNullable: true }),
    banks: this.fb.control<Catalog[]>([], { nonNullable: true }),
    bankAccounts: this.fb.control<Catalog[]>([], { nonNullable: true }),
    movement_type: this.fb.control<entity.TreasuryBankMovementType | ''>(''),
    statuses: this.fb.control<Catalog[]>([], { nonNullable: true }),
    classifications: this.fb.control<Catalog[]>([], { nonNullable: true }),
  });

  // =========================================================
  // CICLO DE VIDA
  // =========================================================

  ngOnInit(): void {
    this.loadCatalogs();
  }

  // =========================================================
  // GETTERS UI
  // =========================================================

  get hasActiveFilters(): boolean {
    const form = this.formFilters.getRawValue();
    const applied = this.filters;

    return !!(
      form.dateRange?.startDate || form.dateRange?.endDate ||
      form.search?.trim() || form.companies.length || form.banks.length ||
      form.bankAccounts.length || form.movement_type || form.statuses.length ||
      form.classifications.length ||
      applied.date_from || applied.date_to || applied.search?.trim() ||
      applied.company_ids?.length || applied.bank_ids?.length ||
      applied.bank_account_ids?.length || applied.movement_type ||
      applied.statuses?.length || applied.classifications?.length ||
      this.sorts.length
    );
  }

  // =========================================================
  // CARGA DE CATÁLOGOS
  // =========================================================

  private loadCatalogs(): void {
    this.loadingCatalogs.set(true);

    forkJoin({
      companies: this.catalogsService.treasuryCompaniesCatalog(),
      banks: this.catalogsService.treasuryBanksCatalog(),
      bankAccounts: this.catalogsService.treasuryBankAccountsCatalog(false),
      classifications:
        this.treasuryService.getBankMovementClassifications(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingCatalogs.set(false)),
      )
      .subscribe({
        next: ({ companies, banks, bankAccounts, classifications }) => {
          this.companyOptions = companies ?? [];
          this.bankOptions = banks ?? [];
          this.bankAccountOptions = bankAccounts ?? [];
          this.classificationOptions = classifications ?? [];
          this.restoreFiltersFromStorage();
        },
        error: (err) => {
          console.error('Error cargando catálogos de movimientos:', err);
          // La consulta del listado sigue disponible si falla un catálogo.
          this.restoreFiltersFromStorage();
        },
      });
  }

  // =========================================================
  // FILTROS + BÚSQUEDA
  // =========================================================

  searchWithFilters(): void {
    if (this.loadingTable() || this.loadingCatalogs()) return;

    const value = this.formFilters.getRawValue();
    const uiState: entity.TreasuryBankMovementUiFilters = {
      dateRange: value.dateRange ?? null,
      search: value.search?.trim() || '',
      company_ids: this.normalizeFilterIds(value.companies),
      bank_ids: this.normalizeFilterIds(value.banks),
      bank_account_ids: this.normalizeFilterIds(value.bankAccounts),
      movement_type: value.movement_type || '',
      statuses: this.normalizeStringValues(value.statuses),
      classifications: this.normalizeStringValues(value.classifications),
      sorts: [...this.sorts],
      page: 1,
      limit: this.filters.limit,
    };

    this.filters = this.buildBackendFiltersFromUi(uiState);
    this.saveFiltersToStorage(uiState);
    this.loadBankMovements();
  }

  // =========================================================
  // ORDENAMIENTO
  // =========================================================

  onSortChange(event: DataTableSortEvent): void {
    if (this.loadingTable() || this.loadingCatalogs()) return;
    this.sorts = [...event.sorts];
    this.filters = {
      ...this.filters,
      page: 1,
      sorts: [...this.sorts],
    };

    this.saveFiltersToStorage();
    this.loadBankMovements();
  }

  clearAllAndSearch(): void {
    if (this.loadingTable() || this.loadingCatalogs()) return;

    this.formFilters.reset({
      dateRange: null,
      search: '',
      companies: [],
      banks: [],
      bankAccounts: [],
      movement_type: '',
      statuses: [],
      classifications: [],
    }, { emitEvent: false });

    this.sorts = [];
    this.filters = {
      page: 1,
      limit: this.filters.limit,
      search: '',
      company_ids: [],
      bank_ids: [],
      bank_account_ids: [],
      date_from: null,
      date_to: null,
      movement_type: null,
      statuses: [],
      classifications: [],
      sorts: [],
    };

    this.storage.removeItem(TREASURY_BANK_MOVEMENTS_FILTERS_KEY);
    this.loadBankMovements();
  }

  loadBankMovements(): void {
    if (this.loadingTable()) return;

    this.loadingTable.set(true);

    this.fetchBankMovementsPage()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingTable.set(false)),
      )
      .subscribe({
        next: (response) => {
          const data = (response.data ?? []).map((row) =>
            this.mapBankMovementRow(row),
          );

          this.bankMovementsTableData = {
            ...response,
            data,
          };
        },
        error: (err) => {
          // El interceptor muestra el error. No conservar filas de una consulta
          // anterior como si pertenecieran a los filtros o saldos actuales.
          this.bankMovementsTableData = {
            data: [],
            meta: {
              page: this.filters.page,
              limit: this.filters.limit,
              total: 0,
              total_pages: 0,
            },
          };
          console.error('Error cargando movimientos bancarios:', err);
        },
      });
  }

  private fetchBankMovementsPage(): Observable<entity.TreasuryBankMovementsPaginatedResponse> {
    return this.treasuryService.getBankMovements(this.filters).pipe(
      switchMap(response => {
        const lastPage = Math.max(1, response.meta.total_pages);
        if (this.filters.page <= lastPage) {
          return of(response);
        }

        // Si una operación dejó vacía la página actual, volver a la última
        // disponible sin perder filtros, ordenamiento ni tamaño de página.
        this.filters = { ...this.filters, page: lastPage };
        this.saveFiltersToStorage();

        // La página disminuye en cada corrección. Si los resultados vuelven
        // a reducirse durante la consulta, también se recupera la nueva página.
        return this.fetchBankMovementsPage();
      }),
    );
  }

  private buildBackendFiltersFromUi(
    ui: entity.TreasuryBankMovementUiFilters,
  ): entity.TreasuryBankMovementFilters {
    return {
      page: ui.page,
      limit: ui.limit,
      search: ui.search?.trim() || '',
      company_ids: this.normalizeFilterIds(ui.company_ids),
      bank_ids: this.normalizeFilterIds(ui.bank_ids),
      bank_account_ids: this.normalizeFilterIds(ui.bank_account_ids),
      classifications: this.normalizeStringValues(ui.classifications),
      date_from: ui.dateRange?.startDate ?? null,
      date_to: ui.dateRange?.endDate ?? null,
      movement_type: ui.movement_type || null,
      statuses: this.normalizeStringValues(ui.statuses),
      sorts: [...(ui.sorts ?? [])],
    };
  }

  private mapBankMovementRow(
    row: entity.TreasuryBankMovement,
  ): entity.TreasuryBankMovementTableRow {
    return {
      ...row,

      company_name: row.company?.name ?? null,
      bank_name: row.bank?.name ?? null,
      bank_account_display: this.getBankAccountDisplay(row),

      movement_type_label: this.getMovementTypeLabel(row.movement_type),

      classification_label: this.getClassificationLabel(row.classification),
      status_label: this.getStatusLabel(row.status),

      reference_display:
        row.bank_reference ??
        row.receipt_number ??
        row.tracking_key ??
        null,

      counterparty_display:
        row.counterparty_name ??
        row.counterparty_account ??
        null,

      import_file_name:
        row.import_file?.original_file_name ?? null,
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
    this.loadBankMovements();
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
    const saved = this.storage.getItem<StoredBankMovementFilters>(
      TREASURY_BANK_MOVEMENTS_FILTERS_KEY,
    );

    if (!saved) {
      this.sorts = [];
      this.loadBankMovements();
      return;
    }

    this.sorts = Array.isArray(saved.sorts) ? [...saved.sorts] : [];

    const savedPage = saved.page ?? 1;
    const savedLimit = saved.limit ?? this.filters.limit;

    const uiState: entity.TreasuryBankMovementUiFilters = {
      dateRange: this.normalizeDateRange(saved.dateRange),
      search: typeof saved.search === 'string' ? saved.search : '',
      company_ids: this.normalizeFilterIds(saved.company_ids ?? saved.company_id),
      bank_ids: this.normalizeFilterIds(saved.bank_ids ?? saved.bank_id),
      bank_account_ids: this.normalizeFilterIds(
        saved.bank_account_ids ?? saved.bank_account_id,
      ),
      movement_type: saved.movement_type === 'inflow' || saved.movement_type === 'outflow'
        ? saved.movement_type : '',
      statuses: this.normalizeStringValues(saved.statuses ?? saved.status),
      classifications: this.normalizeStringValues(saved.classifications),
      sorts: [...this.sorts],
      page: Number.isInteger(savedPage) && savedPage > 0 ? savedPage : 1,
      limit: Number.isInteger(savedLimit) && savedLimit > 0 && savedLimit <= 100
        ? savedLimit : this.filters.limit,
    };

    this.formFilters.patchValue({
      dateRange: uiState.dateRange,
      search: uiState.search,
      companies: this.restoreCatalogSelections(uiState.company_ids, this.companyOptions, 'Empresa'),
      banks: this.restoreCatalogSelections(uiState.bank_ids, this.bankOptions, 'Banco'),
      bankAccounts: this.restoreCatalogSelections(uiState.bank_account_ids, this.bankAccountOptions, 'Cuenta'),
      movement_type: uiState.movement_type,
      statuses: this.restoreCatalogSelections(uiState.statuses, this.movementStatusOptions, 'Estatus'),
      classifications: this.restoreCatalogSelections(uiState.classifications, this.classificationOptions, 'Clasificación'),
    }, { emitEvent: false });

    this.filters = this.buildBackendFiltersFromUi(uiState);
    this.saveFiltersToStorage(uiState);
    this.loadBankMovements();
  }

  private saveFiltersToStorage(state?: entity.TreasuryBankMovementUiFilters): void {
    // Al paginar u ordenar, persiste lo aplicado, no el borrador del formulario.
    const applied = this.filters;
    const uiState: entity.TreasuryBankMovementUiFilters = state ?? {
      dateRange: applied.date_from || applied.date_to ? {
        startDate: applied.date_from ?? null,
        endDate: applied.date_to ?? null,
      } : null,
      search: applied.search ?? '',
      company_ids: applied.company_ids ?? [],
      bank_ids: applied.bank_ids ?? [],
      bank_account_ids: applied.bank_account_ids ?? [],
      movement_type: applied.movement_type === 'inflow' || applied.movement_type === 'outflow'
        ? applied.movement_type : '',
      statuses: applied.statuses ?? [],
      classifications: applied.classifications ?? [],
      sorts: [...this.sorts],
      page: applied.page,
      limit: applied.limit,
    };

    this.storage.setItem(TREASURY_BANK_MOVEMENTS_FILTERS_KEY, uiState);
  }

  // =========================================================
  // HELPERS
  // =========================================================

  private getBankAccountDisplay(
    row: entity.TreasuryBankMovement,
  ): string {
    const alias = row.bank_account?.alias?.trim();
    const identifier = row.bank_account?.account_identifier?.trim();

    if (alias && identifier) return `${alias} · ${identifier}`;
    if (alias) return alias;
    if (identifier) return identifier;

    return 'Sin cuenta';
  }

  private getMovementTypeLabel(type: string | null | undefined): string {
    switch (type) {
      case 'inflow':
        return 'Entrada';

      case 'outflow':
        return 'Salida';

      default:
        return 'Sin tipo';
    }
  }

  private getStatusLabel(status: string | null | undefined): string {
    switch (status) {
      case 'unmatched':
        return 'Pendiente';

      case 'partially_matched':
        return 'Parcial';

      case 'matched':
        return 'Conciliado';

      case 'classified':
        return 'Clasificado';

      case 'ignored':
        return 'Ignorado';

      case 'internal_transfer':
        return 'Traspaso interno';

      case 'manually_closed':
        return 'Cerrado manualmente';

      case 'cancelled':
        return 'Cancelado';

      default:
        return 'Sin estatus';
    }
  }

  private getClassificationLabel(
    classification: string | null | undefined,
  ): string {
    if (!classification) return 'Sin clasificación';

    if (classification === 'caja_chica') {
      return 'Caja chica';
    }

    return classification
      .split('_')
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  private normalizeFilterIds(value: unknown): number[] {
    const values = Array.isArray(value) ? value : [value];
    return [...new Set(values.flatMap((item) => {
      const raw = item && typeof item === 'object' && 'id' in item
        ? item.id : item;
      if (typeof raw !== 'number' &&
          (typeof raw !== 'string' || !/^\s*\d+\s*$/.test(raw))) return [];
      const id = Number(raw);
      return Number.isSafeInteger(id) && id > 0 && id <= 4294967295
        ? [id] : [];
    }))];
  }

  private normalizeStringValues(value: unknown): string[] {
    const values = Array.isArray(value) ? value : [value];
    return [...new Set(values.flatMap((item) => {
      const raw = item && typeof item === 'object' && 'id' in item
        ? item.id : item;
      return typeof raw === 'string' && raw.trim() ? [raw.trim()] : [];
    }))];
  }

  private restoreCatalogSelections(
    ids: (number | string)[], options: Catalog[], label: string,
  ): Catalog[] {
    const byId = new Map(options.map((option) => [String(option.id), option]));
    // Conservar filtros históricos aunque falte una opción del catálogo.
    return ids.map((id) => byId.get(String(id)) ?? {
      id, name: `${label} ${id} (no disponible)`,
    });
  }

  private normalizeDateRange(
    dateRange:
      | entity.TreasuryBankMovementDateRange
      | DateRangeValue
      | null
      | undefined,
  ): DateRangeValue | null {
    if (!dateRange) return null;

    return {
      startDate: dateRange.startDate ?? null,
      endDate: dateRange.endDate ?? null,
    };
  }

  private readonly permissions = inject(PermissionsService);

  private canViewMovementHistory(row: entity.TreasuryBankMovementTableRow): boolean {
    if (row.movement_type === 'inflow') {
      return this.permissions.isAdmin() ||
        this.permissions.hasRole('TESORERIA_CUENTAS_POR_COBRAR_EDITOR');
    }
    if (row.movement_type === 'outflow') {
      return this.permissions.isAdmin() ||
        this.permissions.hasRole('TESORERIA_CUENTAS_POR_PAGAR_EDITOR');
    }
    return false;
  }

  readonly bankMovementExtraActions:
    DataTableExtraAction<
      entity.TreasuryBankMovementTableRow
    >[] = [
      {
        type: 'movementHistory',

        icon: 'history',

        tooltip:
          'Ver historial',
        visible: (row) => this.canViewMovementHistory(row),
      },
      {
        type: 'changeClassification',

        icon: 'label',

        tooltip:
          'Cambiar clasificación',

        iconClass:
          'table-action-icon--warning',

        roles: [
          'ADMIN_GENERAL',
        ],

        visible: (row) =>
          this.canChangeBankMovementClassification(
            row,
          ),
      },

      {
        type: 'manualReopen',

        icon: 'lock_open',

        tooltip:
          'Reabrir saldo cerrado de la salida',

        iconClass:
          'table-action-icon--info',

        roles: [
          'ADMIN_GENERAL',
        ],

        visible: (row) => canReopenManualBalance(row, 'outflow'),
      },

      {
        type:
          'manualReopenReceivable',

        icon:
          'lock_open',

        tooltip:
          'Reabrir saldo cerrado de la entrada',

        iconClass:
          'table-action-icon--info',

        roles: [
          'ADMIN_GENERAL',
        ],

        visible: (row) => canReopenManualBalance(row, 'inflow'),
      },
    ];

  onBankMovementTableAction(
    event:
      DataTableActionEvent<
        entity.TreasuryBankMovementTableRow
      >,
  ): void {
    if (this.loadingTable() || this.loadingCatalogs()) return;

    switch (event.type) {
      case 'movementHistory':
        this.openMovementHistory(
          event.row,
        );
        break;

      case 'manualReopenReceivable':

        this.openManualReopenReceivable(
          event.row,
        );

        break;

      case 'changeClassification':
        this.openBankMovementClassification(
          event.row,
        );
        break;

      case 'manualReopen':
        this.openManualReopen(
          event.row,
        );
        break;

      default:
        break;
    }
  }

  openMovementHistory(
    row:
      entity.TreasuryBankMovementTableRow,
  ): void {

    if (
      !row?.id || !this.canViewMovementHistory(row)
    ) {

      return;
    }


    // =======================================================
    // ENTRADA → HISTORIAL CxC
    // =======================================================

    if (
      row.movement_type ===
      'inflow'
    ) {

      this.dialogService
        .open(
          ModalReceivableMovementHistory,
          {
            movement_id:
              String(
                row.id,
              ),
          },
          'large',
        )
        .afterClosed()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((historyChanged: boolean | null) => {
          if (historyChanged) {
            this.loadBankMovements();
          }
        });

      return;
    }


    // =======================================================
    // SALIDA → HISTORIAL CxP ACTUAL
    // =======================================================

    if (
      row.movement_type ===
      'outflow'
    ) {

      this.dialogService
        .open(
          ModalAccountsPayableHistory,
          {
            movement:
              row,
          },
          'large',
        )
        .afterClosed()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(
          (
            historyChanged:
              boolean |
              null,
          ) => {

            if (
              !historyChanged
            ) {

              return;
            }


            /*
             * Conservamos exactamente el comportamiento
             * existente de CxP.
             */
            this.loadBankMovements();
          },
        );
    }
  }

  openManualReopenReceivable(
    row:
      entity.TreasuryBankMovementTableRow,
  ): void {

    if (!this.permissions.isAdmin() || !canReopenManualBalance(row, 'inflow')) {
      return;
    }

    /*
     * Consultamos el movimiento desde el contexto CxC.
     *
     * Así usamos el contrato REAL que espera
     * TreasuryReceivableManualReopenModalData
     * y no inventamos propiedades ni hacemos casts.
     */
    this.loadingTable.set(
      true,
    );
    let refreshRequired = false;

    this.accountsReceivableService
      .getBankMovementHistory(
        String(
          row.id,
        ),
      )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.loadingTable.set(false);

          // La comprobación de reapertura puede detectar información anterior
          // a otro cambio. Actualizar después de liberar la carga del detalle.
          if (refreshRequired && !this.destroyRef.destroyed) {
            this.loadBankMovements();
          }
        }),
      )
      .subscribe({

        next: (
          response:
            TreasuryReceivableBankMovementHistoryResponse,
        ) => {

          const movement =
            response.bank_movement;


          if (
            !canReopenManualBalance(movement, 'inflow') ||
            String(movement.id) !== String(row.id)
          ) {
            refreshRequired = true;
            return;
          }

          const modalData:
            TreasuryReceivableManualReopenModalData = {

            movement,
          };


          this.dialogService
            .open(
              ModalAccountsReceivableManualReopen,
              modalData,
              'medium',
            )
            .afterClosed()
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(
              (
                result:
                  | TreasuryReceivableMovementMutationResponse
                  | null,
              ) => {

                if (
                  !result?.success
                ) {

                  return;
                }


                this.loadBankMovements();
              },
            );
        },


        error: (
          error:
            unknown,
        ) => {

          console.error(
            'Error cargando el movimiento CxC para reapertura:',
            error,
          );
        },

      });
  }


  openBankMovementClassification(
    row:
      entity.TreasuryBankMovementTableRow,
  ): void {
    if (
      !this.canChangeBankMovementClassification(
        row,
      )
    ) {
      return;
    }

    const modalData:
      entity.TreasuryBankMovementClassificationModalData = {
      movement: row,
    };

    this.dialogService
      .open(
        ModalBankMovementClassification,
        modalData,
        'medium',
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(
        (
          result:
            | entity.TreasuryUpdateBankMovementClassificationResponse
            | null,
        ) => {
          if (!result?.success) {
            return;
          }

          /*
           * Conserva los filtros y la página actual.
           * Solo consulta nuevamente la tabla.
           */
          this.loadBankMovements();
        },
      );
  }

  private canChangeBankMovementClassification(
    row:
      entity.TreasuryBankMovementTableRow,
  ): boolean {
    const originalAmount =
      roundMoney(
        Number(
          row.amount ?? 0,
        ),
      );

    const availableAmount =
      roundMoney(
        Number(
          row.available_amount ?? 0,
        ),
      );

    const appliedAmount =
      roundMoney(
        Number(
          row.applied_amount ?? 0,
        ),
      );

    const manualClosedAmount =
      roundMoney(
        Number(
          row.manual_closed_amount ?? 0,
        ),
      );

    return (
      Boolean(row?.id) &&
      row.movement_type ===
      'outflow' &&
      row.status ===
      'unmatched' &&
      originalAmount > 0 &&
      availableAmount ===
      originalAmount &&
      appliedAmount === 0 &&
      manualClosedAmount === 0
    );
  }

  openManualReopen(
    row:
      entity.TreasuryBankMovementTableRow,
  ): void {
    if (!this.permissions.isAdmin() || !canReopenManualBalance(row, 'outflow')) {
      return;
    }

    const manualClosedAmount = Number(row.manual_closed_amount);
    const amount =
      Number(row.amount ?? 0);

    const availableAmount =
      Number(
        row.available_amount ??
        0,
      );

    const appliedAmount =
      roundMoney(
        Number(
          row.applied_amount ??
          (
            amount -
            availableAmount -
            manualClosedAmount
          ),
        ),
      );

    const movement:
      TreasuryBankMovementHistoryCurrentMovement = {
      id:
        String(row.id),

      movement_date:
        row.movement_date,

      movement_time:
        row.movement_time ??
        null,

      movement_type:
        row.movement_type,

      amount,

      available_amount:
        availableAmount,

      applied_amount:
        appliedAmount,

      manual_closed_amount:
        manualClosedAmount,

      status:
        row.status,

      classification:
        row.classification ??
        null,

      description_original:
        row.description_original ??
        '',

      bank_reference:
        row.bank_reference ??
        null,

      receipt_number:
        row.receipt_number ??
        null,

      tracking_key:
        row.tracking_key ??
        null,

      company:
        row.company
          ? {
            id:
              row.company.id,

            code:
              row.company.code,

            name:
              row.company.name,
          }
          : null,

      bank:
        row.bank
          ? {
            id:
              row.bank.id,

            code:
              row.bank.code,

            name:
              row.bank.name,
          }
          : null,

      bank_account:
        row.bank_account
          ? {
            id:
              row.bank_account.id,

            account_identifier:
              row.bank_account
                .account_identifier,

            alias:
              row.bank_account.alias,

            currency:
              row.bank_account
                .currency ||
              'MXN',
          }
          : null,
    };

    const modalData:
      TreasuryManualReopenBankMovementModalData = {
      movement,
    };

    this.dialogService
      .open(
        ModalAccountsPayableManualReopen,
        modalData,
        'medium',
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(
        (
          result:
            | TreasuryManualReopenBankMovementResponse
            | null,
        ) => {
          if (!result?.success) {
            return;
          }

          this.loadBankMovements();
        },
      );
  }
}
