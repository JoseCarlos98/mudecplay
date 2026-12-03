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
import { LoadingOverlay } from '../../../../../shared/ui/loading-overlay/loading-overlay';
import { AuthService } from '../../../../../auth/services/auth.service';
import {
  CorrectPayrollConceptDto,
  PayrollPreviewConcept,
  PayrollPreviewEmployee,
} from '../../interfaces/payroll-interfaces';
import { PayrollService } from '../../services/payroll.service';

export interface PayrollCorrectionDialogData {
  runId: string;
  employee: PayrollPreviewEmployee;
  concept: PayrollPreviewConcept;
}

const AMOUNT_PATTERN = /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/;
const MAX_CENTS = 99_999_999_999_999;
const EDITABLE_CONCEPTS: Readonly<Record<string, { label: string; direction: string }>> = {
  WEEK_BASE: { label: 'Sueldo semanal', direction: 'earning' },
  ABSENCE_DEDUCTION: { label: 'Descuento por falta', direction: 'deduction' },
  TARDINESS_DEDUCTION: { label: 'Descuento por retardo', direction: 'deduction' },
};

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
  imports: [CommonModule, ReactiveFormsModule, MatIconModule, ModuleHeader, BtnsSection, LoadingOverlay],
  templateUrl: './modal-payroll-correction.html',
  styleUrl: './modal-payroll-correction.scss',
})
export class ModalPayrollCorrection {
  readonly data = inject<PayrollCorrectionDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<ModalPayrollCorrection>);
  private readonly service = inject(PayrollService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly headerConfig: ModuleHeaderConfig = { modal: true };
  readonly form = this.fb.nonNullable.group({
    new_amount: [this.data.concept.amount, [Validators.required, Validators.pattern(AMOUNT_PATTERN)]],
    reason: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(500)]],
  });

  saving = false;
  errorMessage = '';
  private lastRequest: CorrectPayrollConceptDto | null = null;

  constructor() {
    // Evitar cierre accidental mientras se procesa la corrección.
    this.dialogRef.disableClose = true;
  }

  get employee(): PayrollPreviewEmployee { return this.data.employee; }
  get concept(): PayrollPreviewConcept { return this.data.concept; }
  get conceptLabel(): string { return EDITABLE_CONCEPTS[this.concept.code]?.label ?? this.concept.code; }

  get isAllowed(): boolean {
    const rule = EDITABLE_CONCEPTS[this.concept.code];
    return this.auth.hasRole('ADMIN_GENERAL') && !!rule && rule.direction === this.concept.direction;
  }

  get oldAmount(): number | null { return toCents(this.concept.amount); }
  get newAmount(): number | null { return toCents(this.form.controls.new_amount.value); }

  get projection(): { earnings: number; deductions: number; net: number; difference: number } | null {
    const old = this.oldAmount;
    const next = this.newAmount;
    const earnings = toCents(this.employee.earnings);
    const deductions = toCents(this.employee.deductions);
    const net = toCents(this.employee.net);
    if (old === null || next === null || earnings === null || deductions === null || net === null ||
        earnings - deductions !== net) return null;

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
    return !this.saving && this.isAllowed && this.form.valid &&
      this.oldAmount !== null && this.newAmount !== null &&
      this.oldAmount !== this.newAmount && this.projection !== null;
  }

  onHeaderAction(action: string): void { if (action === 'close') this.cancel(); }
  onFooterAction(action: string): void {
    if (action === 'cancel' || action === 'close') this.cancel();
    if (action === 'save') this.save();
  }
  cancel(): void { if (!this.saving) this.dialogRef.close(false); }

  save(): void {
    if (!this.canSave || this.oldAmount === null || this.newAmount === null) {
      this.form.markAllAsTouched();
      return;
    }
    const expected = decimal(this.oldAmount);
    const next = decimal(this.newAmount);
    const reason = this.form.controls.reason.value.trim();
    let requestId: string;
    // Reutilizar UUID al reintentar exactamente la misma solicitud.
    if (this.lastRequest && this.lastRequest.expected_amount === expected &&
        this.lastRequest.new_amount === next && this.lastRequest.reason === reason) {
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
    };
    this.lastRequest = dto;
    this.errorMessage = '';
    this.saving = true;
    this.form.disable({ emitEvent: false });

    this.service.correctConcept(this.data.runId, dto).pipe(
      take(1),
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        this.saving = false;
        this.form.enable({ emitEvent: false });
      }),
    ).subscribe({
      next: response => this.dialogRef.close({ run_id: response.run_id, employee_id: response.employee_id }),
      error: (error: HttpErrorResponse) => {
        console.error('No se pudo corregir el concepto de nómina:', error);
        const detail = error.error?.message;
        if (error.status === 409) {
          this.errorMessage = typeof detail === 'string' ? detail : 'Conflicto al corregir. Vuelve al detalle para consultar los importes vigentes.';
        } else if (error.status === 0 || error.status >= 500) {
          this.errorMessage = 'No se pudo confirmar el resultado. Puedes reintentar sin cambiar los datos; al volver al detalle se deberá actualizar la nómina.';
        } else {
          this.errorMessage = typeof detail === 'string' ? detail : 'No se pudo registrar la corrección.';
        }
      },
    });
  }
}
