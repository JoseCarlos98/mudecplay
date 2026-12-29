import { treasuryMovementStatusVariant } from '../../config/treasury-status-variants';
import { CommonModule, Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  Component,
  DestroyRef,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';

import {
  FormBuilder,
  ReactiveFormsModule,
} from '@angular/forms';

import {
  finalize,
  forkJoin,
} from 'rxjs';

// Angular Material
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatIconModule } from '@angular/material/icon';

import {
  MatPaginatorModule,
  PageEvent,
} from '@angular/material/paginator';

// UI compartida
import { ModuleHeader } from '../../../../shared/ui/module-header/module-header';

import {
  ModuleHeaderConfig,
} from '../../../../shared/ui/module-header/interfaces/module-header-interface';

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

import {
  DateRangeValue,
  InputDate,
} from '../../../../shared/ui/input-date/input-date';

import { BtnsSection } from '../../../../shared/ui/btns-section/btns-section';

import { LoadingOverlay } from '../../../../shared/ui/loading-overlay/loading-overlay';

// Servicios compartidos
import { CatalogsService } from '../../../../shared/services/catalogs.service';

import { LocalStorageService } from '../../../../shared/services/local-storage.service';

// Interfaces compartidas
import { Catalog } from '../../../../shared/interfaces/general-interfaces';

// Módulo
import * as entity from './interfaces/treasury-accounts-payable.interfaces';

import {
  TreasuryAccountsPayableService,
} from './services/treasury-accounts-payable.service';
import { getTreasuryMovementDescriptionDisplay, roundMoney } from '../../../../shared/helpers/general-helpers';
import { DialogService } from '../../../../shared/services/dialog.service';
import { ModalTreasuryAccountsPayable } from './components/modal-treasury-accounts-payable/modal-treasury-accounts-payable';
import { ModalAccountsPayableHistory } from './components/modal-accounts-payable-history/modal-accounts-payable-history';
import { ModalAccountsPayableManualClose } from './components/modal-accounts-payable-manual-close/modal-accounts-payable-manual-close';
import { ModalRegularizeHistoricalPayment } from './components/modal-regularize-historical-payment/modal-regularize-historical-payment';
import { ModalReopenHistoricalRegularization } from './components/modal-reopen-historical-regularization/modal-reopen-historical-regularization';
import { ModalHistoricalPaymentHistory } from './components/modal-historical-payment-history/modal-historical-payment-history';
import { ModalExpenseItemPaymentHistory } from './components/modal-expense-item-payment-history/modal-expense-item-payment-history';
import { ModalCashPayment } from './components/modal-cash-payment/modal-cash-payment';
import { PermissionsService } from '../../../../auth/services/permissions.service';
import { ModalAccountsPayableClassification } from './components/modal-accounts-payable-classification.ts/modal-accounts-payable-classification';
import { ModalAccountsPayableBulkClassification } from './components/modal-accounts-payable-bulk-classification/modal-accounts-payable-bulk-classification';
import { SearchMultiSelect } from '../../../../shared/ui/autocomplete-multiple/autocomplete-multiple';
import { TreasuryPendingPurchaseOrders, TreasuryPendingPurchaseOrderSelection } from './components/treasury-pending-purchase-orders/treasury-pending-purchase-orders';

// =========================================================
// STORAGE
// =========================================================

const REGISTERED_PAYMENTS_FILTERS_KEY = 'mp_treasury_accounts_payable_registered_v1';

const AVAILABLE_OUTFLOWS_FILTERS_KEY =
  'mp_treasury_accounts_payable_outflows_v1';

const PENDING_EXPENSE_ITEMS_FILTERS_KEY =
  'mp_treasury_accounts_payable_pending_items_v1';

const HISTORICAL_PENDING_FILTERS_KEY =
  'mp_treasury_accounts_payable_historical_pending_v1';

const HISTORICAL_REGULARIZED_FILTERS_KEY =
  'mp_treasury_accounts_payable_historical_regularized_v1';

const DEFAULT_HISTORICAL_PAYMENTS_LIMIT = 10;
// =========================================================
// HEADER
// =========================================================

const HEADER_CONFIG: ModuleHeaderConfig = {
  help: {
    title: '¿Cómo funciona Cuentas por pagar?',
    message: 'Concilia salidas bancarias o registra pagos en efectivo de conceptos pendientes.',
    items: [
      'Por órdenes de compra agrupa los conceptos por O.C.; por conceptos pendientes permite trabajarlos individualmente.',
      'Los pagos históricos por regularizar ya fueron aplicados al gasto. Falta identificar su forma de pago, empresa o movimiento bancario.',
    ],
    kind: 'info',
  },
};

// =========================================================
// OPCIONES
// =========================================================


const REGULARIZATION_TYPE_OPTIONS: Catalog[] = [
  {
    id: 'bank_transfer_matched',
    name: 'Transferencia conciliada',
  },
  {
    id: 'historical_transfer_without_movement',
    name: 'Transferencia sin movimiento',
  },
  {
    id: 'cash',
    name: 'Efectivo',
  },
];

const MISSING_PAYMENT_DATE_OPTIONS: Catalog[] = [
  {
    id: '',
    name: 'Todas las fechas',
  },
  {
    id: 'true',
    name: 'Solo sin fecha',
  },
  {
    id: 'false',
    name: 'Solo con fecha',
  },
];

// =========================================================
// COLUMNAS: MOVIMIENTOS
// Ordenadas según su importancia para la conciliación.
// =========================================================

const AVAILABLE_OUTFLOW_COLUMNS: ColumnsConfig[] = [
  {
    key: 'classification_selected',
    label: 'Seleccionar movimientos para clasificación masiva',
    type: 'select',
    selectStyle: 'checkbox',
    compactSelectHeader: true,
    align: 'center',

    selectActionType:
      'toggleClassificationSelection',

    selectedResolver: (
      row:
        entity.TreasuryAvailableOutflowTableRow,
    ) =>
      row.classification_selected === true,

    selectDisabledResolver: (
      row:
        entity.TreasuryAvailableOutflowTableRow,
    ) =>
      row.status !== 'unmatched',

    selectTooltip: (
      row:
        entity.TreasuryAvailableOutflowTableRow,
    ) => {
      if (
        row.status !== 'unmatched'
      ) {
        return (
          'El movimiento ya tiene aplicaciones y no puede reclasificarse.'
        );
      }

      return row.classification_selected
        ? 'Quitar de la selección para clasificación masiva'
        : 'Seleccionar para clasificación masiva (no selecciona para pago)';
    },
  },

  {
    key: 'movement_date',
    label: 'Fecha',
    type: 'date',
    sortable: true,
    sortKey: 'movement_date',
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
    key: 'amount',
    label: 'Monto original',
    type: 'money',
    align: 'right',
    sortable: true,
    sortKey: 'amount',
  },

  {
    key: 'reconciliation_percent',
    label: 'Conciliado',
    align: 'center',
  },

  {
    key: 'classification_label',
    label: 'Clasificación',
    type: 'chip',
    sortable: true,
    sortKey: 'classification',

    variantResolver: (
      row:
        entity.TreasuryAvailableOutflowTableRow,
    ) =>
      resolveAvailableOutflowClassificationVariant(
        row,
      ),
  },

  {
    key: 'classification_review_label',
    label: 'Revisión',
    type: 'chip',
    sortable: true,
    sortKey: 'classification_reviewed',

    variantResolver: (
      row:
        entity.TreasuryAvailableOutflowTableRow,
    ) =>
      resolveAvailableOutflowReviewVariant(
        row,
      ),
  },

  {
    key: 'status_label',
    label: 'Estatus',
    type: 'chip',
    sortable: true,
    sortKey: 'status',

    variantResolver: (
      row:
        entity.TreasuryAvailableOutflowTableRow,
    ) =>
      resolveAvailableOutflowStatusVariant(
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
    key: 'description_display',
    label: 'Descripción',
    sortable: true,
    sortKey: 'description',
  },
];

const AVAILABLE_OUTFLOW_DISPLAYED_COLUMNS = [
  ...AVAILABLE_OUTFLOW_COLUMNS.map(
    (column) => column.key,
  ),
  'actions',
];

// =========================================================
// COLUMNAS: CONCEPTOS
// =========================================================

const PENDING_EXPENSE_ITEM_COLUMNS: ColumnsConfig[] = [
  {
    key: 'cash_selected',
    label: 'Seleccionar conceptos para pago en efectivo',
    type: 'select',
    selectStyle: 'checkbox',
    compactSelectHeader: true,
    compactSelectText: 'Efectivo',
    align: 'center',

    selectActionType:
      'toggleCashExpenseItemSelection',

    selectedResolver: (
      row:
        entity.TreasuryPendingExpenseItemTableRow,
    ) =>
      row.cash_selected === true,

    selectTooltip: (
      row:
        entity.TreasuryPendingExpenseItemTableRow,
    ) =>
      row.cash_selected
        ? 'Quitar de efectivo'
        : 'Seleccionar para pagar en efectivo',
  },

  {
    key: 'internal_folio',
    label: 'Folio',
    sortable: true,
    sortKey: 'internal_folio',
  },

  {
    key: 'pending_amount',
    label: 'Pendiente',
    type: 'money',
    align: 'right',
    sortable: true,
    sortKey: 'pending_amount',
  },

  {
    key: 'concept',
    label: 'Concepto',
    sortable: true,
    sortKey: 'concept',
  },

  {
    key: 'expense_date',
    label: 'Fecha',
    type: 'date',
    sortable: true,
    sortKey: 'expense_date',
  },

  {
    key: 'supplier_display_name',
    label: 'Proveedor',
    sortable: true,
    sortKey: 'supplier',
  },

  {
    key: 'payment_status_label',
    label: 'Estatus',
    type: 'chip',
    sortable: true,
    sortKey: 'payment_status',

    variantResolver: (
      row:
        entity.TreasuryPendingExpenseItemTableRow,
    ) =>
      resolvePendingPaymentStatusVariant(
        row,
      ),
  },

  {
    key: 'paid_amount',
    label: 'Pagado',
    type: 'money',
    align: 'right',
    sortable: true,
    sortKey: 'paid_amount',
  },

  {
    key: 'amount',
    label: 'Monto original',
    type: 'money',
    align: 'right',
    sortable: true,
    sortKey: 'amount',
  },

  {
    key: 'project_name',
    label: 'Proyecto',
    sortable: true,
    sortKey: 'project',
  },

  {
    key: 'item_type_label',
    label: 'Tipo',
    type: 'chip',
    sortable: true,
    sortKey: 'item_type',

    variantResolver: (
      row:
        entity.TreasuryPendingExpenseItemTableRow,
    ) =>
      resolveExpenseItemTypeVariant(
        row,
      ),
  },
];

const PENDING_EXPENSE_ITEM_DISPLAYED_COLUMNS = [
  ...PENDING_EXPENSE_ITEM_COLUMNS.map(
    (column) => column.key,
  ),
  'actions',
];


interface RegisteredPaymentTableRow
  extends entity.TreasuryRegisteredPaymentItem {
  id: number;
  payment_status_label: string;
}

const REGISTERED_PAYMENT_COLUMNS: ColumnsConfig[] = [
  {
    key: 'internal_folio',
    label: 'Folio',
    sortable: true,
    sortKey: 'internal_folio',
  },

  {
    key: 'concept',
    label: 'Concepto',
    sortable: true,
    sortKey: 'concept',
  },

  {
    key: 'paid_amount',
    label: 'Pagado',
    type: 'money',
    align: 'right',
    sortable: true,
    sortKey: 'paid_amount',
  },

  {
    key: 'pending_amount',
    label: 'Pendiente',
    type: 'money',
    align: 'right',
    sortable: true,
    sortKey: 'pending_amount',
  },

  {
    key: 'payment_status_label',
    label: 'Estado',
    type: 'chip',
    sortable: true,
    sortKey: 'payment_status',
    variantResolver: (row: RegisteredPaymentTableRow) =>
      row.payment_status === 'paid'
        ? 'chip-success'
        : row.payment_status === 'partial'
          ? 'chip-warning'
          : 'chip-neutral',
  },

  {
    key: 'supplier_display_name',
    label: 'Proveedor',
    sortable: true,
    sortKey: 'supplier_display_name',
  },

  {
    key: 'amount',
    label: 'Monto original',
    type: 'money',
    align: 'right',
    sortable: true,
    sortKey: 'amount',
  },

  {
    key: 'project_name',
    label: 'Proyecto',
    sortable: true,
    sortKey: 'project_name',
  },

  {
    key: 'expense_item_id',
    label: 'ID concepto',
    sortable: true,
    sortKey: 'expense_item_id',
  },
];

const REGISTERED_PAYMENT_DISPLAYED_COLUMNS = [
  ...REGISTERED_PAYMENT_COLUMNS.map(column => column.key),
  'actions',
];


// =========================================================
// COLUMNAS: HISTÓRICOS
// =========================================================

const HISTORICAL_PAYMENT_BASE_COLUMNS:
  ColumnsConfig[] = [

    {
      key: 'payment_date_display',
      label: 'Fecha pago',
      sortable: true,
      sortKey: 'payment_date',
    },

    {
      key: 'internal_folio',
      label: 'Folio',
      sortable: true,
      sortKey: 'internal_folio',
    },

    {
      key: 'supplier_display_name',
      label: 'Proveedor',
      sortable: true,
      sortKey: 'supplier',
    },

    {
      key: 'project_name',
      label: 'Proyecto',
      sortable: true,
      sortKey: 'project',
    },

    {
      key: 'concept',
      label: 'Concepto',
      sortable: true,
      sortKey: 'concept',
    },

    {
      key: 'amount',
      label: 'Importe',
      type: 'money',
      align: 'right',
      sortable: true,
      sortKey: 'amount',
    },

    {
      key: 'payment_method_label',
      label: 'Método',
      type: 'chip',
      sortable: true,
      sortKey: 'payment_method',

      variantResolver: (
        row:
          entity.TreasuryHistoricalPaymentTableRow,
      ) =>
        resolveHistoricalPaymentMethodVariant(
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
      key: 'regularization_status_label',
      label: 'Regularización',
      type: 'chip',
      sortable: true,
      sortKey: 'regularization_status',

      variantResolver: (
        row:
          entity.TreasuryHistoricalPaymentTableRow,
      ) =>
        resolveRegularizationStatusVariant(
          row,
        ),
    },
  ];

const HISTORICAL_PENDING_PAYMENT_COLUMNS:
  ColumnsConfig[] = [
    {
      key: 'cash_selected',
      label: 'Efectivo',
      type: 'select',
      align: 'center',

      selectActionType:
        'toggleCashHistoricalSelection',

      selectedResolver: (
        row:
          entity.TreasuryHistoricalPaymentTableRow,
      ) =>
        row.cash_selected === true,

      selectDisabledResolver: (
        row:
          entity.TreasuryHistoricalPaymentTableRow,
      ) =>
        !row.can_regularize,

      selectTooltip: (
        row:
          entity.TreasuryHistoricalPaymentTableRow,
      ) =>
        row.cash_selected
          ? 'Quitar de efectivo'
          : 'Regularizar como efectivo',
    },

    ...HISTORICAL_PAYMENT_BASE_COLUMNS,
  ];

const HISTORICAL_REGULARIZED_PAYMENT_COLUMNS:
  ColumnsConfig[] = [
    ...HISTORICAL_PAYMENT_BASE_COLUMNS,
  ];

const HISTORICAL_PENDING_DISPLAYED_COLUMNS = [
  ...HISTORICAL_PENDING_PAYMENT_COLUMNS.map(
    (column) => column.key,
  ),
  'actions',
];

const HISTORICAL_REGULARIZED_DISPLAYED_COLUMNS = [
  ...HISTORICAL_REGULARIZED_PAYMENT_COLUMNS.map(
    (column) => column.key,
  ),
  'actions',
];

// =========================================================
// RESOLVERS DE CHIPS
// =========================================================

function resolveAvailableOutflowStatusVariant(
  row: entity.TreasuryAvailableOutflowTableRow,
): ColumnVariant {
  return treasuryMovementStatusVariant(row.status);
}

function resolveAvailableOutflowClassificationVariant(
  row: entity.TreasuryAvailableOutflowTableRow,
): ColumnVariant {
  if (!row.is_payable) {
    return 'chip-warning';
  }

  switch (row.classification) {
    case 'gasto_por_comprobar':
      return 'chip-success';

    case 'impuesto':
    case 'pago_tercero':
    case 'transferencia_salida':
      return 'chip-neutral';

    case 'prestamo':
    case 'traspaso_interno_salida':
      return 'chip-warning';

    default:
      return 'chip-neutral';
  }
}

function resolveAvailableOutflowReviewVariant(
  row: entity.TreasuryAvailableOutflowTableRow,
): ColumnVariant {
  return row.classification_reviewed
    ? 'chip-success'
    : 'chip-warning';
}

function resolveExpenseItemTypeVariant(
  row: entity.TreasuryPendingExpenseItemTableRow,
): ColumnVariant {
  return row.item_type === 'warehouse'
    ? 'chip-warning'
    : 'chip-neutral';
}

function resolvePendingPaymentStatusVariant(
  row: entity.TreasuryPendingExpenseItemTableRow,
): ColumnVariant {
  return row.payment_status === 'partial'
    ? 'chip-warning'
    : 'chip-neutral';
}

function resolveHistoricalPaymentMethodVariant(
  row: entity.TreasuryHistoricalPaymentTableRow,
): ColumnVariant {
  switch (row.payment_method) {
    case 'transfer':
      return 'chip-success';

    case 'cash':
      return 'chip-warning';

    case 'unknown':
    default:
      return 'chip-neutral';
  }
}

function resolveRegularizationStatusVariant(
  row: entity.TreasuryHistoricalPaymentTableRow,
): ColumnVariant {
  return row.regularization_status === 'regularized'
    ? 'chip-success'
    : 'chip-neutral';
}

type AccountsPayableTab =
  | 'pending'
  | 'historical_pending'
  | 'historical_regularized';

type PendingWorkspaceView =
  | 'current'
  | 'historical';


type PendingReconciliationMode =
  | 'purchase_orders'
  | 'expense_items'
  | 'registered';


@Component({
  selector: 'app-treasury-accounts-payable',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,

    ModuleHeader,
    DataTable,
    InputDate,
    InputField,
    InputSelect,
    BtnsSection,
    LoadingOverlay,
    SearchMultiSelect,
    TreasuryPendingPurchaseOrders,
    MatPaginatorModule,
    MatIconModule,
    MatTooltipModule,
    MatButtonModule,
  ],
  templateUrl: './treasury-accounts-payable.html',
  styleUrl: './treasury-accounts-payable.scss',
})
export class TreasuryAccountsPayable
  implements OnInit {

  // =========================================================
  // INYECCIONES
  // =========================================================

  private readonly dialogService = inject(DialogService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly destroyRef = inject(DestroyRef);

  private readonly permissionsService =
    inject(PermissionsService);

  private readonly accountsPayableService =
    inject(TreasuryAccountsPayableService);

  private readonly catalogsService =
    inject(CatalogsService);

  private readonly storage =
    inject(LocalStorageService);

  private readonly fb =
    inject(FormBuilder);


  readonly registeredFolio = signal('');

  readonly registeredTotal = signal(0);

  readonly registeredItems =
    signal<entity.TreasuryRegisteredPaymentItem[]>([]);

  readonly loadingRegistered = signal(false);
  readonly registeredSearchFinished = signal(false);
  readonly registeredError = signal('');

  private registeredRequestSequence = 0;


  // =========================================================
  // UI
  // =========================================================

  // Solo las entradas desde el detalle de O.C. incluyen este contexto de regreso.
  private readonly returnPurchaseOrderId = signal<number | null>(null);

  private readonly canReturnToPurchaseOrder = computed(() =>
    this.returnPurchaseOrderId() !== null &&
    this.permissionsService.hasAnyRole([
      'ORDENES_COMPRA_EDITOR',
      'ORDENES_COMPRA_PROYECTO_EDITOR',
      'ORDENES_COMPRA_PROYECTO_AUTORIZADOR',
    ]),
  );

  readonly headerConfig = computed<ModuleHeaderConfig>(() =>
    this.canReturnToPurchaseOrder()
      ? { ...HEADER_CONFIG, showBack: true, backLabel: 'Volver al detalle de la O.C.' }
      : HEADER_CONFIG,
  );

  readonly activeTab =
    signal<AccountsPayableTab>('pending');

  readonly availableOutflowColumns =
    AVAILABLE_OUTFLOW_COLUMNS;

  readonly availableOutflowDisplayedColumns =
    AVAILABLE_OUTFLOW_DISPLAYED_COLUMNS;

  readonly pendingExpenseItemColumns =
    PENDING_EXPENSE_ITEM_COLUMNS;

  readonly pendingExpenseItemDisplayedColumns =
    PENDING_EXPENSE_ITEM_DISPLAYED_COLUMNS;

  readonly pendingWorkspaceView =
    signal<PendingWorkspaceView>(
      'current',
    );

  // Modalidad mostrada únicamente en el panel derecho.
  readonly pendingReconciliationMode =
    signal<PendingReconciliationMode>('purchase_orders');

  /** Selección bancaria por O.C., independiente de la modalidad tradicional. */
  readonly selectedPurchaseOrderItems =
    signal<TreasuryPendingPurchaseOrderSelection[]>([]);

  /** Preparación de pago en efectivo por O.C.; no registra pagos por sí misma. */
  readonly selectedPurchaseOrderCashItems =
    signal<TreasuryPendingPurchaseOrderSelection[]>([]);

  /** Vista activa de O.C.; puede no existir al estar en otra modalidad. */
  @ViewChild(TreasuryPendingPurchaseOrders)
  private pendingPurchaseOrdersComponent?: TreasuryPendingPurchaseOrders;


  /** Impide marcar para O.C. un concepto usado en la selección tradicional. */
  readonly unavailablePurchaseOrderItemIds = computed(() => [
    ...new Set([
      ...this.selectedExpenseItems().keys(),
      ...this.selectedCashExpenseItems().keys(),
    ]),
  ]);

  readonly historicalPendingPaymentColumns =
    HISTORICAL_PENDING_PAYMENT_COLUMNS;

  readonly historicalPendingDisplayedColumns =
    HISTORICAL_PENDING_DISPLAYED_COLUMNS;

  readonly historicalRegularizedPaymentColumns =
    HISTORICAL_REGULARIZED_PAYMENT_COLUMNS;

  readonly historicalRegularizedDisplayedColumns =
    HISTORICAL_REGULARIZED_DISPLAYED_COLUMNS;

  readonly regularizationTypeOptions =
    REGULARIZATION_TYPE_OPTIONS;

  readonly missingPaymentDateOptions =
    MISSING_PAYMENT_DATE_OPTIONS;

  readonly tableActionPermissions = {
    showEdit: false,
    showDelete: false,
  };

  // =========================================================
  // LOADING
  // =========================================================

  readonly loadingClassification =
    signal(false);

  readonly loadingCatalogs =
    signal(false);

  readonly loadingOutflows =
    signal(false);

  readonly loadingPendingItems =
    signal(false);

  readonly loadingHistorical =
    signal(false);

  /*
   * Identifica la solicitud histórica más reciente.
   * Evita que una respuesta anterior sobrescriba
   * los datos de la pestaña actualmente seleccionada.
   */
  private historicalRequestSequence = 0;

  readonly loadingPage = computed(
    () =>
      this.loadingCatalogs() ||
      this.loadingOutflows() ||
      this.loadingPendingItems() ||
      this.loadingHistorical() ||
      this.loadingClassification(),
  );

  // =========================================================
  // CATÁLOGOS
  // =========================================================

  companyOptions: Catalog[] = [];
  bankOptions: Catalog[] = [];
  bankAccountOptions: Catalog[] = [];

  // Se dejan preparados para cuando agreguemos
  // proveedor y proyecto a los filtros.
  supplierOptions: Catalog[] = [];
  projectOptions: Catalog[] = [];

  // =========================================================
  // FILTROS BACKEND
  // =========================================================

  availableOutflowSorts:
    entity.TreasuryAccountsPayableSortItem[] = [];

  pendingExpenseItemSorts:
    entity.TreasuryAccountsPayableSortItem[] = [];

  historicalSorts:
    entity.TreasuryAccountsPayableSortItem[] = [];

  outflowFilters:
    entity.TreasuryAvailableOutflowFilters = {
      page: 1,
      limit: 10,

      search: '',
      amount: null,

      company_ids: [],
      bank_ids: [],
      bank_account_ids: [],

      date_from: null,
      date_to: null,

      sorts: [],
    };


  pendingItemFilters:
    entity.TreasuryPendingExpenseItemFilters = {
      page: 1,
      limit: 10,

      search: '',
      amount: null,

      supplier_ids: [],
      supplier_id: null,

      project_id: null,
      item_type: null,

      date_from: null,
      date_to: null,

      sorts: [],
    };


  historicalFilters:
    entity.TreasuryHistoricalPaymentFilters = {
      page: 1,
      limit: 10,

      search: '',

      supplier_id: null,
      project_id: null,

      regularization_status:
        'pending',

      regularization_types: [],

      missing_payment_date:
        null,

      date_from: null,
      date_to: null,

      sorts: [],
    };
  // =========================================================
  // FORMULARIOS UI
  // =========================================================

  readonly outflowFilterForm =
    this.fb.group({
      dateRange:
        this.fb.control<DateRangeValue | null>(null),

      search:
        this.fb.control<string>(''),

      companies: this.fb.nonNullable.control<Catalog[]>([]),

      amount:
        this.fb.control<
          number | string | null
        >(null),

      banks: this.fb.nonNullable.control<Catalog[]>([]),

      bankAccounts: this.fb.nonNullable.control<Catalog[]>([]),
    });

  readonly pendingItemFilterForm =
    this.fb.group({
      dateRange:
        this.fb.control<DateRangeValue | null>(null),

      search:
        this.fb.control<string>(''),

      amount:
        this.fb.control<
          number | string | null
        >(null),



      project_id:
        this.fb.control<
          Catalog | number | string | null
        >(null),

      suppliersIds:
        this.fb.control<Catalog[]>([]),
    });

  readonly historicalFilterForm =
    this.fb.group({
      dateRange:
        this.fb.control<DateRangeValue | null>(null),

      search:
        this.fb.control<string>(''),

      supplier_id:
        this.fb.control<
          Catalog | number | string | null
        >(null),

      project_id:
        this.fb.control<
          Catalog | number | string | null
        >(null),

      regularization_status:
        this.fb.control<
          entity.TreasuryHistoricalRegularizationStatus
          | ''
        >('pending'),

      regularizationTypes: this.fb.nonNullable.control<Catalog[]>([]),

      missing_payment_date:
        this.fb.control<
          'true' | 'false' | ''
        >(''),
    });

  // =========================================================
  // RESPUESTAS
  // =========================================================

  outflowsTableData:
    entity.TreasuryAvailableOutflowsResponse = {
      data: [],
      summary: {
        movements_count: 0,
        available_amount: 0,
      },
      meta: {
        page: 1,
        limit: 10,
        total: 0,
        total_pages: 0,
      },
    };

  pendingItemsTableData:
    entity.TreasuryPendingExpenseItemsResponse = {
      data: [],
      summary: {
        items_count: 0,
        original_amount: 0,
        paid_amount: 0,
        pending_amount: 0,
      },
      meta: {
        page: 1,
        limit: 10,
        total: 0,
        total_pages: 0,
      },
    };

  historicalTableData:
    entity.TreasuryHistoricalPaymentsResponse = {
      data: [],
      summary: {
        payments_count: 0,
        total_amount: 0,
        missing_payment_date_count: 0,
        regularization_status: 'pending',
      },
      meta: {
        page: 1,
        limit: 10,
        total: 0,
        total_pages: 0,
      },
    };

  availableOutflowRows:
    entity.TreasuryAvailableOutflowTableRow[] = [];

  pendingExpenseItemRows:
    entity.TreasuryPendingExpenseItemTableRow[] = [];

  historicalPaymentRows:
    entity.TreasuryHistoricalPaymentTableRow[] = [];


  // =========================================================
  // SELECCIÓN PARA REVISIÓN / CLASIFICACIÓN
  // =========================================================

  // =========================================================
  // SELECCIÓN PARA EFECTIVO MASIVO
  // =========================================================

  readonly selectedCashExpenseItems =
    signal<
      Map<
        number,
        entity.TreasuryPendingExpenseItemTableRow
      >
    >(
      new Map<
        number,
        entity.TreasuryPendingExpenseItemTableRow
      >(),
    );

  readonly selectedCashHistoricalPayments =
    signal<
      Map<
        string,
        entity.TreasuryHistoricalPaymentTableRow
      >
    >(
      new Map<
        string,
        entity.TreasuryHistoricalPaymentTableRow
      >(),
    );

  readonly selectedCashCurrentCount =
    computed(
      () =>
        this
          .selectedCashExpenseItems()
          .size,
    );

  readonly selectedCashHistoricalCount =
    computed(
      () =>
        this
          .selectedCashHistoricalPayments()
          .size,
    );

  readonly selectedCashCount =
    computed(
      () =>
        this.selectedCashCurrentCount() +
        this.selectedCashHistoricalCount(),
    );

  readonly selectedCashCurrentAmount =
    computed(() => {
      const total =
        Array.from(
          this
            .selectedCashExpenseItems()
            .values(),
        )
          .reduce(
            (
              sum,
              row,
            ) =>
              sum +
              Number(
                row.pending_amount ??
                0,
              ),
            0,
          );

      return roundMoney(
        total,
      );
    });

  readonly selectedCashHistoricalAmount =
    computed(() => {
      const total =
        Array.from(
          this
            .selectedCashHistoricalPayments()
            .values(),
        )
          .reduce(
            (
              sum,
              row,
            ) =>
              sum +
              Number(
                row.amount ??
                0,
              ),
            0,
          );

      return roundMoney(
        total,
      );
    });

  readonly selectedCashTotal =
    computed(
      () =>
        roundMoney(
          this.selectedCashCurrentAmount() +
          this.selectedCashHistoricalAmount(),
        ),
    );

  readonly canBulkCash =
    computed(
      () =>
        this.selectedCashCount() >
        0 &&
        this.selectedCashCount() <=
        200,
    );



  readonly selectedClassificationMovements =
    signal<
      Map<
        string,
        entity.TreasuryAvailableOutflowTableRow
      >
    >(
      new Map<
        string,
        entity.TreasuryAvailableOutflowTableRow
      >(),
    );

  readonly selectedClassificationCount =
    computed(
      () =>
        this
          .selectedClassificationMovements()
          .size,
    );

  readonly selectedClassificationAmount =
    computed(() => {
      const total =
        Array.from(
          this
            .selectedClassificationMovements()
            .values(),
        )
          .reduce(
            (
              sum,
              movement,
            ) =>
              sum +
              Number(
                movement.available_amount ||
                0,
              ),
            0,
          );

      return roundMoney(total);
    });

  readonly selectedClassificationRows =
    computed(() =>
      Array.from(
        this
          .selectedClassificationMovements()
          .values(),
      ),
    );


  readonly canConfirmSelectedClassifications =
    computed(() => {
      const rows =
        this.selectedClassificationRows();

      if (
        rows.length === 0
      ) {
        return false;
      }

      return rows.every(
        (row) =>
          row.status === 'unmatched' &&
          row.requires_classification_review &&
          this.isReviewClassification(
            row.classification,
          ),
      );
    });

  // =========================================================
  // SELECCIÓN PARA PAGO
  // =========================================================

  readonly selectedMovement =
    signal<entity.TreasuryAvailableOutflowTableRow | null>(
      null,
    );

  private movementChangeConfirmationOpen = false;

  readonly outflowRowHighlight = (
    row: entity.TreasuryAvailableOutflowTableRow,
  ): 'primary' | 'secondary' | null => {
    if (this.selectedMovement()?.id === row.id) return 'primary';
    if (row.classification_selected) return 'secondary';
    return null;
  };

  // Mide únicamente lo aplicado a pagos, no el saldo cerrado manualmente.
  reconciliationPercent(row: entity.TreasuryAvailableOutflowTableRow): number {
    const amount = Number(row.amount);
    const applied = Number(row.applied_amount);

    if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(applied) || applied <= 0) {
      return 0;
    }
    if (applied >= amount) return 100;

    return applied / amount * 100;
  }

  readonly selectedApplications =
    signal<Map<number, number>>(
      new Map<number, number>(),
    );

  readonly selectedExpenseItems =
    signal<
      Map<
        number,
        entity.TreasuryPendingExpenseItemTableRow
      >
    >(
      new Map<
        number,
        entity.TreasuryPendingExpenseItemTableRow
      >(),
    );

  readonly selectedApplicationsCount =
    computed(
      () => this.selectedApplications().size,
    );

  readonly selectedApplicationsTotal =
    computed(() => {
      const total = Array
        .from(
          this.selectedApplications().values(),
        )
        .reduce(
          (sum, amount) =>
            sum + Number(amount || 0),
          0,
        );

      return roundMoney(total);
    });

  readonly selectedConceptsRemaining =
    computed(() => {
      const applications =
        this.selectedApplications();

      const total =
        Array.from(
          this.selectedExpenseItems().entries(),
        ).reduce(
          (
            sum,
            [expenseItemId, item],
          ) => {
            const currentPending =
              roundMoney(
                Number(
                  item.pending_amount || 0,
                ),
              );

            const amountToApply =
              roundMoney(
                Number(
                  applications.get(
                    expenseItemId,
                  ) || 0,
                ),
              );

            const remaining =
              Math.max(
                currentPending -
                amountToApply,
                0,
              );

            return sum + remaining;
          },
          0,
        );

      return roundMoney(total);
    });

  readonly selectedMovementRemaining =
    computed(() => {
      const movement =
        this.selectedMovement();

      if (!movement) {
        return 0;
      }

      const available =
        roundMoney(
          Number(movement.available_amount),
        );

      const remaining =
        available -
        this.selectedApplicationsTotal();

      return roundMoney(
        Math.max(remaining, 0),
      );
    });

  readonly canPreparePayment =
    computed(() => {
      const movement =
        this.selectedMovement();

      if (!movement) return false;

      const amount =
        this.selectedApplicationsTotal();

      return (
        amount > 0 &&
        this.selectedApplicationsCount() > 0 &&
        amount <=
        Number(movement.available_amount)
      );
    });

  // =========================================================
  // ACCIONES DE TABLA
  // =========================================================

  readonly outflowExtraActions:
    DataTableExtraAction<
      entity.TreasuryAvailableOutflowTableRow
    >[] = [
      {
        type: 'confirmClassification',
        icon: 'task_alt',

        tooltip: (row) =>
          row.classification
            ? row.is_payable && Number(row.available_amount) > 0
              ? `Confirmar y seleccionar para pago: ${row.classification_label}`
              : `Confirmar: ${row.classification_label}`
            : 'El movimiento no tiene clasificación',

        iconClass:
          'table-action-icon--success',

        visible: (row) =>
          row.status === 'unmatched' &&
          row.requires_classification_review &&
          !!row.classification,
      },

      {
        type: 'changeClassification',
        icon: 'edit',
        tooltip: 'Cambiar clasificación',

        visible: (row) =>
          row.status === 'unmatched',
      },

      {
        type: 'selectMovement',
        icon: 'payments',

        tooltip: (row) => {
          if (
            row.requires_classification_review
          ) {
            return 'Primero confirma o cambia la clasificación';
          }

          if (!row.is_payable) {
            return 'Esta clasificación no es conciliable';
          }

          if (!this.canSelectMovementForPayment(row)) {
            return 'El movimiento no tiene saldo disponible para pago';
          }

          return 'Seleccionar movimiento para pago bancario';
        },

        disabled: (row) => !this.canSelectMovementForPayment(row),

        visible: (row) =>
          this.selectedMovement()?.id !==
          row.id,
      },

      {
        type: 'clearMovementSelection',
        icon: 'check_circle',
        tooltip: 'Seleccionado para pago bancario · Quitar selección',

        iconClass: 'table-action-icon--selected',

        visible: (row) =>
          this.selectedMovement()?.id ===
          row.id,
      },

      {
        type: 'movementHistory',
        icon: 'history',
        tooltip: 'Ver historial',
      },

      {
        type: 'manualClose',
        icon: 'lock',
        tooltip: 'Cerrar saldo disponible',

        roles: [
          'ADMIN_GENERAL',
        ],

        visible: (row) =>
          row.is_payable &&
          Number(
            row.available_amount,
          ) > 0,
      },
    ];

  readonly pendingItemExtraActions:
    DataTableExtraAction<
      entity.TreasuryPendingExpenseItemTableRow
    >[] = [
      {
        type: 'addExpenseItem',
        icon: 'add_circle',
        tooltip: 'Agregar al pago',
        iconClass:
          'table-action-icon--success',

        visible: (row) =>
          !this.selectedApplications().has(
            row.expense_item_id,
          ),

        disabled: () =>
          !this.selectedMovement(),
      },
      {
        type: 'removeExpenseItem',
        icon: 'remove_circle',
        tooltip: 'Quitar del pago',
        iconClass:
          'table-action-icon--danger',

        visible: (row) =>
          this.selectedApplications().has(
            row.expense_item_id,
          ),
      },
      {
        type: 'cashPayment',
        icon: 'payments',
        tooltip:
          'Registrar pago en efectivo',

        iconClass:
          'table-action-icon--success',

        disabled: (row) =>
          this.selectedApplications().has(
            row.expense_item_id,
          ) ||
          this.selectedCashExpenseItems().has(
            row.expense_item_id,
          ),
      },
      {
        type: 'expensePaymentHistory',
        icon: 'history',
        tooltip:
          'Ver historial de pagos',
      },
    ];

  readonly historicalExtraActions:
    DataTableExtraAction<
      entity.TreasuryHistoricalPaymentTableRow
    >[] = [
      {
        type: 'regularize',
        icon: 'fact_check',
        tooltip: 'Regularizar pago',
        visible: (row) =>
          row.can_regularize,
      },
      {
        type: 'historicalHistory',
        icon: 'history',
        tooltip: 'Ver historial',
      },
      {
        type:
          'reopenRegularization',
        icon:
          'restart_alt',
        tooltip:
          'Reabrir regularización',
        roles: [
          'ADMIN_GENERAL',
        ],
        visible: (
          row:
            entity.TreasuryHistoricalPaymentTableRow,
        ) =>
          row.can_reopen_regularization,
      },
    ];

  // =========================================================
  // CICLO DE VIDA
  // =========================================================

  ngOnInit(): void {
    this.route.queryParamMap.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((params) => {
      const rawId = params.get('purchaseOrderId');
      const id = Number(rawId);
      const state = (
        this.router.getCurrentNavigation()?.extras.state ?? this.location.getState()
      ) as { returnPurchaseOrderDetailId?: unknown } | null;

      // Una URL consultada por sí sola puede filtrar una O.C., pero no habilita el regreso.
      this.returnPurchaseOrderId.set(
        rawId && /^\d+$/.test(rawId) && Number.isSafeInteger(id) && id > 0 &&
        state?.returnPurchaseOrderDetailId === id ? id : null,
      );
    });

    this.restoreFiltersFromStorage();
    this.loadCatalogs();

    this.loadAvailableOutflows();
    this.loadPendingExpenseItems();
    this.loadHistoricalPayments();
  }

  onHeaderAction(action: string): void {
    const id = this.returnPurchaseOrderId();
    if (action !== 'back' || id === null || !this.canReturnToPurchaseOrder()) return;

    // Cargar el detalle exacto; su flecha interna vuelve al listado y no a Tesorería.
    void this.router.navigate(['/ordenes-compra/detalle', id], {
      replaceUrl: true,
      state: { purchaseOrderDetailWithoutHistory: true },
    });
  }

  // =========================================================
  // TABS
  // =========================================================

  setActiveTab(
    tab: AccountsPayableTab,
  ): void {
    if (
      this.activeTab() === tab
    ) {
      return;
    }

    /*
     * Guarda los filtros de la pestaña que
     * se está abandonando.
     */
    const previousStatus =
      this.getHistoricalStatusForTab(
        this.activeTab(),
      );

    this.saveHistoricalFiltersToStorage(
      undefined,
      previousStatus,
    );

    this.activeTab.set(tab);

    /*
     * Restaura únicamente los filtros
     * pertenecientes a la nueva pestaña.
     */
    const nextStatus =
      this.getHistoricalStatusForTab(
        tab,
      );

    this.restoreHistoricalFilters(
      nextStatus,
    );

    this.loadHistoricalPayments();
  }

  // =========================================================
  // CATÁLOGOS
  // =========================================================

  private loadCatalogs(): void {
    this.loadingCatalogs.set(true);

    forkJoin({
      companies:
        this.catalogsService
          .treasuryCompaniesCatalog(),

      banks:
        this.catalogsService
          .treasuryBanksCatalog(),

      bankAccounts:
        this.catalogsService
          .treasuryBankAccountsCatalog(false),
    })
      .pipe(
        finalize(() =>
          this.loadingCatalogs.set(false),
        ),
      )
      .subscribe({
        next: ({
          companies,
          banks,
          bankAccounts,
        }) => {
          this.companyOptions =
            companies ?? [];

          this.bankOptions =
            banks ?? [];

          this.bankAccountOptions =
            bankAccounts ?? [];

          this.outflowFilterForm.patchValue({
            companies: this.restoreCatalogSelections(this.normalizeFilterIds(this.outflowFilterForm.controls.companies.value), this.companyOptions, 'Empresa'),
            banks: this.restoreCatalogSelections(this.normalizeFilterIds(this.outflowFilterForm.controls.banks.value), this.bankOptions, 'Banco'),
            bankAccounts: this.restoreCatalogSelections(this.normalizeFilterIds(this.outflowFilterForm.controls.bankAccounts.value), this.bankAccountOptions, 'Cuenta'),
          }, { emitEvent: false });
        },
        error: (error: unknown) => {
          console.error(
            'Error cargando catálogos de cuentas por pagar:',
            error,
          );
        },
      });
  }

  get isAdmin(): boolean {
    return this.permissionsService.isAdmin();
  }

  // =========================================================
  // CARGAS
  // =========================================================

  loadAvailableOutflows(selectAfterConfirmationId?: string): void {
    if (this.loadingOutflows()) return;

    this.loadingOutflows.set(true);

    this.accountsPayableService
      .getAvailableOutflows(
        this.outflowFilters,
      )
      .pipe(
        finalize(() =>
          this.loadingOutflows.set(false),
        ),
      )
      .subscribe({
        next: (
          response:
            entity.TreasuryAvailableOutflowsResponse,
        ) => {
          this.outflowsTableData =
            response;

          this.availableOutflowRows =
            (response.data ?? []).map(
              (
                row:
                  entity.TreasuryAvailableOutflow,
              ) =>
                this.mapAvailableOutflowRow(
                  row,
                ),
            );

          this.syncClassificationSelectionWithVisibleRows();

          const selected =
            this.selectedMovement();

          // La confirmación de otra clasificación puede cambiar el orden
          // o la página de resultados. No descartar un pago preparado antes
          // de que el usuario decida si quiere cambiar de movimiento.
          const preservePreparedPayment = !!selectAfterConfirmationId &&
            !!selected &&
            String(selected.id) !== String(selectAfterConfirmationId) &&
            this.hasPreparedBankPayment();

          if (
            selected &&
            !preservePreparedPayment &&
            !this.availableOutflowRows.some(
              (row) =>
                row.id === selected.id,
            )
          ) {
            this.clearPaymentSelection();
          }

          // La confirmación individual selecciona para pago únicamente
          // la fila actualizada por el backend. No reutiliza la fila
          // anterior (todavía pendiente de revisión).
          if (selectAfterConfirmationId) {
            const confirmedRow = this.availableOutflowRows.find(
              (row) => String(row.id) === String(selectAfterConfirmationId),
            );

            if (
              confirmedRow &&
              confirmedRow.classification_reviewed &&
              !confirmedRow.requires_classification_review &&
              confirmedRow.is_payable &&
              Number.isFinite(Number(confirmedRow.available_amount)) &&
              Number(confirmedRow.available_amount) > 0
            ) {
              this.selectMovement(confirmedRow);
            }
          }
        },
        error: (error: unknown) => {
          console.error(
            'Error cargando salidas bancarias disponibles:',
            error,
          );
        },
      });
  }

  loadPendingExpenseItems(): void {
    if (this.loadingPendingItems()) return;

    this.loadingPendingItems.set(true);

    this.accountsPayableService
      .getPendingExpenseItems(
        this.pendingItemFilters,
      )
      .pipe(
        finalize(() =>
          this.loadingPendingItems.set(false),
        ),
      )
      .subscribe({
        next: (
          response:
            entity.TreasuryPendingExpenseItemsResponse,
        ) => {
          this.pendingItemsTableData =
            response;

          this.pendingExpenseItemRows =
            (response.data ?? []).map(
              (
                row:
                  entity.TreasuryPendingExpenseItem,
              ) =>
                this.mapPendingExpenseItemRow(
                  row,
                ),
            );
        },
        error: (error: unknown) => {
          console.error(
            'Error cargando conceptos pendientes:',
            error,
          );
        },
      });
  }

  loadHistoricalPayments(): void {
    const requestSequence =
      ++this.historicalRequestSequence;

    /*
     * Se crea una copia para que un cambio posterior
     * de pestaña no modifique los filtros de esta petición.
     */
    const filters = {
      ...this.historicalFilters,
    };

    this.loadingHistorical.set(true);

    this.accountsPayableService
      .getHistoricalPayments(
        filters,
      )
      .pipe(
        finalize(() => {
          /*
           * Una petición anterior no puede apagar
           * el loading de la petición vigente.
           */
          if (
            requestSequence ===
            this.historicalRequestSequence
          ) {
            this.loadingHistorical.set(false);
          }
        }),
      )
      .subscribe({
        next: (
          response:
            entity.TreasuryHistoricalPaymentsResponse,
        ) => {
          /*
           * Ignora respuestas pertenecientes
           * a una pestaña seleccionada anteriormente.
           */
          if (
            requestSequence !==
            this.historicalRequestSequence
          ) {
            return;
          }

          this.historicalTableData =
            response;

          this.historicalPaymentRows =
            (response.data ?? []).map(
              (
                row:
                  entity.TreasuryHistoricalPayment,
              ) =>
                this.mapHistoricalPaymentRow(
                  row,
                ),
            );
        },

        error: (error: unknown) => {
          if (
            requestSequence !==
            this.historicalRequestSequence
          ) {
            return;
          }

          console.error(
            'Error cargando pagos históricos:',
            error,
          );
        },
      });
  }

  // =========================================================
  // MAPEO
  // =========================================================

  private mapAvailableOutflowRow(
    row: entity.TreasuryAvailableOutflow,
  ): entity.TreasuryAvailableOutflowTableRow {
    return {
      ...row,

      company_name:
        row.company?.name ??
        'Empresa no identificada',

      classification_selected:
        row.status === 'unmatched' &&
        this.selectedClassificationMovements().has(String(row.id)),

      bank_name:
        row.bank?.name ??
        'Sin banco',

      bank_account_display:
        this.getBankAccountDisplay(row),

      reference_display:
        row.bank_reference?.trim() ||
        row.receipt_number?.trim() ||
        row.tracking_key?.trim() ||
        `Movimiento ${row.id}`,

      counterparty_display:
        row.counterparty_name?.trim() ||
        row.counterparty_account?.trim() ||
        'Sin contraparte',

      description_display:
        getTreasuryMovementDescriptionDisplay(
          row,
        ),

      status_label:
        this.getMovementStatusLabel(
          row.status,
        ),

      classification_label:
        this.getClassificationLabel(
          row.classification,
        ),

      classification_review_label:
        row.classification_reviewed
          ? 'Revisada'
          : 'Pendiente',
    };
  }

  private mapPendingExpenseItemRow(
    row: entity.TreasuryPendingExpenseItem,
  ): entity.TreasuryPendingExpenseItemTableRow {
    return {
      ...row,

      id:
        row.expense_item_id,

      cash_selected:
        this
          .selectedCashExpenseItems()
          .has(
            row.expense_item_id,
          ),

      supplier_display_name:
        row.supplier?.display_name ||
        'Sin proveedor',

      project_name:
        row.project?.name?.trim() ||
        'Sin proyecto',

      item_type_label:
        row.item_type === 'warehouse'
          ? 'Almacén'
          : 'Directo',

      payment_status_label:
        row.payment_status === 'partial'
          ? 'Parcial'
          : 'Pendiente',
    };
  }

  private mapHistoricalPaymentRow(
    row: entity.TreasuryHistoricalPayment,
  ): entity.TreasuryHistoricalPaymentTableRow {
    return {
      ...row,

      id:
        row.payment_id,

      payment_date_display: this.formatHistoricalPaymentDate(row.payment_date),

      internal_folio:
        row.expense?.internal_folio ||
        'Sin folio',

      cash_selected:
        this
          .selectedCashHistoricalPayments()
          .has(
            String(
              row.payment_id,
            ),
          ),

      supplier_display_name:
        row.supplier?.display_name ||
        'Sin proveedor',

      project_name:
        row.project?.name?.trim() ||
        'Sin proyecto',

      concept:
        row.expense_item?.concept?.trim() ||
        'Sin concepto',

      payment_method_label:
        this.getHistoricalPaymentMethodLabel(
          row.payment_method,
        ),

      company_name:
        row.company?.name ||
        'Empresa no identificada',

      bank_movement_reference:
        row.bank_movement
          ?.bank_reference ||
        'Sin movimiento',

      regularization_status_label:
        row.regularization_status ===
          'regularized'
          ? 'Regularizado'
          : 'Pendiente',

      regularization_type_label:
        this.getRegularizationTypeLabel(
          row.regularization_type,
        ),
    };
  }

  // =========================================================
  // FILTROS: MOVIMIENTOS
  // =========================================================

  searchAvailableOutflows(): void {
    const value =
      this.outflowFilterForm.getRawValue();

    const uiState:
      entity.TreasuryAvailableOutflowUiFilters = {
      dateRange:
        value.dateRange ?? null,

      search:
        value.search?.trim() || '',

      amount:
        this.normalizeAmountFilter(
          value.amount,
        ),

      company_ids: this.normalizeFilterIds(value.companies),
      bank_ids: this.normalizeFilterIds(value.banks),
      bank_account_ids: this.normalizeFilterIds(value.bankAccounts),
      page: 1,
      limit:
        this.outflowFilters.limit,
      sorts: [
        ...this.availableOutflowSorts,
      ],
    };

    this.outflowFilters =
      this.buildOutflowBackendFiltersFromUi(
        uiState,
      );

    this.saveOutflowFiltersToStorage(
      uiState,
    );

    this.loadAvailableOutflows();
  }
  clearAvailableOutflowFilters(): void {
    this.outflowFilterForm.reset(
      {
        dateRange: null,
        search: '',
        amount: null,
        companies: [],
        banks: [],
        bankAccounts: [],
      },
      {
        emitEvent: false,
      },
    );

    this.availableOutflowSorts = [];

    this.outflowFilters = {
      page: 1,

      limit:
        this.outflowFilters.limit,

      amount: null,

      search: '',

      company_ids: [],
      bank_ids: [],
      bank_account_ids: [],

      date_from: null,

      date_to: null,

      sorts: [],
    };

    this.storage.removeItem(
      AVAILABLE_OUTFLOWS_FILTERS_KEY,
    );

    this.loadAvailableOutflows();
  }

  private buildOutflowBackendFiltersFromUi(
    ui: entity.TreasuryAvailableOutflowUiFilters,
  ): entity.TreasuryAvailableOutflowFilters {
    return {
      page:
        ui.page,

      limit:
        ui.limit,

      search:
        ui.search?.trim() || '',

      company_ids: this.normalizeFilterIds(ui.company_ids ?? ui.company_id),
      bank_ids: this.normalizeFilterIds(ui.bank_ids ?? ui.bank_id),
      bank_account_ids: this.normalizeFilterIds(ui.bank_account_ids ?? ui.bank_account_id),
      amount: ui.amount ?? null,

      date_from:
        ui.dateRange?.startDate ??
        null,

      date_to:
        ui.dateRange?.endDate ??
        null,

      sorts: [
        ...(ui.sorts ?? []),
      ],
    };
  }

  onAvailableOutflowPageChange(
    event: PageEvent,
  ): void {
    this.outflowFilters.page =
      event.pageIndex + 1;

    this.outflowFilters.limit =
      event.pageSize;

    this.saveOutflowFiltersToStorage();
    this.loadAvailableOutflows();
  }

  get hasActiveOutflowFilters(): boolean {
    const value =
      this.outflowFilterForm.getRawValue();

    return Boolean(
      value.dateRange?.startDate ||
      value.dateRange?.endDate ||
      value.search?.trim() ||
      value.companies.length ||
      value.banks.length ||
      this.normalizeAmountFilter(
        value.amount,
      ) !== null ||
      value.bankAccounts.length ||
      this.outflowFilters.company_ids?.length ||
      this.outflowFilters.bank_ids?.length ||
      this.outflowFilters.bank_account_ids?.length ||
      this.outflowFilters.search || this.outflowFilters.amount ||
      this.outflowFilters.date_from || this.outflowFilters.date_to ||
      this.availableOutflowSorts.length > 0
    );
  }

  // =========================================================
  // FILTROS: CONCEPTOS
  // =========================================================

  searchPendingExpenseItems(): void {
    const value =
      this.pendingItemFilterForm.getRawValue();

    const uiState:
      entity.TreasuryPendingExpenseItemUiFilters = {
      dateRange:
        value.dateRange ?? null,

      search:
        value.search?.trim() || '',

      suppliersIds:
        value.suppliersIds ?? [],

      amount:
        this.normalizeAmountFilter(
          value.amount,
        ),

      project_id:
        value.project_id ?? null,

      sorts: [
        ...this.pendingExpenseItemSorts,
      ],

      page: 1,
      limit:
        this.pendingItemFilters.limit,
    };

    this.pendingItemFilters =
      this.buildPendingItemsBackendFiltersFromUi(
        uiState,
      );

    this.savePendingItemFiltersToStorage(
      uiState,
    );

    this.loadPendingExpenseItems();
  }

  clearPendingExpenseItemFilters(): void {
    this.pendingItemFilterForm.reset(
      {
        dateRange: null,
        search: '',
        amount: null,
        suppliersIds: [],
        project_id: null,
        // item_type: '',
      },
      {
        emitEvent: false,
      },
    );

    this.pendingExpenseItemSorts = [];

    this.pendingItemFilters = {
      page: 1,

      limit:
        this.pendingItemFilters.limit,

      search: '',

      amount: null,

      supplier_ids: [],

      // supplier_id: null,

      project_id: null,

      // item_type: null,

      date_from: null,

      date_to: null,

      sorts: [],
    };

    this.storage.removeItem(
      PENDING_EXPENSE_ITEMS_FILTERS_KEY,
    );

    this.loadPendingExpenseItems();
  }

  private buildPendingItemsBackendFiltersFromUi(
    ui: entity.TreasuryPendingExpenseItemUiFilters,
  ): entity.TreasuryPendingExpenseItemFilters {
    return {
      page:
        ui.page,

      limit:
        ui.limit,

      sorts: [
        ...(ui.sorts ?? []),
      ],

      search:
        ui.search?.trim() || '',

      amount:
        ui.amount ?? null,

      project_id:
        this.getNumberId(
          ui.project_id,
        ),

      supplier_ids:
        (ui.suppliersIds ?? [])
          .map(
            (supplier) =>
              Number(supplier.id),
          )
          .filter(
            (id) =>
              Number.isInteger(id) &&
              id > 0,
          ),

      date_from:
        ui.dateRange?.startDate ??
        null,

      date_to:
        ui.dateRange?.endDate ??
        null,
    };
  }

  onPendingExpenseItemPageChange(
    event: PageEvent,
  ): void {
    this.pendingItemFilters.page =
      event.pageIndex + 1;

    this.pendingItemFilters.limit =
      event.pageSize;

    this.savePendingItemFiltersToStorage();
    this.loadPendingExpenseItems();
  }

  get hasActivePendingItemFilters(): boolean {
    const value =
      this.pendingItemFilterForm.getRawValue();

    const hasSuppliers =
      (value.suppliersIds?.length ?? 0) > 0;

    return Boolean(
      this.normalizeAmountFilter(
        value.amount,
      ) !== null ||
      value.dateRange?.startDate ||
      value.dateRange?.endDate ||
      value.search?.trim() ||
      hasSuppliers ||
      this.getCatalogValue(
        value.project_id,
      ) ||
      this.pendingItemFilters.supplier_ids?.length ||
      this.pendingItemFilters.search || this.pendingItemFilters.amount ||
      this.pendingItemFilters.date_from || this.pendingItemFilters.date_to ||
      this.pendingItemFilters.project_id ||
      this.pendingExpenseItemSorts.length > 0
    );
  }

  // =========================================================
  // FILTROS: HISTÓRICOS
  // =========================================================

  searchHistoricalPayments(): void {
    const value =
      this.historicalFilterForm.getRawValue();

    const regularizationStatus =
      this.getHistoricalStatusForTab();

    const uiState:
      entity.TreasuryHistoricalPaymentUiFilters = {
      dateRange:
        value.dateRange ?? null,

      search:
        value.search?.trim() || '',

      supplier_id:
        value.supplier_id ?? null,

      project_id:
        value.project_id ?? null,

      regularization_status:
        regularizationStatus,

      regularization_types: this.normalizeRegularizationTypes(value.regularizationTypes),

      missing_payment_date:
        value.missing_payment_date || '',

      page: 1,

      limit:
        this.historicalFilters.limit,

      sorts: [
        ...this.historicalSorts,
      ],
    };

    this.historicalFilters =
      this.buildHistoricalBackendFiltersFromUi(
        uiState,
      );

    this.saveHistoricalFiltersToStorage(
      uiState,
      regularizationStatus,
    );

    this.loadHistoricalPayments();
  }

  clearHistoricalPaymentFilters(): void {
    const regularizationStatus =
      this.getHistoricalStatusForTab();

    /*
     * Conserva el tamaño de página de esta pestaña.
     */
    const currentLimit =
      this.historicalFilters.limit;

    this.historicalFilterForm.reset(
      {
        dateRange: null,
        search: '',
        supplier_id: null,
        project_id: null,

        regularization_status:
          regularizationStatus,

        regularizationTypes: [],

        missing_payment_date: '',
      },
      {
        emitEvent: false,
      },
    );

    this.historicalSorts = [];

    this.historicalFilters = {
      page: 1,

      limit:
        currentLimit,

      search: '',

      supplier_id: null,

      project_id: null,

      regularization_status:
        regularizationStatus,

      regularization_types: [],

      missing_payment_date: null,

      date_from: null,

      date_to: null,

      sorts: [],
    };

    /*
     * Elimina exclusivamente los filtros
     * de la pestaña actual.
     */
    this.storage.removeItem(
      this.getHistoricalFiltersStorageKey(
        regularizationStatus,
      ),
    );

    this.loadHistoricalPayments();
  }

  private buildHistoricalBackendFiltersFromUi(
    ui: entity.TreasuryHistoricalPaymentUiFilters,
  ): entity.TreasuryHistoricalPaymentFilters {
    return {
      page:
        ui.page,

      limit:
        ui.limit,

      search:
        ui.search?.trim() || '',

      supplier_id:
        this.getNumberId(
          ui.supplier_id,
        ),

      project_id:
        this.getNumberId(
          ui.project_id,
        ),

      regularization_status:
        ui.regularization_status ||
        null,

      regularization_types: ui.regularization_status === 'regularized'
        ? this.normalizeRegularizationTypes(ui.regularization_types ?? ui.regularization_type)
        : [],

      missing_payment_date:
        ui.missing_payment_date ===
          'true'
          ? true
          : ui.missing_payment_date ===
            'false'
            ? false
            : null,

      date_from:
        ui.dateRange?.startDate ??
        null,

      date_to:
        ui.dateRange?.endDate ??
        null,

      sorts: [
        ...(ui.sorts ?? []),
      ],
    };
  }

  onHistoricalPaymentPageChange(
    event: PageEvent,
  ): void {
    this.historicalFilters.page =
      event.pageIndex + 1;

    this.historicalFilters.limit =
      event.pageSize;

    this.saveHistoricalFiltersToStorage();
    this.loadHistoricalPayments();
  }

  get hasActiveHistoricalFilters(): boolean {
    const value =
      this.historicalFilterForm
        .getRawValue();

    return Boolean(
      value.dateRange?.startDate ||
      value.dateRange?.endDate ||
      value.search?.trim() ||
      this.getCatalogValue(
        value.supplier_id,
      ) ||
      this.getCatalogValue(
        value.project_id,
      ) ||
      value.regularizationTypes.length ||
      this.historicalFilters.regularization_types?.length ||
      this.historicalFilters.search || this.historicalFilters.date_from || this.historicalFilters.date_to ||
      this.historicalFilters.missing_payment_date != null ||
      value.missing_payment_date ||
      this.historicalSorts.length > 0
    );
  }

  // =========================================================
  // BTN SECTIONS
  // =========================================================

  onOutflowBtnsSectionAction(
    action: string,
  ): void {
    switch (action) {
      case 'search':
        this.searchAvailableOutflows();
        break;

      case 'clean':
        this.clearAvailableOutflowFilters();
        break;

      default:
        break;
    }
  }

  onPendingBtnsSectionAction(
    action: string,
  ): void {
    switch (action) {
      case 'search':
        this.searchPendingExpenseItems();
        break;

      case 'clean':
        this.clearPendingExpenseItemFilters();
        break;

      default:
        break;
    }
  }

  onHistoricalBtnsSectionAction(
    action: string,
  ): void {
    switch (action) {
      case 'search':
        this.searchHistoricalPayments();
        break;

      case 'clean':
        this.clearHistoricalPaymentFilters();
        break;

      default:
        break;
    }
  }

  // =========================================================
  // ACCIONES: MOVIMIENTOS
  // =========================================================

  onOutflowTableAction(
    event: DataTableActionEvent<
      entity.TreasuryAvailableOutflowTableRow
    >,
  ): void {
    switch (event.type) {
      case 'selectMovement':
        this.selectMovement(event.row);
        break;

      case 'clearMovementSelection':
        /*
         * Limpia el movimiento y también los conceptos
         * que estaban asociados a la selección.
         */
        this.clearPaymentSelection();
        break;

      case 'movementHistory':
        this.openMovementHistory(event.row);
        break;

      case 'manualClose':
        this.openManualClose(event.row);
        break;

      case 'toggleClassificationSelection':
        this.toggleClassificationSelection(
          event.row,
        );
        break;

      case 'confirmClassification':
        this.confirmMovementClassification(
          event.row,
        );
        break;

      case 'changeClassification':
        this.openClassificationModal(
          event.row,
        );
        break;

      default:
        break;
    }
  }


  private openClassificationModal(
    movement:
      entity.TreasuryAvailableOutflowTableRow,
  ): void {
    if (
      !movement?.id ||
      movement.status !== 'unmatched'
    ) {
      return;
    }

    const modalData:
      entity.TreasuryBankMovementClassificationModalData = {
      movement,
    };

    this.dialogService
      .open(
        ModalAccountsPayableClassification,
        modalData,
        'medium',
      )
      .afterClosed()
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
           * Si estaba preparado para pagar,
           * eliminamos cualquier estado anterior
           * antes de refrescar.
           */
          if (
            this.selectedMovement()?.id ===
            movement.id
          ) {
            this.clearPaymentSelection();
          }

          /*
           * Un traspaso interno confirmado
           * desaparecerá automáticamente.
           *
           * Las demás clasificaciones
           * permanecerán y mostrarán
           * el nuevo estado de revisión.
           */
          this.removeClassificationSelection(movement.id);
          this.loadAvailableOutflows();
        },
      );
  }

  get classificationSelectionOutsidePageCount(): number {
    const visibleIds = new Set(this.availableOutflowRows.map(row => String(row.id)));
    return this.selectedClassificationRows().filter(row => !visibleIds.has(String(row.id))).length;
  }

  // Conserva selecciones entre páginas y actualiza los datos de las filas visibles.
  private syncClassificationSelectionWithVisibleRows(): void {
    const current = this.selectedClassificationMovements();
    if (!current.size) return;

    const next = new Map(current);
    for (const row of this.availableOutflowRows) {
      const id = String(row.id);
      if (!next.has(id)) continue;
      if (row.status !== 'unmatched') {
        next.delete(id);
      } else {
        next.set(id, row);
      }
    }
    this.selectedClassificationMovements.set(next);
  }

  // Una operación individual finalizada no debe dejar una selección anterior activa.
  private removeClassificationSelection(movementId: string): void {
    const id = String(movementId);
    const current = this.selectedClassificationMovements();
    if (!current.has(id)) return;

    const next = new Map(current);
    next.delete(id);
    this.selectedClassificationMovements.set(next);
    this.availableOutflowRows = this.availableOutflowRows.map(row =>
      String(row.id) === id ? { ...row, classification_selected: false } : row,
    );
  }

  private toggleClassificationSelection(
    row:
      entity.TreasuryAvailableOutflowTableRow,
  ): void {
    if (
      !row?.id ||
      row.status !== 'unmatched'
    ) {
      return;
    }

    const movementId =
      String(row.id);

    const isSelected =
      this
        .selectedClassificationMovements()
        .has(
          movementId,
        );

    /*
     * Actualiza el Map independiente
     * usado posteriormente por el endpoint bulk.
     */
    this
      .selectedClassificationMovements
      .update(
        (current) => {
          const next =
            new Map(current);

          if (isSelected) {
            next.delete(
              movementId,
            );
          } else {
            next.set(
              movementId,
              {
                ...row,

                classification_selected:
                  true,
              },
            );
          }

          return next;
        },
      );

    /*
     * Creamos un array nuevo para que el DataTable
     * OnPush reciba el cambio inmediatamente.
     */
    this.availableOutflowRows =
      this.availableOutflowRows.map(
        (movement) => {
          if (
            String(
              movement.id,
            ) !== movementId
          ) {
            return movement;
          }

          return {
            ...movement,

            classification_selected:
              !isSelected,
          };
        },
      );
  }

  clearClassificationSelection(): void {
    if (
      this
        .selectedClassificationMovements()
        .size === 0
    ) {
      return;
    }

    this
      .selectedClassificationMovements
      .set(
        new Map<
          string,
          entity.TreasuryAvailableOutflowTableRow
        >(),
      );

    this.availableOutflowRows =
      this.availableOutflowRows.map(
        (movement) => ({
          ...movement,

          classification_selected:
            false,
        }),
      );
  }

  private confirmMovementClassification(
    row:
      entity.TreasuryAvailableOutflowTableRow,
  ): void {
    if (
      this.loadingClassification() ||
      this.loadingOutflows() ||
      !row?.id ||
      row.status !== 'unmatched' ||
      !row.classification ||
      !row.requires_classification_review
    ) {
      return;
    }

    this.loadingClassification.set(
      true,
    );

    this.accountsPayableService
      .updateBankMovementClassification(
        row.id,
        {
          classification:
            row.classification as
            entity.TreasuryBankMovementReviewClassification,

          reason:
            'Clasificación revisada y confirmada desde Cuentas por pagar.',
        },
      )
      .pipe(
        finalize(() =>
          this.loadingClassification.set(
            false,
          ),
        ),
      )
      .subscribe({
        next: (response) => {
          if (!response?.success) {
            return;
          }

          /*
           * Si por cualquier motivo este movimiento
           * estuviera seleccionado para pago,
           * eliminamos la selección antes de refrescar.
           */
          if (
            this.selectedMovement()?.id ===
            row.id
          ) {
            this.clearPaymentSelection();
          }

          /*
           * No mostramos diálogo de éxito.
           * El interceptor global utiliza el mensaje
           * retornado por backend.
           */
          this.removeClassificationSelection(row.id);
          this.loadAvailableOutflows(row.id);
        },

        error: (error: unknown) => {
          console.error(
            'Error confirmando clasificación del movimiento:',
            error,
          );
        },
      });
  }

  private hasPreparedBankPayment(): boolean {
    return this.selectedApplications().size > 0 ||
      this.selectedExpenseItems().size > 0 ||
      this.selectedPurchaseOrderItems().length > 0;
  }

  private canSelectMovementForPayment(
    row: entity.TreasuryAvailableOutflowTableRow,
  ): boolean {
    const available = Number(row.available_amount);
    return row.is_payable &&
      !row.requires_classification_review &&
      Number.isFinite(available) &&
      available > 0;
  }

  private selectMovement(row: entity.TreasuryAvailableOutflowTableRow): void {
    if (this.movementChangeConfirmationOpen || !this.canSelectMovementForPayment(row)) return;

    const current = this.selectedMovement();
    const hasIndividualConcepts =
      this.selectedApplications().size > 0 || this.selectedExpenseItems().size > 0;
    const hasPurchaseOrderConcepts = this.selectedPurchaseOrderItems().length > 0;

    if (!current || current.id === row.id || (!hasIndividualConcepts && !hasPurchaseOrderConcepts)) {
      this.applyMovementSelection(row);
      return;
    }

    // Tanto el botón de pago como la selección automática tras confirmar
    // clasificación pasan por esta protección. No se altera el borrador al cancelar.
    const previousId = current.id;
    const nextId = row.id;
    const consequences: string[] = [];
    if (hasIndividualConcepts) {
      consequences.push('Se limpiará la selección bancaria de conceptos individuales.');
    }
    if (hasPurchaseOrderConcepts) {
      consequences.push('Los conceptos de órdenes de compra seguirán seleccionados para el nuevo movimiento; revisa su saldo antes de aplicar el pago.');
    }

    this.movementChangeConfirmationOpen = true;
    this.dialogService.confirm({
      title: 'Cambiar movimiento para pago',
      message: 'Tienes un pago bancario preparado. ' + consequences.join(' ') +
        ' No se registrará ningún pago al cambiar de movimiento.',
      confirmText: 'Cambiar movimiento',
      cancelText: 'Cancelar',
      variant: 'primary',
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.movementChangeConfirmationOpen = false; }),
    ).subscribe((confirmed) => {
      if (confirmed !== true || this.selectedMovement()?.id !== previousId) return;

      // Usar la fila vigente por si la tabla se actualizó mientras estaba abierto el aviso.
      const fresh = this.availableOutflowRows.find((item) => item.id === nextId);
      if (!fresh || !this.canSelectMovementForPayment(fresh)) return;
      this.applyMovementSelection(fresh);
    });
  }

  private applyMovementSelection(row: entity.TreasuryAvailableOutflowTableRow): void {
    const current = this.selectedMovement();
    if (current && current.id !== row.id) {
      // Mantener la lógica anterior: la selección individual pertenece al
      // movimiento; las O.C. y las selecciones de efectivo son independientes.
      this.selectedApplications.set(new Map<number, number>());
      this.selectedExpenseItems.set(new Map<number, entity.TreasuryPendingExpenseItemTableRow>());
    }
    this.selectedMovement.set(row);
  }

  openMovementHistory(
    movement:
      entity.TreasuryAvailableOutflowTableRow,
  ): void {
    if (!movement?.id) {
      return;
    }

    const modalData:
      entity.TreasuryBankMovementHistoryModalData = {
      movement,
    };

    this.dialogService
      .open(
        ModalAccountsPayableHistory,
        modalData,
        'large',
      )
      .afterClosed()
      .subscribe(
        (
          historyChanged:
            boolean | null,
        ) => {
          if (!historyChanged) {
            return;
          }

          this.clearPaymentSelection();
          this.loadAvailableOutflows();
          this.loadPendingExpenseItems();
        },
      );
  }

  openManualClose(
    movement:
      entity.TreasuryAvailableOutflowTableRow,
  ): void {
    if (
      !this.permissionsService.isAdmin() ||
      !movement?.id ||
      Number(movement.available_amount) <= 0
    ) {
      return;
    }

    const modalData:
      entity.TreasuryManualCloseBankMovementModalData = {
      movement,
    };

    this.dialogService
      .open(
        ModalAccountsPayableManualClose,
        modalData,
        'medium',
      )
      .afterClosed()
      .subscribe(
        (
          result:
            | entity.TreasuryManualCloseBankMovementResponse
            | null,
        ) => {
          if (!result?.success) {
            return;
          }

          /*
           * El movimiento ya no estará disponible,
           * por lo que limpiamos también cualquier
           * concepto que estuviera seleccionado.
           */
          this.clearPaymentSelection();

          /*
           * Se actualizan ambos paneles para conservar
           * el mismo comportamiento general del módulo.
           */
          this.removeClassificationSelection(movement.id);
          this.loadAvailableOutflows();
          this.loadPendingExpenseItems();
        },
      );
  }

  // =========================================================
  // ACCIONES: CONCEPTOS
  // =========================================================

  onPendingItemTableAction(
    event:
      DataTableActionEvent<
        entity.TreasuryPendingExpenseItemTableRow
      >,
  ): void {
    switch (event.type) {
      case 'addExpenseItem':
        this.addExpenseItem(
          event.row,
        );
        break;

      case 'removeExpenseItem':
        this.removeExpenseItem(
          event.row,
        );
        break;

      case 'toggleCashExpenseItemSelection':
        this.toggleCashExpenseItemSelection(
          event.row,
        );
        break;

      case 'cashPayment':
        this.openCashPayment(
          event.row,
        );
        break;

      case 'expensePaymentHistory':
        this.openExpensePaymentHistory(
          event.row,
        );
        break;

      default:
        break;
    }
  }

  private reloadPaymentTables(): void {
    /*
     * Ambos métodos reutilizan los filtros y páginas
     * actualmente seleccionados.
     */
    this.loadAvailableOutflows();
    this.loadPendingExpenseItems();
  }

  private addExpenseItem(
    row:
      entity.TreasuryPendingExpenseItemTableRow,
  ): void {
    const movement =
      this.selectedMovement();

    if (!movement) {
      return;
    }

    if (
      this.selectedExpenseItems()
        .has(
          row.expense_item_id,
        )
    ) {
      return;
    }

    if (
      this.selectedMovementRemaining() <=
      0
    ) {
      return;
    }

    /*
     * Si estaba preparado para efectivo,
     * lo quitamos porque ahora se utilizará
     * en el flujo bancario.
     */
    this.removeCashExpenseItemSelection(
      row.expense_item_id,
    );
    this.releasePurchaseOrderSelections(row.expense_item_id);

    this.selectedExpenseItems
      .update(
        (current) => {
          const next =
            new Map(current);

          next.set(
            row.expense_item_id,
            row,
          );

          return next;
        },
      );

    this.recalculateSelectedApplications();
  }


  private removeExpenseItem(
    row:
      entity.TreasuryPendingExpenseItemTableRow,
  ): void {
    /*
     * Primero quitamos el concepto
     * de la selección.
     */
    this.selectedExpenseItems.update(
      (current) => {
        const next =
          new Map(current);

        next.delete(
          row.expense_item_id,
        );

        return next;
      },
    );

    /*
     * Redistribuimos nuevamente el saldo
     * bancario entre los conceptos que
     * permanecen seleccionados.
     */
    this.recalculateSelectedApplications();
  }

  private recalculateSelectedApplications(): void {
    const movement =
      this.selectedMovement();

    if (!movement) {
      this.selectedApplications.set(
        new Map<number, number>(),
      );

      return;
    }

    let remaining =
      roundMoney(
        Number(
          movement.available_amount ||
          0,
        ),
      );

    const applications =
      new Map<number, number>();

    /*
     * Map conserva el orden de inserción,
     * por lo que respetamos el orden en
     * que el usuario seleccionó conceptos.
     */
    for (
      const [
        expenseItemId,
        item,
      ] of this.selectedExpenseItems()
    ) {
      if (remaining <= 0) {
        break;
      }

      const pending =
        roundMoney(
          Number(
            item.pending_amount ||
            0,
          ),
        );

      if (pending <= 0) {
        continue;
      }

      const amountToApply =
        roundMoney(
          Math.min(
            remaining,
            pending,
          ),
        );

      if (amountToApply <= 0) {
        continue;
      }

      applications.set(
        expenseItemId,
        amountToApply,
      );

      remaining =
        roundMoney(
          remaining -
          amountToApply,
        );
    }

    this.selectedApplications.set(
      applications,
    );
  }

  openCashPayment(
    row:
      entity.TreasuryPendingExpenseItemTableRow,
  ): void {
    if (
      Number(
        row.pending_amount,
      ) <= 0
    ) {
      return;
    }

    const modalData:
      entity.TreasuryApplyCashPaymentModalData = {
      item: row,
    };

    this.dialogService
      .open(
        ModalCashPayment,
        modalData,
        'small',
      )
      .afterClosed()
      .subscribe(
        (
          result:
            | entity.TreasuryApplyCashPaymentResponse
            | null,
        ) => {
          if (
            !result?.success
          ) {
            return;
          }

          /*
           * Si el concepto estaba marcado también
           * para efectivo masivo, eliminamos esa
           * selección porque ya fue pagado.
           */
          this.removeCashExpenseItemSelection(
            row.expense_item_id,
          );
          this.releasePurchaseOrderSelections(row.expense_item_id);

          /*
           * Por seguridad elimina cualquier selección
           * anterior del concepto para pago bancario.
           */
          this.removeExpenseItem(
            row,
          );

          /*
           * El efectivo no afecta movimientos bancarios.
           * Solo refrescamos los conceptos pendientes.
           *
           * Como ya quedó pagado, desaparecerá
           * automáticamente del listado si se liquidó.
           */
          this.loadPendingExpenseItems();
        },
      );
  }


  openExpensePaymentHistory(
    row: entity.TreasuryExpenseItemHistoryRow,
  ): void {

    const modalData:
      entity.TreasuryExpenseItemPaymentHistoryModalData = {
      expenseItem: row,
    };

    this.dialogService
      .open(
        ModalExpenseItemPaymentHistory,
        modalData,
        'large',
      )
      .afterClosed()
      .subscribe(
        (
          historyChanged:
            boolean | null,
        ) => {
          if (!historyChanged) {
            return;
          }

          /*
           * Una transferencia puede devolver saldo
           * al movimiento bancario.
           *
           * El efectivo solo modifica el concepto,
           * pero recargamos ambas tablas para cubrir
           * correctamente los dos tipos de pago.
           */
          this.clearPaymentSelection();
          this.loadAvailableOutflows();
          this.loadPendingExpenseItems();


          if (
            this.pendingReconciliationMode() === 'registered'
          ) {
            this.loadRegisteredPayments();
          }

        },
      );
  }

  /**
   * Prepara las selecciones de O.C. para el modal bancario ya existente.
   * No registra pagos: el usuario confirma dentro del propio modal.
   */
  preparePurchaseOrderPayment(): void {
    const movement = this.selectedMovement();
    const selections = this.selectedPurchaseOrderItems();

    if (
      !movement ||
      !movement.is_payable ||
      movement.requires_classification_review ||
      Number(movement.available_amount) <= 0 ||
      selections.length === 0
    ) {
      return;
    }

    // Un concepto nunca puede participar simultáneamente en dos flujos.
    const blockedIds = new Set<number>([
      ...this.selectedExpenseItems().keys(),
      ...this.selectedCashExpenseItems().keys(),
      ...this.selectedPurchaseOrderCashItems().map(
        (entry) => Number(entry.item.expense_item_id),
      ),
    ]);
    const uniqueIds = new Set<number>();

    const allValid = selections.every((selection) => {
      const item = selection.item;
      const itemId = Number(item.expense_item_id);
      const amount = roundMoney(Number(item.pending_amount));

      if (
        !Number.isInteger(itemId) ||
        itemId <= 0 ||
        !Number.isFinite(amount) ||
        amount <= 0 ||
        !item.is_selectable ||
        blockedIds.has(itemId) ||
        uniqueIds.has(itemId)
      ) {
        return false;
      }
      uniqueIds.add(itemId);
      return true;
    });

    if (!allValid) {
      this.dialogService.confirm({
        title: 'Selección no disponible',
        message:
          'Alguno de los conceptos de O.C. ya no está disponible o aparece repetido. Actualiza la selección e inténtalo nuevamente.',
        confirmText: 'Aceptar',
        cancelText: '',
      }).subscribe();
      return;
    }

    // El modal usa la misma API financiera que la modalidad tradicional:
    // { bank_movement_id, applications: [{expense_item_id, amount}], notes }.
    // purchase_order_folio solo sirve para presentación en el modal.
    const applications: (
      entity.TreasuryApplyBankMovementModalApplication & {
        purchase_order_folio: string;
      }
    )[] = selections.map((selection) => ({
      item: this.mapPurchaseOrderItemForBankModal(selection),
      amount: roundMoney(Number(selection.item.pending_amount)),
      purchase_order_folio: selection.folio,
    }));

    const modalData: entity.TreasuryApplyBankMovementModalData = {
      movement,
      applications,
    };

    this.dialogService
      .open(ModalTreasuryAccountsPayable, modalData, 'medium')
      .afterClosed()
      .subscribe((result: entity.TreasuryApplyBankMovementResponse | null) => {
        if (!result?.success) return;

        // Solo borramos la selección bancaria de O.C. confirmada.
        // La selección para efectivo sigue siendo independiente.
        this.selectedPurchaseOrderItems.set([]);
        this.clearPaymentSelection();
        this.reloadPaymentTables();

        // Si el hijo está visible, refresca sus saldos conservando filtros.
        // Si está oculto, cargará datos nuevos al volver a montarse.
        this.pendingPurchaseOrdersComponent?.loadPendingPurchaseOrders();
      });
  }

  /** Abre el modal de efectivo para abonar a varias O.C. sin tocar la conciliación bancaria. */
  openPurchaseOrderCashPayment(): void {
    const selections = this.selectedPurchaseOrderCashItems();
    if (!selections.length || selections.length > 200) return;

    const blockedIds = new Set<number>([
      ...this.selectedExpenseItems().keys(),
      ...this.selectedCashExpenseItems().keys(),
      ...this.selectedPurchaseOrderItems().map(entry => Number(entry.item.expense_item_id)),
    ]);
    const uniqueIds = new Set<number>();
    const allValid = selections.every(selection => {
      const itemId = Number(selection.item.expense_item_id);
      const pending = roundMoney(Number(selection.item.pending_amount));
      if (!Number.isInteger(itemId) || itemId <= 0 || !selection.item.is_selectable ||
        !Number.isFinite(pending) || pending <= 0 || blockedIds.has(itemId) || uniqueIds.has(itemId)) return false;
      uniqueIds.add(itemId);
      return true;
    });
    if (!allValid) {
      this.dialogService.confirm({
        title: 'Selección no disponible',
        message: 'Algún concepto de O.C. está repetido o ya no está disponible. Actualiza la selección.',
        confirmText: 'Aceptar',
        cancelText: '',
      }).subscribe();
      return;
    }

    const data: entity.TreasuryPurchaseOrderCashPaymentModalData = {
      mode: 'purchase_orders',
      selections: selections.map(selection => ({
        purchase_order_id: selection.purchase_order_id,
        folio: selection.folio,
        item: selection.item,
      })),
    };

    this.dialogService.open(ModalCashPayment, data, 'medium')
      .afterClosed()
      .subscribe((result: entity.TreasuryBulkApplyCashPaymentsResponse | null) => {
        if (!result?.success) return;
        this.selectedPurchaseOrderCashItems.set([]);
        this.loadPendingExpenseItems();
        // No recargar bancos: los pagos en efectivo no afectan movimientos bancarios.
        this.pendingPurchaseOrdersComponent?.loadPendingPurchaseOrders();
      });
  }

  /**
   * Adaptador de presentación para el modal compartido. El endpoint de O.C.
   * entrega campos financieros de concepto, pero no todos los metadatos
   * de TreasuryPendingExpenseItemTableRow. Los campos de compatibilidad
   * NO se muestran aquí ni se envían al backend como parte del pago.
   */
  private mapPurchaseOrderItemForBankModal(
    selection: TreasuryPendingPurchaseOrderSelection,
  ): entity.TreasuryPendingExpenseItemTableRow {
    const item = selection.item;
    const supplierName =
      item.supplier?.company_name?.trim() ||
      item.supplier?.name?.trim() ||
      'Sin proveedor';

    return {
      expense_item_id: item.expense_item_id,
      expense_id: item.expense_id,
      id: item.expense_item_id,
      internal_folio: item.internal_folio,
      expense_date: item.expense_date,
      concept: item.product_name?.trim() || item.concept?.trim() || 'Sin concepto',
      item_type: item.item_type,
      amount: item.amount,
      paid_amount: item.paid_amount,
      pending_amount: item.pending_amount,
      payment_status:
        item.payment_status === 'partial' ? 'partial' : 'unpaid',
      payment_progress_percentage: item.payment_progress_percentage,
      supplier: {
        ...item.supplier,
        display_name: supplierName,
      },
      project: item.project,
      supplier_display_name: supplierName,
      project_name: item.project?.name?.trim() || 'Sin proyecto',
      item_type_label: item.item_type === 'warehouse' ? 'Almacén' : 'Directo',
      payment_status_label:
        item.payment_status === 'partial' ? 'Parcial' : 'Pendiente',
      cash_selected: false,

      // Obligatorios por compatibilidad de tipo; ausentes en la respuesta
      // de O.C. y NO utilizados por el modal ni enviados en el payload.
      expense_total_amount: 0,
      cfdi_uuid: null,
      has_cfdi: false,
      origin_type: null,
      source_module: null,
      source_record_id: null,
      is_archived: false,
      labor: null,
    };
  }

  preparePayment(): void {
    const movement =
      this.selectedMovement();

    if (
      !movement ||
      !this.canPreparePayment()
    ) {
      return;
    }

    const selectedRows =
      this.selectedExpenseItems();

    const applications:
      entity.TreasuryApplyBankMovementModalApplication[] =
      Array.from(
        this.selectedApplications()
          .entries(),
      )
        .map(
          ([
            expenseItemId,
            amount,
          ]) => {
            const item =
              selectedRows.get(
                expenseItemId,
              );

            if (!item) {
              return null;
            }

            return {
              item,
              amount:
                roundMoney(
                  amount,
                ),
            };
          },
        )
        .filter(
          (
            application,
          ): application is
            entity.TreasuryApplyBankMovementModalApplication =>
            application !== null,
        );

    if (
      applications.length !==
      this.selectedApplicationsCount()
    ) {
      this.dialogService
        .confirm({
          title:
            'Selección incompleta',

          message:
            'No fue posible recuperar todos los conceptos seleccionados. Quita la selección y vuelve a intentarlo.',

          confirmText:
            'Aceptar',

          cancelText:
            '',
        })
        .subscribe();

      return;
    }

    const modalData:
      entity.TreasuryApplyBankMovementModalData = {
      movement,
      applications,
    };

    this.dialogService
      .open(
        ModalTreasuryAccountsPayable,
        modalData,
        'medium',
      )
      .afterClosed()
      .subscribe(
        (
          result:
            | entity.TreasuryApplyBankMovementResponse
            | null,
        ) => {
          if (!result?.success) {
            return;
          }

          this.clearPaymentSelection();

          /*
           * Recarga movimientos y conceptos pendientes.
           * No limpia formularios, páginas ni LocalStorage.
           */
          this.reloadPaymentTables();

        },
      );
  }

  clearPaymentSelection(): void {
    this.selectedMovement.set(null);

    this.selectedApplications.set(
      new Map<number, number>(),
    );

    this.selectedExpenseItems.set(
      new Map<
        number,
        entity.TreasuryPendingExpenseItemTableRow
      >(),
    );
  }

  // =========================================================
  // ACCIONES: HISTÓRICOS
  // =========================================================

  onHistoricalTableAction(
    event: DataTableActionEvent<
      entity.TreasuryHistoricalPaymentTableRow
    >,
  ): void {
    switch (event.type) {
      case 'regularize':
        this.openRegularization(
          event.row,
        );
        break;

      case 'historicalHistory':
        this.openHistoricalHistory(
          event.row,
        );
        break;

      case 'toggleCashHistoricalSelection':
        this.toggleCashHistoricalSelection(
          event.row,
        );
        break;

      case 'reopenRegularization':
        this.openReopenRegularization(
          event.row,
        );
        break;

      default:
        break;
    }
  }

  openRegularization(
    row:
      entity.TreasuryHistoricalPaymentTableRow,
  ): void {
    if (
      !row?.payment_id ||
      !row.can_regularize
    ) {
      return;
    }

    const modalData:
      entity.TreasuryRegularizeHistoricalPaymentModalData = {
      payment: row,
    };

    this.dialogService
      .open(
        ModalRegularizeHistoricalPayment,
        modalData,
        'large',
      )
      .afterClosed()
      .subscribe(
        (
          result:
            | entity.TreasuryRegularizeHistoricalPaymentResponse
            | null,
        ) => {
          if (
            !result?.success
          ) {
            return;
          }

          /*
           * Si estaba seleccionado para el flujo
           * masivo de efectivo, se elimina porque
           * ya fue regularizado individualmente.
           */
          this.removeCashHistoricalSelection(
            String(
              row.payment_id,
            ),
          );

          /*
           * Una transferencia conciliada puede
           * modificar el movimiento seleccionado.
           */
          this.clearPaymentSelection();

          /*
           * El histórico pasa de pending a regularized.
           *
           * La vista principal y la pestaña histórica
           * consultan la misma fuente, así que al
           * refrescar desaparece automáticamente
           * de cualquier listado "por regularizar".
           */
          this.loadHistoricalPayments();

          /*
           * Si se regularizó contra banco,
           * debemos refrescar su disponible.
           */
          this.loadAvailableOutflows();
        },
      );
  }

  openHistoricalHistory(
    row:
      entity.TreasuryHistoricalPaymentTableRow,
  ): void {
    if (!row?.payment_id) {
      return;
    }

    const modalData:
      entity.TreasuryHistoricalPaymentHistoryModalData = {
      payment:
        row,
    };

    this.dialogService
      .open(
        ModalHistoricalPaymentHistory,
        modalData,
        'large',
      )
      .afterClosed()
      .subscribe();
  }

  openReopenRegularization(
    row:
      entity.TreasuryHistoricalPaymentTableRow,
  ): void {
    if (
      !row?.payment_id ||
      !row.can_reopen_regularization
    ) {
      return;
    }

    const modalData:
      entity.TreasuryReopenHistoricalRegularizationModalData = {
      payment:
        row,
    };

    this.dialogService
      .open(
        ModalReopenHistoricalRegularization,
        modalData,
        'medium',
      )
      .afterClosed()
      .subscribe(
        (
          result:
            | entity.TreasuryReopenHistoricalRegularizationResponse
            | null,
        ) => {
          if (!result?.success) {
            return;
          }

          /*
           * El pago salió de regularizados y regresó
           * a históricos por regularizar.
           */
          this.loadHistoricalPayments();

          /*
           * Una transferencia conciliada puede
           * devolver saldo a un movimiento bancario.
           */
          this.clearPaymentSelection();
          this.loadAvailableOutflows();
        },
      );
  }

  // =========================================================
  // LOCAL STORAGE
  // =========================================================

  private restoreFiltersFromStorage(): void {
    this.restoreOutflowFilters();
    this.restorePendingItemFilters();
    this.restoreRegisteredFilters();

    this.restoreHistoricalFilters(
      this.getHistoricalStatusForTab(),
    );
  }

  private restoreOutflowFilters(): void {
    const saved =
      this.storage.getItem<
        entity.TreasuryAvailableOutflowUiFilters
      >(
        AVAILABLE_OUTFLOWS_FILTERS_KEY,
      );

    if (!saved) {
      this.availableOutflowSorts = [];
      return;
    }

    const dateRange =
      this.normalizeDateRange(
        saved.dateRange,
      );

    this.availableOutflowSorts = [
      ...(saved.sorts ?? []),
    ];

    this.outflowFilterForm.patchValue(
      {
        dateRange,

        amount:
          saved.amount ?? null,

        search:
          saved.search ?? '',

        companies: this.restoreCatalogSelections(this.normalizeFilterIds(saved.company_ids ?? saved.company_id), this.companyOptions, 'Empresa'),
        banks: this.restoreCatalogSelections(this.normalizeFilterIds(saved.bank_ids ?? saved.bank_id), this.bankOptions, 'Banco'),
        bankAccounts: this.restoreCatalogSelections(this.normalizeFilterIds(saved.bank_account_ids ?? saved.bank_account_id), this.bankAccountOptions, 'Cuenta'),
      },
      {
        emitEvent: false,
      },
    );

    this.outflowFilters =
      this.buildOutflowBackendFiltersFromUi({
        ...saved,

        dateRange,

        page:
          saved.page ?? 1,

        limit:
          saved.limit ??
          this.outflowFilters.limit,

        sorts: [
          ...this.availableOutflowSorts,
        ],
      });
  }

  private restorePendingItemFilters(): void {
    const saved =
      this.storage.getItem<
        entity.TreasuryPendingExpenseItemUiFilters
      >(
        PENDING_EXPENSE_ITEMS_FILTERS_KEY,
      );

    if (!saved) {
      this.pendingExpenseItemSorts = [];
      return;
    }

    const dateRange =
      this.normalizeDateRange(
        saved.dateRange,
      );

    this.pendingExpenseItemSorts = [
      ...(saved.sorts ?? []),
    ];

    this.pendingItemFilterForm.patchValue(
      {
        dateRange,

        search:
          saved.search ?? '',

        amount:
          saved.amount ?? null,

        suppliersIds:
          saved.suppliersIds ?? [],

        project_id:
          saved.project_id ?? null,
      },
      {
        emitEvent: false,
      },
    );

    this.pendingItemFilters =
      this.buildPendingItemsBackendFiltersFromUi({
        ...saved,

        dateRange,

        page:
          saved.page ?? 1,

        limit:
          saved.limit ??
          this.pendingItemFilters.limit,

        sorts: [
          ...this.pendingExpenseItemSorts,
        ],
      });
  }

  private restoreHistoricalFilters(
    regularizationStatus:
      entity.TreasuryHistoricalRegularizationStatus,
  ): void {
    const storageKey =
      this.getHistoricalFiltersStorageKey(
        regularizationStatus,
      );

    const saved =
      this.storage.getItem<
        entity.TreasuryHistoricalPaymentUiFilters
      >(
        storageKey,
      );

    const dateRange =
      this.normalizeDateRange(
        saved?.dateRange,
      );

    this.historicalSorts = [
      ...(saved?.sorts ?? []),
    ];

    const uiState:
      entity.TreasuryHistoricalPaymentUiFilters = {
      dateRange,

      search:
        saved?.search ?? '',

      supplier_id:
        saved?.supplier_id ?? null,

      project_id:
        saved?.project_id ?? null,

      /*
       * La pestaña determina obligatoriamente
       * el estado histórico.
       */
      regularization_status:
        regularizationStatus,

      regularization_types: regularizationStatus === 'regularized'
        ? this.normalizeRegularizationTypes(saved?.regularization_types ?? saved?.regularization_type)
        : [],

      missing_payment_date:
        saved?.missing_payment_date ?? '',

      sorts: [
        ...this.historicalSorts,
      ],

      page:
        saved?.page ?? 1,

      limit:
        saved?.limit ??
        DEFAULT_HISTORICAL_PAYMENTS_LIMIT,
    };

    this.historicalFilterForm.reset(
      {
        dateRange:
          uiState.dateRange,

        search:
          uiState.search,

        supplier_id:
          uiState.supplier_id,

        project_id:
          uiState.project_id,

        regularization_status:
          regularizationStatus,

        regularizationTypes: this.restoreCatalogSelections(uiState.regularization_types ?? [], this.regularizationTypeOptions, "Tipo"),

        missing_payment_date:
          uiState.missing_payment_date,
      },
      {
        emitEvent: false,
      },
    );

    this.historicalFilters =
      this.buildHistoricalBackendFiltersFromUi(
        uiState,
      );
  }

  private saveOutflowFiltersToStorage(
    state?: entity.TreasuryAvailableOutflowUiFilters,
  ): void {
    if (!state) {
      const applied = this.outflowFilters;
      state = {
        dateRange: this.normalizeDateRange({ startDate: applied.date_from ?? null, endDate: applied.date_to ?? null }),
        search: applied.search ?? '',
        amount: applied.amount ?? null,
        company_ids: applied.company_ids ?? [],
        bank_ids: applied.bank_ids ?? [],
        bank_account_ids: applied.bank_account_ids ?? [],
        page: applied.page,
        limit: applied.limit,
        sorts: [...this.availableOutflowSorts],
      };
    }

    this.storage.setItem(
      AVAILABLE_OUTFLOWS_FILTERS_KEY,
      state,
    );
  }

  private savePendingItemFiltersToStorage(
    state?:
      entity.TreasuryPendingExpenseItemUiFilters,
  ): void {
    if (!state) {
      const applied = this.pendingItemFilters;
      const previous = this.storage.getItem<entity.TreasuryPendingExpenseItemUiFilters>(PENDING_EXPENSE_ITEMS_FILTERS_KEY);
      const value = this.pendingItemFilterForm.getRawValue();
      state = {
        dateRange: this.normalizeDateRange({ startDate: applied.date_from ?? null, endDate: applied.date_to ?? null }),
        search: applied.search ?? '',
        amount: applied.amount ?? null,
        suppliersIds: this.restoreCatalogSelections(
          applied.supplier_ids ?? [],
          [...(previous?.suppliersIds ?? []), ...(value.suppliersIds ?? [])],
          'Proveedor',
        ),
        project_id: applied.project_id ?? null,
        page: applied.page,
        limit: applied.limit,
        sorts: [...this.pendingExpenseItemSorts],
      };
    }

    this.storage.setItem(
      PENDING_EXPENSE_ITEMS_FILTERS_KEY,
      state,
    );
  }

  private saveHistoricalFiltersToStorage(
    state?:
      entity.TreasuryHistoricalPaymentUiFilters,

    regularizationStatus:
      entity.TreasuryHistoricalRegularizationStatus =
      this.getHistoricalStatusForTab(),
  ): void {
    if (!state) {
      const applied = this.historicalFilters;
      state = {
        dateRange: this.normalizeDateRange({ startDate: applied.date_from ?? null, endDate: applied.date_to ?? null }),
        search: applied.search ?? '',
        supplier_id: applied.supplier_id ?? null,
        project_id: applied.project_id ?? null,
        regularization_status: regularizationStatus,
        regularization_types: regularizationStatus === 'regularized' ? applied.regularization_types ?? [] : [],
        missing_payment_date: applied.missing_payment_date === true ? 'true' : applied.missing_payment_date === false ? 'false' : '',
        page: applied.page,
        limit: applied.limit,
        sorts: [...this.historicalSorts],
      };
    }

    const normalizedState:
      entity.TreasuryHistoricalPaymentUiFilters = {
      ...state,

      regularization_status:
        regularizationStatus,
    };

    this.storage.setItem(
      this.getHistoricalFiltersStorageKey(
        regularizationStatus,
      ),
      normalizedState,
    );
  }

  // =========================================================
  // HELPERS
  // =========================================================
  private isReviewClassification(
    value: string | null | undefined,
  ): value is entity.TreasuryBankMovementReviewClassification {
    return [
      'transferencia_salida',
      'traspaso_interno_salida',
      'pago_tercero',
      'gasto_por_comprobar',
      'prestamo',
      'impuesto',
      'caja_chica',
    ].includes(String(value ?? ''));
  }

  private getBankAccountDisplay(
    row: entity.TreasuryAvailableOutflow,
  ): string {
    const alias =
      row.bank_account?.alias?.trim();

    const identifier =
      row.bank_account
        ?.account_identifier
        ?.trim();

    if (
      alias &&
      identifier
    ) {
      return `${alias} · ${identifier}`;
    }

    if (alias) return alias;
    if (identifier) return identifier;

    return 'Sin cuenta';
  }

  private getMovementStatusLabel(
    status:
      string | null | undefined,
  ): string {
    switch (status) {
      case 'unmatched':
        return 'Pendiente';

      case 'partially_matched':
        return 'Parcial';

      case 'matched':
        return 'Conciliado';

      case 'manually_closed':
        return 'Cerrado manualmente';

      case 'cancelled':
        return 'Cancelado';

      default:
        return 'Sin estatus';
    }
  }

  private getHistoricalPaymentMethodLabel(
    method:
      entity.TreasuryHistoricalPaymentMethod,
  ): string {
    switch (method) {
      case 'transfer':
        return 'Transferencia';

      case 'cash':
        return 'Efectivo';

      case 'unknown':
      default:
        return 'Sin identificar';
    }
  }

  private getRegularizationTypeLabel(
    type:
      | entity.TreasuryHistoricalRegularizationType
      | null,
  ): string {
    switch (type) {
      case 'bank_transfer_matched':
        return 'Transferencia conciliada';

      case 'historical_transfer_without_movement':
        return 'Transferencia sin movimiento';

      case 'cash':
        return 'Efectivo';

      default:
        return 'Sin regularizar';
    }
  }

  private getClassificationLabel(
    classification:
      string | null | undefined,
  ): string {
    switch (classification) {
      case 'transferencia_salida':
        return 'Transferencia de salida';

      case 'traspaso_interno_salida':
        return 'Traspaso interno';

      case 'pago_tercero':
        return 'Pago a tercero';

      case 'gasto_por_comprobar':
        return 'Gasto por comprobar';

      case 'prestamo':
        return 'Préstamo';

      case 'impuesto':
        return 'Impuesto';

      case 'caja_chica':
        return 'Caja chica';

      default:
        return 'Sin clasificación';
    }
  }

  private getCatalogValue(
    value:
      | Catalog
      | number
      | string
      | null
      | undefined,
  ): string | number | null {
    if (
      value === null ||
      value === undefined ||
      value === ''
    ) {
      return null;
    }

    if (
      typeof value === 'number' ||
      typeof value === 'string'
    ) {
      return value;
    }

    return value.id;
  }

  private formatHistoricalPaymentDate(value: string | null | undefined): string {
    if (!value) return 'Sin fecha';
    const dateOnly = value.slice(0, 10);
    const date = new Date(dateOnly + 'T00:00:00Z');
    return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('es-MX', {
      day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
    }).format(date);
  }

  private normalizeFilterIds(value: unknown): number[] {
    const list = Array.isArray(value) ? value : [value];
    return [...new Set(list.map(item => this.getNumberId(item))
      .filter((id): id is number => id !== null && Number.isInteger(id) && id > 0 && id <= 4294967295))];
  }

  private normalizeRegularizationTypes(value: unknown): entity.TreasuryHistoricalRegularizationType[] {
    const list = Array.isArray(value) ? value : [value];
    return [...new Set(list.map(item => this.getCatalogValue(item as Catalog | string | null))
      .filter((id): id is entity.TreasuryHistoricalRegularizationType =>
        REGULARIZATION_TYPE_OPTIONS.some(option => option.id === id)))];
  }

  private restoreCatalogSelections(ids: readonly (string | number)[], options: Catalog[], label: string): Catalog[] {
    return ids.map(id => options.find(option => String(option.id) === String(id)) ?? { id, name: `${label} #${id}` });
  }

  private normalizeRegisteredStatuses(value: unknown): ('paid' | 'partial' | 'unpaid')[] {
    const list = Array.isArray(value) ? value : [value];
    return [...new Set(list.map(item => this.getCatalogValue(item as Catalog | string | null))
      .filter((id): id is 'paid' | 'partial' | 'unpaid' => id === 'paid' || id === 'partial' || id === 'unpaid'))];
  }

  private getNumberId(
    value: unknown,
  ): number | null {
    const raw =
      this.getCatalogValue(
        value as
        | Catalog
        | number
        | string
        | null,
      );

    const id =
      Number(raw);

    if (
      !id ||
      Number.isNaN(id)
    ) {
      return null;
    }

    return id;
  }

  private normalizeDateRange(
    dateRange:
      | entity.TreasuryAccountsPayableDateRange
      | DateRangeValue
      | null
      | undefined,
  ): DateRangeValue | null {
    if (!dateRange) {
      return null;
    }

    return {
      startDate:
        dateRange.startDate ??
        null,

      endDate:
        dateRange.endDate ??
        null,
    };
  }

  private getHistoricalStatusForTab(
    tab:
      AccountsPayableTab =
      this.activeTab(),
  ):
    entity.TreasuryHistoricalRegularizationStatus {
    return tab ===
      'historical_regularized'
      ? 'regularized'
      : 'pending';
  }

  private getHistoricalFiltersStorageKey(
    status:
      entity.TreasuryHistoricalRegularizationStatus,
  ): string {
    return status ===
      'regularized'
      ? HISTORICAL_REGULARIZED_FILTERS_KEY
      : HISTORICAL_PENDING_FILTERS_KEY;
  }

  private normalizeAmountFilter(
    value: unknown,
  ): number | null {
    if (
      value === null ||
      value === undefined ||
      value === ''
    ) {
      return null;
    }

    const amount =
      Number(value);

    if (
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      return null;
    }

    return roundMoney(amount);
  }

  confirmSelectedClassifications(): void {
    if (
      this.loadingClassification() ||
      !this.canConfirmSelectedClassifications()
    ) {
      return;
    }

    const rows =
      this.selectedClassificationRows();

    if (
      rows.length === 0
    ) {
      return;
    }

    const movementIds =
      rows.map(
        (row) =>
          String(
            row.id,
          ),
      );

    this.loadingClassification.set(
      true,
    );

    this.accountsPayableService
      .confirmBankMovementsClassification({
        movement_ids:
          movementIds,

        reason:
          'Clasificaciones revisadas y confirmadas de forma masiva desde Cuentas por pagar.',
      })
      .pipe(
        finalize(() =>
          this.loadingClassification.set(
            false,
          ),
        ),
      )
      .subscribe({
        next: (
          response:
            entity.TreasuryConfirmBankMovementsClassificationResponse,
        ) => {
          if (
            !response?.success
          ) {
            return;
          }

          const selectedPaymentMovement =
            this.selectedMovement();

          if (
            selectedPaymentMovement &&
            movementIds.includes(
              String(
                selectedPaymentMovement.id,
              ),
            )
          ) {
            this.clearPaymentSelection();
          }

          this.clearClassificationSelection();

          /*
           * Un traspaso interno confirmado
           * desaparecerá automáticamente.
           *
           * Los demás seguirán visibles,
           * ahora como revisados.
           */
          this.loadAvailableOutflows();
        },

        error: (
          error:
            unknown,
        ) => {
          console.error(
            'Error confirmando clasificaciones masivas:',
            error,
          );
        },
      });
  }

  openBulkClassificationModal(): void {
    if (
      this.loadingClassification()
    ) {
      return;
    }

    const movements =
      this.selectedClassificationRows();

    if (
      movements.length === 0
    ) {
      return;
    }

    const modalData:
      entity.TreasuryBulkBankMovementClassificationModalData = {
      movements:
        [...movements],
    };

    const movementIds =
      movements.map(
        (movement) =>
          String(
            movement.id,
          ),
      );

    this.dialogService
      .open(
        ModalAccountsPayableBulkClassification,
        modalData,
        'medium',
      )
      .afterClosed()
      .subscribe(
        (
          result:
            | entity.TreasuryUpdateBankMovementsClassificationResponse
            | null,
        ) => {

          if (
            !result?.success
          ) {
            return;
          }

          const selectedPaymentMovement =
            this.selectedMovement();

          if (
            selectedPaymentMovement &&
            movementIds.includes(
              String(
                selectedPaymentMovement.id,
              ),
            )
          ) {
            this.clearPaymentSelection();
          }

          this.clearClassificationSelection();

          this.loadAvailableOutflows();
        },
      );
  }

  setPendingReconciliationMode(
    mode: PendingReconciliationMode,
  ): void {
    if (this.pendingReconciliationMode() === mode) {
      return;
    }

    this.pendingReconciliationMode.set(mode);

    if (mode === 'registered') {
      this.loadRegisteredPayments();
    }
  }

  /** El padre conserva la selección aunque el hijo se destruya al cambiar de pestaña. */
  onPurchaseOrderSelectionChange(
    selections: TreasuryPendingPurchaseOrderSelection[],
  ): void {
    const blocked = new Set([
      ...this.selectedExpenseItems().keys(),
      ...this.selectedCashExpenseItems().keys(),
      ...this.selectedPurchaseOrderCashItems().map((entry) => entry.item.expense_item_id),
    ]);
    this.selectedPurchaseOrderItems.set(selections.filter((entry) =>
      entry.item.is_selectable && Number(entry.item.pending_amount) > 0 &&
      !blocked.has(entry.item.expense_item_id),
    ));
  }

  onPurchaseOrderCashSelectionChange(
    selections: TreasuryPendingPurchaseOrderSelection[],
  ): void {
    const blocked = new Set([
      ...this.selectedExpenseItems().keys(),
      ...this.selectedCashExpenseItems().keys(),
      ...this.selectedPurchaseOrderItems().map((entry) => entry.item.expense_item_id),
    ]);
    this.selectedPurchaseOrderCashItems.set(selections.filter((entry) =>
      entry.item.is_selectable && Number(entry.item.pending_amount) > 0 &&
      !blocked.has(entry.item.expense_item_id),
    ).slice(0, 200));
  }

  /** Al seleccionar un concepto en la modalidad tradicional, elimina la intención de O.C. */
  private releasePurchaseOrderSelections(expenseItemId: number): void {
    this.selectedPurchaseOrderItems.update((current) =>
      current.filter((entry) => entry.item.expense_item_id !== expenseItemId),
    );
    this.selectedPurchaseOrderCashItems.update((current) =>
      current.filter((entry) => entry.item.expense_item_id !== expenseItemId),
    );
  }

  setPendingWorkspaceView(
    view: PendingWorkspaceView,
  ): void {
    if (
      this.pendingWorkspaceView() ===
      view
    ) {
      return;
    }

    this.pendingWorkspaceView.set(
      view,
    );

    /*
     * En la pantalla principal siempre queremos
     * históricos pendientes.
     */
    if (
      view === 'historical' &&
      this.historicalFilters
        .regularization_status !==
      'pending'
    ) {
      this.restoreHistoricalFilters(
        'pending',
      );
    }

    if (
      view === 'historical'
    ) {
      this.loadHistoricalPayments();
    }
  }

  private toggleCashExpenseItemSelection(
    row:
      entity.TreasuryPendingExpenseItemTableRow,
  ): void {
    const expenseItemId =
      Number(
        row.expense_item_id,
      );

    if (
      !expenseItemId ||
      Number(
        row.pending_amount,
      ) <= 0
    ) {
      return;
    }

    /*
     * El mismo concepto no puede estar preparado
     * simultáneamente para banco y efectivo.
     *
     * Si estaba en el pago bancario, la selección
     * más reciente (efectivo) gana.
     */
    if (
      this.selectedExpenseItems()
        .has(
          expenseItemId,
        )
    ) {
      this.removeExpenseItem(
        row,
      );
    }

    const isSelected =
      this
        .selectedCashExpenseItems()
        .has(
          expenseItemId,
        );

    if (
      !isSelected &&
      this.selectedCashCount() >=
      200
    ) {
      return;
    }

    // La selección tradicional de efectivo prevalece sobre la intención de O.C.
    if (!isSelected) {
      this.releasePurchaseOrderSelections(expenseItemId);
    }

    this.selectedCashExpenseItems
      .update(
        (
          current,
        ) => {
          const next =
            new Map(
              current,
            );

          if (
            isSelected
          ) {
            next.delete(
              expenseItemId,
            );
          } else {
            next.set(
              expenseItemId,
              row,
            );
          }

          return next;
        },
      );

    this.refreshCashSelectionRows();
  }


  selectCurrentCashPage(): void {
    if (
      this.pendingExpenseItemRows.length ===
      0
    ) {
      return;
    }

    const historicalCount =
      this
        .selectedCashHistoricalPayments()
        .size;

    this.selectedCashExpenseItems
      .update(
        (current) => {
          const next =
            new Map(current);

          for (
            const row of
            this.pendingExpenseItemRows
          ) {
            const expenseItemId =
              Number(
                row.expense_item_id,
              );

            if (
              !expenseItemId ||
              Number(
                row.pending_amount,
              ) <= 0
            ) {
              continue;
            }

            /*
             * No mezclamos la intención de pago:
             * si el concepto está preparado para banco,
             * no lo seleccionamos automáticamente para efectivo.
             */
            if (
              this.selectedExpenseItems()
                .has(
                  expenseItemId,
                ) ||
              this.selectedPurchaseOrderItems().some(
                (entry) => entry.item.expense_item_id === expenseItemId,
              ) ||
              this.selectedPurchaseOrderCashItems().some(
                (entry) => entry.item.expense_item_id === expenseItemId,
              )
            ) {
              continue;
            }

            /*
             * Si ya estaba seleccionado,
             * simplemente continuamos.
             */
            if (
              next.has(
                expenseItemId,
              )
            ) {
              continue;
            }

            /*
             * Límite total:
             * históricos + actuales <= 200.
             */
            if (
              next.size +
              historicalCount >=
              200
            ) {
              break;
            }

            next.set(
              expenseItemId,
              row,
            );
          }

          return next;
        },
      );

    this.refreshCashSelectionRows();
  }

  private toggleCashHistoricalSelection(
    row:
      entity.TreasuryHistoricalPaymentTableRow,
  ): void {
    const paymentId =
      String(
        row.payment_id ??
        '',
      );

    if (
      !paymentId ||
      !row.can_regularize
    ) {
      return;
    }

    const isSelected =
      this
        .selectedCashHistoricalPayments()
        .has(
          paymentId,
        );

    if (
      !isSelected &&
      this.selectedCashCount() >=
      200
    ) {
      return;
    }

    this.selectedCashHistoricalPayments
      .update(
        (
          current,
        ) => {
          const next =
            new Map(
              current,
            );

          if (
            isSelected
          ) {
            next.delete(
              paymentId,
            );
          } else {
            next.set(
              paymentId,
              row,
            );
          }

          return next;
        },
      );

    this.refreshCashSelectionRows();
  }


  selectHistoricalCashPage(): void {
    if (
      this.historicalPaymentRows.length ===
      0
    ) {
      return;
    }

    const currentCount =
      this
        .selectedCashExpenseItems()
        .size;

    this
      .selectedCashHistoricalPayments
      .update(
        (current) => {
          const next =
            new Map(current);

          for (
            const row of
            this.historicalPaymentRows
          ) {
            const paymentId =
              String(
                row.payment_id ??
                '',
              );

            if (
              !paymentId ||
              !row.can_regularize
            ) {
              continue;
            }

            if (
              next.has(
                paymentId,
              )
            ) {
              continue;
            }

            /*
             * Límite total:
             * actuales + históricos <= 200.
             */
            if (
              next.size +
              currentCount >=
              200
            ) {
              break;
            }

            next.set(
              paymentId,
              row,
            );
          }

          return next;
        },
      );

    this.refreshCashSelectionRows();
  }

  clearBulkCashSelection(): void {
    this.selectedCashExpenseItems.set(
      new Map(),
    );

    this.selectedCashHistoricalPayments.set(
      new Map(),
    );

    this.refreshCashSelectionRows();
  }



  private removeCashExpenseItemSelection(
    expenseItemId: number,
  ): void {
    if (
      !this
        .selectedCashExpenseItems()
        .has(
          expenseItemId,
        )
    ) {
      return;
    }

    this.selectedCashExpenseItems
      .update(
        (current) => {
          const next =
            new Map(current);

          next.delete(
            expenseItemId,
          );

          return next;
        },
      );

    this.refreshCashSelectionRows();
  }

  private removeCashHistoricalSelection(
    paymentId: string,
  ): void {
    if (
      !this
        .selectedCashHistoricalPayments()
        .has(
          paymentId,
        )
    ) {
      return;
    }

    this
      .selectedCashHistoricalPayments
      .update(
        (current) => {
          const next =
            new Map(current);

          next.delete(
            paymentId,
          );

          return next;
        },
      );

    this.refreshCashSelectionRows();
  }

  private refreshCashSelectionRows(): void {
    const currentIds =
      this.selectedCashExpenseItems();

    const historicalIds =
      this.selectedCashHistoricalPayments();

    this.pendingExpenseItemRows =
      this.pendingExpenseItemRows.map(
        (
          row,
        ) => ({
          ...row,

          cash_selected:
            currentIds.has(
              row.expense_item_id,
            ),
        }),
      );

    this.historicalPaymentRows =
      this.historicalPaymentRows.map(
        (
          row,
        ) => ({
          ...row,

          cash_selected:
            historicalIds.has(
              String(
                row.payment_id,
              ),
            ),
        }),
      );
  }

  openBulkCashPayment(): void {
    if (
      !this.canBulkCash()
    ) {
      return;
    }

    const expenseItems =
      Array.from(
        this
          .selectedCashExpenseItems()
          .values(),
      );

    const historicalPayments =
      Array.from(
        this
          .selectedCashHistoricalPayments()
          .values(),
      );

    const modalData:
      entity.TreasuryBulkCashPaymentModalData = {
      mode:
        'bulk',

      expense_items:
        expenseItems,

      historical_payments:
        historicalPayments,
    };

    this.dialogService
      .open(
        ModalCashPayment,
        modalData,
        'medium',
      )
      .afterClosed()
      .subscribe(
        (
          result:
            | entity.TreasuryBulkApplyCashPaymentsResponse
            | null,
        ) => {
          if (
            !result?.success
          ) {
            return;
          }

          /*
           * Los actuales pagados desaparecen
           * de pending-expense-items.
           *
           * Los históricos regularizados desaparecen
           * de historical-payments?status=pending.
           *
           * Por eso las dos vistas quedan sincronizadas.
           */
          this.clearBulkCashSelection();

          this.loadPendingExpenseItems();
          this.loadHistoricalPayments();
        },
      );
  }


  onAvailableOutflowSortChange(
    event:
      DataTableSortEvent,
  ): void {

    this.availableOutflowSorts = [
      ...event.sorts,
    ];

    this.outflowFilters = {
      ...this.outflowFilters,

      page: 1,

      sorts: [
        ...this.availableOutflowSorts,
      ],
    };

    this.saveOutflowFiltersToStorage();

    this.loadAvailableOutflows();
  }

  onPendingExpenseItemSortChange(
    event:
      DataTableSortEvent,
  ): void {

    this.pendingExpenseItemSorts = [
      ...event.sorts,
    ];

    this.pendingItemFilters = {
      ...this.pendingItemFilters,

      page: 1,

      sorts: [
        ...this.pendingExpenseItemSorts,
      ],
    };

    this.savePendingItemFiltersToStorage();

    this.loadPendingExpenseItems();
  }

  onHistoricalSortChange(
    event:
      DataTableSortEvent,
  ): void {

    this.historicalSorts = [
      ...event.sorts,
    ];

    this.historicalFilters = {
      ...this.historicalFilters,

      page: 1,

      sorts: [
        ...this.historicalSorts,
      ],
    };

    this.saveHistoricalFiltersToStorage(
      undefined,
      this.getHistoricalStatusForTab(),
    );

    this.loadHistoricalPayments();
  }



  searchRegisteredPayments(): void {
    const value = this.registeredFilterForm.getRawValue();
    if (value.folio.trim().length > 100) {
      this.registeredError.set('El folio no puede exceder 100 caracteres.');
      return;
    }
    this.registeredAppliedFilters = {
      folio: value.folio.trim(),
      statuses: this.normalizeRegisteredStatuses(value.statuses),
    };
    this.registeredFolio.set(this.registeredAppliedFilters.folio ?? '');
    this.registeredPage.set(1);
    this.saveRegisteredFilters();
    this.loadRegisteredPayments();
  }

  loadRegisteredPayments(): void {
    const requestId = ++this.registeredRequestSequence;
    const filters = this.registeredAppliedFilters;

    const folio = filters.folio?.trim() ?? "";

    if (folio.length > 100) {
      this.registeredError.set(
        'El folio no puede exceder 100 caracteres.',
      );
      return;
    }

    const sort = this.registeredSorts()
      .map(item => `${item.key}:${item.direction}`)
      .join(',');

    this.registeredError.set('');
    this.registeredSearchFinished.set(false);
    this.loadingRegistered.set(true);

    this.registeredItems.set([]);
    this.registeredTotal.set(0);

    this.accountsPayableService
      .getRegisteredPaymentItems({
        page: this.registeredPage(),
        limit: this.registeredLimit(),
        folio: folio || undefined,
        statuses: filters.statuses,
        sort: sort || undefined,
      })
      .pipe(
        finalize(() => {
          if (requestId === this.registeredRequestSequence) {
            this.loadingRegistered.set(false);
          }
        }),
      )
      .subscribe({
        next: response => {
          if (requestId !== this.registeredRequestSequence) {
            return;
          }

          this.registeredItems.set(response.data ?? []);
          this.registeredTotal.set(response.meta?.total ?? 0);
          this.registeredSearchFinished.set(true);
        },

        error: (error: unknown) => {
          if (requestId !== this.registeredRequestSequence) {
            return;
          }

          console.error(
            'Error cargando pagos registrados:',
            error,
          );

          this.registeredError.set(
            'No fue posible cargar los pagos registrados.',
          );
        },
      });
  }



  onRegisteredFolioInput(value: string): void {
    ++this.registeredRequestSequence;

    this.registeredFolio.set(value);
    this.registeredItems.set([]);
    this.registeredError.set('');
    this.registeredSearchFinished.set(false);
    this.loadingRegistered.set(false);
  }


  readonly registeredPaymentColumns =
    REGISTERED_PAYMENT_COLUMNS;

  readonly registeredPaymentDisplayedColumns =
    REGISTERED_PAYMENT_DISPLAYED_COLUMNS;

  private registeredAppliedFilters: Pick<entity.TreasuryRegisteredPaymentItemsFilters, 'folio' | 'statuses'> = { folio: '', statuses: [] };

  readonly registeredPage = signal(1);
  readonly registeredLimit = signal(10);

  readonly registeredSorts =
    signal<entity.TreasuryAccountsPayableSortItem[]>([]);

  readonly registeredExtraActions:
    DataTableExtraAction<RegisteredPaymentTableRow>[] = [
      {
        type: 'registeredPaymentHistory',
        icon: 'history',
        tooltip: 'Ver historial de pagos',
      },
    ];




  readonly registeredTableRows = computed<
    RegisteredPaymentTableRow[]
  >(() =>
    this.registeredItems().map(item => ({
      ...item,
      id: item.expense_item_id,
      payment_status_label:
        item.payment_status === 'paid'
          ? 'Pagado'
          : item.payment_status === 'partial'
            ? 'Parcial'
            : 'Sin pago activo',
    })),
  );




  onRegisteredSortChange(
    event: DataTableSortEvent,
  ): void {
    this.registeredSorts.set([...event.sorts]);
    this.registeredPage.set(1);
    this.saveRegisteredFilters();
    this.loadRegisteredPayments();
  }

  onRegisteredPageChange(event: PageEvent): void {
    this.registeredPage.set(event.pageIndex + 1);
    this.registeredLimit.set(event.pageSize);
    this.saveRegisteredFilters();
    this.loadRegisteredPayments();
  }

  onRegisteredTableAction(
    event: DataTableActionEvent<RegisteredPaymentTableRow>,
  ): void {
    if (event.type === 'registeredPaymentHistory') {
      this.openExpensePaymentHistory(event.row);
    }
  }

  clearRegisteredFilters(): void {
    this.registeredFilterForm.reset({
      folio: '',
      statuses: [],
    });

    this.registeredAppliedFilters = { folio: "", statuses: [] };
    this.registeredFolio.set("");
    this.registeredSorts.set([]);
    this.registeredPage.set(1);
    this.storage.removeItem(REGISTERED_PAYMENTS_FILTERS_KEY);
    this.loadRegisteredPayments();
  }

  readonly registeredFilterForm = this.fb.group({
    folio: this.fb.nonNullable.control(''),
    statuses: this.fb.nonNullable.control<Catalog[]>([]),
  });

  readonly registeredStatusOptions: Catalog[] = [
    { id: 'paid', name: 'Pagado' },
    { id: 'partial', name: 'Parcial' },
    { id: 'unpaid', name: 'Sin pago activo' },
  ];

  private restoreRegisteredFilters(): void {
    const saved = this.storage.getItem<entity.TreasuryRegisteredPaymentItemsFilters & { sorts?: entity.TreasuryAccountsPayableSortItem[] }>(REGISTERED_PAYMENTS_FILTERS_KEY);
    if (!saved) return;
    const statuses = this.normalizeRegisteredStatuses(saved.statuses ?? saved.status);
    const folio = typeof saved.folio === 'string' ? saved.folio.slice(0, 100) : '';
    this.registeredAppliedFilters = { folio, statuses };
    this.registeredFolio.set(folio);
    this.registeredFilterForm.patchValue({
      folio,
      statuses: this.restoreCatalogSelections(statuses, this.registeredStatusOptions, 'Estado'),
    }, { emitEvent: false });
    this.registeredPage.set(Number.isInteger(saved.page) && saved.page > 0 ? saved.page : 1);
    this.registeredLimit.set([5, 10, 25, 50].includes(saved.limit) ? saved.limit : 10);
    this.registeredSorts.set(Array.isArray(saved.sorts) ? saved.sorts : []);
  }

  private saveRegisteredFilters(): void {
    this.storage.setItem(REGISTERED_PAYMENTS_FILTERS_KEY, {
      ...this.registeredAppliedFilters,
      page: this.registeredPage(),
      limit: this.registeredLimit(),
      sorts: this.registeredSorts(),
    });
  }

  get hasActiveRegisteredFilters(): boolean {
    const value = this.registeredFilterForm.getRawValue();

    return Boolean(
      value.folio.trim() ||
      value.statuses.length || this.registeredAppliedFilters.statuses?.length ||
      this.registeredAppliedFilters.folio ||
      this.registeredSorts().length > 0
    );
  }

  onRegisteredBtnsSectionAction(action: string): void {
    switch (action) {
      case 'search':
        this.searchRegisteredPayments();
        break;

      case 'clean':
        this.clearRegisteredFilters();
        break;
    }
  }



}
