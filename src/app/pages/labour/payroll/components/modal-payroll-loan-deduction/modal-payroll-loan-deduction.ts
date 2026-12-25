import { CommonModule } from '@angular/common';
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { finalize, distinctUntilChanged, of, Subscription, switchMap, take } from 'rxjs';

import { ModuleHeader } from '../../../../../shared/ui/module-header/module-header';
import {
  ModuleHeaderAction,
  ModuleHeaderConfig,
} from '../../../../../shared/ui/module-header/interfaces/module-header-interface';
import {
  BtnsSection,
  ModuleFooterAction,
} from '../../../../../shared/ui/btns-section/btns-section';
import { InputSelect, SelectCatalogOption } from '../../../../../shared/ui/input-select/input-select';
import { Autocomplete } from '../../../../../shared/ui/autocomplete/autocomplete';
import { Catalog } from '../../../../../shared/interfaces/general-interfaces';
import { InputField } from '../../../../../shared/ui/input-field/input-field';
import { LoadingOverlay } from '../../../../../shared/ui/loading-overlay/loading-overlay';
import {
  PayrollLoanForDeduction,
  PayrollPeriodDto,
  PayrollPreviewEmployee,
  PayrollRunPreview,
} from '../../interfaces/payroll-interfaces';
import { PayrollService } from '../../services/payroll.service';

const HEADER_CONFIG: ModuleHeaderConfig = {
  modal: true,
  help: {
    title: 'Descuento previsto de préstamo',
    message: 'Configura una reserva para este borrador, no un abono real.',
    items: [
      'El máximo disponible considera las reservas de otras nóminas y permite ajustar la propuesta actual.',
      'Captura cero para retirar una propuesta existente.',
      'El saldo real se actualiza al autorizar y cerrar la nómina.',
    ],
    kind: 'info',
  },
};

@Component({
  selector: 'app-modal-payroll-loan-deduction',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatIconModule,
    ModuleHeader,
    BtnsSection,
    InputSelect,
    Autocomplete,
    InputField,
    LoadingOverlay,
  ],
  templateUrl: './modal-payroll-loan-deduction.html',
  styleUrl: './modal-payroll-loan-deduction.scss',
})
export class ModalPayrollLoanDeduction {
  readonly data = inject<{ period: PayrollPeriodDto }>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<ModalPayrollLoanDeduction>);
  private readonly service = inject(PayrollService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly headerConfig = HEADER_CONFIG;
  readonly form = this.fb.group({
    employee_id: this.fb.control<number | string | null>(null, Validators.required),
    // El préstamo depende del trabajador: empieza bloqueado hasta cargar sus préstamos.
    loan_id: this.fb.nonNullable.control(
      { value: '', disabled: true },
      Validators.required,
    ),
    amount: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(0),
      Validators.max(9999999999.99),
    ]),
  });

  loading = true;
  loadingLoans = false;
  saving = false;
  noDraft = false;
  draftLoadFailed = false;
  loanLoadFailed = false;
  runId: string | null = null;
  preview: PayrollRunPreview | null = null;
  employeeCatalog: Catalog[] = [];
  selectedEmployee: Catalog | null = null;
  loanOptions: SelectCatalogOption[] = [];
  loans: PayrollLoanForDeduction[] = [];
  private loansSubscription?: Subscription;

  get period(): PayrollPeriodDto { return this.data.period; }

  get employee(): PayrollPreviewEmployee | undefined {
    const selected = this.selectedEmployee;
    if (!selected || this.form.controls.employee_id.value !== selected.id) return undefined;
    return this.preview?.employees.find(value => Number(value.id) === Number(selected.id));
  }

  get selectedLoan(): PayrollLoanForDeduction | undefined {
    return this.loans.find(value => String(value.id) === String(this.form.controls.loan_id.value));
  }

  /** Ayuda contextual; el interceptor global sigue gestionando errores del servidor. */
  get loanSelectionHint(): string | null {
    if (this.loading || !this.preview || this.noDraft) return null;
    if (!this.employee) return 'Primero selecciona un trabajador.';
    if (this.loadingLoans) return 'Consultando préstamos activos...';
    if (this.loanLoadFailed) return 'No fue posible consultar los préstamos. Vuelve a seleccionar el trabajador.';
    if (!this.loans.length) return 'El trabajador no tiene préstamos activos con saldo pendiente.';
    return null;
  }

  get currentPlan(): number {
    const loan = this.selectedLoan;
    if (!loan) return 0;
    const item = this.employee?.concepts.find(
      concept => concept.code === 'LOAN_PLANNED_DEDUCTION' &&
        concept.source_module === 'employee_loans' &&
        String(concept.source_record_id) === String(loan.id),
    );
    return Number(item?.amount ?? 0);
  }

  // Misma precisión en centavos que el desglose de préstamos del detalle.
  private parseLoanCents(value: unknown): number | null {
    const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(String(value ?? '').trim());
    if (!match) return null;
    const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
    return Number.isSafeInteger(cents) && cents <= 999_999_999_999 ? cents : null;
  }

  get amountIssue(): string | null {
    const loan = this.selectedLoan;
    const value = this.form.controls.amount.value;
    if (!loan) return null;
    const limit = this.parseLoanCents(loan.max_deduction);
    if (limit === null) return 'No se pudo validar el máximo disponible.';
    if (value === null || value === undefined || String(value).trim() === '') return null;
    const amount = this.parseLoanCents(value);
    if (amount === null) return 'Ingresa un importe válido con hasta dos decimales.';
    if (amount > limit) return 'El importe supera el máximo disponible de ' + this.mx(limit / 100) + '.';
    if (amount === 0 && this.currentPlan <= 0) return 'No hay una propuesta existente para retirar.';
    return null;
  }

  get canSave(): boolean {
    const value = this.form.controls.amount.value;
    return !this.loading && !this.loadingLoans && !this.saving &&
      !this.draftLoadFailed && !this.loanLoadFailed && this.period.status === 'open' &&
      this.preview?.run.status === 'draft' && !!this.runId && !!this.selectedEmployee &&
      !!this.selectedLoan && !!this.employee && this.form.valid &&
      value !== null && value !== undefined && String(value).trim() !== '' && !this.amountIssue;
  }

  constructor() {
    // El autocomplete compartido emite texto al escribir e ID al seleccionar.
    // Nunca permitimos guardar usando únicamente texto tecleado.
    this.form.controls.employee_id.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(value => {
        if (!this.selectedEmployee || value !== this.selectedEmployee.id) {
          this.selectedEmployee = null;
          this.clearLoanSelection();
        }
      });

    this.form.controls.loan_id.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.onLoanChanged());

    this.loadDraft();
  }

  private loadDraft(): void {
    this.loading = true;
    this.draftLoadFailed = false;
    this.service.getPeriodRuns(String(this.period.id))
      .pipe(
        take(1),
        switchMap(runs => {
          const draft = runs.find(run => run.status === 'draft');
          if (!draft) return of(null);
          this.runId = String(draft.id);
          return this.service.getRunPreview(this.runId);
        }),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => { this.loading = false; }),
      )
      .subscribe({
        next: preview => {
          this.noDraft = preview === null || preview.run.status !== 'draft';
          this.preview = preview?.run.status === 'draft' ? preview : null;
          // Mostrar solo los trabajadores incluidos en este borrador.
          this.employeeCatalog = (this.preview?.employees ?? []).map(employee => ({
            id: Number(employee.id),
            name: employee.name || `Empleado #${employee.id}`,
          }));
          if (this.noDraft) this.runId = null;
        },
        error: error => {
          this.draftLoadFailed = true;
          this.preview = null;
          this.runId = null;
          console.error('No fue posible consultar el borrador de nómina:', error);
          // El interceptor global gestiona la notificación.
        },
      });
  }

  onEmployeeSelected(option: Catalog): void {
    const id = Number(option?.id);
    const available = this.employeeCatalog.some(item => item.id === option.id);
    if (!Number.isSafeInteger(id) || id <= 0 || !available) return;
    this.selectedEmployee = option;
    this.onEmployeeChanged(id);
  }

  private clearLoanSelection(): void {
    this.loansSubscription?.unsubscribe();
    this.loadingLoans = false;
    this.loanLoadFailed = false;
    this.loans = [];
    this.loanOptions = [];
    const loanControl = this.form.controls.loan_id;
    loanControl.reset({ value: '', disabled: true }, { emitEvent: false });
    loanControl.markAsPristine();
    loanControl.markAsUntouched();
    this.form.controls.amount.reset(null, { emitEvent: false });
  }

  private onEmployeeChanged(id: number): void {
    this.clearLoanSelection();
    const employee = this.employee;
    if (!this.runId || !employee || !Number.isSafeInteger(id) || id <= 0) {
      this.loadingLoans = false;
      return;
    }

    this.loadingLoans = true;
    this.loansSubscription = this.service.getActiveLoansForRun(this.runId, id)
      .pipe(
        take(1),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => { this.loadingLoans = false; }),
      )
      .subscribe({
        next: loans => {
          this.loans = loans;
          this.loanOptions = loans.map(loan => ({
            id: String(loan.id),
            name: `Préstamo #${loan.id} · disp. ${this.mx(loan.max_deduction)}`,
          }));
          // Solo se habilita si el trabajador realmente tiene préstamos disponibles.
          if (loans.length) {
            const loanControl = this.form.controls.loan_id;
            loanControl.enable({ emitEvent: false });
            loanControl.markAsPristine();
            loanControl.markAsUntouched();
          }
        },
        error: error => {
          this.loanLoadFailed = true;
          console.error('No fue posible consultar los préstamos activos del empleado:', error);
          // El interceptor global gestiona la notificación.
        },
      });
  }

  private onLoanChanged(): void {
    const value = this.currentPlan;
    this.form.controls.amount.reset(value > 0 ? value : null, { emitEvent: false });
  }

  private mx(value: string | number): string {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency', currency: 'MXN', minimumFractionDigits: 2,
    }).format(Number(value));
  }

  onHeaderAction(action: ModuleHeaderAction | string): void {
    if (action === 'close') this.cancel();
  }

  onFooterAction(action: ModuleFooterAction | string): void {
    if (action === 'cancel') this.cancel();
    if (action === 'save') this.save();
  }

  cancel(): void {
    if (!this.saving) this.dialogRef.close(false);
  }

  save(): void {
    if (!this.canSave || !this.runId) {
      this.form.markAllAsTouched();
      return;
    }

    const employee = this.employee;
    const loan = this.selectedLoan;
    if (!employee || !loan) return;

    const amount = Number(this.form.controls.amount.value);
    this.saving = true;
    this.service.setLoanDeduction(this.runId, {
      employee_id: employee.id,
      loan_id: String(loan.id),
      amount: amount.toFixed(2),
    })
      .pipe(
        take(1),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => { this.saving = false; }),
      )
      .subscribe({
        next: result => this.dialogRef.close({ run_id: result.run_id }),
        error: error => {
          console.error('No se pudo actualizar el descuento previsto de préstamo:', error);
          // El interceptor global gestiona la notificación.
        },
      });
  }
}
