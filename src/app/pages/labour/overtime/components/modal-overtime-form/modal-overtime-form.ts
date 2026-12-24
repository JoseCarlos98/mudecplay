import { MatIconModule } from '@angular/material/icon';
import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { distinctUntilChanged, finalize, map, Observable, of } from 'rxjs';

import { ModuleHeader } from '../../../../../shared/ui/module-header/module-header';
import { ModuleHeaderConfig } from '../../../../../shared/ui/module-header/interfaces/module-header-interface';
import { BtnsSection } from '../../../../../shared/ui/btns-section/btns-section';
import { InputField } from '../../../../../shared/ui/input-field/input-field';
import { InputDate } from '../../../../../shared/ui/input-date/input-date';
import { InputSelect, SelectCatalogOption } from '../../../../../shared/ui/input-select/input-select';
import { CatalogsService } from '../../../../../shared/services/catalogs.service';
import { DailyAssistanceService } from '../../../daily-assistance/services/daily-assistance.service';
import { Autocomplete } from '../../../../../shared/ui/autocomplete/autocomplete';
import { Catalog } from '../../../../../shared/interfaces/general-interfaces';
import { OvertimeService } from '../../services/overtime.service';
import {
  CreatedLabourOvertimeDto,
  CreatedLabourSundayDto,
  CreateLabourOvertimeDto,
  CreateLabourSundayDto,
} from '../../interfaces/overtime-interfaces';

export type OvertimeFormModalKind = 'overtime' | 'sunday';
export interface OvertimeFormModalData {
  kind: OvertimeFormModalKind;
  defaultDate: string; // YYYY-MM-DD
}

const HEADER_CONFIG: ModuleHeaderConfig = { modal: true };

type EmployeeSearchOption = Catalog & { areaName: string | null };

@Component({
  selector: 'app-modal-overtime-form',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule, ModuleHeader, MatIconModule,
    BtnsSection, InputField, InputDate, InputSelect, Autocomplete,
  ],
  templateUrl: './modal-overtime-form.html',
  styleUrl: './modal-overtime-form.scss',
})
export class ModalOvertimeForm implements OnInit {
  readonly data = inject<OvertimeFormModalData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<ModalOvertimeForm>);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly extraApi = inject(OvertimeService);
  private readonly attendanceApi = inject(DailyAssistanceService);
  private readonly catalogsApi = inject(CatalogsService);

  readonly headerConfig: ModuleHeaderConfig = this.data.kind === 'overtime' ? {
    ...HEADER_CONFIG,
    help: {
      title: 'Registro de horas extra',
      message: 'El importe se calcula con el sueldo correspondiente a la jornada.',
      items: [
        'Si cambias la fecha, vuelve a elegir al empleado.',
        'No puede haber dos registros pendientes o autorizados para el mismo empleado, proyecto y fecha.',
        'Si es un descanso programado, registra primero la jornada normal.',
      ],
      kind: 'info',
    },
  } : HEADER_CONFIG;
  saving = false;
  loadingProjects = false;
  selectedEmployee: EmployeeSearchOption | null = null;
  projectOptions: SelectCatalogOption[] = [];

  readonly sundayPaymentOptions: SelectCatalogOption[] = [
    { id: 'hours', name: 'Pagar 3 horas' },
    { id: 'day', name: 'Pagar 1 día completo' },
  ];

  readonly minutesOptions: SelectCatalogOption[] = Array.from({ length: 60 }, (_, minute) => ({
    id: minute,
    name: String(minute).padStart(2, '0'),
  }));

  readonly form = this.fb.nonNullable.group({
    employee_id: this.fb.control<number | string | null>(null, Validators.required),
    project_id: [0, [Validators.required, Validators.min(1)]],
    work_date: [this.data.defaultDate, [Validators.required, Validators.pattern(/^\d{4}-\d{2}-\d{2}$/)]],
    overtime_hours: [1, [Validators.required, Validators.min(0), Validators.max(24)]],
    overtime_minutes: [0, [Validators.required, Validators.min(0), Validators.max(59)]],
    worked_until: ['13:00', Validators.required],
    sunday_payment_choice: [''],
  });

  get isOvertime(): boolean { return this.data.kind === 'overtime'; }
  get requiresSundayPaymentChoice(): boolean {
    return !this.isOvertime && this.form.controls.worked_until.value.trim() === '12:00';
  }
  get modalTitle(): string { return this.isOvertime ? 'Registrar horas extra' : 'Registrar domingo trabajado'; }

  get selectedEmployeeName(): string {
    return this.selectedEmployee?.name ?? 'Sin seleccionar';
  }

  get selectedAreaName(): string {
    return this.selectedEmployee?.areaName ?? 'Sin área';
  }

  get selectedProjectName(): string {
    const id = Number(this.form.controls.project_id.value);
    return this.projectOptions.find((project) => Number(project.id) === id)?.name ?? 'Sin seleccionar';
  }

  get displayDate(): string {
    const date = this.form.controls.work_date.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
    const [year, month, day] = date.split('-');
    return `${day}/${month}/${year}`;
  }

  get formattedDuration(): string {
    const hours = Number(this.form.controls.overtime_hours.value || 0);
    const minutes = Number(this.form.controls.overtime_minutes.value || 0);
    return `${hours} h ${String(minutes).padStart(2, '0')} min`;
  }

  get durationError(): string {
    const { overtime_hours: hours, overtime_minutes: minutes } = this.form.controls;
    if (hours.value == null || minutes.value == null || String(hours.value).trim() === '') {
      return 'Completa las horas y los minutos.';
    }
    const h = Number(hours.value);
    const m = Number(minutes.value);
    if (!Number.isInteger(h) || h < 0) return 'Usa horas enteras y captura los minutos por separado.';
    if (!Number.isInteger(m) || m < 0 || m > 59) return 'Selecciona entre 00 y 59 minutos.';
    if (h * 60 + m < 1 || h * 60 + m > 1440) return 'La duración debe ser de 1 minuto a 24 horas.';
    return '';
  }

  private get isSundayDate(): boolean {
    const value = this.form.controls.work_date.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day, 12);
    return date.getFullYear() === year && date.getMonth() === month - 1 &&
      date.getDate() === day && date.getDay() === 0;
  }

  get saveDisabled(): boolean {
    if (this.saving || this.loadingProjects || this.form.invalid || !this.selectedEmployee) return true;
    const { employee_id, project_id, overtime_hours, overtime_minutes, worked_until, sunday_payment_choice } = this.form.getRawValue();
    if (employee_id !== this.selectedEmployee.id || !Number.isSafeInteger(employee_id) || Number(employee_id) < 1 ||
        !Number.isSafeInteger(Number(project_id)) || Number(project_id) < 1) return true;
    if (this.isOvertime) {
      const hours = Number(overtime_hours);
      const minutes = Number(overtime_minutes);
      const totalMinutes = hours * 60 + minutes;
      return !Number.isInteger(hours) || !Number.isInteger(minutes) ||
        minutes < 0 || minutes > 59 || totalMinutes <= 0 || totalMinutes > 1440;
    }
    if (!this.isSundayDate || !/^\d{2}:\d{2}$/.test(worked_until)) return true;
    const [h, m] = worked_until.split(':').map(Number);
    const totalMinutes = h * 60 + m;
    // Diego: corte cada 30 min, entre 09:30 y 18:00. La selección es obligatoria solo a las 12:00.
    if ((m !== 0 && m !== 30) || totalMinutes < 9 * 60 + 30 || totalMinutes > 18 * 60) return true;
    return totalMinutes === 12 * 60 && sunday_payment_choice !== 'hours' && sunday_payment_choice !== 'day';
  }

  ngOnInit(): void {
    this.loadProjects();
    this.form.controls.worked_until.valueChanges.pipe(
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((workedUntil) => {
      // Evita mantener una elección oculta al cambiar de 12:00 a otra salida.
      if (workedUntil.trim() !== '12:00') {
        this.form.controls.sunday_payment_choice.setValue('');
      }
    });
    this.form.controls.work_date.valueChanges.pipe(
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.selectedEmployee = null;
      this.form.controls.employee_id.reset(null);
    });

    this.form.controls.employee_id.valueChanges.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((value) => {
      if (this.selectedEmployee && value !== this.selectedEmployee.id) {
        this.selectedEmployee = null;
      }
    });
  }

  readonly searchEmployees = (term: string): Observable<EmployeeSearchOption[]> => {
    const workDate = this.form.controls.work_date.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(workDate)) return of([]);

    return this.attendanceApi.getAttendanceEmployees(workDate, term).pipe(
      map((employees) => employees.map((employee) => ({
        id: employee.id,
        name: employee.full_name,
        areaName: employee.employee_area_name,
      }))),
    );
  };

  onEmployeeSelected(option: Catalog, workDate: string): void {
    if (workDate !== this.form.controls.work_date.value ||
        typeof option.id !== 'number' || !Number.isSafeInteger(option.id) || option.id < 1 ||
        !('areaName' in option) || this.form.controls.employee_id.value !== option.id) {
      this.selectedEmployee = null;
      this.form.controls.employee_id.reset(null);
      return;
    }
    this.selectedEmployee = option as EmployeeSearchOption;
  }

  private loadProjects(): void {
    this.loadingProjects = true;
    this.catalogsApi.projectsCatalog('').pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.loadingProjects = false; }),
    ).subscribe({
      next: (projects) => {
        this.projectOptions = projects.map((project) => ({ id: project.id, name: project.name }));
      },
      error: (error) => {
        console.error('No se pudieron cargar los proyectos', error);
      },
    });
  }

  onBtnsSectionAction(action: string): void {
    if (action === 'save') this.save();
    if (action === 'cancel') this.closeModal();
  }

  private save(): void {
    if (this.saveDisabled) return;
    const value = this.form.getRawValue();
    const base = {
      employee_id: Number(value.employee_id),
      project_id: Number(value.project_id),
      work_date: value.work_date,
    };
    const request: Observable<CreatedLabourOvertimeDto | CreatedLabourSundayDto> = this.isOvertime
      ? this.extraApi.createOvertime({
          ...base,
          overtime_hours: Number(value.overtime_hours),
          overtime_minutes: Number(value.overtime_minutes),
        } satisfies CreateLabourOvertimeDto)
      : this.extraApi.createSunday({
          ...base,
          worked_until: value.worked_until.trim(),
          ...(value.worked_until.trim() === '12:00'
            ? { sunday_payment_choice: value.sunday_payment_choice as 'hours' | 'day' }
            : {}),
        } satisfies CreateLabourSundayDto);

    this.saving = true;
    request.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.saving = false; }),
    ).subscribe({
      next: () => {
        this.dialogRef.close(true);
      },
      error: (error) => {
        // El interceptor global muestra el error sin duplicar notificaciones.
        console.error('Error al registrar horas extra o domingo', error);
      },
    });
  }

  closeModal(): void {
    if (this.saving) return;
    this.dialogRef.close(null);
  }
}
