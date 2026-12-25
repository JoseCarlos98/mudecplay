import { CommonModule } from '@angular/common';

import { Component, DestroyRef, ElementRef, ViewChild, inject } from '@angular/core';

import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { ActivatedRoute, Router } from '@angular/router';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { finalize, merge, of, switchMap } from 'rxjs';

import { MatIconModule } from '@angular/material/icon';

import { MatFormFieldModule } from '@angular/material/form-field';

import { MatInputModule } from '@angular/material/input';
import { MatCheckboxModule } from '@angular/material/checkbox';

import { ModuleHeader } from '../../../../../shared/ui/module-header/module-header';

import { InputField } from '../../../../../shared/ui/input-field/input-field';

import { InputDate } from '../../../../../shared/ui/input-date/input-date';

import { InputSelect } from '../../../../../shared/ui/input-select/input-select';

import {

  ModuleHeaderAction,

  ModuleHeaderConfig,

} from '../../../../../shared/ui/module-header/interfaces/module-header-interface';

import {

  BtnsSection,

  ModuleFooterAction,

} from '../../../../../shared/ui/btns-section/btns-section';

import { Catalog } from '../../../../../shared/interfaces/general-interfaces';

import { StorageApiService } from '../../../../../shared/services/storage-api.service';

import { EmployeesService } from '../../services/employees.service';

import * as entity from '../../interfaces/employees-interfaces';
import { EmployeeVacationPreview, previewEmployeeVacation, todayInMexicoCity } from '../../interfaces/employee-vacation-preview.helper';

import { ARRIVAL_TIME_PATTERN, ARRIVAL_TOLERANCE_MINUTES } from '../../../helpers/arrival-time.helper';

const HEADER_CONFIG: ModuleHeaderConfig = {

  formFull: true,

  help: {
    title: 'Configuración del empleado',
    items: [
      'Los horarios y descansos se personalizan después de guardar al empleado. Se guardan por separado de los datos generales.',
      'Las fechas de ingreso, baja o reingreso modificadas muestran una vista previa de vacaciones; el saldo oficial se consulta después de guardar.',
    ],
    kind: 'info',
  },

};

@Component({

  selector: 'app-employees-form',

  standalone: true,

  imports: [

    CommonModule,

    ReactiveFormsModule,

    ModuleHeader,

    BtnsSection,

    InputField,

    InputDate,

    InputSelect,

    MatIconModule,

    MatFormFieldModule,

    MatInputModule,
    MatCheckboxModule,

  ],

  templateUrl: './employees-form.html',

  styleUrl: './employees-form.scss',

})

export class EmployeesForm {

  private readonly fb = inject(FormBuilder);

  private readonly router = inject(Router);

  private readonly route = inject(ActivatedRoute);

  private readonly destroyRef = inject(DestroyRef);

  private readonly storageApi = inject(StorageApiService);

  private readonly employeesService = inject(EmployeesService);

  @ViewChild('photoInput') photoInput!: ElementRef<HTMLInputElement>;

  readonly headerConfig = HEADER_CONFIG;

  areaOptions: Catalog[] = [];

  isEditMode = false;

  isSaving = false;

  workSchedules: entity.EmployeeWorkSchedulesResponseDto | null = null;
  workSchedulesLoading = false;
  workSchedulesError = false;
  savingWorkSchedule = false;
  readonly arrivalTolerance = ARRIVAL_TOLERANCE_MINUTES;
  readonly workScheduleForm = this.fb.group({
    arrival_time: this.fb.nonNullable.control('', [Validators.required, Validators.pattern(ARRIVAL_TIME_PATTERN)]),
    effective_from: this.fb.control<string | null>(null, Validators.required),
  });

  readonly restDays = [
    { label: 'Lunes', bit: 1 }, { label: 'Martes', bit: 2 }, { label: 'Miércoles', bit: 4 },
    { label: 'Jueves', bit: 8 }, { label: 'Viernes', bit: 16 }, { label: 'Sábado', bit: 32 },
  ] as const;
  restSchedules: entity.EmployeeRestSchedulesResponseDto | null = null;
  restSchedulesLoading = false;
  restSchedulesError = false;
  savingRestSchedule = false;
  readonly restScheduleForm = this.fb.group({
    rest_days_mask: this.fb.nonNullable.control(0, [Validators.min(0), Validators.max(63)]),
    effective_from: this.fb.control<string | null>(null, Validators.required),
  });

  employeeId = 0;

  calculatedAge: number | null = null;
  /** Los días oficiales solo se muestran si el formulario coincide con lo guardado. */
  vacationBalance: entity.EmployeeVacationBalanceDto | null = null;
  vacationPreview: EmployeeVacationPreview | null = null;
  vacationBalanceLoading = false;
  vacationBalanceError = false;
  private savedEmploymentDates: {
    entry_date: string | null;
    discharge_date: string | null;
    reentry_date: string | null;
  } | null = null;


  private participationBeforePreview: { arrivals: boolean; payroll: boolean } | null = null;

  photoPreview: string | null = null;

  photoFile: File | null = null;

  photoRemoved = false;

  form = this.fb.group({

    full_name: this.fb.control<string>('', {

      nonNullable: true,

      validators: [Validators.required, Validators.maxLength(150)],

    }),

    address: this.fb.control<string>('', {

      nonNullable: true,

      validators: Validators.maxLength(255),

    }),

    birth_date: this.fb.control<string | null>(null),

    age: this.fb.control(

      { value: '', disabled: true },

      {

        nonNullable: true,

      },

    ),

    curp: this.fb.control<string>('', {

      nonNullable: true,

      validators: [Validators.minLength(18), Validators.maxLength(18)],

    }),

    employee_area_id: this.fb.control<number | null>(null, {

      validators: [Validators.required],

    }),

    position: this.fb.control<string>('', {

      nonNullable: true,

      validators: [Validators.required, Validators.maxLength(120)],

    }),

    entry_date: this.fb.control<string | null>(null, {

      validators: [Validators.required],

    }),

    discharge_date: this.fb.control<string | null>(null),

    reentry_date: this.fb.control<string | null>(null),

    include_in_attendance_arrivals: this.fb.nonNullable.control(true),

    include_in_payroll: this.fb.nonNullable.control(true),

    weekly_salary: this.fb.control<number | null>(null, {

      validators: [Validators.required, Validators.min(1)],

    }),

  });

  constructor() {

    this.form

      .get('birth_date')

      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))

      .subscribe((value) => {

        this.calculatedAge = this.calculateAge(value);

        this.form.get('age')?.setValue(

          this.calculatedAge !== null ? `${this.calculatedAge} años` : '',

          { emitEvent: false },

        );

      });

    // Igual que Edad: al cambiar ingreso, baja o reingreso,
    // se actualiza la vista previa sin guardar ni tocar los saldos oficiales.
    merge(
      this.form.controls.entry_date.valueChanges,
      this.form.controls.discharge_date.valueChanges,
      this.form.controls.reentry_date.valueChanges,
    ).pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.refreshVacationPreview();
        this.syncParticipationControls();
      });

    this.form

      .get('curp')

      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))

      .subscribe((value) => {

        const nextValue = (value ?? '').toUpperCase();

        if (value !== nextValue) {

          this.form.get('curp')?.setValue(nextValue, { emitEvent: false });

        }

      });

    this.loadEmployeeAreasCatalog();

    const idParam = this.route.snapshot.paramMap.get('id');

    if (idParam) {

      this.employeeId = Number(idParam);

      this.isEditMode = true;

      this.loadEmployeeById(this.employeeId);

    }

  }

  get pageTitle(): string {

    return this.isEditMode ? 'Editar empleado' : 'Nuevo empleado';

  }

  get dailySalaryPreview(): number {

    const weeklySalary = Number(this.form.get('weekly_salary')?.value ?? 0);

    if (!weeklySalary || weeklySalary < 0) return 0;

    return weeklySalary / 7;

  }

  /** Entitlement del último aniversario (no es el saldo acumulado). */
  get annualVacationDays(): number | null {
    return this.hasCurrentOfficialVacationBalance
      ? this.vacationBalance!.annual_entitlement_days
      : this.vacationPreview?.annual_entitlement_days ?? null;
  }

  get nextAnniversaryVacationDays(): number | null {
    return this.hasCurrentOfficialVacationBalance
      ? this.vacationBalance!.next_anniversary_days
      : this.vacationPreview?.next_anniversary_days ?? null;
  }

  get vacationCompletedYears(): number | null {
    return this.hasCurrentOfficialVacationBalance
      ? this.vacationBalance!.completed_years
      : this.vacationPreview?.completed_years ?? null;
  }

  get takenVacationDays(): number | null {
    return this.hasCurrentOfficialVacationBalance ? this.vacationBalance!.taken_days : null;
  }

  get availableVacationDays(): number | null {
    return this.hasCurrentOfficialVacationBalance ? this.vacationBalance!.available_days : null;
  }

  get accruedVacationDays(): number | null {
    return this.hasCurrentOfficialVacationBalance ? this.vacationBalance!.accrued_days : null;
  }

  get vacationNextAnniversary(): string | null {
    return this.hasCurrentOfficialVacationBalance
      ? this.vacationBalance!.next_anniversary
      : this.vacationPreview?.next_anniversary ?? null;
  }

  get vacationStatusText(): string {
    if (!this.vacationPreview) return 'Selecciona una fecha de ingreso válida para calcular la antigüedad.';
    if (!this.isEditMode) return 'Vista previa de antigüedad. Guarda al empleado para consultar los días tomados y disponibles.';
    if (!this.areEmploymentDatesUnchanged()) return 'Fechas modificadas: guarda los cambios y vuelve a editar para actualizar el saldo oficial.';
    if (this.vacationBalanceLoading) return 'Consultando días tomados y disponibles...';
    if (this.vacationBalanceError) return 'No se pudo consultar el saldo de vacaciones. El resto del formulario sigue disponible.';
    return 'Saldo registrado en Asistencias; puede requerir conciliación de vacaciones históricas.';
  }

  private get hasCurrentOfficialVacationBalance(): boolean {
    return !!this.vacationBalance && this.areEmploymentDatesUnchanged();
  }

  private areEmploymentDatesUnchanged(): boolean {
    const saved = this.savedEmploymentDates;
    if (!saved) return false;
    return this.form.controls.entry_date.value === saved.entry_date
      && this.form.controls.discharge_date.value === saved.discharge_date
      && this.form.controls.reentry_date.value === saved.reentry_date;
  }

  private isDischarged(discharge: string | null, reentry: string | null): boolean {
    const today = todayInMexicoCity();
    return !!discharge && discharge <= today && !(reentry && reentry > discharge && reentry <= today);
  }

  get participationLocked(): boolean {
    const dates = this.form.getRawValue();
    const saved = this.savedEmploymentDates;
    return this.isDischarged(dates.discharge_date, dates.reentry_date) ||
      (!!saved && this.isDischarged(saved.discharge_date, saved.reentry_date) && !this.areEmploymentDatesUnchanged());
  }

  private syncParticipationControls(): void {
    const arrivals = this.form.controls.include_in_attendance_arrivals;
    const payroll = this.form.controls.include_in_payroll;
    if (this.participationLocked) {
      if (!this.participationBeforePreview) {
        this.participationBeforePreview = { arrivals: arrivals.value, payroll: payroll.value };
      }
      arrivals.setValue(false, { emitEvent: false });
      payroll.setValue(false, { emitEvent: false });
      arrivals.disable({ emitEvent: false });
      payroll.disable({ emitEvent: false });
    } else {
      arrivals.enable({ emitEvent: false });
      payroll.enable({ emitEvent: false });
      if (this.participationBeforePreview) {
        arrivals.setValue(this.participationBeforePreview.arrivals, { emitEvent: false });
        payroll.setValue(this.participationBeforePreview.payroll, { emitEvent: false });
        this.participationBeforePreview = null;
      }
    }
  }

  private refreshVacationPreview(): void {
    this.vacationPreview = previewEmployeeVacation(
      this.form.controls.entry_date.value,
      this.form.controls.discharge_date.value,
      this.form.controls.reentry_date.value,
    );
  }

  private loadVacationBalance(employeeId: number): void {
    this.vacationBalanceLoading = true;
    this.vacationBalanceError = false;
    this.vacationBalance = null;
    this.employeesService.getVacationBalance(employeeId)
      .pipe(
        finalize(() => { this.vacationBalanceLoading = false; }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (balance) => { this.vacationBalance = balance; },
        error: (err) => {
          this.vacationBalanceError = true;
          console.error('Error al consultar saldo de vacaciones:', err);
        },
      });
  }

  get scheduleDateError(): string | null {
    const date = this.workScheduleForm.controls.effective_from.value;
    if (!date) return null;
    if (date < todayInMexicoCity()) return 'La vigencia no puede ser anterior a hoy.';
    if (this.workSchedules?.history.some((item) => item.effective_from === date)) {
      return 'Ya existe un horario para esa fecha de vigencia.';
    }
    return null;
  }

  get canSaveWorkSchedule(): boolean {
    return this.isEditMode && !!this.workSchedules && !this.workSchedulesLoading
      && !this.workSchedulesError && !this.savingWorkSchedule && !this.savingRestSchedule && !this.isSaving
      && this.workScheduleForm.valid && !this.scheduleDateError;
  }

  getWorkScheduleStatus(item: entity.EmployeeWorkScheduleDto): string {
    const current = this.workSchedules;
    if (!current) return '—';
    if (item.effective_from > current.as_of) return 'Programado';
    return item.effective_from === current.effective_from ? 'Vigente' : 'Histórico';
  }

  loadWorkSchedules(): void {
    if (!this.isEditMode || !this.employeeId || this.workSchedulesLoading || this.savingWorkSchedule) return;
    this.workSchedulesLoading = true;
    this.workSchedulesError = false;
    this.employeesService.getWorkSchedules(this.employeeId).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.workSchedulesLoading = false; }),
    ).subscribe({
      next: (response) => {
        this.workSchedules = response;
        this.workScheduleForm.reset({ arrival_time: response.arrival_time, effective_from: todayInMexicoCity() });
      },
      error: () => { this.workSchedulesError = true; },
    });
  }

  saveWorkSchedule(): void {
    if (!this.canSaveWorkSchedule) return;
    const { arrival_time, effective_from } = this.workScheduleForm.getRawValue();
    if (!effective_from) return;
    this.savingWorkSchedule = true;
    this.workScheduleForm.disable();
    this.employeesService.createWorkSchedule(this.employeeId, { arrival_time, effective_from }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        this.savingWorkSchedule = false;
        this.workScheduleForm.enable();
      }),
    ).subscribe({
      next: () => {
        // El POST ya se confirmó. Consultar el historial oficial sin repetir la escritura.
        this.savingWorkSchedule = false;
        this.loadWorkSchedules();
      },
      error: () => { /* El interceptor global presenta el error; se conserva la captura. */ },
    });
  }

  restDaysLabel(mask: number): string {
    return this.restDays.filter(day => (mask & day.bit) !== 0).map(day => day.label).join(', ') || 'Sin descansos personalizados';
  }

  isRestDaySelected(bit: number): boolean {
    return (this.restScheduleForm.controls.rest_days_mask.value & bit) !== 0;
  }

  toggleRestDay(bit: number, checked: boolean): void {
    const control = this.restScheduleForm.controls.rest_days_mask;
    if (control.disabled) return;
    control.setValue(checked ? control.value | bit : control.value & ~bit);
    control.markAsDirty();
  }

  get restScheduleDateError(): string | null {
    const date = this.restScheduleForm.controls.effective_from.value;
    if (!date) return null;
    if (date < todayInMexicoCity()) return 'La vigencia no puede ser anterior a hoy.';
    if (this.restSchedules?.history.some(item => item.effective_from === date)) return 'Ya existe una configuración para esa fecha de vigencia.';
    return null;
  }

  get canSaveRestSchedule(): boolean {
    return this.isEditMode && !!this.restSchedules && !this.restSchedulesLoading && !this.restSchedulesError
      && !this.savingRestSchedule && !this.savingWorkSchedule && !this.isSaving
      && this.restScheduleForm.valid && !this.restScheduleDateError;
  }

  getRestScheduleStatus(item: entity.EmployeeRestScheduleDto): string {
    const current = this.restSchedules;
    if (!current) return '—';
    if (item.effective_from > current.as_of) return 'Programado';
    return item.effective_from === current.effective_from ? 'Vigente' : 'Histórico';
  }

  loadRestSchedules(): void {
    if (!this.isEditMode || !this.employeeId || this.restSchedulesLoading || this.savingRestSchedule) return;
    this.restSchedulesLoading = true;
    this.restSchedulesError = false;
    this.employeesService.getRestSchedules(this.employeeId).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.restSchedulesLoading = false; }),
    ).subscribe({
      next: response => {
        this.restSchedules = response;
        this.restScheduleForm.reset({ rest_days_mask: response.rest_days_mask, effective_from: todayInMexicoCity() });
      },
      error: () => { this.restSchedulesError = true; },
    });
  }

  saveRestSchedule(): void {
    if (!this.canSaveRestSchedule) return;
    const { rest_days_mask, effective_from } = this.restScheduleForm.getRawValue();
    if (!effective_from) return;
    this.savingRestSchedule = true;
    this.restScheduleForm.disable();
    this.employeesService.createRestSchedule(this.employeeId, { rest_days_mask, effective_from }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.savingRestSchedule = false; this.restScheduleForm.enable(); }),
    ).subscribe({
      next: () => { this.savingRestSchedule = false; this.loadRestSchedules(); },
      error: () => { /* El interceptor presenta el error. */ },
    });
  }

  onHeaderAction(action: ModuleHeaderAction | string): void {

    switch (action) {

      case 'back':

        this.navigateToList();

        break;

    }

  }

  onFooterAction(action: ModuleFooterAction | string): void {

    switch (action) {

      case 'cancel':

        this.navigateToList();

        break;

      case 'save':

        this.saveData();

        break;

    }

  }

  triggerPhotoInput(): void {

    this.photoInput?.nativeElement.click();

  }

  onPhotoSelected(event: Event): void {

    const input = event.target as HTMLInputElement;

    const file = input.files?.[0];

    if (!file) return;

    if (!file.type.startsWith('image/')) {

      input.value = '';

      return;

    }

    this.revokePreviewIfBlob();

    this.photoFile = file;

    this.photoRemoved = false;

    const reader = new FileReader();

    reader.onload = () => {

      this.photoPreview = String(reader.result ?? '');

    };

    reader.readAsDataURL(file);

  }

  removePhoto(): void {

    this.revokePreviewIfBlob();

    this.photoFile = null;

    this.photoPreview = null;

    this.photoRemoved = this.isEditMode;

    if (this.photoInput?.nativeElement) {

      this.photoInput.nativeElement.value = '';

    }

  }

  saveData(): void {

    if (this.form.invalid || this.isSaving || this.savingWorkSchedule || this.savingRestSchedule) {

      this.form.markAllAsTouched();

      return;

    }

    const payload = this.buildPayload();

    this.isSaving = true;

    const request$ = this.isEditMode

      ? this.employeesService.update(this.employeeId, payload)

      : this.employeesService.create(payload);

    request$

      .pipe(

        switchMap((resp) => {

          const id = this.isEditMode ? this.employeeId : resp.id;

          return this.uploadPhotoIfNeeded(id);

        }),

        finalize(() => {

          this.isSaving = false;

        }),

        takeUntilDestroyed(this.destroyRef),

      )

      .subscribe({

        next: () => {

          this.navigateToList();

        },

        error: (err) => {

          console.error('Error guardando empleado:', err);

        },

      });

  }

  private buildPayload(): entity.CreateEmployee {

    const raw = this.form.getRawValue();

    const payload: entity.CreateEmployee = {

      full_name: String(raw.full_name ?? '').trim(),

      address: String(raw.address ?? '').trim(),

      birth_date: raw.birth_date!,

      curp: String(raw.curp ?? '').trim().toUpperCase(),

      employee_area_id: Number(raw.employee_area_id),

      position: String(raw.position ?? '').trim(),

      entry_date: raw.entry_date!,

      discharge_date: raw.discharge_date ?? null,

      reentry_date: raw.reentry_date ?? null,

      weekly_salary: Number(raw.weekly_salary ?? 0),

    };

    // En edición no sobrescribir configuraciones que el usuario no modificó.
    if (!this.participationLocked && (!this.isEditMode || this.form.controls.include_in_attendance_arrivals.dirty)) {
      payload.include_in_attendance_arrivals = raw.include_in_attendance_arrivals;
    }
    if (!this.participationLocked && (!this.isEditMode || this.form.controls.include_in_payroll.dirty)) {
      payload.include_in_payroll = raw.include_in_payroll;
    }

    if (this.isEditMode && this.photoRemoved && !this.photoFile) {

      payload.photo_key = null;

    }

    return payload;

  }

  private uploadPhotoIfNeeded(employeeId: number) {

    if (!this.photoFile) {

      return of(null);

    }

    const file = this.photoFile;

    return this.storageApi.getEmployeePhotoUploadUrl(employeeId, file).pipe(

      switchMap((presign) =>

        this.storageApi.uploadToS3(presign.uploadUrl, file).pipe(

          switchMap(() =>

            this.employeesService.update(employeeId, {

              photo_key: presign.key,

            }),

          ),

        ),

      ),

    );

  }

  private loadEmployeeAreasCatalog(): void {

    this.employeesService

      .getEmployeeAreasCatalog()

      .pipe(takeUntilDestroyed(this.destroyRef))

      .subscribe({

        next: (response) => {

          this.areaOptions = response ?? [];

        },

        error: (err) => {

          console.error('Error cargando catálogo de áreas de empleados:', err);

        },

      });

  }

  private loadEmployeeById(id: number): void {

    this.employeesService

      .getById(id)

      .pipe(takeUntilDestroyed(this.destroyRef))

      .subscribe({

        next: (response) => {

          this.calculatedAge = response.age ?? null;

          this.photoPreview = response.photoUrl ?? null;

          this.photoRemoved = false;

          this.photoFile = null;

          this.form.patchValue({

            full_name: response.full_name,

            address: response.address,

            birth_date: response.birth_date,

            age: response.age !== null ? `${response.age} años` : '',

            curp: response.curp,

            employee_area_id: response.employee_area_id,

            position: response.position,

            entry_date: response.entry_date,

            discharge_date: response.discharge_date,

            reentry_date: response.reentry_date,

            weekly_salary: Number(response.weekly_salary ?? 0),

            include_in_attendance_arrivals: response.include_in_attendance_arrivals ?? true,

            include_in_payroll: response.include_in_payroll ?? true,

          }, { emitEvent: false });

            this.savedEmploymentDates = {
              entry_date: response.entry_date,
              discharge_date: response.discharge_date,
              reentry_date: response.reentry_date,
            };
            this.participationBeforePreview = null;
            this.syncParticipationControls();
            this.refreshVacationPreview();
            this.loadVacationBalance(id);
            this.loadWorkSchedules();
            this.loadRestSchedules();

        },

        error: (err) => {

          console.error('Error cargando detalle del empleado:', err);

        },

      });

  }

  private navigateToList(): void {

    this.revokePreviewIfBlob();

    this.router.navigateByUrl('/mano-de-obra/empleados');

  }

  private revokePreviewIfBlob(): void {

    if (this.photoPreview?.startsWith('blob:')) {

      try {

        URL.revokeObjectURL(this.photoPreview);

      } catch {}

    }

  }

  private calculateAge(value: string | null | undefined): number | null {

    if (!value) return null;

    const birthDate = new Date(`${value}T00:00:00`);

    if (Number.isNaN(birthDate.getTime())) return null;

    const today = new Date();

    let age = today.getFullYear() - birthDate.getFullYear();

    const monthDiff = today.getMonth() - birthDate.getMonth();

    const dayDiff = today.getDate() - birthDate.getDate();

    if (monthDiff < 0 || (monthDiff === 0 && dayDiff < 0)) {

      age--;

    }

    return age >= 0 ? age : null;

  }

}
