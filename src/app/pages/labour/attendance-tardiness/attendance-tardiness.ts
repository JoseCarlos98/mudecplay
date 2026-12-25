import { consumePayrollIncident } from '../payroll/utils/payroll-incident-route';
import { Component, DestroyRef, OnInit, inject, signal, computed } from '@angular/core';

import { CommonModule } from '@angular/common';

import { FormBuilder, ReactiveFormsModule } from '@angular/forms';

import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';

import { EMPTY, finalize, switchMap, catchError, Subscription } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { isArrivalTime } from '../helpers/arrival-time.helper';
import { todayInMexicoCity } from '../employees/interfaces/employee-vacation-preview.helper';

import { ActivatedRoute, Router } from '@angular/router';

import { InputDate } from '../../../shared/ui/input-date/input-date';
import type { DateRangeValue } from '../../../shared/ui/input-date/input-date';
import { SearchMultiSelect } from '../../../shared/ui/autocomplete-multiple/autocomplete-multiple';
import { PageTabsComponent } from '../../../shared/ui/page-tabs/page-tabs';
import type { PageTab } from '../../../shared/ui/page-tabs/page-tabs';
import type { Catalog } from '../../../shared/interfaces/general-interfaces';
import {
  arrivalDayRange, arrivalStatusForGroup, normalizeArrivalEmployees,
  normalizeArrivalIds, restoreArrivalFilters, validateArrivalDateRange,
} from './interfaces/attendance-tardiness-filter.helper';

import { ModuleHeaderConfig } from '../../../shared/ui/module-header/interfaces/module-header-interface';

import {

  ColumnsConfig,

  DataTableActionEvent,

  DataTableActionPopover,

  DataTableExtraAction,

  DataTableSortEvent,

} from '../../../shared/ui/data-table/interfaces/table-interfaces';

import { ModuleHeader } from '../../../shared/ui/module-header/module-header';

import { DataTable } from '../../../shared/ui/data-table/data-table';

import { BtnsSection } from '../../../shared/ui/btns-section/btns-section';

import {

  InputSelect,

  SelectCatalogOption,

} from '../../../shared/ui/input-select/input-select';

import { LoadingOverlay } from '../../../shared/ui/loading-overlay/loading-overlay';

import { LocalStorageService } from '../../../shared/services/local-storage.service';

import { DialogService } from '../../../shared/services/dialog.service';


import * as entity from './interfaces/attendance-tardiness.interfaces';

import { AttendanceTardinessService } from './services/attendance-tardiness.service';

import {

  MarkAttendanceModalData,

  MarkAttendanceModalResult,

  MarkAttendanceMode,

  ModalMarkAttendance,

} from './components/modal-mark-attendance/modal-mark-attendance';

import {
  ModalEditTardiness,
  EditTardinessModalData,
  EditTardinessModalResult,
} from './components/modal-edit-tardiness/modal-edit-tardiness';

const ATTENDANCE_TARDINESS_FILTERS_KEY = 'mp_attendance_tardiness_filters_v2';
const LEGACY_ARRIVAL_FILTERS_KEY = 'mp_attendance_tardiness_filters_v1';

const HEADER_CONFIG: ModuleHeaderConfig = {
  help: {
    title: '¿Cómo funcionan las llegadas y retardos?',
    message: 'Consulta llegadas por jornada dentro del rango y los filtros seleccionados.',
    items: [
      'Los contadores muestran jornadas, no empleados únicos. Respetan fecha, empleados y áreas, independientemente del estatus seleccionado.',
      'Pendientes muestra jornadas sin llegada registrada. Confirmados incluye las llegadas registradas y los descansos programados.',
      'El retardo se calcula con el horario de entrada vigente de la jornada y su tolerancia. Editar solamente el retardo no cambia la hora de llegada.',
    ],
    kind: 'info',
  },

  showNew: false,

  showUploadXml: false,

  uploadButton: {

    label: 'Importar reloj checador',

    icon: 'file_upload',

    action: 'importClock',

    roles: ['LLEGADAS_RETARDOS_EDITOR'],

  },

};

const COLUMNS_CONFIG: ColumnsConfig[] = [

  {

    key: 'employee_name',

    label: 'Empleado',

    sortable: true,

    sortKey: 'employee_name',

  },

  {

    key: 'area_name',

    label: 'Área',

    type: 'chip',

    fallback: 'Sin dato',

    sortable: true,

    sortKey: 'area',

  },

  {

    key: 'work_date',

    label: 'Fecha asistencia',

    type: 'date',

    sortable: true,

    sortKey: 'work_date',

  },

  {

    key: 'arrival_time',

    label: 'Hora llegada',

    sortable: true,

    sortKey: 'arrival_time',

  },

  {

    key: 'arrival_status_label',

    label: 'Estatus llegada',

    type: 'chip',

    typeVariant: 'chip-neutral',

    sortable: true,

    sortKey: 'arrival_status',

  },

  {

    key: 'tardiness_minutes',

    label: 'Min. retardo',

    align: 'center',

    sortable: true,

    sortKey: 'tardiness_minutes',

  },

  {

    key: 'tardiness_discount',

    label: 'Descuento',

    type: 'money',

    align: 'right',

    sortable: true,

    sortKey: 'tardiness_discount',

  },

  {

    key: 'tardiness_reason',

    label: 'Motivo retardo',

    sortable: true,

    sortKey: 'tardiness_reason',

  },

];

const DISPLAYED_COLUMNS: string[] = [

  ...COLUMNS_CONFIG.map((c) => c.key),

  'actions',

];

const STATUS_OPTIONS: SelectCatalogOption[] = [

  { id: 'pending', name: 'Pendiente' },

  { id: 'on_time', name: 'A tiempo' },

  { id: 'tardy', name: 'Retardo' },
  { id: 'rest', name: 'Descanso programado' },

];

@Component({

  selector: 'app-attendance-tardiness',

  standalone: true,

  imports: [

    CommonModule,

    ReactiveFormsModule,

    ModuleHeader,

    DataTable,

    BtnsSection,

    InputDate,

    SearchMultiSelect,

    PageTabsComponent,

    InputSelect,

    LoadingOverlay,

    MatPaginatorModule,

  ],

  templateUrl: './attendance-tardiness.html',

  styleUrl: './attendance-tardiness.scss',

})

export class AttendanceTardiness implements OnInit {

  private readonly fb = inject(FormBuilder);

  private readonly storage = inject(LocalStorageService);

  private readonly attendanceTardinessService = inject(AttendanceTardinessService);

  private readonly dialogService = inject(DialogService);

  private readonly router = inject(Router);

  private readonly route = inject(ActivatedRoute);

  readonly headerConfig = HEADER_CONFIG;

  readonly columnsConfig = COLUMNS_CONFIG;

  readonly displayedColumns = DISPLAYED_COLUMNS;

  readonly arrivalGroup = signal<entity.ArrivalGroup>('pending');
  readonly arrivalCounts = signal<entity.ArrivalCounts>({ pending: 0, confirmed: 0 });
  private tableRequest?: Subscription;
  private tableRevision = 0;

  readonly arrivalTabs = computed<PageTab[]>(() => [
    { id: 'pending', icon: 'schedule', label: 'Pendientes', count: this.arrivalCounts().pending },
    { id: 'confirmed', icon: 'how_to_reg', label: 'Confirmados', count: this.arrivalCounts().confirmed },
  ]);

  readonly statusOptions = computed(() => STATUS_OPTIONS.filter(option =>
    this.arrivalGroup() === 'pending' ? option.id === 'pending' : option.id !== 'pending')); 

  onArrivalTabChange(tab: string): void {
    if (tab === 'pending' || tab === 'confirmed') this.setArrivalGroup(tab);
  }

  setArrivalGroup(group: entity.ArrivalGroup): void {
    if (group === this.arrivalGroup() || this.busy()) return;
    if (this.formFilters.invalid) {
      this.formFilters.markAllAsTouched();
      return;
    }
    this.arrivalGroup.set(group);
    this.attendanceTableData = { data: [], meta: { total: 0, page: 1, limit: this.filters.limit } };
    this.formFilters.controls.status.setValue(null, { emitEvent: false });
    this.searchWithFilters();
  }

  readonly loadingTable = signal(false);

  private readonly arrivalDestroyRef = inject(DestroyRef);
  readonly loadingArrivalSchedule = signal(false);
  readonly savingArrival = signal(false);
  readonly savingTardiness = signal(false);

  readonly busy = computed(() => this.loadingTable() || this.loadingArrivalSchedule() ||
    this.savingArrival() || this.savingTardiness());

  areaOptions: Catalog[] = [];

  sorts: entity.AttendanceTardinessSortItem[] = [];

  filters: entity.AttendanceTardinessUiFilters = {
    dateRange: arrivalDayRange(this.getTodayApiDate()),
    employees: [],
    areas: [],
    status: null,
    page: 1,
    limit: 5,
    sorts: [],
  };

  attendanceTableData: entity.AttendanceTardinessPage<entity.AttendanceTardinessRow> = {
    data: [], meta: { total: 0, page: 1, limit: 5 },
  };

  formFilters = this.fb.group({
    dateRange: this.fb.nonNullable.control<DateRangeValue>(
      arrivalDayRange(this.getTodayApiDate()), { validators: [validateArrivalDateRange] },
    ),
    employees: this.fb.nonNullable.control<Catalog[]>([]),
    areas: this.fb.nonNullable.control<Array<number | string>>([]),
    status: this.fb.control<entity.AttendanceArrivalStatus | null>(null),
  });

  private canMarkArrival(row: entity.AttendanceTardinessRow): boolean {

    return row.arrival_status === 'pending' || row.arrival_status === 'rest';

  }

  private canEditArrival(row: entity.AttendanceTardinessRow): boolean {

    return row.arrival_status === 'on_time' || row.arrival_status === 'tardy';

  }

  private canEditTardiness(row: entity.AttendanceTardinessRow): boolean {
    return !!row.arrival_time;
  }

  getMarkArrivalTooltip = (row: entity.AttendanceTardinessRow): string => {

    return row.arrival_status === 'rest' ? 'Registrar llegada por trabajo en descanso' : this.canMarkArrival(row) ? 'Marcar llegada' : '';

  };

  getEditArrivalTooltip = (row: entity.AttendanceTardinessRow): string => {

    return this.canEditArrival(row) ? 'Editar hora de llegada' : '';

  };

  getMarkArrivalPopover = (

    row: entity.AttendanceTardinessRow,

  ): DataTableActionPopover | null => {

    if (this.canMarkArrival(row)) return null;

    return {

      title: 'No disponible',

      message: null,

      items: ['La llegada ya fue registrada.'],

      kind: 'warning',

    };

  };

  getEditArrivalPopover = (

    row: entity.AttendanceTardinessRow,

  ): DataTableActionPopover | null => {

    if (this.canEditArrival(row)) return null;

    return {

      title: 'No disponible',

      message: null,

      items: ['Primero debes marcar la llegada.'],

      kind: 'warning',

    };

  };

  getEditTardinessTooltip = (row: entity.AttendanceTardinessRow): string =>
    this.canEditTardiness(row) ? 'Editar minutos de retardo' : '';

  getEditTardinessPopover = (
    row: entity.AttendanceTardinessRow,
  ): DataTableActionPopover | null => {
    if (this.canEditTardiness(row)) return null;
    return {
      title: 'No disponible',
      message: null,
      items: ['Primero debes registrar la hora de llegada.'],
      kind: 'warning',
    };
  };

  readonly extraActions: DataTableExtraAction<entity.AttendanceTardinessRow>[] = [

    {

      type: 'markArrival',

      icon: 'how_to_reg',

      tooltip: this.getMarkArrivalTooltip,

      popoverContent: this.getMarkArrivalPopover,

      visible: () => true,

      disabled: (row) =>

        !this.canMarkArrival(row) || this.loadingTable() || this.loadingArrivalSchedule() || this.savingArrival() || this.savingTardiness(),

    },

    {

      type: 'editArrival',

      icon: 'edit_calendar',

      tooltip: this.getEditArrivalTooltip,

      popoverContent: this.getEditArrivalPopover,

      visible: () => true,

      disabled: (row) =>

        !this.canEditArrival(row) || this.loadingTable() || this.loadingArrivalSchedule() || this.savingArrival() || this.savingTardiness(),

    },

    {
      type: 'editTardiness',
      icon: 'edit_note',
      tooltip: this.getEditTardinessTooltip,
      popoverContent: this.getEditTardinessPopover,
      visible: () => true,
      disabled: (row) =>
        !this.canEditTardiness(row) ||
        this.loadingTable() ||
        this.loadingArrivalSchedule() ||
        this.savingArrival() ||
        this.savingTardiness(),
    },
  ];

  ngOnInit(): void {

    this.loadEmployeeAreasCatalog();

    const incident = consumePayrollIncident(this.route, this.router);
    if (incident?.date) {
      this.arrivalGroup.set('confirmed');
      this.sorts = [];
      this.formFilters.patchValue({
        dateRange: arrivalDayRange(incident.date),
        employees: [{ id: incident.employeeId, name: incident.employeeName }],
        areas: [],
        status: 'tardy',
      }, { emitEvent: false });
      this.searchWithFilters();
      return;
    }
    this.restoreFiltersFromStorage();

  }

  private getTodayApiDate(): string {
    return todayInMexicoCity();
  }

  private buildBackendFiltersFromUi(
    ui: entity.AttendanceTardinessUiFilters,
  ): entity.AttendanceTardinessFilters {
    return {
      page: ui.page,
      limit: ui.limit,
      work_date_from: ui.dateRange.startDate,
      work_date_to: ui.dateRange.endDate,
      employee_ids: normalizeArrivalIds(ui.employees.map(employee => employee.id)),
      employee_area_ids: normalizeArrivalIds(ui.areas),
      // Sólo jornadas presentes y el alcance original de llegadas.
      status: 'present',
      arrival_group: this.arrivalGroup(),
      arrival_status: ui.status,
      sorts: [...ui.sorts],
    };
  }

  private mapRow(

    row: entity.EmployeeAttendanceResponseDto,

  ): entity.AttendanceTardinessRow {

    return {

      id: row.id,

      employee_id: row.employee_id,

      employee_name: row.employee_name ?? null,

      employee_area_id: row.employee_area_id ?? null,

      area_name: row.employee_area_name ?? null,

      work_date: row.work_date,

      arrival_time: row.arrival_time ?? null,

      arrival_status: row.arrival_status,

      arrival_status_label: row.arrival_status_label,

      tardiness_minutes: row.tardiness_minutes ?? null,

      tardiness_discount: row.tardiness_discount ?? null,

      tardiness_reason: row.tardiness_reason ?? null,

      daily_salary: Number(row.daily_salary_snapshot ?? 0),

    };

  }

  searchWithFilters(): void {
    if (this.savingArrival() || this.savingTardiness() || this.loadingArrivalSchedule()) return;
    if (this.formFilters.invalid) {
      this.formFilters.markAllAsTouched();
      return;
    }
    const value = this.formFilters.getRawValue();
    // Mantener la consulta de hoy como valor por defecto; soportar extremos parciales.
    const range = value.dateRange?.startDate || value.dateRange?.endDate
      ? { ...value.dateRange }
      : arrivalDayRange(this.getTodayApiDate());
    if (!value.dateRange?.startDate && !value.dateRange?.endDate) {
      this.formFilters.controls.dateRange.setValue(range, { emitEvent: false });
    }
    this.filters = {
      dateRange: range,
      employees: normalizeArrivalEmployees(value.employees),
      areas: normalizeArrivalIds(value.areas),
      status: arrivalStatusForGroup(value.status, this.arrivalGroup()),
      page: 1,
      limit: this.filters.limit,
      sorts: [...this.sorts],
    };
    this.saveFiltersToStorage(this.filters);
    this.loadAttendanceTardiness();
  }

  onSortChange(event: DataTableSortEvent): void {

    this.sorts = [...event.sorts];

    this.filters = {

      ...this.filters,

      page: 1,

      sorts: [...this.sorts],

    };

    this.saveFiltersToStorage(this.filters);

    this.loadAttendanceTardiness();

  }

  loadAttendanceTardiness(): void {
    const revision = ++this.tableRevision;
    this.tableRequest?.unsubscribe();
    const backendFilters = this.buildBackendFiltersFromUi(this.filters);
    this.loadingTable.set(true);
    this.tableRequest = this.attendanceTardinessService.getAttendances(backendFilters)
      .pipe(
        takeUntilDestroyed(this.arrivalDestroyRef),
        finalize(() => {
          if (revision === this.tableRevision) this.loadingTable.set(false);
        }),
      )
      .subscribe({
        next: (response) => {
          if (revision !== this.tableRevision) return;
          this.arrivalCounts.set(response.meta.arrival_counts ?? { pending: 0, confirmed: 0 });
          const lastPage = Math.max(1, Math.ceil(response.meta.total / this.filters.limit));
          // La última confirmación puede dejar vacía la página que estaba abierta.
          if (this.filters.page > lastPage) {
            this.filters.page = lastPage;
            this.saveFiltersToStorage(this.filters);
            this.loadAttendanceTardiness();
            return;
          }
          this.attendanceTableData = { ...response, data: (response.data ?? []).map(row => this.mapRow(row)) };
        },
        error: (err) => {
          if (revision !== this.tableRevision) return;
          this.attendanceTableData = { data: [], meta: { total: 0, page: this.filters.page, limit: this.filters.limit } };
          this.arrivalCounts.set({ pending: 0, confirmed: 0 });
          console.error('Error al cargar llegadas y retardos:', err);
        },
      });
  }

  private loadEmployeeAreasCatalog(): void {
    this.attendanceTardinessService.getEmployeeAreasCatalog()
      .pipe(takeUntilDestroyed(this.arrivalDestroyRef))
      .subscribe({
        next: rows => { this.areaOptions = rows ?? []; },
        error: err => console.error('Error al cargar catálogo de áreas:', err),
      });
  }

  onPageChange(event: PageEvent): void {

    this.filters.page = event.pageIndex + 1;

    this.filters.limit = event.pageSize;

    this.saveFiltersToStorage(this.filters);

    this.loadAttendanceTardiness();

  }

  onHeaderAction(action: string): void {

    if (action === 'importClock') {

      this.goToClockImport();

    }

  }

  goToClockImport(): void {

    void this.router.navigate(['importar-reloj'], {

      relativeTo: this.route,

    });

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

    ev: DataTableActionEvent<entity.AttendanceTardinessRow>,

  ): void {

    switch (ev.type) {

      case 'markArrival':

        if (this.canMarkArrival(ev.row)) this.openAttendanceModal(ev.row, 'mark');

        break;

      case 'editArrival':

        if (this.canEditArrival(ev.row)) this.openAttendanceModal(ev.row, 'edit');

        break;

      case 'editTardiness':
        this.openEditTardinessModal(ev.row);
        break;

      case 'delete':

        console.log('Eliminar:', ev.row.id);

        break;

    }

  }

  private openAttendanceModal(

    row: entity.AttendanceTardinessRow,

    mode: MarkAttendanceMode,

  ): void {

    if (this.loadingArrivalSchedule() || this.savingArrival() || this.savingTardiness()) return;
    this.loadingArrivalSchedule.set(true);
    this.attendanceTardinessService.getArrivalSchedule(row.id).pipe(
      catchError(() => EMPTY), // El interceptor informa el error; no abrir con un horario supuesto.
      switchMap((schedule) => {
        if (schedule.attendance_id !== row.id || schedule.work_date !== row.work_date ||
            !isArrivalTime(schedule.scheduled_arrival_time)) {
          this.dialogService.confirm({
            title: 'Horario no disponible',
            message: 'No se pudo verificar el horario de la jornada. Actualiza la tabla e inténtalo nuevamente.',
            confirmText: 'OK', cancelText: '',
          }).subscribe();
          return EMPTY;
        }
        const modalData: MarkAttendanceModalData = {
          mode, id: row.id,
          is_scheduled_rest: row.arrival_status === 'rest',
          employee_name: row.employee_name ?? 'Sin nombre',
          area_name: row.area_name,
          work_date: row.work_date,
          arrival_time: row.arrival_time,
          scheduled_arrival_time: schedule.scheduled_arrival_time,
          tardiness_reason: row.tardiness_reason,
          daily_salary: row.daily_salary ?? null,
        };
        return this.dialogService.open(ModalMarkAttendance, modalData, 'mini').afterClosed();
      }),
      takeUntilDestroyed(this.arrivalDestroyRef),
      finalize(() => this.loadingArrivalSchedule.set(false)),
    ).subscribe((result: MarkAttendanceModalResult | null) => {
      if (result?.action === 'saved') this.saveArrival(row.id, result.payload);
    });
  }

  private openEditTardinessModal(
    row: entity.AttendanceTardinessRow,
  ): void {
    if (!this.canEditTardiness(row) || this.loadingArrivalSchedule() || this.savingTardiness() || this.savingArrival()) return;

    const modalData: EditTardinessModalData = {
      id: row.id,
      employee_name: row.employee_name ?? 'Sin nombre',
      area_name: row.area_name,
      work_date: row.work_date,
      arrival_time: row.arrival_time,
      tardiness_minutes: row.tardiness_minutes,
      tardiness_discount: row.tardiness_discount,
      daily_salary: row.daily_salary,
    };

    this.dialogService
      .open(ModalEditTardiness, modalData, 'mini')
      .afterClosed()
      .subscribe((result: EditTardinessModalResult | null) => {
        if (!result || result.action !== 'saved') return;
        this.saveTardiness(row.id, result.payload);
      });
  }

  private saveTardiness(
    attendanceId: number,
    payload: entity.UpdateEmployeeAttendanceTardinessDto,
  ): void {
    if (this.savingTardiness() || this.savingArrival()) return;

    this.savingTardiness.set(true);
    this.attendanceTardinessService
      .updateTardiness(attendanceId, payload)
      .pipe(finalize(() => this.savingTardiness.set(false)))
      .subscribe({
        next: () => this.loadAttendanceTardiness(),
        error: (err) => {
          console.error('Error al actualizar el retardo:', err);
          this.dialogService
            .confirm({
              title: 'Error',
              message: 'No se pudo actualizar el retardo.',
              confirmText: 'OK',
              cancelText: '',
            })
            .subscribe();
        },
      });
  }

  private saveArrival(

    attendanceId: number,

    payload: MarkAttendanceModalResult['payload'],

  ): void {

    if (this.savingArrival()) return;

    this.savingArrival.set(true);

    this.attendanceTardinessService

      .upsertArrival(attendanceId, {

        arrival_time: payload.arrival_time,

        tardiness_reason: payload.tardiness_reason,

      })

      .pipe(finalize(() => this.savingArrival.set(false)))

      .subscribe({

        next: () => {

          this.loadAttendanceTardiness();

        },

        error: (err) => {

          console.error('Error al guardar llegada:', err);

          this.dialogService

            .confirm({

              title: 'Error',

              message: 'No se pudo guardar la hora de llegada.',

              confirmText: 'OK',

              cancelText: '',

            })

            .subscribe();

        },

      });

  }

  get hasActiveFilters(): boolean {
    const form = this.formFilters.getRawValue();
    const today = this.getTodayApiDate();
    const differentDate = (range: DateRangeValue) =>
      range?.startDate !== today || range?.endDate !== today;
    return !!(differentDate(form.dateRange) || differentDate(this.filters.dateRange) ||
      form.employees.length || form.areas.length || form.status || this.sorts.length ||
      this.filters.employees.length || this.filters.areas.length || this.filters.status ||
      this.arrivalGroup() !== 'pending');
  }

  clearAllAndSearch(): void {
    if (this.savingArrival() || this.savingTardiness() || this.loadingArrivalSchedule()) return;
    this.arrivalGroup.set('pending');
    this.sorts = [];
    this.formFilters.reset({
      dateRange: arrivalDayRange(this.getTodayApiDate()),
      employees: [],
      areas: [],
      status: null,
    }, { emitEvent: false });
    this.searchWithFilters();
  }

  private restoreFiltersFromStorage(): void {
    const saved = this.storage.getItem<unknown>(ATTENDANCE_TARDINESS_FILTERS_KEY)
      ?? this.storage.getItem<unknown>(LEGACY_ARRIVAL_FILTERS_KEY);
    const { group, filters } = restoreArrivalFilters(saved, this.getTodayApiDate());
    this.arrivalGroup.set(group);
    this.sorts = [...filters.sorts];
    this.filters = filters;
    this.formFilters.patchValue({
      dateRange: filters.dateRange,
      employees: filters.employees,
      areas: filters.areas,
      status: filters.status,
    }, { emitEvent: false });
    this.saveFiltersToStorage(filters);
    this.loadAttendanceTardiness();
  }

  private saveFiltersToStorage(state: entity.AttendanceTardinessUiFilters): void {
    this.storage.setItem(ATTENDANCE_TARDINESS_FILTERS_KEY, {
      ...state,
      arrivalGroup: this.arrivalGroup(),
    });
  }

}
