import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { finalize } from 'rxjs';

// Angular Material
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';

// UI compartidos
import { ModuleHeader } from '../../shared/ui/module-header/module-header';
import { ModuleHeaderConfig } from '../../shared/ui/module-header/interfaces/module-header-interface';
import { DataTable } from '../../shared/ui/data-table/data-table';
import {
  ColumnsConfig,
  DataTableActionEvent,
  DataTableExtraAction,
  DataTableSortEvent,
} from '../../shared/ui/data-table/interfaces/table-interfaces';
import { InputField } from '../../shared/ui/input-field/input-field';
import { BtnsSection } from '../../shared/ui/btns-section/btns-section';
import { InputSelect } from '../../shared/ui/input-select/input-select';
import { LoadingOverlay } from '../../shared/ui/loading-overlay/loading-overlay';
import { SearchMultiSelect } from '../../shared/ui/autocomplete-multiple/autocomplete-multiple';

// Servicios
import { DialogService } from '../../shared/services/dialog.service';
import { LocalStorageService } from '../../shared/services/local-storage.service';
import {
  PRODUCT_TEXT_FILTER_PREFIX,
  productTextFilterOption,
} from '../../shared/services/catalogs.service';
import { WarehouseService } from './services/warehouse.service';

// Interfaces
import {
  Catalog,
  PaginatedResponse,
} from '../../shared/interfaces/general-interfaces';
import * as entity from './interfaces/warehouse-interfaces';

// Componentes
import { ModalWarehouseLots } from './components/modal-warehouse-lots/modal-warehouse-lots';
import { ModalWarehouseMovements } from './components/modal-warehouse-movements/modal-warehouse-movements';
import { ModalWarehouseCancel } from './components/modal-warehouse-cancel/modal-warehouse-cancel';

// ==========================
//  CONSTANTES DEL MÓDULO
// ==========================

const WAREHOUSE_FILTERS_KEY = 'mp_warehouse_lots_filters_v2';

const STOCK_VIEW_OPTIONS: Catalog[] = [
  { id: 'available', name: 'Con existencia' },
  { id: 'depleted', name: 'Agotados' },
  { id: 'all', name: 'Todos' },
];

const STATUS_OPTIONS: Catalog[] = [
  { id: 'available', name: 'Disponible' },
  { id: 'partial', name: 'Parcial' },
  { id: 'depleted', name: 'Agotado' },
];

const COLUMNS_CONFIG: ColumnsConfig[] = [
  {
    key: 'status_name',
    label: 'Estado',
    type: 'chip',
    typeVariant: 'chip-neutral',
    variantResolver: (row: entity.WarehouseLotResponseDto) => {
      switch (row.status) {
        case 'available': return 'chip-success';
        case 'partial': return 'chip-warning';
        case 'cancelled': return 'chip-danger';
        default: return 'chip-neutral';
      }
    },
    sortable: true,
    sortKey: 'status',
  },
  {
    key: 'product_name_snapshot',
    label: 'Producto',
    sortable: true,
    sortKey: 'product',
  },
  {
    key: 'expense_folio_snapshot',
    label: 'Folio gasto',
    sortable: true,
    sortKey: 'expense_folio',
  },
  {
    key: 'supplier_name_snapshot',
    label: 'Proveedor',
    sortable: true,
    sortKey: 'supplier',
  },
  {
    key: 'purchase_date_display',
    label: 'Compra',
    sortable: true,
    sortKey: 'purchase_date',
  },
  {
    key: 'original_quantity_text',
    label: 'Cantidad original',
    align: 'right',
    sortable: true,
    sortKey: 'original_quantity',
  },
  {
    key: 'available_quantity_text',
    label: 'Disponible',
    align: 'right',
    sortable: true,
    sortKey: 'available_quantity',
  },
  {
    key: 'used_quantity_text',
    label: 'Usado',
    align: 'right',
    sortable: true,
    sortKey: 'used_quantity',
  },
  {
    key: 'unit_cost',
    label: 'Costo unitario',
    type: 'money',
    align: 'right',
    sortable: true,
    sortKey: 'unit_cost',
  },
  {
    key: 'available_cost',
    label: 'Costo disponible',
    type: 'money',
    align: 'right',
    sortable: true,
    sortKey: 'available_cost',
  },
];

const DISPLAYED_COLUMNS: string[] = [
  ...COLUMNS_CONFIG.map((c) => c.key),
  'actions',
];

const HEADER_CONFIG: ModuleHeaderConfig = {
  help: {
    title: '¿Cómo funciona este módulo?',
    message: 'Consulta existencias por lote y gasto de origen.',
    items: [
      'Selecciona uno o varios productos. La opción Buscar texto también encuentra nombres históricos de lotes.',
      'Disponible es la cantidad del lote que todavía puede asignarse; usado es lo ya consumido.',
      'Al asignar material se registra el importe correspondiente en el proyecto.',
      'Puedes consultar el historial de movimientos de cada lote.',
    ],
    kind: 'info',
  },
  showNew: false,
};

type WarehouseTableExtraAction =
  DataTableExtraAction<entity.WarehouseLotResponseDto>;

@Component({
  selector: 'app-warehouse-lots',
  standalone: true,
  imports: [
    CommonModule,

    // UI
    ModuleHeader,
    DataTable,
    BtnsSection,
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
  templateUrl: './warehouse-lots.html',
  styleUrl: './warehouse-lots.scss',
})
export class WarehouseLots implements OnInit {
  // ==========================
  //  INYECCIONES
  // ==========================
  private readonly warehouseService = inject(WarehouseService);
  private readonly dialogService = inject(DialogService);
  private readonly fb = inject(FormBuilder);
  private readonly storage = inject(LocalStorageService);

  // ==========================
  //  CONFIG UI
  // ==========================
  readonly columnsConfig = COLUMNS_CONFIG;
  readonly displayedColumns = DISPLAYED_COLUMNS;
  readonly headerConfig = HEADER_CONFIG;
  readonly statusOptions = STATUS_OPTIONS;
  readonly stockViewOptions = STOCK_VIEW_OPTIONS;

  readonly loadingTable = signal(false);
  private appliedUiFilters?: entity.WarehouseLotUiFilters;
  sorts:
    entity.WarehouseSortItem[] = [];

  // ==========================
  //  ESTADO / DATA
  // ==========================
  filters: entity.WarehouseLotFilters = {
    page: 1,
    limit: 5,

    search: '',
    productIds: [],
    productTerms: [],
    supplierIds: [],

    stockView: 'available',
    status: null,

    sorts: [],
  };

  warehouseLotsTableData!: PaginatedResponse<entity.WarehouseLotResponseDto>;

  formFilters = this.fb.group({
    search: this.fb.control<string>(''),
    products: this.fb.control<Catalog[]>([]),
    suppliersIds: this.fb.control<Catalog[]>([]),
    stockView: this.fb.control<entity.WarehouseStockView>('available'),
    status: this.fb.control<string | null>(''),
  });

  readonly extraActions: WarehouseTableExtraAction[] = [
    {
      type: 'assignWarehouseLot',
      icon: 'outbox',
      tooltip: (row) =>
        this.canAssignLot(row)
          ? 'Asignar material a proyecto'
          : row.status === 'cancelled'
            ? 'El lote está cancelado'
            : 'Sin existencia disponible',
      visible: () => true,
      disabled: (row) => !this.canAssignLot(row),
    },
    {
      type: 'viewWarehouseMovements',
      icon: 'history',
      tooltip: () => 'Ver movimientos del lote',
      visible: () => true,
      disabled: () => false,
    },
    // Mantener oculto si no quieres cancelar desde Almacén.
    // La cancelación ya está disponible desde Gastos.
    // {
    //   type: 'cancelWarehouseExpense',
    //   icon: 'delete_forever',
    //   tooltip: () => 'Cancelar gasto de almacén',
    //   visible: (row) => this.canShowCancelWarehouseExpense(row),
    //   disabled: (row) => !this.canCancelWarehouseExpense(row),
    // },
  ];

  // ==========================
  //  CICLO DE VIDA
  // ==========================
  ngOnInit(): void {
    this.restoreFiltersFromStorage();
  }

  // ==========================
  //  HELPER: UI → FILTROS BACKEND
  // ==========================
  /** Normaliza los IDs/objetos sin perder el nombre de la selección persistida. */
  private normalizeCatalogItems(items?: Catalog[] | null): Catalog[] {
    if (!Array.isArray(items)) return [];
    const unique = new Map<number, Catalog>();
    for (const item of items) {
      const id = Number(item?.id);
      if (!Number.isSafeInteger(id) || id <= 0) continue;
      if (!unique.has(id)) {
        unique.set(id, { id, name: (typeof item.name === 'string' && item.name.trim()) || `#${id}` });
      }
    }
    return [...unique.values()];
  }

  private normalizeProducts(items?: Catalog[] | null): Catalog[] {
    if (!Array.isArray(items)) return [];
    const unique = new Map<string, Catalog>();
    for (const item of items) {
      if (!item) continue;
      const key = String(item.id);
      if (key.startsWith(PRODUCT_TEXT_FILTER_PREFIX)) {
        const text = key.slice(PRODUCT_TEXT_FILTER_PREFIX.length).trim();
        if (text) {
          const option = productTextFilterOption(text);
          unique.set(String(option.id), option);
        }
      } else {
        for (const option of this.normalizeCatalogItems([item])) {
          unique.set(String(option.id), option);
        }
      }
    }
    return [...unique.values()];
  }

  private buildBackendFiltersFromUi(
    ui: entity.WarehouseLotUiFilters,
  ): entity.WarehouseLotFilters {
    const products = this.normalizeProducts(ui.products);
    const productIds = this.normalizeCatalogItems(products).map((item) => Number(item.id));
    const productTerms = products
      .filter((item) => String(item.id).startsWith(PRODUCT_TEXT_FILTER_PREFIX))
      .map((item) => String(item.id).slice(PRODUCT_TEXT_FILTER_PREFIX.length));

    return {
      page: ui.page,
      limit: ui.limit,
      search: ui.search?.trim() || '',
      productIds,
      productTerms,
      supplierIds: this.normalizeCatalogItems(ui.suppliersIds).map((item) => Number(item.id)),
      stockView: ui.stockView || 'available',
      status: ui.status || null,
      sorts: [...(ui.sorts ?? [])],
    };
  }

  private mapWarehouseLotRow(
    row: entity.WarehouseLotResponseDto,
  ): entity.WarehouseLotResponseDto {
    return {
      ...row,
      status_name: this.getStatusLabel(row.status),
      purchase_date_display: this.formatDateOnly(row.purchase_date),
      original_quantity_text: this.formatQuantity(
        row.original_quantity,
        row.unit,
      ),
      available_quantity_text: this.formatQuantity(
        row.available_quantity,
        row.unit,
      ),
      used_quantity_text: this.formatQuantity(row.used_quantity, row.unit),
    };
  }

  private getStatusLabel(status: entity.WarehouseLotStatus): string {
    if (status === 'cancelled') return 'Cancelado';
    const option = STATUS_OPTIONS.find((s) => s.id === status);
    return option?.name ?? status;
  }

  private formatQuantity(value: number, unit?: string | null): string {
    const quantity = Number(value ?? 0).toLocaleString('es-MX', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 4,
    });

    return `${quantity} ${unit ?? ''}`.trim();
  }

  private formatDateOnly(value: string | Date | null | undefined): string {
    if (!value) return '-';

    const raw = typeof value === 'string' ? value : value.toISOString();
    const datePart = raw.substring(0, 10);

    const [year, month, day] = datePart.split('-').map(Number);

    if (!year || !month || !day) return '-';

    const localDate = new Date(year, month - 1, day);

    return new Intl.DateTimeFormat('es-MX', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
      .format(localDate)
      .replace('.', '');
  }

  private canAssignLot(row: entity.WarehouseLotResponseDto): boolean {
    return (
      Number(row.available_quantity ?? 0) > 0 &&
      (row.status === 'available' || row.status === 'partial')
    );
  }

  private canShowCancelWarehouseExpense(
    row: entity.WarehouseLotResponseDto,
  ): boolean {
    return !!row?.expense_id && row.status !== 'cancelled';
  }

  private canCancelWarehouseExpense(
    row: entity.WarehouseLotResponseDto,
  ): boolean {
    return !!row?.expense_id && row.status !== 'cancelled';
  }

  // ==========================
  //  FILTROS + BÚSQUEDA
  // ==========================
  searchWithFilters(): void {
    if (this.loadingTable()) return;
    const value = this.formFilters.getRawValue();
    const uiState: entity.WarehouseLotUiFilters = {
      search: value.search?.trim() || '',
      products: this.normalizeProducts(value.products),
      suppliersIds: this.normalizeCatalogItems(value.suppliersIds),
      stockView: value.stockView || 'available',
      status: value.status || null,
      sorts: [...this.sorts],
      page: 1,
      limit: this.filters.limit,
    };

    this.filters = this.buildBackendFiltersFromUi(uiState);
    this.saveFiltersToStorage(uiState);
    this.loadWarehouseLots();
  }

  loadWarehouseLots(): void {
    if (this.loadingTable()) return;

    this.loadingTable.set(true);

    this.warehouseService
      .getWarehouseLots(this.filters)
      .pipe(finalize(() => this.loadingTable.set(false)))
      .subscribe({
        next: (response) => {
          const data = (response.data ?? []).map((row) =>
            this.mapWarehouseLotRow(row),
          );

          this.warehouseLotsTableData = {
            ...response,
            data,
          };
        },
        error: (err) => console.error('Error al cargar existencias:', err),
      });
  }


  // ==========================
  //  ORDENAMIENTO
  // ==========================

  onSortChange(
    event: DataTableSortEvent,
  ): void {
    if (this.loadingTable()) return;
    this.sorts = [
      ...event.sorts,
    ];

    this.filters = {
      ...this.filters,

      page: 1,

      sorts: [
        ...this.sorts,
      ],
    };

    this.saveFiltersToStorage();

    this.loadWarehouseLots();
  }

  // ==========================
  //  PAGINACIÓN
  // ==========================
  onPageChange(event: PageEvent): void {
    if (this.loadingTable()) return;
    this.filters.page = event.pageIndex + 1;
    this.filters.limit = event.pageSize;

    this.saveFiltersToStorage();
    this.loadWarehouseLots();
  }

  // ==========================
  //  ACCIONES HEADER
  // ==========================
  onHeaderAction(action: string): void {
    switch (action) {
      default:
        break;
    }
  }

  // ==========================
  //  ACCIONES FOOTER-FILTROS
  // ==========================
  onBtnsSectionAction(action: string): void {
    if (this.loadingTable()) return;
    switch (action) {
      case 'search':
        this.searchWithFilters();
        break;

      case 'clean':
        this.clearAllAndSearch();
        break;
    }
  }

  // ==========================
  //  ACCIONES TABLA
  // ==========================
  onTableAction(ev: DataTableActionEvent<entity.WarehouseLotResponseDto>): void {
    switch (ev.type) {
      case 'assignWarehouseLot':
        this.openAssignModal(ev.row);
        break;

      case 'viewWarehouseMovements':
        this.openMovementsModal(ev.row);
        break;

      case 'cancelWarehouseExpense':
        this.openCancelWarehouseExpenseModal(ev.row);
        break;

      default:
        break;
    }
  }

  openMovementsModal(lot: entity.WarehouseLotResponseDto): void {
    this.dialogService
      .open(ModalWarehouseMovements, lot, 'medium', {
        width: '1060px',
        maxWidth: '95vw',
        autoFocus: 'dialog',
        restoreFocus: true,
      })
      .afterClosed()
      .subscribe((result) => {
        if (result) this.loadWarehouseLots();
      });
  }

  openAssignModal(lot: entity.WarehouseLotResponseDto): void {
    this.dialogService
      .open(ModalWarehouseLots, lot, 'small', {
        width: '780px',
        maxWidth: '95vw',
        autoFocus: 'dialog',
        restoreFocus: true,
      })
      .afterClosed()
      .subscribe((result) => {
        if (result) this.loadWarehouseLots();
      });
  }

  openCancelWarehouseExpenseModal(
    lot: entity.WarehouseLotResponseDto,
  ): void {
    if (!this.canCancelWarehouseExpense(lot)) return;

    this.dialogService
      .open(
        ModalWarehouseCancel,
        {
          expenseId: Number(lot.expense_id),
        },
        'medium',
      )
      .afterClosed()
      .subscribe((result) => {
        if (result) {
          this.loadWarehouseLots();
        }
      });
  }

  // ==========================
  //  ESTADO DE FILTROS (UI)
  // ==========================
  get hasActiveFilters(): boolean {
    const form = this.formFilters.getRawValue();
    // También considerar los filtros aplicados. Si el usuario borra una
    // selección sin buscar, Limpiar debe seguir disponible.
    return !!(
      form.search?.trim() ||
      this.normalizeProducts(form.products).length ||
      this.normalizeCatalogItems(form.suppliersIds).length ||
      form.status ||
      (form.stockView || 'available') !== 'available' ||
      this.filters.search?.trim() ||
      this.filters.productIds?.length ||
      this.filters.productTerms?.length ||
      this.filters.supplierIds?.length ||
      this.filters.status ||
      this.filters.stockView !== 'available' ||
      this.sorts.length
    );
  }

  clearAllAndSearch(): void {
    if (this.loadingTable()) return;
    this.formFilters.reset({
      search: '',
      products: [],
      suppliersIds: [],
      stockView: 'available',
      status: '',
    }, { emitEvent: false });

    this.sorts = [];
    const state: entity.WarehouseLotUiFilters = {
      search: '',
      products: [],
      suppliersIds: [],
      stockView: 'available',
      status: null,
      sorts: [],
      page: 1,
      limit: this.filters.limit,
    };
    this.filters = this.buildBackendFiltersFromUi(state);
    this.appliedUiFilters = state;
    this.storage.removeItem(WAREHOUSE_FILTERS_KEY);
    this.loadWarehouseLots();
  }

  // ==========================
  //  LOCAL STORAGE (FILTROS)
  // ==========================
  private restoreFiltersFromStorage(): void {
    const saved = this.storage.getItem<entity.WarehouseLotUiFilters>(
      WAREHOUSE_FILTERS_KEY,
    );

    if (!saved) {
      this.sorts = [];
      this.searchWithFilters();
      return;
    }

    const legacyTerm = typeof saved.productSearch === 'string'
      ? saved.productSearch.trim() : '';
    // Migrar el antiguo filtro por texto a una opción visible y removible.
    const products = this.normalizeProducts(Array.isArray(saved.products)
      ? saved.products
      : legacyTerm ? [productTextFilterOption(legacyTerm)] : []);

    const state: entity.WarehouseLotUiFilters = {
      search: saved.search ?? '',
      products,
      suppliersIds: this.normalizeCatalogItems(saved.suppliersIds),
      stockView: saved.stockView ?? 'available',
      status: saved.status ?? null,
      sorts: [...(saved.sorts ?? [])],
      page: saved.page ?? 1,
      limit: saved.limit ?? this.filters.limit,
    };

    this.sorts = [...state.sorts];
    this.formFilters.patchValue({
      search: state.search,
      products: state.products,
      suppliersIds: state.suppliersIds,
      stockView: state.stockView,
      status: state.status ?? '',
    }, { emitEvent: false });

    this.filters = this.buildBackendFiltersFromUi(state);
    this.saveFiltersToStorage(state);
    this.loadWarehouseLots();
  }

  private saveFiltersToStorage(state?: entity.WarehouseLotUiFilters): void {
    // Paginación y ordenamiento conservan la consulta aplicada, sin guardar
    // cambios introducidos en los controles que aún no se han buscado.
    const applied = state ?? this.appliedUiFilters;
    if (!applied) return;
    this.appliedUiFilters = {
      ...applied,
      products: this.normalizeProducts(applied.products),
      suppliersIds: this.normalizeCatalogItems(applied.suppliersIds),
      page: this.filters.page,
      limit: this.filters.limit,
      sorts: [...this.sorts],
    };
    this.storage.setItem(WAREHOUSE_FILTERS_KEY, this.appliedUiFilters);
  }
}