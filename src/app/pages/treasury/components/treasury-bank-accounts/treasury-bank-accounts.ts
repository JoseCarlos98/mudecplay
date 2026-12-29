import { CommonModule } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { finalize, forkJoin } from 'rxjs';

// Angular Material
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';

// UI compartidos
import { ModuleHeader } from '../../../../shared/ui/module-header/module-header';
import { ModuleHeaderConfig } from '../../../../shared/ui/module-header/interfaces/module-header-interface';
import { DataTable } from '../../../../shared/ui/data-table/data-table';
import {
  ColumnsConfig,
  ColumnVariant,
  DataTableActionEvent,
  DataTableActionPopover,
  DataTableExtraAction,
  DataTableSortEvent,
} from '../../../../shared/ui/data-table/interfaces/table-interfaces';
import { InputField } from '../../../../shared/ui/input-field/input-field';
import { InputSelect } from '../../../../shared/ui/input-select/input-select';
import { SearchMultiSelect } from '../../../../shared/ui/autocomplete-multiple/autocomplete-multiple';
import { BtnsSection } from '../../../../shared/ui/btns-section/btns-section';
import { LoadingOverlay } from '../../../../shared/ui/loading-overlay/loading-overlay';

// Servicios
import { LocalStorageService } from '../../../../shared/services/local-storage.service';
import { TreasuryService } from '../../services/treasury.service';

// Interfaces
import { Catalog } from '../../../../shared/interfaces/general-interfaces';
import * as entity from '../../interfaces/treasury.interfaces';
import { CatalogsService } from '../../../../shared/services/catalogs.service';
import { DialogService } from '../../../../shared/services/dialog.service';
import { PermissionsService } from '../../../../auth/services/permissions.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ModalBankAccountStatus, ModalBankAccountStatusData } from './components/modal-bank-account-status/modal-bank-account-status';
import { TreasuryBankAccountForm } from './components/treasury-bank-account-form/treasury-bank-account-form';

// =========================================================
// TESORERÍA: CUENTAS BANCARIAS - CONSTANTES
// =========================================================

const TREASURY_BANK_ACCOUNTS_FILTERS_KEY =
  'mp_treasury_bank_accounts_filters_v1';

const ACTIVE_STATUS_OPTIONS: Catalog[] = [
  { id: 'true', name: 'Activas' },
  { id: 'false', name: 'Inactivas' },
];

const COLUMNS_CONFIG:
  ColumnsConfig[] = [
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
      key: 'account_identifier',
      label: 'Cuenta / Identificador',

      sortable: true,
      sortKey: 'account_identifier',
    },

    {
      key: 'alias_display',
      label: 'Alias',

      sortable: true,
      sortKey: 'alias',
    },

    {
      key: 'currency',
      label: 'Moneda',
      type: 'chip',
      typeVariant: 'chip-neutral',

      sortable: true,
      sortKey: 'currency',
    },

    {
      key: 'is_active_label',
      label: 'Estatus',
      type: 'chip',

      sortable: true,
      sortKey: 'status',

      variantResolver: (
        row:
          entity.TreasuryBankAccountTableRow,
      ) =>
        resolveBankAccountStatusVariant(
          row,
        ),
    },

    {
      key: 'created_at_date',
      label: 'Fecha de alta',
      type: 'date',

      sortable: true,
      sortKey: 'created_at',
    },
  ];

function resolveBankAccountStatusVariant(
  row: entity.TreasuryBankAccountTableRow,
): ColumnVariant {
  return row.is_active ? 'chip-success' : 'chip-danger';
}

const DISPLAYED_COLUMNS: string[] = [
  ...COLUMNS_CONFIG.map((column) => column.key),
  'actions',
];

const HEADER_CONFIG: ModuleHeaderConfig = {
  help: {
    title: '¿Cómo funciona este módulo?',
    message: 'Configura las cuentas bancarias utilizadas en Tesorería.',
    items: [
      'Las cuentas activas pueden utilizarse para importar movimientos.',
      'Si una cuenta tiene movimientos o importaciones, solo puedes editar alias, moneda y estatus; no puedes eliminarla.',
      'Solo Administración General puede eliminar cuentas sin historial. Desactivar conserva los registros existentes.',
    ],
    kind: 'info',
  },
  showNew: true,
};

// Compatibilidad con la versión anterior de los filtros persistidos.
type StoredBankAccountFilters = Partial<entity.TreasuryBankAccountUiFilters> & {
  company_id?: Catalog | number | string | null;
  bank_id?: Catalog | number | string | null;
};

type TreasuryBankAccountTableExtraAction =
  DataTableExtraAction<entity.TreasuryBankAccountTableRow>;

@Component({
  selector: 'app-treasury-bank-accounts',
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
  templateUrl: './treasury-bank-accounts.html',
  styleUrl: './treasury-bank-accounts.scss',
})
export class TreasuryBankAccounts implements OnInit {
  // =========================================================
  // INYECCIONES
  // =========================================================

  private readonly treasuryService = inject(TreasuryService);
  private readonly catalogsService = inject(CatalogsService);
  private readonly fb = inject(FormBuilder);
  private readonly storage = inject(LocalStorageService);
  private readonly dialogService = inject(DialogService);
  private readonly permissions = inject(PermissionsService);
  private readonly snackBar = inject(MatSnackBar);
  // =========================================================
  // CONFIG UI
  // =========================================================

  readonly columnsConfig = COLUMNS_CONFIG;
  readonly displayedColumns = DISPLAYED_COLUMNS;
  readonly headerConfig = HEADER_CONFIG;

  readonly activeStatusOptions = ACTIVE_STATUS_OPTIONS;

  readonly loadingTable = signal(false);
  sorts:
    entity.TreasurySortItem[] = [];

  companyOptions: Catalog[] = [];
  bankOptions: Catalog[] = [];

  // =========================================================
  // ESTADO / DATA
  // =========================================================

  filters: entity.TreasuryBankAccountFilters = {
    company_ids: [],
    bank_ids: [],
    search: '',
    is_active: null,
    sorts: [],
  };

  treasuryBankAccountsTableData: entity.TreasuryBankAccountTableRow[] = [];

  formFilters = this.fb.group({
    search: this.fb.control<string>(''),
    companies: this.fb.control<Catalog[]>([], { nonNullable: true }),
    banks: this.fb.control<Catalog[]>([], { nonNullable: true }),
    is_active: this.fb.control<'true' | 'false' | ''>(''),
  });

  readonly extraActions: TreasuryBankAccountTableExtraAction[] = [
    {
      type: 'editBankAccount',
      icon: 'edit',
      tooltip: () => 'Editar cuenta bancaria',
      visible: () => true,
      disabled: () => false,
    },
    {
      type: 'deactivateBankAccount',
      icon: 'toggle_off',
      tooltip: (row) => this.getDeactivateTooltip(row),
      popoverContent: (row) => this.getDeactivatePopover(row),
      visible: (row) => !!row.is_active,
      disabled: () => false,
    },
    {
      type: 'activateBankAccount',
      icon: 'toggle_on',
      tooltip: () => 'Reactivar cuenta bancaria',
      visible: (row) => !row.is_active,
      disabled: () => false,
    },
    {
      type: 'deleteBankAccount',
      icon: 'delete',
      visible: () => this.permissions.isAdmin(),
      tooltip: (row) => this.getDeleteTooltip(row),
      popoverContent: (row) => this.getDeletePopover(row),
      disabled: (row) => !this.canDeleteBankAccount(row),
    },
  ];

  // =========================================================
  // CICLO DE VIDA
  // =========================================================

  ngOnInit(): void {
    this.loadInitialData();
  }

  // =========================================================
  // GETTERS UI
  // =========================================================

  get hasActiveFilters(): boolean {
    const form = this.formFilters.getRawValue();

    // Limpiar también debe estar disponible cuando se quitaron valores en el
    // formulario, pero todavía hay filtros aplicados a la tabla.
    return !!(
      form.search?.trim() ||
      form.companies.length ||
      form.banks.length ||
      form.is_active ||
      this.filters.search?.trim() ||
      this.filters.company_ids?.length ||
      this.filters.bank_ids?.length ||
      this.filters.is_active != null ||
      this.sorts.length
    );
  }

  // =========================================================
  // CARGA INICIAL
  // =========================================================

  private loadInitialData(): void {
    this.loadingTable.set(true);

    forkJoin({
      companies: this.catalogsService.treasuryCompaniesCatalog(),
      banks: this.catalogsService.treasuryBanksCatalog(),
    }).subscribe({
      next: ({ companies, banks }) => {
        this.companyOptions = companies ?? [];
        this.bankOptions = banks ?? [];

        // Importante:
        // Se apaga antes de restaurar/cargar la tabla, porque loadBankAccounts()
        // trae una protección: if (this.loadingTable()) return;
        this.loadingTable.set(false);

        this.restoreFiltersFromStorage();
      },
      error: (err) => {
        this.loadingTable.set(false);
        console.error('Error cargando catálogos de Tesorería:', err);
      },
    });
  }

  // =========================================================
  // ORDENAMIENTO
  // =========================================================

  onSortChange(
    event:
      DataTableSortEvent,
  ): void {

    this.sorts = [
      ...event.sorts,
    ];

    this.filters = {
      ...this.filters,

      sorts: [
        ...this.sorts,
      ],
    };

    this.saveFiltersToStorage();

    this.loadBankAccounts();
  }

  // =========================================================
  // FILTROS + BÚSQUEDA
  // =========================================================

  searchWithFilters(): void {
    const value = this.formFilters.getRawValue();
    const uiState: entity.TreasuryBankAccountUiFilters = {
      search: value.search?.trim() || '',
      company_ids: this.normalizeFilterIds(value.companies),
      bank_ids: this.normalizeFilterIds(value.banks),
      is_active: value.is_active || '',
      sorts: [...this.sorts],
    };

    this.filters = this.buildBackendFiltersFromUi(uiState);
    this.saveFiltersToStorage(uiState);
    this.loadBankAccounts();
  }

  clearAllAndSearch(): void {
    this.formFilters.reset({
      search: '',
      companies: [],
      banks: [],
      is_active: '',
    }, { emitEvent: false });

    this.sorts = [];
    this.filters = {
      company_ids: [],
      bank_ids: [],
      search: '',
      is_active: null,
      sorts: [],
    };

    this.storage.removeItem(TREASURY_BANK_ACCOUNTS_FILTERS_KEY);
    this.loadBankAccounts();
  }

  loadBankAccounts(): void {
    if (this.loadingTable()) return;

    this.loadingTable.set(true);

    this.treasuryService
      .getBankAccounts(this.filters)
      .pipe(finalize(() => this.loadingTable.set(false)))
      .subscribe({
        next: (response) => {
          this.treasuryBankAccountsTableData = (response ?? []).map((row) =>
            this.mapBankAccountRow(row),
          );
        },
        error: (err) => {
          console.error('Error cargando cuentas bancarias:', err);
        },
      });
  }

  private buildBackendFiltersFromUi(
    ui: entity.TreasuryBankAccountUiFilters,
  ): entity.TreasuryBankAccountFilters {
    return {
      search: ui.search?.trim() || '',
      company_ids: this.normalizeFilterIds(ui.company_ids),
      bank_ids: this.normalizeFilterIds(ui.bank_ids),
      is_active: ui.is_active === 'true' ? true :
        ui.is_active === 'false' ? false : null,
      sorts: [...(ui.sorts ?? [])],
    };
  }

  private mapBankAccountRow(
    row: entity.TreasuryBankAccount,
  ): entity.TreasuryBankAccountTableRow {
    const isActive = Boolean(row.is_active ?? row.isActive ?? false);

    const hasMovementsOrFiles = Boolean(
      row.has_movements_or_files ?? row.hasMovementsOrFiles ?? false,
    );

    const identityLocked = Boolean(
      row.identity_locked ?? row.identityLocked ?? hasMovementsOrFiles,
    );

    return {
      ...row,
      account_identifier:
        row.account_identifier ?? row.accountIdentifier ?? 'Sin cuenta',
      alias_display: row.alias?.trim() || 'Sin alias',
      currency: row.currency || 'MXN',
      is_active: isActive,
      is_active_label: isActive ? 'Activa' : 'Inactiva',

      has_movements_or_files: hasMovementsOrFiles,
      identity_locked: identityLocked,

      company_name: row.company?.name ?? 'Sin empresa',
      bank_name: row.bank?.name ?? 'Sin banco',
      bank_parser_code: row.bank?.parser_code ?? '',
      created_at_date: row.created_at ?? row.createdAt ?? null,
    };
  }

  // =========================================================
  // ACCIONES HEADER
  // =========================================================

  onHeaderAction(action: string): void {
    switch (action) {
      case 'new':
        this.openCreateBankAccountForm();
        break;

      default:
        break;
    }
  }

  private openCreateBankAccountForm(): void {
    const data: entity.TreasuryBankAccountFormData = {
      mode: 'create',
      bankAccount: null,
    };

    this.dialogService
      .open(TreasuryBankAccountForm, data, 'small')
      .afterClosed()
      .subscribe((result) => {
        if (result) {
          this.loadBankAccounts();
        }
      });
  }

  private openEditBankAccountForm(
    row: entity.TreasuryBankAccountTableRow,
  ): void {
    if (!row?.id) return;

    const data: entity.TreasuryBankAccountFormData = {
      mode: 'edit',
      bankAccount: row,
    };

    this.dialogService
      .open(TreasuryBankAccountForm, data, 'small')
      .afterClosed()
      .subscribe((result) => {
        if (result) {
          this.loadBankAccounts();
        }
      });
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
  // ACCIONES TABLA
  // =========================================================

  onTableAction(
    ev: DataTableActionEvent<entity.TreasuryBankAccountTableRow>,
  ): void {
    switch (ev.type) {
      case 'editBankAccount':
        this.openEditBankAccountForm(ev.row);
        break;

      case 'deactivateBankAccount':
        this.deactivateBankAccount(ev.row);
        break;

      case 'activateBankAccount':
        this.activateBankAccount(ev.row);
        break;

      case 'deleteBankAccount':
        this.onDeleteBankAccount(ev.row);
        break;

      default:
        break;
    }
  }

  // =========================================================
  // ACCIONES TABLA: ELIMINAR CUENTA BANCARIA
  // =========================================================

  private onDeleteBankAccount(
    row: entity.TreasuryBankAccountTableRow,
  ): void {
    if (!row?.id || !this.permissions.isAdmin()) return;

    if (!this.canDeleteBankAccount(row)) {
      this.showLocalError(
        'Esta cuenta ya tiene importaciones o movimientos. Puedes desactivarla para conservar el historial.',
      );

      return;
    }

    this.dialogService
      .confirm({
        size: 'mini',
        title: 'Eliminar cuenta bancaria',
        variant: 'danger',
        message: `¿Quieres eliminar la cuenta bancaria "${row.alias_display}" (${row.account_identifier})? Esta acción no se puede deshacer.`,
        confirmText: 'Eliminar',
        cancelText: 'Cancelar',
      })
      .subscribe((confirmed) => {
        if (!confirmed || !this.canDeleteBankAccount(row) || this.loadingTable()) return;

        this.loadingTable.set(true);

        this.treasuryService
          .deleteBankAccount(row.id)
          .subscribe({
            next: (response) => {
              if (response?.success !== false) {
                // Importante:
                // apagar antes de recargar, porque loadBankAccounts()
                // tiene guard: if (this.loadingTable()) return;
                this.loadingTable.set(false);
                this.loadBankAccounts();
                return;
              }

              this.loadingTable.set(false);
              this.showLocalError(response.message || 'No se pudo eliminar la cuenta bancaria.');
            },
            error: (err) => {
              this.loadingTable.set(false);

              console.error('Error eliminando cuenta bancaria:', err);

              // El interceptor ya muestra el mensaje del backend en el toast.
            },
          });
      });
  }

  private canDeleteBankAccount(
    row: entity.TreasuryBankAccountTableRow,
  ): boolean {
    if (!row?.id || !this.permissions.isAdmin()) return false;

    return !Boolean(row.has_movements_or_files || row.identity_locked);
  }

  private getDeleteTooltip(
    row: entity.TreasuryBankAccountTableRow,
  ): string {

    if (this.canDeleteBankAccount(row)) {
      return 'Eliminar cuenta bancaria';
    }

    return 'No se puede eliminar';
  }

  private getDeletePopover(
    row: entity.TreasuryBankAccountTableRow,
  ): DataTableActionPopover | null {
    if (this.canDeleteBankAccount(row)) return null;

    return {
      title: 'No disponible',
      message: null,
      items: [
        'Esta cuenta ya tiene importaciones o movimientos bancarios relacionados.',
        'Para conservar el historial, puedes desactivarla en lugar de eliminarla.',
      ],
      kind: 'warning',
    };
  }

  private getDeactivateTooltip(
    row: entity.TreasuryBankAccountTableRow,
  ): string {
    return row.is_active ? 'Desactivar cuenta bancaria' : '';
  }

  private getDeactivatePopover(
    row: entity.TreasuryBankAccountTableRow,
  ): DataTableActionPopover | null {
    if (row.is_active) return null;

    return {
      title: 'No disponible',
      message: null,
      items: ['Esta cuenta bancaria ya está inactiva.'],
      kind: 'warning',
    };
  }

  // =========================================================
  // LOCAL STORAGE
  // =========================================================

  private restoreFiltersFromStorage(): void {
    const saved = this.storage.getItem<StoredBankAccountFilters>(
      TREASURY_BANK_ACCOUNTS_FILTERS_KEY,
    );

    if (!saved) {
      this.sorts = [];
      this.loadBankAccounts();
      return;
    }

    this.sorts = Array.isArray(saved.sorts) ? [...saved.sorts] : [];

    // Si existe el nuevo arreglo (incluso vacío), prevalece sobre el legado.
    const uiState: entity.TreasuryBankAccountUiFilters = {
      search: typeof saved.search === 'string' ? saved.search : '',
      company_ids: this.normalizeFilterIds(saved.company_ids ?? saved.company_id),
      bank_ids: this.normalizeFilterIds(saved.bank_ids ?? saved.bank_id),
      is_active: saved.is_active === 'true' || saved.is_active === 'false'
        ? saved.is_active : '',
      sorts: [...this.sorts],
    };

    this.formFilters.patchValue({
      search: uiState.search,
      companies: this.restoreCatalogSelections(
        uiState.company_ids, this.companyOptions, 'Empresa',
      ),
      banks: this.restoreCatalogSelections(
        uiState.bank_ids, this.bankOptions, 'Banco',
      ),
      is_active: uiState.is_active,
    }, { emitEvent: false });

    this.filters = this.buildBackendFiltersFromUi(uiState);
    this.saveFiltersToStorage(uiState);
    this.loadBankAccounts();
  }

  private saveFiltersToStorage(
    state?: entity.TreasuryBankAccountUiFilters,
  ): void {
    // Al ordenar se persisten los filtros aplicados, no los cambios
    // pendientes del formulario que todavía no se han buscado.
    const applied = state ?? {
      search: this.filters.search ?? '',
      company_ids: this.filters.company_ids ?? [],
      bank_ids: this.filters.bank_ids ?? [],
      is_active: this.filters.is_active === true ? 'true' :
        this.filters.is_active === false ? 'false' : '',
      sorts: [...this.sorts],
    };

    this.storage.setItem(TREASURY_BANK_ACCOUNTS_FILTERS_KEY, applied);
  }

  private deactivateBankAccount(
    row: entity.TreasuryBankAccountTableRow,
  ): void {
    if (!row?.id || !row.is_active) return;

    this.openBankAccountStatusModal(row, 'deactivate');
  }

  private activateBankAccount(
    row: entity.TreasuryBankAccountTableRow,
  ): void {
    if (!row?.id || row.is_active) return;

    this.openBankAccountStatusModal(row, 'activate');
  }

  private openBankAccountStatusModal(
    row: entity.TreasuryBankAccountTableRow,
    mode: 'activate' | 'deactivate',
  ): void {
    const data: ModalBankAccountStatusData = {
      mode,
      bankAccount: row,
    };

    this.dialogService
      .open(ModalBankAccountStatus, data, 'mini', { width: '430px' })
      .afterClosed()
      .subscribe((result) => {
        if (result) {
          this.loadBankAccounts();
        }
      });
  }



  // =========================================================
  // HELPERS
  // =========================================================
  private showLocalError(message: string): void {
    // Solo para validaciones locales o respuestas success:false sin error HTTP.
    this.snackBar.open(message, '', {
      horizontalPosition: 'end', verticalPosition: 'top', duration: 6000,
      panelClass: ['snackbar-error'],
    });
  }

  private normalizeFilterIds(value: unknown): number[] {
    const values = Array.isArray(value) ? value : [value];

    return [...new Set(values.flatMap((item) => {
      const raw = item && typeof item === 'object' && 'id' in item
        ? item.id : item;
      if (typeof raw !== 'number' &&
          (typeof raw !== 'string' || !/^\s*\d+\s*$/.test(raw))) {
        return [];
      }

      const id = Number(raw);
      return Number.isSafeInteger(id) && id > 0 && id <= 4294967295
        ? [id] : [];
    }))];
  }

  private restoreCatalogSelections(
    ids: number[], options: Catalog[], label: string,
  ): Catalog[] {
    // Conservar el filtro si una opción ya no está disponible en el catálogo.
    // Evita ampliar silenciosamente los resultados al regresar al módulo.
    const byId = new Map(options.map((option) => [Number(option.id), option]));
    return ids.map((id) => byId.get(id) ?? {
      id,
      name: `${label} #${id} (no disponible)`,
    });
  }
}