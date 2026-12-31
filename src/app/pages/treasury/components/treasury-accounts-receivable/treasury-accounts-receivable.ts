import { canConfirmCurrentClassification, movementUseBlockReason } from '../../config/treasury-classification-review';
import { treasuryMovementStatusVariant } from '../../config/treasury-status-variants';
import {
  CommonModule,
} from '@angular/common';

import {
  ModalAccountsReceivableClassification,
} from './components/modal-accounts-receivable-classification/modal-accounts-receivable-classification';

import {
  ModalAccountsReceivableBulkClassification,
} from './components/modal-accounts-receivable-bulk-classification/modal-accounts-receivable-bulk-classification';

import {
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  FormBuilder,
  ReactiveFormsModule,
} from '@angular/forms';

import {
  finalize,
  forkJoin,
  of,
  switchMap,
} from 'rxjs';

import {
  MatPaginatorModule,
  PageEvent,
} from '@angular/material/paginator';

import {
  MatIconModule,
} from '@angular/material/icon';

import {
  MatButtonModule,
} from '@angular/material/button';


// =========================================================
// UI COMPARTIDA
// =========================================================

import {
  ModuleHeader,
} from '../../../../shared/ui/module-header/module-header';

import {
  ModuleHeaderConfig,
} from '../../../../shared/ui/module-header/interfaces/module-header-interface';

import {
  DataTable,
} from '../../../../shared/ui/data-table/data-table';

import {
  ColumnsConfig,
  ColumnVariant,
  DataTableActionEvent,
  DataTableExtraAction,
  DataTableSortEvent,
} from '../../../../shared/ui/data-table/interfaces/table-interfaces';

import {
  InputField,
} from '../../../../shared/ui/input-field/input-field';

import { MatTooltipModule } from '@angular/material/tooltip';
import { SearchMultiSelect } from '../../../../shared/ui/autocomplete-multiple/autocomplete-multiple';

import {
  DateRangeValue,
  InputDate,
} from '../../../../shared/ui/input-date/input-date';

import {
  BtnsSection,
} from '../../../../shared/ui/btns-section/btns-section';

import {
  LoadingOverlay,
} from '../../../../shared/ui/loading-overlay/loading-overlay';

// =========================================================
// SERVICIOS
// =========================================================

import {
  TreasuryAccountsReceivableService,
} from './services/treasury-accounts-receivable.service';

import {
  CatalogsService,
} from '../../../../shared/services/catalogs.service';

import {
  LocalStorageService,
} from '../../../../shared/services/local-storage.service';


// =========================================================
// HELPERS / INTERFACES
// =========================================================

import {
  Catalog,
} from '../../../../shared/interfaces/general-interfaces';

import {
  roundMoney,
  getTreasuryMovementDescriptionDisplay
} from '../../../../shared/helpers/general-helpers';

import * as entity
  from './interfaces/treasury-accounts-receivable.interfaces';
import type {
  TreasuryAvailableInflowTableRow,
  TreasuryPendingReceivableTableRow,
  TreasuryAvailableInflowUiFilters,
  TreasuryPendingReceivableUiFilters,
} from './interfaces/treasury-accounts-receivable.interfaces';
export type {
  TreasuryAvailableInflowTableRow,
} from './interfaces/treasury-accounts-receivable.interfaces';
import { DialogService } from '../../../../shared/services/dialog.service';
import { ModalTreasuryAccountsReceivable } from './components/modal-treasury-accounts-receivable/modal-treasury-accounts-receivable';
import { ModalReceivableHistory } from './components/modal-receivable-history/modal-receivable-history';
import { PermissionsService } from '../../../../auth/services/permissions.service';
import { ModalAccountsReceivableManualClose } from './components/modal-accounts-receivable-manual-close/modal-accounts-receivable-manual-close';
import { ModalReceivableMovementHistory } from './components/modal-receivable-movement-history/modal-receivable-movement-history';


// =========================================================
// STORAGE
// =========================================================

const AVAILABLE_INFLOWS_FILTERS_KEY =
  'mp_treasury_accounts_receivable_inflows_v1';

const PENDING_RECEIVABLES_FILTERS_KEY =
  'mp_treasury_accounts_receivable_pending_v1';
const REGISTERED_RECEIVABLES_FILTERS_KEY = 'mp_treasury_accounts_receivable_registered_v1';


// =========================================================
// HEADER
// =========================================================

const HEADER_CONFIG:
  ModuleHeaderConfig = {
    help: {
      title: '¿Cómo funciona Cuentas por cobrar?',
      message: 'Selecciona una entrada bancaria disponible y agrega las facturas que deseas cobrar.',
      items: [
        'Las casillas sirven para clasificar entradas en grupo. El botón de cobro selecciona una sola entrada.',
        'Al confirmar una clasificación se selecciona la entrada si ya puede utilizarse para cobrar.',
        'El ojo de cada tabla permite mostrar u ocultar sus acciones deshabilitadas.',
        'Revisa los importes en Aplicar cobro antes de guardar. Puedes registrar cobros parciales.',
        'Cobros registrados permite consultar facturas liquidadas y el historial de cobros revertidos.',
      ],
      kind: 'info',
    },
  };


// =========================================================
// OPCIONES
// =========================================================

const COMPANY_CODE_OPTIONS:
  Catalog[] = [

    {
      id: 'MUDECPLAY',
      name: 'MUDECPLAY',
    },

    {
      id: 'CONSTRUCTORA_PELEN',
      name: 'CONSTRUCTORA PELEN',
    },
  ];


// =========================================================
// CHIPS: MOVIMIENTOS
// =========================================================

function resolveInflowStatusVariant(
  row:
    TreasuryAvailableInflowTableRow,
): ColumnVariant {

  return treasuryMovementStatusVariant(row.status);
}


function resolveInflowClassificationVariant(
  row:
    TreasuryAvailableInflowTableRow,
): ColumnVariant {

  return row.is_collectable
    ? 'chip-success'
    : 'chip-warning';
}


function resolveInflowReviewVariant(
  row:
    TreasuryAvailableInflowTableRow,
): ColumnVariant {

  return row.classification_reviewed
    ? 'chip-success'
    : 'chip-warning';
}


// =========================================================
// CHIPS: CxC
// =========================================================

function resolveReceivableStatusVariant(
  row:
    TreasuryPendingReceivableTableRow,
): ColumnVariant {

  switch (row.status) {

    case 'partial':
      return 'chip-warning';

    case 'collected':
      return 'chip-success';

    case 'pending':
    default:
      return 'chip-neutral';
  }
}


function resolveMigrationVariant(
  row:
    TreasuryPendingReceivableTableRow,
): ColumnVariant {

  return row.requires_legacy_migration
    ? 'chip-danger'
    : 'chip-success';
}


// =========================================================
// COLUMNAS: ENTRADAS BANCARIAS
// =========================================================

const AVAILABLE_INFLOW_COLUMNS:
  ColumnsConfig[] = [
    {
      key: 'classification_selected',
      label: 'Seleccionar movimientos para clasificación masiva',
      selectStyle: 'checkbox',
      compactSelectHeader: true,
      type: 'select',
      align: 'center',

      selectActionType:
        'toggleClassificationSelection',

      selectedResolver: (
        row:
          TreasuryAvailableInflowTableRow,
      ) =>
        row.classification_selected === true,

      selectDisabledResolver: (
        row:
          TreasuryAvailableInflowTableRow,
      ) =>
        row.status !== 'unmatched',

      selectTooltip: (
        row:
          TreasuryAvailableInflowTableRow,
      ) => {
        if (
          row.status !== 'unmatched'
        ) {
          return (
            'El movimiento ya tiene aplicaciones y no puede reclasificarse.'
          );
        }

        return row.classification_selected
          ? 'Quitar de la selección para clasificación'
          : 'Seleccionar para clasificación masiva';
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
    { key: 'reconciliation_percent', label: 'Conciliado', align: 'center' },
    {
      key: 'classification_label',
      label: 'Clasificación',
      type: 'chip',

      sortable: true,
      sortKey: 'classification',

      variantResolver: (
        row:
          TreasuryAvailableInflowTableRow,
      ) =>
        resolveInflowClassificationVariant(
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
          TreasuryAvailableInflowTableRow,
      ) =>
        resolveInflowReviewVariant(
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
          TreasuryAvailableInflowTableRow,
      ) =>
        resolveInflowStatusVariant(
          row,
        ),
    },
    {
      key: 'description_display',
      label: 'Descripción',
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
  ];


const AVAILABLE_INFLOW_DISPLAYED_COLUMNS =
  [
    ...AVAILABLE_INFLOW_COLUMNS.map(
      (
        column,
      ) =>
        column.key,
    ),

    'actions',
  ];


// =========================================================
// COLUMNAS: CxC PENDIENTES
// =========================================================

const PENDING_RECEIVABLE_COLUMNS:
  ColumnsConfig[] = [
    {
      key: 'invoice_display',
      label: 'Factura',
      sortable: true,
      sortKey: 'invoice',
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
      key: 'receiver_name',
      label: 'Cliente',
      sortable: true,
      sortKey: 'receiver_name',
    },
    {
      key: 'issue_date',
      label: 'Fecha',
      type: 'date',
      sortable: true,
      sortKey: 'issue_date',
    },
    {
      key: 'status_label',
      label: 'Estatus',
      type: 'chip',

      sortable: true,
      sortKey: 'status',

      variantResolver: (
        row:
          TreasuryPendingReceivableTableRow,
      ) =>
        resolveReceivableStatusVariant(
          row,
        ),
    },
    {
      key: 'total',
      label: 'Total',
      type: 'money',
      align: 'right',
      sortable: true,
      sortKey: 'total',
    },
    {
      key: 'collected_amount',
      label: 'Cobrado',
      type: 'money',
      align: 'right',
      sortable: true,
      sortKey: 'collected_amount',
    },
    {
      key: 'project_name',
      label: 'Proyecto',
      sortable: true,
      sortKey: 'project',
    },
    {
      key: 'estimated_collection_date',
      label: 'Cobro estimado',
      type: 'date',
      sortable: true,
      sortKey: 'estimated_collection_date',
    },
    {
      key: 'migration_label',
      label: 'Migración',
      type: 'chip',

      sortable: true,
      sortKey: 'requires_legacy_migration',

      variantResolver: (
        row:
          TreasuryPendingReceivableTableRow,
      ) =>
        resolveMigrationVariant(
          row,
        ),
    },
  ];


const PENDING_RECEIVABLE_DISPLAYED_COLUMNS =
  [
    ...PENDING_RECEIVABLE_COLUMNS.map(
      (
        column,
      ) =>
        column.key,
    ),

    'actions',
  ];


// =========================================================
// COMPONENT
// =========================================================

@Component({
  selector:
    'app-treasury-accounts-receivable',

  standalone: true,

  imports: [
    CommonModule,
    ReactiveFormsModule,

    ModuleHeader,
    DataTable,

    InputDate,
    InputField,
    SearchMultiSelect,
    MatTooltipModule,

    BtnsSection,
    LoadingOverlay,

    MatPaginatorModule,
    MatIconModule,
    MatButtonModule,
  ],

  templateUrl:
    './treasury-accounts-receivable.html',

  styleUrl:
    './treasury-accounts-receivable.scss',
})
export class TreasuryAccountsReceivable
  implements OnInit {

  // =======================================================
  // INYECCIONES
  // =======================================================

  private readonly accountsReceivableService =
    inject(
      TreasuryAccountsReceivableService,
    );

  private readonly catalogsService =
    inject(
      CatalogsService,
    );

  private readonly destroyRef = inject(DestroyRef);
  private movementChangeConfirmationOpen = false;

  private readonly dialogService =
    inject(
      DialogService,
    );

  private readonly permissionsService =
    inject(
      PermissionsService,
    );

  private readonly storage =
    inject(
      LocalStorageService,
    );

  private readonly fb =
    inject(
      FormBuilder,
    );


  // =======================================================
  // UI
  // =======================================================

  readonly headerConfig =
    HEADER_CONFIG;

  readonly companyCodeOptions =
    COMPANY_CODE_OPTIONS;

  readonly availableInflowColumns =
    AVAILABLE_INFLOW_COLUMNS;

  readonly availableInflowDisplayedColumns =
    AVAILABLE_INFLOW_DISPLAYED_COLUMNS;

  readonly pendingReceivableColumns =
    PENDING_RECEIVABLE_COLUMNS;

  readonly pendingReceivableDisplayedColumns =
    PENDING_RECEIVABLE_DISPLAYED_COLUMNS;

  readonly movementStatusVariant = treasuryMovementStatusVariant;
  readonly receivableView = signal<'pending' | 'registered'>('pending');
  readonly registeredColumns = ['invoice_display', 'collected_amount', 'pending_amount', 'receiver_name', 'status_label', 'issue_date', 'total', 'project_name']
    .map(key => PENDING_RECEIVABLE_COLUMNS.find(column => column.key === key)!);
  readonly registeredDisplayedColumns = [...this.registeredColumns.map(column => column.key), 'actions'];
  readonly registeredExtraActions: DataTableExtraAction<TreasuryPendingReceivableTableRow>[] = [
    { type: 'receivableHistory', icon: 'history', tooltip: 'Ver historial de cobros', visible: row => row.has_treasury_history },
  ];
  readonly registeredStatusOptions: Catalog[] = [
    { id: 'pending', name: 'Pendiente' },
    { id: 'partial', name: 'Parcial' },
    { id: 'collected', name: 'Cobrada' },
  ];
  readonly registeredFilterForm = this.fb.group({
    search: this.fb.control('', { nonNullable: true }),
    statuses: this.fb.control<Catalog[]>([], { nonNullable: true }),
  });
  registeredFilters: entity.TreasuryRegisteredReceivableFilters = { page: 1, limit: 10, sorts: [] };
  registeredRows: TreasuryPendingReceivableTableRow[] = [];
  registeredTotal = 0;
  readonly loadingRegistered = signal(false);
  readonly registeredError = signal('');

  readonly inflowHighlight = (row: TreasuryAvailableInflowTableRow): 'primary' | 'secondary' | null =>
    this.selectedMovement()?.id === row.id ? 'primary' : row.classification_selected ? 'secondary' : null;

  readonly invoiceHighlight = (row: TreasuryPendingReceivableTableRow): 'primary' | null =>
    this.selectedReceivables().has(row.id) ? 'primary' : null;

  reconciliationPercent(row: TreasuryAvailableInflowTableRow): number {
    const amount = Number(row.amount);
    const applied = Number(row.applied_amount);
    return amount > 0 && Number.isFinite(applied) ? Math.min(100, Math.max(0, applied / amount * 100)) : 0;
  }

  readonly tableActionPermissions = {
    showEdit: false,
    showDelete: false,
  };


  // =======================================================
  // LOADING
  // =======================================================

  readonly loadingClassification =
    signal(false);

  readonly loadingCatalogs =
    signal(false);

  readonly loadingInflows =
    signal(false);

  readonly loadingReceivables =
    signal(false);

  readonly loadingPage =
    computed(
      () =>
        this.loadingCatalogs() ||
        this.loadingInflows() ||
        this.loadingReceivables() ||
        this.loadingClassification() ||
        this.loadingRegistered(),
    );


  // =======================================================
  // CATÁLOGOS
  // =======================================================

  companyOptions:
    Catalog[] = [];

  bankOptions:
    Catalog[] = [];

  bankAccountOptions:
    Catalog[] = [];

  get isAdmin():
    boolean {

    return this
      .permissionsService
      .isAdmin();
  }

  inflowSorts:
    entity.TreasuryAccountsReceivableSortItem[] = [];

  receivableSorts:
    entity.TreasuryAccountsReceivableSortItem[] = [];

  // =======================================================
  // FILTROS BACKEND
  // =======================================================

  inflowFilters:
    entity.TreasuryAvailableInflowFilters = {
      page: 1,
      limit: 10,

      search: '',
      amount: null,

      company_id: null,
      bank_id: null,
      bank_account_id: null,

      date_from: null,
      date_to: null,

      sorts: [],
    };

  receivableFilters:
    entity.TreasuryPendingReceivableFilters = {
      page: 1,
      limit: 10,

      search: '',
      amount: null,

      project_id: null,
      company_code: null,

      date_from: null,
      date_to: null,

      sorts: [],
    };


  // =======================================================
  // FORMULARIOS DE FILTROS
  // =======================================================

  readonly inflowFilterForm =
    this.fb.group({

      dateRange:
        this.fb.control<
          DateRangeValue | null
        >(
          null,
        ),

      search:
        this.fb.control<string>(
          '',
        ),

      amount:
        this.fb.control<
          number | string | null
        >(null),

      company_id: this.fb.control<Catalog[]>([], { nonNullable: true }),

      bank_id: this.fb.control<Catalog[]>([], { nonNullable: true }),

      bank_account_id: this.fb.control<Catalog[]>([], { nonNullable: true }),
    });


  readonly receivableFilterForm =
    this.fb.group({

      dateRange:
        this.fb.control<
          DateRangeValue | null
        >(
          null,
        ),

      search:
        this.fb.control<string>(
          '',
        ),

      amount:
        this.fb.control<
          number | string | null
        >(null),

      project_id: this.fb.control<Catalog[]>([], { nonNullable: true }),

      company_code: this.fb.control<Catalog[]>([], { nonNullable: true }),
    });


  // =======================================================
  // RESPUESTAS
  // =======================================================

  inflowsTableData:
    entity.TreasuryAvailableInflowsResponse = {

      data:
        [],

      summary: {
        movements_count:
          0,

        available_amount:
          0,
      },

      meta: {
        page:
          1,

        limit:
          10,

        total:
          0,

        total_pages:
          0,
      },
    };


  receivablesTableData:
    entity.TreasuryPendingReceivablesResponse = {

      data:
        [],

      summary: {
        receivables_count:
          0,

        total_amount:
          0,

        collected_amount:
          0,

        pending_amount:
          0,
      },

      meta: {
        page:
          1,

        limit:
          10,

        total:
          0,

        total_pages:
          0,
      },
    };


  availableInflowRows:
    TreasuryAvailableInflowTableRow[] =
    [];


  pendingReceivableRows:
    TreasuryPendingReceivableTableRow[] =
    [];


  // =======================================================
  // SELECCIÓN PARA COBRO
  // =======================================================

  readonly selectedClassificationMovements =
    signal<
      Map<
        string,
        TreasuryAvailableInflowTableRow
      >
    >(
      new Map<
        string,
        TreasuryAvailableInflowTableRow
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

      return roundMoney(
        total,
      );
    });


  readonly selectedClassificationRows =
    computed(
      () =>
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
          canConfirmCurrentClassification(row),
      );
    });

  readonly selectedMovement =
    signal<
      TreasuryAvailableInflowTableRow |
      null
    >(
      null,
    );


  readonly selectedApplications =
    signal<
      Map<
        number,
        number
      >
    >(
      new Map<
        number,
        number
      >(),
    );


  readonly selectedReceivables =
    signal<
      Map<
        number,
        TreasuryPendingReceivableTableRow
      >
    >(
      new Map<
        number,
        TreasuryPendingReceivableTableRow
      >(),
    );


  readonly selectedApplicationsCount =
    computed(
      () =>
        this
          .selectedApplications()
          .size,
    );


  readonly selectedApplicationsTotal =
    computed(
      () => {

        const total =
          Array
            .from(
              this
                .selectedApplications()
                .values(),
            )
            .reduce(
              (
                sum,
                amount,
              ) =>
                sum +
                Number(
                  amount ||
                  0,
                ),
              0,
            );

        return roundMoney(
          total,
        );
      },
    );


  readonly selectedMovementRemaining =
    computed(
      () => {

        const movement =
          this.selectedMovement();

        if (!movement) {
          return 0;
        }

        const available =
          roundMoney(
            Number(
              movement
                .available_amount ??
              0,
            ),
          );

        return roundMoney(
          Math.max(
            available -
            this.selectedApplicationsTotal(),
            0,
          ),
        );
      },
    );


  readonly selectedReceivablesRemaining =
    computed(
      () => {

        const applications =
          this.selectedApplications();

        const total =
          Array
            .from(
              this
                .selectedReceivables()
                .entries(),
            )
            .reduce(
              (
                sum,
                [
                  receivableId,
                  receivable,
                ],
              ) => {

                const currentPending =
                  roundMoney(
                    Number(
                      receivable
                        .pending_amount ??
                      0,
                    ),
                  );

                const amountToApply =
                  roundMoney(
                    Number(
                      applications.get(
                        receivableId,
                      ) ??
                      0,
                    ),
                  );

                return (
                  sum +
                  Math.max(
                    currentPending -
                    amountToApply,
                    0,
                  )
                );
              },
              0,
            );

        return roundMoney(
          total,
        );
      },
    );


  // No redistribuir un borrador al refrescar: si cambió un saldo, avisar y
  // exigir que el usuario ajuste la selección antes de abrir el modal.
  readonly collectionDraftIssue = computed(() => {
    const rows = this.selectedReceivables();
    const applications = this.selectedApplications();
    if (!rows.size && !applications.size) return '';
    const movement = this.selectedMovement();
    if (!movement || !this.canSelectMovementForCollection(movement)) {
      return 'La entrada seleccionada ya no está disponible para cobro. Selecciona otra entrada.';
    }
    if (this.selectedApplicationsTotal() > Number(movement.available_amount)) {
      return 'El saldo de la entrada cambió. Quita facturas o prepara nuevamente el cobro.';
    }
    if (rows.size !== applications.size || applications.size > 200) {
      return 'Hay facturas seleccionadas sin importe válido. Ajusta la selección para continuar.';
    }
    for (const [id, amount] of applications) {
      const row = rows.get(id);
      const pending = Number(row?.pending_amount);
      if (!row || row.requires_legacy_migration || !Number.isFinite(pending) ||
          !Number.isFinite(amount) || amount <= 0 || roundMoney(amount) > roundMoney(pending)) {
        return 'Cambió el saldo o la disponibilidad de una factura. Quita la factura o prepara nuevamente el cobro.';
      }
    }
    return '';
  });

  get selectedReceivablesOutsidePageCount(): number {
    const visibleIds = new Set(this.pendingReceivableRows.map(row => row.id));
    return [...this.selectedReceivables().keys()].filter(id => !visibleIds.has(id)).length;
  }

  readonly canPrepareCollection =
    computed(
      () => {

        const movement =
          this.selectedMovement();

        if (!movement || !this.canSelectMovementForCollection(movement) ||
            this.loadingPage() || this.collectionDraftIssue()) {
          return false;
        }

        const amount =
          this.selectedApplicationsTotal();

        return (
          amount > 0 &&
          this.selectedApplicationsCount() >
          0 &&
          this.selectedApplicationsCount() <=
          200 &&
          amount <=
          Number(
            movement
              .available_amount ??
            0,
          )
        );
      },
    );


  // =======================================================
  // ACCIONES TABLA: MOVIMIENTOS
  // =======================================================

  readonly inflowExtraActions:
    DataTableExtraAction<
      TreasuryAvailableInflowTableRow
    >[] = [
      {
        type: 'confirmClassification',
        icon: 'task_alt',

        tooltip: (row) =>
          row.classification
            ? `Confirmar: ${row.classification_label}`
            : 'El movimiento no tiene clasificación',

        iconClass:
          'table-action-icon--success',

        visible: (row) => canConfirmCurrentClassification(row),
        disabled: () => this.loadingClassification() || this.loadingInflows(),
      },
      {
        type: 'changeClassification',
        icon: 'edit',

        tooltip:
          'Cambiar clasificación',

        visible: (row) =>
          row.status === 'unmatched',

        disabled: () =>
          this.loadingClassification(),
      },
      {
        type:
          'selectMovement',

        icon:
          'payments',

        tooltip: (row) => movementUseBlockReason(row) ?? 'Seleccionar movimiento para cobro',
        disabled: (row) => !!movementUseBlockReason(row),
        visible: (
          row,
        ) =>
          this.selectedMovement()
            ?.id !==
          row.id,
      },

      {
        type:
          'clearMovementSelection',

        icon:
          'cancel',

        iconClass:
          'table-action-icon--danger',

        tooltip:
          'Deseleccionar movimiento',

        visible: (
          row,
        ) =>
          this
            .selectedMovement()
            ?.id ===
          row.id,
      },

      {
        type:
          'movementHistory',

        icon:
          'history',

        tooltip:
          'Ver historial',
      },

      {
        type:
          'manualClose',

        icon:
          'lock',

        tooltip:
          'Cerrar saldo disponible',

        roles: [
          'ADMIN_GENERAL',
        ],

        visible: (
          row,
        ) =>
          row.is_collectable &&
          Number(
            row.available_amount,
          ) > 0,
      },
    ];


  // =======================================================
  // ACCIONES TABLA: CxC
  // =======================================================

  readonly receivableExtraActions:
    DataTableExtraAction<
      TreasuryPendingReceivableTableRow
    >[] = [


      {
        type:
          'addReceivable',

        icon:
          'add_circle',

        iconClass:
          'table-action-icon--success',

        tooltip: (
          row,
        ) => {

          if (
            row
              .requires_legacy_migration
          ) {

            return (
              'Esta CxC requiere migración de información financiera legacy'
            );
          }

          if (
            !this
              .selectedMovement()
          ) {

            return (
              'Primero selecciona una entrada bancaria'
            );
          }

          if (!this.canSelectMovementForCollection(this.selectedMovement()!)) return 'La entrada ya no está disponible para cobro';
          if (this.selectedReceivables().size >= 200) return 'Límite de 200 facturas por cobro';
          if (this.selectedMovementRemaining() <= 0) return 'La entrada ya no tiene saldo por aplicar';
          return (
            'Agregar cuenta por cobrar'
          );
        },

        visible: (
          row,
        ) =>
          !this
            .selectedReceivables()
            .has(
              row.id,
            ),

        disabled: (
          row,
        ) =>
          !this.selectedMovement() || !this.canSelectMovementForCollection(this.selectedMovement()!) ||
          this.selectedMovementRemaining() <= 0 || this.selectedReceivables().size >= 200 ||
          row
            .requires_legacy_migration,
      },

      {
        type:
          'removeReceivable',

        icon:
          'remove_circle',

        iconClass:
          'table-action-icon--danger',

        tooltip:
          'Quitar cuenta por cobrar',

        visible: (
          row,
        ) =>
          this
            .selectedReceivables()
            .has(
              row.id,
            ),
      },

      {
        type:
          'receivableHistory',

        icon:
          'history',

        tooltip:
          'Ver historial de cobros',

        visible: (
          row,
        ) =>
          row.has_treasury_history,
      },
    ];


  // =======================================================
  // CICLO DE VIDA
  // =======================================================

  ngOnInit():
    void {

    this.restoreFiltersFromStorage();
    const registered = this.storage.getItem<entity.TreasuryRegisteredReceivableFilters>(REGISTERED_RECEIVABLES_FILTERS_KEY);
    if (registered) {
      const statuses = this.filterSelections(registered.statuses, this.registeredStatusOptions);
      this.registeredFilters = {
        page: Math.max(1, Number(registered.page) || 1),
        limit: [5, 10, 25, 50].includes(registered.limit) ? registered.limit : 10,
        search: registered.search ?? '',
        sorts: (Array.isArray(registered.sorts) ? registered.sorts : []).filter(sort =>
          (sort.direction === 'asc' || sort.direction === 'desc') && this.registeredColumns.some(column => column.sortKey === sort.key)),
        statuses: statuses.map(status => status.id as 'pending' | 'partial' | 'collected'),
      };
      this.registeredFilterForm.setValue({ search: this.registeredFilters.search ?? '', statuses });
    }

    this.loadCatalogs();

    this.loadAvailableInflows();

    this.loadPendingReceivables();
  }


  // =======================================================
  // CATÁLOGOS
  // =======================================================

  private loadCatalogs():
    void {

    this.loadingCatalogs.set(
      true,
    );

    forkJoin({

      companies:
        this.catalogsService
          .treasuryCompaniesCatalog(),

      banks:
        this.catalogsService
          .treasuryBanksCatalog(),

      bankAccounts:
        this.catalogsService
          .treasuryBankAccountsCatalog(
            false,
          ),
    })
      .pipe(
        finalize(
          () =>
            this.loadingCatalogs.set(
              false,
            ),
        ),
      )
      .subscribe({

        next: ({
          companies,
          banks,
          bankAccounts,
        }) => {

          this.companyOptions =
            companies ??
            [];

          this.bankOptions =
            banks ??
            [];

          this.bankAccountOptions = bankAccounts ?? [];
          const current = this.inflowFilterForm.getRawValue();
          this.inflowFilterForm.patchValue({
            company_id: this.filterSelections(current.company_id, this.companyOptions),
            bank_id: this.filterSelections(current.bank_id, this.bankOptions),
            bank_account_id: this.filterSelections(current.bank_account_id, this.bankAccountOptions),
          }, { emitEvent: false });
        },

        error: (
          error:
            unknown,
        ) => {

          console.error(
            'Error cargando catálogos de Tesorería CxC:',
            error,
          );
        },
      });
  }


  // =======================================================
  // CARGAR ENTRADAS BANCARIAS
  // =======================================================

  loadAvailableInflows(selectAfterConfirmationId?: string):
    void {

    if (
      this.loadingInflows()
    ) {
      return;
    }

    this.loadingInflows.set(
      true,
    );

    this.accountsReceivableService
      .getAvailableInflows(
        this.inflowFilters,
      )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(
          () =>
            this.loadingInflows.set(
              false,
            ),
        ),
      )
      .subscribe({

        next: (
          response,
        ) => {

          this.inflowsTableData =
            response;

          this.availableInflowRows =
            (
              response.data ??
              []
            ).map(
              (
                row,
              ) =>
                this.mapAvailableInflowRow(
                  row,
                ),
            );

          this.syncVisibleClassifications();
          if (selectAfterConfirmationId) {
            const confirmed = this.availableInflowRows.find(item => item.id === selectAfterConfirmationId);
            if (confirmed && this.canSelectMovementForCollection(confirmed)) {
              this.selectMovement(confirmed);
              return;
            }
          }
          const selected = this.selectedMovement();
          if (!selected) return;

          const visible = this.availableInflowRows.find(row => row.id === selected.id);
          if (visible) {
            // Refrescar el saldo sin redistribuir los importes del borrador.
            this.selectedMovement.set(visible);
          } else if (!this.hasPreparedCollection()) {
            // Paginar, ordenar o filtrar puede ocultar una entrada aún válida.
            // Las acciones que invalidan el cobro lo limpian explícitamente.
            this.clearCollectionSelection();
          }
        },

        error: (
          error:
            unknown,
        ) => {

          console.error(
            'Error cargando entradas bancarias disponibles:',
            error,
          );
        },
      });
  }


  // =======================================================
  // CARGAR CxC PENDIENTES
  // =======================================================

  loadPendingReceivables():
    void {

    if (
      this.loadingReceivables()
    ) {
      return;
    }

    this.loadingReceivables.set(
      true,
    );

    this.accountsReceivableService
      .getPendingReceivables(
        this.receivableFilters,
      )
      .pipe(
        switchMap(response => {
          const page = Math.max(1, Math.ceil(response.meta.total / this.receivableFilters.limit));
          if (this.receivableFilters.page > page) {
            this.receivableFilters = { ...this.receivableFilters, page };
            this.saveReceivableFiltersToStorage();
            return this.accountsReceivableService.getPendingReceivables(this.receivableFilters);
          }
          return of(response);
        }),
        takeUntilDestroyed(this.destroyRef),
        finalize(
          () =>
            this.loadingReceivables.set(
              false,
            ),
        ),
      )
      .subscribe({

        next: (
          response,
        ) => {

          this.receivablesTableData =
            response;

          this.pendingReceivableRows =
            (
              response.data ??
              []
            ).map(
              (
                row,
              ) =>
                this.mapPendingReceivableRow(
                  row,
                ),
            );
          this.syncSelectedReceivables();
        },

        error: (
          error:
            unknown,
        ) => {

          console.error(
            'Error cargando cuentas por cobrar pendientes:',
            error,
          );
        },
      });
  }


  // =======================================================
  // SELECCIÓN Y CONSULTA DE COBROS REGISTRADOS
  // =======================================================

  private syncSelectedReceivables(rows = this.pendingReceivableRows): void {
    const selected = this.selectedReceivables();
    if (!selected.size) return;
    const next = new Map(selected);
    let changed = false;
    for (const row of rows) {
      const previous = selected.get(row.id);
      if (!previous) continue;
      if (previous.pending_amount !== row.pending_amount ||
          previous.requires_legacy_migration !== row.requires_legacy_migration ||
          previous.status !== row.status || previous.collected_amount !== row.collected_amount) {
        next.set(row.id, row);
        changed = true;
      }
    }
    if (changed) this.selectedReceivables.set(next);
  }

  setReceivableView(view: 'pending' | 'registered'): void {
    if (view === this.receivableView() || this.loadingPage()) return;
    this.receivableView.set(view);
    if (view === 'registered') this.loadRegisteredReceivables();
  }

  get hasActiveRegisteredFilters(): boolean {
    const value = this.registeredFilterForm.getRawValue();
    return !!(value.search.trim() || value.statuses.length || this.registeredFilters.sorts?.length);
  }

  onRegisteredBtnsSectionAction(action: string): void {
    if (this.loadingPage() || (action !== 'search' && action !== 'clean')) return;
    if (action === 'clean') this.registeredFilterForm.reset({ search: '', statuses: [] });
    const value = this.registeredFilterForm.getRawValue();
    this.registeredFilters = {
      page: 1,
      limit: this.registeredFilters.limit,
      search: value.search.trim(),
      statuses: value.statuses.map(status => status.id as 'pending' | 'partial' | 'collected'),
      sorts: action === 'clean' ? [] : this.registeredFilters.sorts,
    };
    this.loadRegisteredReceivables();
  }

  onRegisteredSortChange(event: DataTableSortEvent): void {
    if (this.loadingPage()) return;
    this.registeredFilters = { ...this.registeredFilters, page: 1, sorts: [...event.sorts] };
    this.loadRegisteredReceivables();
  }

  onRegisteredPageChange(event: PageEvent): void {
    if (this.loadingPage()) return;
    this.registeredFilters = { ...this.registeredFilters, page: event.pageIndex + 1, limit: event.pageSize };
    this.loadRegisteredReceivables();
  }

  private loadRegisteredReceivables(): void {
    if (this.loadingRegistered()) return;
    this.loadingRegistered.set(true);
    this.registeredError.set('');
    const filters = { ...this.registeredFilters };
    this.accountsReceivableService.getRegisteredReceivables(filters).pipe(
      switchMap(response => {
        // Si un filtro de estado deja la página fuera de rango tras una reversión,
        // volver a la última página válida sin perder los filtros.
        const page = Math.max(1, Math.ceil(response.meta.total / filters.limit));
        if (filters.page > page) {
          this.registeredFilters = { ...filters, page };
          return this.accountsReceivableService.getRegisteredReceivables(this.registeredFilters);
        }
        return of(response);
      }),
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loadingRegistered.set(false)),
    ).subscribe({
      next: response => {
        this.registeredRows = (response.data ?? []).map(row => this.mapPendingReceivableRow(row));
        this.registeredTotal = response.meta.total;
        this.syncSelectedReceivables(this.registeredRows);
        this.storage.setItem(REGISTERED_RECEIVABLES_FILTERS_KEY, this.registeredFilters);
      },
      error: error => {
        this.registeredRows = [];
        this.registeredTotal = 0;
        this.registeredError.set('No fue posible consultar los cobros registrados. Intenta nuevamente.');
        console.error('Error cargando cobros registrados:', error);
      },
    });
  }

  // =======================================================
  // MAPEO: MOVIMIENTO
  // =======================================================

  private mapAvailableInflowRow(
    row:
      entity.TreasuryAvailableInflow,
  ): TreasuryAvailableInflowTableRow {

    return {
      ...row,

      classification_selected: false,
      company_name:
        row.company
          ?.name ??
        'Empresa no identificada',

      bank_name:
        row.bank
          ?.name ??
        'Sin banco',

      bank_account_display:
        this.getBankAccountDisplay(
          row,
        ),

      reference_display:
        row.bank_reference
          ?.trim() ||
        row.receipt_number
          ?.trim() ||
        row.tracking_key
          ?.trim() ||
        `Movimiento ${row.id}`,
      description_display:
        getTreasuryMovementDescriptionDisplay(
          row,
        ),

      classification_label:
        this.getClassificationLabel(
          row.classification,
        ),

      classification_review_label:
        row.classification_reviewed
          ? 'Revisada'
          : 'Pendiente',

      status_label:
        this.getMovementStatusLabel(
          row.status,
        ),
    };
  }


  // =======================================================
  // MAPEO: CxC
  // =======================================================

  private mapPendingReceivableRow(
    row:
      entity.TreasuryPendingReceivable,
  ): TreasuryPendingReceivableTableRow {

    return {
      ...row,

      invoice_display:
        row.series
          ? `${row.series}-${row.folio}`
          : row.folio,

      project_name:
        row.project
          ?.name
          ?.trim() ||
        'Sin proyecto',

      status_label:
        this.getReceivableStatusLabel(
          row.status,
        ),

      migration_label:
        row.requires_legacy_migration
          ? 'Requiere migración'
          : 'Lista',
    };
  }


  // =======================================================
  // FILTROS: ENTRADAS
  // =======================================================

  searchAvailableInflows():
    void {
    if (this.loadingPage()) return;

    const value =
      this.inflowFilterForm
        .getRawValue();

    const uiState:
      TreasuryAvailableInflowUiFilters = {

      dateRange:
        value.dateRange ??
        null,

      amount:
        this.normalizeAmountFilter(
          value.amount,
        ),

      search:
        value.search
          ?.trim() ||
        '',

      company_id: value.company_id,

      bank_id: value.bank_id,

      bank_account_id: value.bank_account_id,

      sorts: [
        ...this.inflowSorts,
      ],

      page: 1,

      limit:
        this.inflowFilters.limit,
    };

    this.inflowFilters =
      this.buildInflowBackendFiltersFromUi(
        uiState,
      );

    this.saveInflowFiltersToStorage(
      uiState,
    );

    this.loadAvailableInflows();
  }


  clearAvailableInflowFilters():
    void {
    if (this.loadingPage()) return;

    this.inflowFilterForm.reset(
      {
        dateRange: null,
        search: '',
        amount: null,
        company_id: [],
        bank_id: [],
        bank_account_id: [],
      },
      {
        emitEvent: false,
      },
    );

    this.inflowSorts = [];

    this.inflowFilters = {
      page: 1,

      limit:
        this.inflowFilters.limit,

      search: '',
      amount: null,

      company_id: null,
      bank_id: null,
      bank_account_id: null,

      date_from: null,
      date_to: null,

      sorts: [],
    };

    this.storage.removeItem(
      AVAILABLE_INFLOWS_FILTERS_KEY,
    );

    this.loadAvailableInflows();
  }


  private buildInflowBackendFiltersFromUi(
    ui:
      TreasuryAvailableInflowUiFilters,
  ): entity.TreasuryAvailableInflowFilters {

    return {
      page:
        ui.page,

      limit:
        ui.limit,

      search:
        ui.search
          ?.trim() ||
        '',

      amount:
        ui.amount ??
        null,

      company_ids: this.filterIds(ui.company_id),

      bank_ids: this.filterIds(ui.bank_id),

      bank_account_ids: this.filterIds(ui.bank_account_id),

      date_from:
        ui.dateRange
          ?.startDate ??
        null,

      date_to:
        ui.dateRange
          ?.endDate ??
        null,

      sorts: [
        ...(ui.sorts ?? []),
      ],
    };
  }


  onAvailableInflowPageChange(
    event:
      PageEvent,
  ): void {
    if (this.loadingPage()) return;

    this.inflowFilters.page =
      event.pageIndex + 1;

    this.inflowFilters.limit =
      event.pageSize;

    this.saveInflowFiltersToStorage();

    this.loadAvailableInflows();
  }


  get hasActiveInflowFilters():
    boolean {

    const value =
      this.inflowFilterForm
        .getRawValue();

    return Boolean(
      value.dateRange?.startDate ||

      value.dateRange?.endDate ||

      value.search?.trim() ||

      this.normalizeAmountFilter(
        value.amount,
      ) !== null ||

      value.company_id.length ||

      value.bank_id.length ||

      value.bank_account_id.length ||

      this.inflowSorts.length > 0
    );
  }


  // =======================================================
  // FILTROS: CxC
  // =======================================================

  searchPendingReceivables():
    void {
    if (this.loadingPage()) return;

    const value =
      this.receivableFilterForm
        .getRawValue();

    const uiState:
      TreasuryPendingReceivableUiFilters = {

      dateRange:
        value.dateRange ??
        null,

      search:
        value.search
          ?.trim() ||
        '',

      amount:
        this.normalizeAmountFilter(
          value.amount,
        ),

      project_id: value.project_id,

      company_code: value.company_code,

      sorts: [
        ...this.receivableSorts,
      ],

      page: 1,

      limit:
        this.receivableFilters.limit,
    };

    this.receivableFilters =
      this.buildReceivableBackendFiltersFromUi(
        uiState,
      );

    this.saveReceivableFiltersToStorage(
      uiState,
    );

    this.loadPendingReceivables();
  }

  clearPendingReceivableFilters():
    void {
    if (this.loadingPage()) return;

    this.receivableFilterForm.reset(
      {
        dateRange: null,
        search: '',
        amount: null,
        project_id: [],
        company_code: [],
      },
      {
        emitEvent: false,
      },
    );

    this.receivableSorts = [];

    this.receivableFilters = {
      page: 1,

      limit:
        this.receivableFilters.limit,

      search: '',
      amount: null,

      project_id: null,
      company_code: null,

      date_from: null,
      date_to: null,

      sorts: [],
    };

    this.storage.removeItem(
      PENDING_RECEIVABLES_FILTERS_KEY,
    );

    this.loadPendingReceivables();
  }


  private buildReceivableBackendFiltersFromUi(
    ui:
      TreasuryPendingReceivableUiFilters,
  ): entity.TreasuryPendingReceivableFilters {

    return {
      page:
        ui.page,

      limit:
        ui.limit,

      search:
        ui.search
          ?.trim() ||
        '',

      amount:
        ui.amount ??
        null,

      project_ids: this.filterIds(ui.project_id),

      company_codes: this.filterSelections(ui.company_code).map(item => String(item.id)),

      date_from:
        ui.dateRange
          ?.startDate ??
        null,

      date_to:
        ui.dateRange
          ?.endDate ??
        null,

      sorts: [
        ...(ui.sorts ?? []),
      ],
    };
  }

  // =======================================================
  // ORDENAMIENTO: ENTRADAS BANCARIAS
  // =======================================================

  onAvailableInflowSortChange(
    event:
      DataTableSortEvent,
  ): void {
    if (this.loadingPage()) return;

    this.inflowSorts = [
      ...event.sorts,
    ];

    this.inflowFilters = {
      ...this.inflowFilters,

      page: 1,

      sorts: [
        ...this.inflowSorts,
      ],
    };

    this.saveInflowFiltersToStorage();

    this.loadAvailableInflows();
  }


  // =======================================================
  // ORDENAMIENTO: CxC
  // =======================================================

  onPendingReceivableSortChange(
    event:
      DataTableSortEvent,
  ): void {
    if (this.loadingPage()) return;

    this.receivableSorts = [
      ...event.sorts,
    ];

    this.receivableFilters = {
      ...this.receivableFilters,

      page: 1,

      sorts: [
        ...this.receivableSorts,
      ],
    };

    this.saveReceivableFiltersToStorage();

    this.loadPendingReceivables();
  }

  onPendingReceivablePageChange(
    event:
      PageEvent,
  ): void {
    if (this.loadingPage()) return;

    this.receivableFilters.page =
      event.pageIndex + 1;

    this.receivableFilters.limit =
      event.pageSize;

    this.saveReceivableFiltersToStorage();

    this.loadPendingReceivables();
  }


  get hasActiveReceivableFilters():
    boolean {

    const value =
      this.receivableFilterForm
        .getRawValue();

    return Boolean(
      value.dateRange?.startDate ||

      value.dateRange?.endDate ||

      this.normalizeAmountFilter(
        value.amount,
      ) !== null ||

      value.search?.trim() ||

      value.project_id.length ||

      value.company_code.length ||

      this.receivableSorts.length > 0
    );
  }


  // =======================================================
  // BTN SECTIONS
  // =======================================================

  onInflowBtnsSectionAction(
    action:
      string,
  ): void {

    switch (action) {

      case 'search':

        this.searchAvailableInflows();

        break;


      case 'clean':

        this.clearAvailableInflowFilters();

        break;
    }
  }


  onReceivableBtnsSectionAction(
    action:
      string,
  ): void {

    switch (action) {

      case 'search':

        this.searchPendingReceivables();

        break;


      case 'clean':

        this.clearPendingReceivableFilters();

        break;
    }
  }


  // =======================================================
  // ACCIONES: MOVIMIENTO
  // =======================================================

  onInflowTableAction(
    event:
      DataTableActionEvent<
        TreasuryAvailableInflowTableRow
      >,
  ): void {

    switch (event.type) {

      case 'selectMovement':

        this.selectMovement(
          event.row,
        );

        break;

      case 'movementHistory':

        this.openMovementHistory(
          event.row,
        );

        break;


      case 'manualClose':

        this.openManualClose(
          event.row,
        );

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


      case 'clearMovementSelection':

        this.clearCollectionSelection();

        break;
    }
  }

  private openClassificationModal(
    movement:
      entity.TreasuryAvailableInflow,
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
        ModalAccountsReceivableClassification,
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

          if (
            this.selectedMovement()?.id ===
            movement.id
          ) {
            this.clearCollectionSelection();
          }

          this.removeClassificationSelection(movement.id);
          this.loadAvailableInflows();
        },
      );
  }


  private confirmMovementClassification(
    row:
      TreasuryAvailableInflowTableRow,
  ): void {

    if (
      this.loadingClassification() ||
      this.loadingInflows() ||
      !canConfirmCurrentClassification(row)
    ) {
      return;
    }

    this.loadingClassification.set(
      true,
    );


    this.accountsReceivableService
      .updateBankMovementClassification(
        row.id,
        {
          confirm_only: true,
          classification:
            row.classification as
            entity.TreasuryBankMovementInflowReviewClassification,

          reason:
            'Clasificación revisada y confirmada desde Cuentas por cobrar.',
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

          this.removeClassificationSelection(row.id);
          this.loadAvailableInflows(row.id);
        },

        error: (
          error: unknown,
        ) => {

          if (error && typeof error === 'object' && 'status' in error && error.status === 409) {
            this.loadAvailableInflows();
          }
          console.error(
            'Error confirmando clasificación de entrada:',
            error,
          );
        },
      });
  }

  openManualClose(
    movement:
      TreasuryAvailableInflowTableRow,
  ): void {

    if (
      !this.permissionsService.isAdmin() ||
      !movement?.id ||
      Number(
        movement.available_amount ??
        0,
      ) <= 0
    ) {

      return;
    }


    const modalData:
      entity.TreasuryReceivableManualCloseModalData = {

      movement,

    };


    this.dialogService
      .open(
        ModalAccountsReceivableManualClose,
        modalData,
        'medium',
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(
        (
          result:
            | entity.TreasuryReceivableMovementMutationResponse
            | null,
        ) => {

          if (
            !result?.success
          ) {

            return;
          }


          // Cerrar el saldo de otra entrada no invalida el cobro preparado.
          if (this.selectedMovement()?.id === movement.id) {
            this.clearCollectionSelection();
          }

          /*
           * Refrescamos ambos paneles.
           */
          this.removeClassificationSelection(movement.id);
          this.loadAvailableInflows();

          this.loadPendingReceivables();
        },
      );
  }


  private hasPreparedCollection(): boolean {
    return this.selectedApplications().size > 0 || this.selectedReceivables().size > 0;
  }

  private canSelectMovementForCollection(row: TreasuryAvailableInflowTableRow): boolean {
    return row.movement_type === 'inflow' && !movementUseBlockReason(row);
  }

  private selectMovement(row: TreasuryAvailableInflowTableRow): void {
    if (this.movementChangeConfirmationOpen || !this.canSelectMovementForCollection(row)) return;

    const current = this.selectedMovement();
    if (!current || current.id === row.id || !this.hasPreparedCollection()) {
      this.selectedMovement.set(row);
      return;
    }

    const previousId = current.id;
    const nextId = row.id;
    const applications = this.selectedApplications();
    const receivables = this.selectedReceivables();

    this.movementChangeConfirmationOpen = true;
    this.dialogService.confirm({
      title: 'Cambiar movimiento para cobro',
      message: 'Tienes un cobro preparado. Si cambias de movimiento, se quitarán las cuentas por cobrar seleccionadas y sus importes. No se registrará ningún cobro.',
      confirmText: 'Cambiar movimiento',
      cancelText: 'Cancelar',
      variant: 'primary',
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.movementChangeConfirmationOpen = false; }),
    ).subscribe((confirmed) => {
      if (confirmed !== true || this.selectedMovement()?.id !== previousId ||
          this.selectedApplications() !== applications || this.selectedReceivables() !== receivables) return;

      // La tabla pudo recargarse mientras se mostraba el aviso.
      const fresh = this.availableInflowRows.find(item => item.id === nextId);
      if (!fresh || !this.canSelectMovementForCollection(fresh)) return;

      this.clearCollectionSelection();
      this.selectedMovement.set(fresh);
    });
  }

  // =======================================================
  // ACCIONES: CxC
  // =======================================================

  onReceivableTableAction(
    event:
      DataTableActionEvent<
        TreasuryPendingReceivableTableRow
      >,
  ): void {

    switch (event.type) {

      case 'receivableHistory':

        this.openReceivableHistory(
          event.row,
        );

        break;

      case 'addReceivable':

        this.addReceivable(
          event.row,
        );

        break;


      case 'removeReceivable':

        this.removeReceivable(
          event.row,
        );

        break;
    }
  }

  private openReceivableHistory(
    row:
      TreasuryPendingReceivableTableRow,
  ): void {

    if (
      !row?.id ||
      !row.has_treasury_history
    ) {

      return;
    }


    const modalData:
      entity.TreasuryReceivableHistoryModalData = {

      receivable:
        row,
    };


    this.dialogService
      .open(
        ModalReceivableHistory,
        modalData,
        'large',
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(
        (
          changed:
            boolean |
            undefined,
        ) => {

          if (
            !changed
          ) {

            return;
          }


          this.clearCollectionSelection();

          this.reloadCollectionTables();
        },
      );
  }

  private addReceivable(
    row:
      TreasuryPendingReceivableTableRow,
  ): void {

    const movement =
      this.selectedMovement();

    if (!movement || !this.canSelectMovementForCollection(movement) ||
        this.selectedReceivables().size >= 200 || !Number.isFinite(Number(row.pending_amount)) ||
        Number(row.pending_amount) <= 0) {
      return;
    }

    if (
      row
        .requires_legacy_migration
    ) {

      return;
    }

    if (
      this
        .selectedReceivables()
        .has(
          row.id,
        )
    ) {

      return;
    }

    if (
      this
        .selectedMovementRemaining() <=
      0
    ) {

      return;
    }

    this.selectedReceivables
      .update(
        (
          current,
        ) => {

          const next =
            new Map(
              current,
            );

          next.set(
            row.id,
            row,
          );

          return next;
        },
      );

    this.recalculateSelectedApplications();
  }


  private removeReceivable(
    row:
      TreasuryPendingReceivableTableRow,
  ): void {

    this.selectedReceivables
      .update(
        (
          current,
        ) => {

          const next =
            new Map(
              current,
            );

          next.delete(
            row.id,
          );

          return next;
        },
      );

    this.recalculateSelectedApplications();
  }


  // =======================================================
  // DISTRIBUCIÓN AUTOMÁTICA
  // =======================================================

  private recalculateSelectedApplications():
    void {

    const movement =
      this.selectedMovement();

    if (!movement) {

      this.selectedApplications.set(
        new Map<
          number,
          number
        >(),
      );

      return;
    }

    let remaining =
      roundMoney(
        Number(
          movement
            .available_amount ??
          0,
        ),
      );

    const applications =
      new Map<
        number,
        number
      >();


    /*
     * Map conserva el orden de inserción.
     *
     * Por lo tanto, el disponible del movimiento
     * se distribuye en el mismo orden en que el
     * usuario agregó las CxC.
     */
    for (
      const [
        receivableId,
        receivable,
      ]
      of this
        .selectedReceivables()
    ) {

      if (
        remaining <=
        0
      ) {
        break;
      }

      const pending =
        roundMoney(
          Number(
            receivable
              .pending_amount ??
            0,
          ),
        );

      if (
        pending <=
        0
      ) {
        continue;
      }

      const amountToApply =
        roundMoney(
          Math.min(
            remaining,
            pending,
          ),
        );

      if (
        amountToApply <=
        0
      ) {
        continue;
      }

      applications.set(
        receivableId,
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


  // =======================================================
  // PREPARAR COBRO
  // =======================================================

  prepareCollection():
    void {

    const movement =
      this.selectedMovement();


    if (
      !movement ||
      !this.canPrepareCollection()
    ) {

      return;
    }


    const selectedRows =
      this.selectedReceivables();


    const applications:
      entity.TreasuryApplyCollectionModalApplication[] =
      [];


    for (
      const [
        receivableId,
        amount,
      ]
      of this
        .selectedApplications()
        .entries()
    ) {

      const receivable =
        selectedRows.get(
          receivableId,
        );


      if (!receivable) {
        continue;
      }


      applications.push({
        receivable,

        amount:
          roundMoney(
            amount,
          ),
      });
    }

    // =====================================================
    // VALIDAR CONSISTENCIA DE LA SELECCIÓN
    // =====================================================

    if (
      applications.length !==
      this.selectedApplicationsCount()
    ) {

      this.dialogService
        .confirm({
          title:
            'Selección incompleta',

          message:
            'No fue posible recuperar todas las cuentas por cobrar seleccionadas. Quita la selección y vuelve a intentarlo.',

          confirmText:
            'Aceptar',

          cancelText:
            '',
        })
        .subscribe();


      return;
    }


    // =====================================================
    // DATA DEL MODAL
    // =====================================================

    const modalData:
      entity.TreasuryApplyCollectionModalData = {

      movement,

      applications,
    };


    // =====================================================
    // ABRIR MODAL
    // =====================================================

    this.dialogService
      .open(
        ModalTreasuryAccountsReceivable,
        modalData,
        'medium',
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(
        (
          saved:
            boolean |
            null |
            undefined,
        ) => {

          if (!saved) {
            return;
          }


          // El cobro ya fue guardado.
          this.clearCollectionSelection();


          // Refrescamos movimiento y CxC.
          this.reloadCollectionTables();
        },
      );
  }

  // =======================================================
  // LIMPIAR SELECCIÓN
  // =======================================================

  clearSelectedReceivables(): void {
    this.selectedApplications.set(new Map());
    this.selectedReceivables.set(new Map());
  }

  clearCollectionSelection():
    void {

    this.selectedMovement.set(
      null,
    );

    this.selectedApplications.set(
      new Map<
        number,
        number
      >(),
    );

    this.selectedReceivables.set(
      new Map<
        number,
        TreasuryPendingReceivableTableRow
      >(),
    );
  }


  // =======================================================
  // REFRESCAR AMBOS PANELES
  // Será utilizado después por apply/reverse/close.
  // =======================================================

  reloadCollectionTables():
    void {

    this.loadAvailableInflows();

    this.loadPendingReceivables();
    if (this.receivableView() === 'registered') this.loadRegisteredReceivables();
  }


  // =======================================================
  // STORAGE
  // =======================================================

  private restoreFiltersFromStorage():
    void {

    const savedInflows =
      this.storage.getItem<
        TreasuryAvailableInflowUiFilters
      >(
        AVAILABLE_INFLOWS_FILTERS_KEY,
      );

    if (savedInflows) {

      this.inflowSorts = [
        ...(savedInflows.sorts ?? []),
      ];

      this.inflowFilterForm
        .patchValue(
          {
            dateRange:
              savedInflows.dateRange,

            search:
              savedInflows.search,

            amount:
              savedInflows.amount ??
              null,

            company_id:
              this.filterSelections(savedInflows.company_id, this.companyOptions),

            bank_id:
              this.filterSelections(savedInflows.bank_id, this.bankOptions),

            bank_account_id:
              this.filterSelections(savedInflows.bank_account_id, this.bankAccountOptions),
          },
          {
            emitEvent: false,
          },
        );

      this.inflowFilters =
        this.buildInflowBackendFiltersFromUi({
          ...savedInflows,

          sorts: [
            ...(savedInflows.sorts ?? []),
          ],
        });
    }


    const savedReceivables =
      this.storage.getItem<
        TreasuryPendingReceivableUiFilters
      >(
        PENDING_RECEIVABLES_FILTERS_KEY,
      );

    if (savedReceivables) {

      this.receivableSorts = [
        ...(savedReceivables.sorts ?? []),
      ];

      this.receivableFilterForm
        .patchValue(
          {
            dateRange:
              savedReceivables.dateRange,

            search:
              savedReceivables.search,

            amount:
              savedReceivables.amount ??
              null,

            project_id:
              this.filterSelections(savedReceivables.project_id),

            company_code:
              this.filterSelections(savedReceivables.company_code, this.companyCodeOptions),
          },
          {
            emitEvent: false,
          },
        );

      this.receivableFilters =
        this.buildReceivableBackendFiltersFromUi({
          ...savedReceivables,

          sorts: [
            ...(savedReceivables.sorts ?? []),
          ],
        });
    }
  }


  private saveInflowFiltersToStorage(
    state?:
      TreasuryAvailableInflowUiFilters,
  ): void {

    if (!state) {
      const applied = this.storage.getItem<TreasuryAvailableInflowUiFilters>(AVAILABLE_INFLOWS_FILTERS_KEY);
      state = {
        ...(applied ?? { dateRange: null, amount: null, search: '', company_id: [], bank_id: [], bank_account_id: [] }),
        sorts: [...this.inflowSorts],
        page: this.inflowFilters.page,
        limit: this.inflowFilters.limit,
      };
    }

    this.storage.setItem(
      AVAILABLE_INFLOWS_FILTERS_KEY,
      state,
    );
  }

  private saveReceivableFiltersToStorage(
    state?:
      TreasuryPendingReceivableUiFilters,
  ): void {

    if (!state) {
      const applied = this.storage.getItem<TreasuryPendingReceivableUiFilters>(PENDING_RECEIVABLES_FILTERS_KEY);
      state = {
        ...(applied ?? { dateRange: null, amount: null, search: '', project_id: [], company_code: [] }),
        sorts: [...this.receivableSorts],
        page: this.receivableFilters.page,
        limit: this.receivableFilters.limit,
      };
    }

    this.storage.setItem(
      PENDING_RECEIVABLES_FILTERS_KEY,
      state,
    );
  }


  // =======================================================
  // HELPERS
  // =======================================================

  // Acepta también las selecciones simples guardadas antes de TES 22.
  private filterSelections(value: unknown, options: Catalog[] = []): Catalog[] {
    const selected = new Map<string, Catalog>();
    for (const item of Array.isArray(value) ? value : [value]) {
      const id = item && typeof item === 'object' ? item.id : item;
      if ((typeof id !== 'string' && typeof id !== 'number') || !String(id).trim()) continue;
      const known = options.find(option => String(option.id) === String(id));
      selected.set(String(id), known ?? { id, name: item?.name || String(id) });
    }
    return [...selected.values()];
  }

  private filterIds(value: unknown): number[] {
    return this.filterSelections(value).map(item => Number(item.id))
      .filter(id => Number.isInteger(id) && id > 0);
  }

  private getBankAccountDisplay(
    row:
      entity.TreasuryAvailableInflow,
  ): string {

    const alias =
      row.bank_account
        ?.alias
        ?.trim();

    const identifier =
      row.bank_account
        ?.account_identifier
        ?.trim();

    if (
      alias &&
      identifier
    ) {

      return (
        `${alias} · ${identifier}`
      );
    }

    if (alias) {
      return alias;
    }

    if (identifier) {
      return identifier;
    }

    return 'Sin cuenta';
  }


  private getMovementStatusLabel(
    status:
      string |
      null |
      undefined,
  ): string {

    switch (status) {

      case 'unmatched':
        return 'Sin conciliar';

      case 'partially_matched':
        return 'Parcial';

      case 'matched':
        return 'Conciliado';

      case 'manually_closed':
        return 'Cerrado manualmente';

      case 'cancelled':
        return 'Cancelado';

      default:
        return (
          status ||
          'Sin estatus'
        );
    }
  }


  private getReceivableStatusLabel(
    status:
      entity.TreasuryAccountsReceivableFinancialStatus,
  ): string {

    switch (status) {

      case 'partial':
        return 'Parcial';

      case 'collected':
        return 'Cobrada';

      case 'pending':
      default:
        return 'Pendiente';
    }
  }


  /**
   * No mantenemos un catálogo paralelo
   * hardcodeado de clasificaciones.
   *
   * Solo convertimos el código recibido
   * por backend a una etiqueta legible.
   */
  private getClassificationLabel(
    classification:
      string |
      null |
      undefined,
  ): string {

    if (
      !classification
        ?.trim()
    ) {

      return 'Sin clasificación';
    }

    const normalized =
      classification
        .trim()
        .replace(
          /_/g,
          ' ',
        );

    return (
      normalized
        .charAt(
          0,
        )
        .toUpperCase() +
      normalized.slice(
        1,
      )
    );
  }


  private removeClassificationSelection(id: string): void {
    const key = String(id);
    if (!this.selectedClassificationMovements().has(key)) return;
    const next = new Map(this.selectedClassificationMovements());
    next.delete(key);
    this.selectedClassificationMovements.set(next);
    this.availableInflowRows = this.availableInflowRows.map(row =>
      String(row.id) === key ? { ...row, classification_selected: false } : row,
    );
  }

  get classificationSelectionOutsidePageCount(): number {
    const visibleIds = new Set(this.availableInflowRows.map(row => String(row.id)));
    return this.selectedClassificationRows().filter(row => !visibleIds.has(String(row.id))).length;
  }

  private syncVisibleClassifications(): void {
    const selected = new Map(this.selectedClassificationMovements());
    if (!selected.size) return;
    for (const row of this.availableInflowRows) {
      const id = String(row.id);
      if (!selected.has(id)) continue;
      if (row.status !== 'unmatched') {
        selected.delete(id);
      } else {
        row.classification_selected = true;
        selected.set(id, row);
      }
    }
    this.selectedClassificationMovements.set(selected);
  }

  private toggleClassificationSelection(
    row:
      TreasuryAvailableInflowTableRow,
  ): void {

    if (
      this.loadingClassification() || this.loadingInflows() ||
      !row?.id ||
      row.status !== 'unmatched'
    ) {
      return;
    }

    const movementId =
      String(
        row.id,
      );

    const isSelected =
      this
        .selectedClassificationMovements()
        .has(
          movementId,
        );

    this
      .selectedClassificationMovements
      .update(
        (current) => {

          const next =
            new Map(
              current,
            );

          if (
            isSelected
          ) {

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

    this.availableInflowRows =
      this.availableInflowRows.map(
        (
          movement,
        ) => {

          if (
            String(
              movement.id,
            ) !==
            movementId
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


  clearClassificationSelection():
    void {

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
          TreasuryAvailableInflowTableRow
        >(),
      );

    this.availableInflowRows =
      this.availableInflowRows.map(
        (
          movement,
        ) => ({
          ...movement,

          classification_selected:
            false,
        }),
      );
  }

  openBulkClassificationModal():
    void {

    if (
      this.loadingClassification() || this.loadingInflows()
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
        (
          movement,
        ) =>
          String(
            movement.id,
          ),
      );

    this.dialogService
      .open(
        ModalAccountsReceivableBulkClassification,
        modalData,
        'medium',
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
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

          const selectedCollectionMovement =
            this.selectedMovement();

          if (
            selectedCollectionMovement &&
            movementIds.includes(
              String(
                selectedCollectionMovement.id,
              ),
            )
          ) {

            this.clearCollectionSelection();
          }

          this.clearClassificationSelection();

          this.loadAvailableInflows();
        },
      );
  }

  confirmSelectedClassifications():
    void {

    if (
      this.loadingClassification() || this.loadingInflows() ||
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
        (
          row,
        ) =>
          String(
            row.id,
          ),
      );

    this.loadingClassification.set(
      true,
    );

    this.accountsReceivableService
      .confirmBankMovementsClassification({
        movement_ids:
          movementIds,

        reason:
          'Clasificaciones revisadas y confirmadas de forma masiva desde Cuentas por cobrar.',
      })
      .pipe(
        finalize(
          () =>
            this
              .loadingClassification
              .set(
                false,
              ),
        ),
      )
      .subscribe({

        next: (
          response,
        ) => {

          if (
            !response?.success
          ) {
            return;
          }

          const selectedCollectionMovement =
            this.selectedMovement();

          if (
            selectedCollectionMovement &&
            movementIds.includes(
              String(
                selectedCollectionMovement.id,
              ),
            )
          ) {
            this.clearCollectionSelection();
          }

          this.clearClassificationSelection();

          this.loadAvailableInflows();
        },

        error: (
          error:
            unknown,
        ) => {

          console.error(
            'Error confirmando clasificaciones masivas de entradas:',
            error,
          );
        },
      });
  }

  openMovementHistory(
    movement:
      TreasuryAvailableInflowTableRow,
  ): void {

    if (
      !movement?.id
    ) {
      return;
    }

    const modalData:
      entity.TreasuryReceivableBankMovementHistoryModalData = {

      movement_id:
        String(
          movement.id,
        ),
    };

    this.dialogService
      .open(
        ModalReceivableMovementHistory,
        modalData,
        'large',
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((changed: boolean | undefined) => {
        if (!changed) return;
        this.clearCollectionSelection();
        this.reloadCollectionTables();
      });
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
}