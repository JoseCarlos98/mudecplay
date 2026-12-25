import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { finalize, take } from 'rxjs';

import { ModuleHeader } from '../../../../../shared/ui/module-header/module-header';
import { ModuleHeaderConfig } from '../../../../../shared/ui/module-header/interfaces/module-header-interface';
import { BtnsSection } from '../../../../../shared/ui/btns-section/btns-section';
import { InputField } from '../../../../../shared/ui/input-field/input-field';
import { LoadingOverlay } from '../../../../../shared/ui/loading-overlay/loading-overlay';
import { AuthService } from '../../../../../auth/services/auth.service';
import {
  CorrectPayrollConceptDto,
  PayrollCorrectionScope,
  PayrollPreviewConcept,
  PayrollPreviewEmployee,
} from '../../interfaces/payroll-interfaces';
import { PayrollService } from '../../services/payroll.service';

export interface PayrollCorrectionDialogData {
  runId: string;
  employee: PayrollPreviewEmployee;
  concept: PayrollPreviewConcept;
}

// Contrato de cierre de las tres acciones administrativas de conceptos.
export type PayrollConceptActionDialogResult = false | {
  refreshRequired: true;
  outcome: 'saved' | 'write_failed';
  run_id: string;
  employee_id: number;
};

const AMOUNT_PATTERN = /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/;
const MAX_CENTS = 99_999_999_999_999;
// Límite de DECIMAL(10,2) en expenses y expense_items, en centavos.
const MAX_LINKED_CENTS = 9_999_999_999;
// Límite de DECIMAL(12,2) en employee_compensations, en centavos.
const MAX_COMPENSATION_CENTS = 999_999_999_999;
const EDITABLE_CONCEPTS: Readonly<Record<string, {
  label: string;
  direction: string;
  scope: PayrollCorrectionScope;
}>> = {
  WEEK_BASE: { label: 'Sueldo semanal', direction: 'earning', scope: 'payroll_only' },
  ABSENCE_DEDUCTION: { label: 'Descuento por falta', direction: 'deduction', scope: 'payroll_only' },
  TARDINESS_DEDUCTION: { label: 'Descuento por retardo', direction: 'deduction', scope: 'payroll_only' },
  OVERTIME: { label: 'Horas extra', direction: 'earning', scope: 'source_and_payroll' },
  SUNDAY_WORKED: { label: 'Domingo trabajado', direction: 'earning', scope: 'source_and_payroll' },
  COMPENSATION: { label: 'Compensación', direction: 'earning', scope: 'source_and_payroll' },
  LOAN_PLANNED_DEDUCTION: { label: 'Descuento de préstamo', direction: 'deduction', scope: 'source_and_payroll' },
};

/** Regla compartida entre el detalle y el modal; el backend conserva la autoridad final. */
export function getPayrollCorrectionScope(concept: PayrollPreviewConcept): PayrollCorrectionScope | null {
  if (concept.is_removed && concept.code !== 'LOAN_PLANNED_DEDUCTION') return null;
  if (!Object.prototype.hasOwnProperty.call(EDITABLE_CONCEPTS, concept.code)) return null;
  const rule = EDITABLE_CONCEPTS[concept.code];
  if (!rule || rule.direction !== concept.direction) return null;
  if (rule.scope === 'source_and_payroll') {
    const isCompensation = concept.code === 'COMPENSATION';
    const isLoan = concept.code === 'LOAN_PLANNED_DEDUCTION';
    const sourceModule = isLoan ? 'employee_loans' : isCompensation ? 'employee_compensations' : 'labour_extra_records';
    const keyPrefix = isLoan ? 'loan' : isCompensation ? 'compensation' : 'extra';
    if (isLoan && (concept.loan_is_provisional !== false ||
        !/^[1-9]\d*$/.test(String(concept.loan_repayment_id ?? '')))) return null;
    if (
      concept.source_module !== sourceModule ||
      !/^[1-9]\d*$/.test(String(concept.source_record_id ?? '')) ||
      concept.line_key !== `${keyPrefix}:${concept.source_record_id}`
    ) return null;
  }
  return rule.scope;
}

function toCents(value: string): number | null {
  if (!AMOUNT_PATTERN.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents <= MAX_CENTS ? cents : null;
}

function decimal(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}

@Component({
  selector: 'app-modal-payroll-correction',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatIconModule, ModuleHeader, BtnsSection, LoadingOverlay, InputField],
  templateUrl: './modal-payroll-correction.html',
  styleUrl: './modal-payroll-correction.scss',
})
export class ModalPayrollCorrection {
  readonly data = inject<PayrollCorrectionDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<ModalPayrollCorrection, PayrollConceptActionDialogResult>);
  private readonly service = inject(PayrollService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly headerConfig: ModuleHeaderConfig = {
    modal: true,
    help: {
      title: 'Corrección administrativa',
      message: 'Corrige un importe de una nómina ya cerrada, sin cambiar su autorización original.',
      items: [
        'El alcance depende del concepto: algunos cambios también actualizan el registro de origen.',
        'El motivo queda en el historial de correcciones. Comprueba cualquier pago externo antes de confirmar.',
        'El resultado es una estimación; el sistema valida los importes y el estado de los registros al guardar.',
      ],
      kind: 'info',
    },
  };
  readonly form = this.fb.nonNullable.group({
    new_amount: this.fb.control<number | null>(
      toCents(this.data.concept.amount) === null ? null : Number(this.data.concept.amount),
      [Validators.required, Validators.pattern(AMOUNT_PATTERN)],
    ),
    reason: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(500)]],
  });

  saving = false;
  writeFailed = false;
  errorMessage = '';
  private lastRequest: CorrectPayrollConceptDto | null = null;

  constructor() {
    // Evitar cierre accidental mientras se procesa la corrección.
    this.dialogRef.disableClose = true;
  }

  get employee(): PayrollPreviewEmployee { return this.data.employee; }
  get concept(): PayrollPreviewConcept { return this.data.concept; }
  get conceptLabel(): string { return EDITABLE_CONCEPTS[this.concept.code]?.label ?? this.concept.code; }

  get correctionScope(): PayrollCorrectionScope | null { return getPayrollCorrectionScope(this.concept); }
  get isLinkedExtra(): boolean {
    return this.correctionScope === 'source_and_payroll' &&
      (this.concept.code === 'OVERTIME' || this.concept.code === 'SUNDAY_WORKED');
  }
  get isLinkedCompensation(): boolean {
    return this.correctionScope === 'source_and_payroll' && this.concept.code === 'COMPENSATION';
  }
  get isLinkedLoan(): boolean {
    return this.correctionScope === 'source_and_payroll' && this.concept.code === 'LOAN_PLANNED_DEDUCTION';
  }
  get linkedAmountLimit(): number {
    return (this.isLinkedCompensation || this.isLinkedLoan ? MAX_COMPENSATION_CENTS : MAX_LINKED_CENTS) / 100;
  }
  get isAllowed(): boolean {
    return this.auth.hasRole('ADMIN_GENERAL') && this.correctionScope !== null;
  }

  get linkedAmountInvalid(): boolean {
    const amount = this.newAmount;
    if (this.correctionScope !== 'source_and_payroll' || amount === null) return false;
    const maxCents = this.isLinkedCompensation || this.isLinkedLoan ? MAX_COMPENSATION_CENTS : MAX_LINKED_CENTS;
    return amount < 0 || (!this.isLinkedLoan && amount === 0) || amount > maxCents;
  }

  get oldAmount(): number | null { return toCents(this.concept.amount); }
  get newAmount(): number | null { return toCents(String(this.form.controls.new_amount.value ?? '')); }

  get projection(): { earnings: number; deductions: number; net: number; difference: number } | null {
    const old = this.oldAmount;
    const next = this.newAmount;
    const earnings = toCents(this.employee.earnings);
    const deductions = toCents(this.employee.deductions);
    const net = toCents(this.employee.net);
    if (old === null || next === null || earnings === null || deductions === null || net === null ||
        earnings - deductions !== net || this.linkedAmountInvalid) return null;

    const delta = next - old;
    const nextEarnings = earnings + (this.concept.direction === 'earning' ? delta : 0);
    const nextDeductions = deductions + (this.concept.direction === 'deduction' ? delta : 0);
    const nextNet = nextEarnings - nextDeductions;
    if (nextEarnings < 0 || nextDeductions < 0 || nextNet < 0 ||
        nextEarnings > MAX_CENTS || nextDeductions > MAX_CENTS) return null;
    return { earnings: nextEarnings / 100, deductions: nextDeductions / 100,
      net: nextNet / 100, difference: (nextNet - net) / 100 };
  }

  get canSave(): boolean {
    return !this.saving && !this.writeFailed && this.isAllowed && this.form.valid &&
      this.oldAmount !== null && this.newAmount !== null &&
      this.oldAmount !== this.newAmount && !this.linkedAmountInvalid && this.projection !== null;
  }

  onHeaderAction(action: string): void { if (action === 'close') this.cancel(); }
  onFooterAction(action: string): void {
    if (action === 'cancel' || action === 'close') this.cancel();
    if (action === 'save') this.save();
  }
  cancel(): void {
    if (this.saving) return;
    // Un error tras enviar una escritura puede dejar el resultado sin confirmar.
    // Una cancelación normal (incluye editar sin guardar) no requiere recargar.
    this.dialogRef.close(this.writeFailed ? {
      refreshRequired: true,
      outcome: 'write_failed',
      run_id: this.data.runId,
      employee_id: this.employee.id,
    } : false);
  }

  save(): void {
    const scope = this.correctionScope;
    if (!this.canSave || !scope || this.oldAmount === null || this.newAmount === null) {
      this.form.markAllAsTouched();
      return;
    }
    const expected = decimal(this.oldAmount);
    const next = decimal(this.newAmount);
    const reason = this.form.controls.reason.value.trim();
    let requestId: string;
    // Reutilizar UUID al reintentar exactamente la misma solicitud.
    if (this.lastRequest && this.lastRequest.expected_amount === expected &&
        this.lastRequest.new_amount === next && this.lastRequest.reason === reason &&
        this.lastRequest.correction_scope === scope) {
      requestId = this.lastRequest.request_id;
    } else {
      if (typeof globalThis.crypto?.randomUUID !== 'function') {
        this.errorMessage = 'No se pudo generar el identificador seguro. Usa HTTPS o localhost.';
        return;
      }
      requestId = globalThis.crypto.randomUUID();
    }
    const dto: CorrectPayrollConceptDto = {
      employee_id: this.employee.id,
      line_key: this.concept.line_key,
      expected_amount: expected,
      new_amount: next,
      reason,
      request_id: requestId,
      correction_scope: scope,
    };
    this.lastRequest = dto;
    this.errorMessage = '';
    this.saving = true;
    const previousDisableClose = this.dialogRef.disableClose;
    this.dialogRef.disableClose = true;
    this.form.disable({ emitEvent: false });

    this.service.correctConcept(this.data.runId, dto).pipe(
      take(1),
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        this.saving = false;
        this.dialogRef.disableClose = previousDisableClose;
        this.form.enable({ emitEvent: false });
      }),
    ).subscribe({
      next: response => this.dialogRef.close({
        refreshRequired: true,
        outcome: 'saved',
        run_id: response.run_id,
        employee_id: response.employee_id,
      }),
      error: (error: HttpErrorResponse) => {
        this.writeFailed = true;
        console.error('No se pudo corregir el concepto de nómina:', error);
        const detail = error.error?.message;
        if (error.status === 409) {
          this.errorMessage = typeof detail === 'string' ? detail : 'Conflicto al corregir. Vuelve al detalle para consultar los importes vigentes.';
        } else if (error.status === 0 || error.status >= 500) {
          this.errorMessage = 'No se pudo confirmar el resultado. Cierra este formulario para consultar el estado actual antes de hacer otro cambio.';
        } else {
          this.errorMessage = typeof detail === 'string' ? detail : 'No se pudo registrar la corrección.';
        }
      },
    });
  }
}
