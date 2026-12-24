import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { finalize } from 'rxjs';

// Angular Material
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';

// UI compartidos
import { ModuleHeader } from '../../shared/ui/module-header/module-header';
import { ModuleHeaderConfig } from '../../shared/ui/module-header/interfaces/module-header-interface';
import { DataTable } from '../../shared/ui/data-table/data-table';
import {
  ColumnsConfig,
  DataTableActionEvent,
  DataTableSortEvent,
} from '../../shared/ui/data-table/interfaces/table-interfaces';
import { InputField } from '../../shared/ui/input-field/input-field';
import { BtnsSection } from '../../shared/ui/btns-section/btns-section';
import { LoadingOverlay } from '../../shared/ui/loading-overlay/loading-overlay';

// Servicios
import { DialogService } from '../../shared/services/dialog.service';
import { LocalStorageService } from '../../shared/services/local-storage.service';

// Interfaces
import { PaginatedResponse } from '../../shared/interfaces/general-interfaces';
import * as entity from './interfaces/employee-area-interfaces';

// Modal y service
import { EmployeeAreaModal } from './components/employee-area-modal/employee-area-modal';
import { EmployeeAreasService } from './services/employee-areas.service';

const EMPLOYEE_AREA_FILTERS_KEY = 'mp_employee_area_filters_v1';

const COLUMNS_CONFIG: ColumnsConfig[] = [
  {
    key: 'name',
    label: 'Nombre',
    sortable: true,
    sortKey: 'name',
  },
];

const DISPLAYED_COLUMNS: string[] = [
  ...COLUMNS_CONFIG.map((c) => c.key),
  'actions',
];

const HEADER_CONFIG: ModuleHeaderConfig = {
  help: {
    title: '¿Cómo funciona este módulo?',
    message: 'Catálogo utilizado al asignar el área laboral de cada empleado.',
    items: [
      'No se permiten áreas de empleado activas con el mismo nombre.',
    ],
    kind: 'info',
  },
  showNew: true,
};

@Component({
  selector: 'app-employee-areas',
  imports: [
    CommonModule,
    ModuleHeader,
    DataTable,
    BtnsSection,
    InputField,
    LoadingOverlay,

    MatPaginatorModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    MatTableModule,
    MatButtonModule,

    FormsModule,
    ReactiveFormsModule,
  ],
  templateUrl: './employee-areas.html',
  styleUrl: './employee-areas.scss',
})
export class EmployeeAreas implements OnInit {
  private readonly employeeAreasService = inject(EmployeeAreasService);
  private readonly dialogService = inject(DialogService);
  private readonly fb = inject(FormBuilder);
  private readonly storage = inject(LocalStorageService);

  readonly columnsConfig = COLUMNS_CONFIG;
  readonly displayedColumns = DISPLAYED_COLUMNS;
  readonly headerConfig = HEADER_CONFIG;
  readonly loadingTable = signal(false);

  sorts: entity.EmployeeAreaSortItem[] = [];

  filters: entity.FiltersEmployeeArea = {
    page: 1,
    limit: 5,
    sorts: [],
  };

  employeeAreasTableData!: PaginatedResponse<entity.EmployeeAreaResponseDto>;

  formFilters = this.fb.group({
    name: this.fb.control<string>(''),
  });

  ngOnInit(): void {
    this.restoreFiltersFromStorage();
  }

  private buildBackendFiltersFromUi(
    ui: entity.EmployeeAreaUiFilters,
  ): entity.FiltersEmployeeArea {
    return {
      page: ui.page,
      limit: ui.limit,
      name: ui.name?.trim() || '',
      sorts: [...(ui.sorts ?? [])],
    };
  }

  searchWithFilters(): void {
    const value = this.formFilters.getRawValue();

    const uiState: entity.EmployeeAreaUiFilters = {
      name: value.name?.trim() || '',
      page: 1,
      limit: this.filters.limit,
      sorts: [...this.sorts],
    };

    this.filters = this.buildBackendFiltersFromUi(uiState);
    this.saveFiltersToStorage(uiState);
    this.loadEmployeeAreas();
  }

  onSortChange(event: DataTableSortEvent): void {
    this.sorts = [...event.sorts];

    this.filters = {
      ...this.filters,
      page: 1,
      sorts: [...this.sorts],
    };

    this.saveFiltersToStorage();
    this.loadEmployeeAreas();
  }

  loadEmployeeAreas(): void {
    if (this.loadingTable()) return;

    this.loadingTable.set(true);

    this.employeeAreasService
      .getEmployeeAreas(this.filters)
      .pipe(finalize(() => this.loadingTable.set(false)))
      .subscribe({
        next: (response: PaginatedResponse<entity.EmployeeAreaResponseDto>) => {
          this.employeeAreasTableData = response;
        },
        error: (err) =>
          console.error('Error al cargar áreas de empleado:', err),
      });
  }

  onPageChange(event: PageEvent): void {
    this.filters.page = event.pageIndex + 1;
    this.filters.limit = event.pageSize;

    this.saveFiltersToStorage();
    this.loadEmployeeAreas();
  }

  onHeaderAction(action: string): void {
    switch (action) {
      case 'new':
        this.employeeAreaModal();
        break;
    }
  }

  onBtnsSectionAction(action: string): void {
    switch (action) {
      case 'search':
        this.searchWithFilters();
        break;

      case 'clean':
        this.clearAllAndSearch();
        break;
    }
  }

  onTableAction(
    ev: DataTableActionEvent<entity.EmployeeAreaResponseDto>,
  ): void {
    switch (ev.type) {
      case 'edit':
        this.employeeAreaModal(ev.row);
        break;

      case 'delete':
        this.onDelete(ev.row);
        break;
    }
  }

  onDelete(employeeArea: entity.EmployeeAreaResponseDto): void {
    this.dialogService
      .confirm({
        message: `¿Quieres eliminar el área de empleado:\n"${employeeArea.name.trim()}"?`,
        confirmText: 'Eliminar',
        cancelText: 'Cancelar',
        size: 'mini',
      })
      .subscribe((confirmed) => {
        if (!confirmed) return;

        this.employeeAreasService.remove(employeeArea.id).subscribe({
          next: () => this.loadEmployeeAreas(),
          error: (err) =>
            console.error('Error al eliminar área de empleado:', err),
        });
      });
  }

  get hasActiveFilters(): boolean {
    const form = this.formFilters.getRawValue();

    return !!(
      form.name?.trim() ||
      this.sorts.length > 0
    );
  }

  clearAllAndSearch(): void {
    this.formFilters.reset(
      {
        name: '',
      },
      {
        emitEvent: false,
      },
    );

    this.sorts = [];

    this.filters = {
      page: 1,
      limit: this.filters.limit,
      name: '',
      sorts: [],
    };

    this.storage.removeItem(EMPLOYEE_AREA_FILTERS_KEY);
    this.loadEmployeeAreas();
  }

  employeeAreaModal(
    employeeArea?: entity.EmployeeAreaResponseDto,
  ): void {
    this.dialogService
      .open(
        EmployeeAreaModal,
        employeeArea ? employeeArea : null,
        'mini',
      )
      .afterClosed()
      .subscribe((result) => {
        if (result) {
          this.loadEmployeeAreas();
        }
      });
  }

  private restoreFiltersFromStorage(): void {
    const saved =
      this.storage.getItem<entity.EmployeeAreaUiFilters>(
        EMPLOYEE_AREA_FILTERS_KEY,
      );

    if (!saved) {
      this.sorts = [];
      this.searchWithFilters();
      return;
    }

    this.sorts = [...(saved.sorts ?? [])];

    this.formFilters.patchValue(
      {
        name: saved.name ?? '',
      },
      {
        emitEvent: false,
      },
    );

    this.filters = this.buildBackendFiltersFromUi({
      ...saved,
      name: saved.name ?? '',
      page: saved.page ?? 1,
      limit: saved.limit ?? this.filters.limit,
      sorts: [...this.sorts],
    });

    this.loadEmployeeAreas();
  }

  private saveFiltersToStorage(
    state?: entity.EmployeeAreaUiFilters,
  ): void {
    if (!state) {
      const value = this.formFilters.getRawValue();

      state = {
        name: value.name?.trim() || '',
        page: this.filters.page,
        limit: this.filters.limit,
        sorts: [...this.sorts],
      };
    }

    this.storage.setItem(
      EMPLOYEE_AREA_FILTERS_KEY,
      state,
    );
  }
}