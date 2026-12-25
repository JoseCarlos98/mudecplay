import { CommonModule } from '@angular/common';
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { finalize, forkJoin, of, switchMap, take } from 'rxjs';

import { ModuleHeader } from '../../../../../shared/ui/module-header/module-header';
import {
  ModuleHeaderAction,
  ModuleHeaderConfig,
} from '../../../../../shared/ui/module-header/interfaces/module-header-interface';
import {
  BtnsSection,
  ModuleFooterAction,
} from '../../../../../shared/ui/btns-section/btns-section';
import { InputField } from '../../../../../shared/ui/input-field/input-field';
import { LoadingOverlay } from '../../../../../shared/ui/loading-overlay/loading-overlay';
import { AuthService } from '../../../../../auth/services/auth.service';
import { Autocomplete } from '../../../../../shared/ui/autocomplete/autocomplete';
import { Catalog } from '../../../../../shared/interfaces/general-interfaces';
import {
  PayrollPeriodDto,
  PayrollRunPreview,
} from '../../interfaces/payroll-interfaces';
import { PayrollService } from '../../services/payroll.service';

const HEADER_CONFIG: ModuleHeaderConfig = {
  modal: true,
  help: {
    title: 'Qué implica autorizar y cerrar',
    message: 'La autorización y el cierre se realizan en una sola operación.',
    items: [
      'Verifica asistencias, faltas, retardos, horas extra, domingos, compensaciones y descuentos.',
      'Las incidencias bloqueantes impiden el cierre; las demás advertencias requieren confirmación y justificación.',
      'El empleado autorizador y el usuario que registra la operación se identifican por separado.',
      'Solo se permiten correcciones administrativas autorizadas después del cierre.',
    ],
    kind: 'info',
  },
};

const reasonMinimum: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null =>
  String(control.value ?? '').trim().length >= 5
    ? null
    : { minTrimmedLength: true };

/** Fecha de negocio (Ciudad de México), no fecha UTC del navegador. */
function businessToday(): string {
  const dateParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (key: string) => dateParts.find(item => item.type === key)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

@Component({
  selector: 'app-modal-payroll-approve',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatIconModule,
    MatCheckboxModule,
    Autocomplete,
    ModuleHeader,
    BtnsSection,
    InputField,
    LoadingOverlay,
  ],
  templateUrl: './modal-payroll-approve.html',
  styleUrl: './modal-payroll-approve.scss',
})
export class ModalPayrollApprove {
  readonly data = inject<{ period: PayrollPeriodDto }>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<ModalPayrollApprove>);
  private readonly service = inject(PayrollService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly headerConfig = HEADER_CONFIG;
  readonly form = this.fb.group({
    authorized_by_employee_id: this.fb.control<Catalog | number | string | null>(null, Validators.required),
    reviewConfirmed: this.fb.nonNullable.control(false, Validators.requiredTrue),
    confirmWarnings: this.fb.nonNullable.control(false),
    reason: this.fb.nonNullable.control('', Validators.maxLength(500)),
  });

  loading = true;
  saving = false;
  preview: PayrollRunPreview | null = null;
  hasDraft = false;
  requestFailed = false;
  authorizerOptions: Catalog[] = [];

  get period(): PayrollPeriodDto { return this.data.period; }
  get isBeforeWeekEnd(): boolean { return this.period.week_end > businessToday(); }
  get warningCount(): number { return this.preview?.summary.warnings ?? 0; }
  get hasWarnings(): boolean { return this.warningCount > 0; }
  get blockingWarningCount(): number {
    return this.preview?.employees.reduce((total, employee) => total +
      employee.warnings.filter(warning => typeof warning === 'string' && warning.startsWith('BLOQUEO:')).length, 0) ?? 0;
  }
  get selectedAuthorizerId(): number | null {
    const value = this.form.controls.authorized_by_employee_id.value;
    const id = Number(typeof value === 'object' && value !== null ? value.id : value);
    return Number.isSafeInteger(id) && id > 0 && this.authorizerOptions.some(row => Number(row.id) === id) ? id : null;
  }
  get canApprove(): boolean {
    return !this.loading && !this.saving && !this.isBeforeWeekEnd &&
      this.blockingWarningCount === 0 && this.selectedAuthorizerId !== null &&
      this.hasDraft && this.preview?.run.status === 'draft' &&
      this.period.status === 'open' && this.form.valid &&
      (this.auth.hasRole('NOMINA_EDITOR') || this.auth.hasRole('ADMIN_GENERAL'));
  }

  constructor() {
    this.loadDraft();
  }

  private loadDraft(): void {
    this.loading = true;
    this.requestFailed = false;
    forkJoin({
      preview: this.service.getPeriodRuns(String(this.period.id)).pipe(
        take(1),
        switchMap(runs => {
          const draft = runs.find(run => run.status === 'draft');
          return draft ? this.service.getRunPreview(String(draft.id)) : of(null);
        }),
      ),
      authorizers: this.service.getPayrollAuthorizers().pipe(take(1)),
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.loading = false; }),
    ).subscribe({
      next: ({ preview, authorizers }) => {
        this.authorizerOptions = authorizers.map(row => ({ id: row.employee_id, name: row.employee_name }));
        this.preview = preview?.run.status === 'draft' ? preview : null;
        this.hasDraft = this.preview !== null;
        this.configureWarningValidators();
      },
      error: error => {
        console.error('No fue posible consultar el borrador a autorizar:', error);
        this.authorizerOptions = [];
        this.requestFailed = true;
        this.hasDraft = false;
        // El interceptor global comunica el error.
      },
    });
  }

  private configureWarningValidators(): void {
    const warningsControl = this.form.controls.confirmWarnings;
    const reasonControl = this.form.controls.reason;
    if (this.hasWarnings) {
      warningsControl.setValidators(Validators.requiredTrue);
      reasonControl.setValidators([
        Validators.required,
        reasonMinimum,
        Validators.maxLength(500),
      ]);
    } else {
      warningsControl.clearValidators();
      reasonControl.setValidators(Validators.maxLength(500));
    }
    warningsControl.updateValueAndValidity({ emitEvent: false });
    reasonControl.updateValueAndValidity({ emitEvent: false });
  }

  onHeaderAction(action: ModuleHeaderAction | string): void {
    if (action === 'close') this.cancel();
  }

  onFooterAction(action: ModuleFooterAction | string): void {
    if (action === 'cancel') this.cancel();
    if (action === 'save') this.approve();
  }

  cancel(): void { if (!this.saving) this.dialogRef.close(false); }

  approve(): void {
    const employeeId = this.selectedAuthorizerId;
    if (!this.canApprove || !this.preview || employeeId === null) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving = true;
    const body = this.form.getRawValue();
    const reason = body.reason.trim();
    this.service.approveRun(String(this.preview.run.id), {
      authorized_by_employee_id: employeeId,
      ...(this.hasWarnings ? { confirm_warnings: true } : {}),
      ...(reason ? { reason } : {}),
    }).pipe(
      take(1),
      takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.saving = false; }),
    ).subscribe({
      next: result => this.dialogRef.close({ run_id: result.id }),
      error: error => {
        console.error('No se pudo autorizar la nómina:', error);
        // El interceptor global comunica el error.
      },
    });
  }
}
