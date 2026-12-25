import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { finalize, take } from 'rxjs';
import { ModuleHeader } from '../../../../../shared/ui/module-header/module-header';
import { ModuleHeaderConfig } from '../../../../../shared/ui/module-header/interfaces/module-header-interface';
import { BtnsSection } from '../../../../../shared/ui/btns-section/btns-section';
import { LoadingOverlay } from '../../../../../shared/ui/loading-overlay/loading-overlay';
import { InputSelect, SelectCatalogOption } from '../../../../../shared/ui/input-select/input-select';
import { InputField } from '../../../../../shared/ui/input-field/input-field';
import { AuthService } from '../../../../../auth/services/auth.service';
import { PayrollService } from '../../services/payroll.service';
import { PayrollAddConceptCode, PayrollClosedConceptCandidate, PayrollPreviewConcept, PayrollPreviewEmployee } from '../../interfaces/payroll-interfaces';
import { getPayrollCorrectionScope, type PayrollConceptActionDialogResult } from '../modal-payroll-correction/modal-payroll-correction';

export interface PayrollConceptChangeData {
  runId: string;
  employee: PayrollPreviewEmployee;
  mode: 'add' | 'remove';
  concept?: PayrollPreviewConcept;
}
const LABELS: Record<PayrollAddConceptCode, string> = {
  COMPENSATION: 'Compensación', OVERTIME: 'Horas extra', SUNDAY_WORKED: 'Domingo trabajado',
  LOAN_PLANNED_DEDUCTION: 'Descuento de préstamo', TARDINESS_DEDUCTION: 'Retardo', ABSENCE_DEDUCTION: 'Faltas agrupadas',
};
function cents(value: string): number | null {
  const m = /^(0|[1-9]\d{0,11})(?:\.(\d{1,2}))?$/.exec(String(value ?? '').trim());
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null;
}
function money(value: number): string { return `${Math.floor(value / 100)}.${String(value % 100).padStart(2, '0')}`; }

@Component({
  selector: 'app-modal-payroll-concept-change', standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatIconModule, MatCheckboxModule, ModuleHeader, BtnsSection, LoadingOverlay, InputSelect, InputField],
  templateUrl: './modal-payroll-concept-change.html', styleUrl: './modal-payroll-concept-change.scss',
})
export class ModalPayrollConceptChange implements OnInit {
  readonly data = inject<PayrollConceptChangeData>(MAT_DIALOG_DATA);
  private readonly service = inject(PayrollService);
  private readonly auth = inject(AuthService);
  private readonly dialogRef = inject(MatDialogRef<ModalPayrollConceptChange, PayrollConceptActionDialogResult>);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);
  readonly headerConfig: ModuleHeaderConfig = this.data.mode === 'remove' ? {
    modal: true,
    help: {
      title: 'Retiro de un concepto',
      message: 'Retira un concepto de una nómina cerrada mediante una corrección administrativa.',
      items: [
        'Revisa si se cancela o revierte también el registro de origen.',
        'La autorización original y el historial se conservan; no se generan pagos bancarios.',
        'Comprueba el nuevo neto e indica el motivo antes de confirmar.',
      ],
      kind: 'info',
    },
  } : {
    modal: true,
    help: {
      title: 'Incorporar un concepto',
      message: 'Agrega a una nómina cerrada un registro de origen elegible para ese trabajador y período.',
      items: [
        'El tipo y el registro de origen determinan el alcance de la operación.',
        'En los préstamos, captura un monto positivo dentro del máximo disponible.',
        'Comprueba el resultado estimado, registra el motivo y confirma el impacto.',
      ],
      kind: 'info',
    },
  };
  readonly types = (Object.keys(LABELS) as PayrollAddConceptCode[]).map(code => ({ code, label: LABELS[code] }));
  candidates: PayrollClosedConceptCandidate[] = [];
  warnings: string[] = [];
  readonly form = this.fb.group({
    code: this.fb.nonNullable.control<PayrollAddConceptCode | ''>(''),
    selectedKey: this.fb.nonNullable.control(''),
    amount: this.fb.control<number | null>(null),
    reason: this.fb.nonNullable.control('', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(500)]),
    confirmed: this.fb.nonNullable.control(false, Validators.requiredTrue),
  });
  typeOptions: SelectCatalogOption[] = [];
  candidateOptions: SelectCatalogOption[] = [];
  get code(): PayrollAddConceptCode | '' { return this.form.controls.code.value || ''; }
  get selectedKey(): string { return String(this.form.controls.selectedKey.value ?? ''); }
  get amount(): string { return this.isLoan ? String(this.form.controls.amount.value ?? '') : String(this.selected?.amount ?? ''); }
  get loanAmountIssue(): string | null {
    if (!this.isLoan || !this.selected || this.amount === '') return null;
    const value = cents(this.amount);
    const max = cents(this.selected.max_amount ?? '');
    if (max === null) return 'No se pudo validar el máximo disponible.';
    if (value === null || value <= 0) return 'Ingresa un importe mayor a $0.00 con hasta dos decimales.';
    if (value > max) return 'El descuento supera el máximo disponible.';
    return null;
  }
  get reason(): string { return String(this.form.controls.reason.value ?? ''); }
  get confirmed(): boolean { return this.form.controls.confirmed.value === true; }
  loading = false;
  saving = false;
  loadFailed = false;
  writeFailed = false;
  errorMessage = '';

  get removing(): boolean { return this.data.mode === 'remove'; }
  get concept(): PayrollPreviewConcept | undefined { return this.data.concept; }
  get selected(): PayrollClosedConceptCandidate | undefined { return this.filtered.find(item => this.key(item) === this.selectedKey); }
  get filtered(): PayrollClosedConceptCandidate[] { return this.candidates.filter(item => item.concept_code === this.code); }
  get isLoan(): boolean { return this.code === 'LOAN_PLANNED_DEDUCTION'; }
  key(item: PayrollClosedConceptCandidate): string { return item.source_record_id ?? 'grouped'; }
  label(code: string): string { return LABELS[code as PayrollAddConceptCode] ?? code; }
  count(code: PayrollAddConceptCode): number { return this.candidates.filter(item => item.concept_code === code).length; }
  get scope() { return this.concept ? getPayrollCorrectionScope(this.concept) : null; }
  get validRemoval(): boolean { return !!this.concept && this.concept.code !== 'WEEK_BASE' && !this.concept.is_removed && (cents(this.concept.amount) ?? 0) > 0 && this.scope !== null; }
  get allowed(): boolean { return this.auth.hasRole('ADMIN_GENERAL') && (!this.removing || this.validRemoval); }
  ngOnInit(): void {
    if (!this.allowed) { this.loadFailed = true; return; }
    const resetConfirmation = () => this.form.controls.confirmed.setValue(false, { emitEvent: false });
    this.form.controls.code.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.form.controls.selectedKey.reset('', { emitEvent: false });
      this.form.controls.amount.reset(null, { emitEvent: false });
      this.candidateOptions = this.filtered.map(item => ({
        id: this.key(item),
        name: [item.source_date, item.description, item.amount ? '$' + item.amount : null].filter(Boolean).join(' · '),
      }));
      resetConfirmation();
    });
    this.form.controls.selectedKey.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.form.controls.amount.reset(null, { emitEvent: false });
      resetConfirmation();
    });
    this.form.controls.amount.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(resetConfirmation);
    this.form.controls.reason.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(resetConfirmation);
    if (this.removing) return;
    this.loading = true;
    this.service.getClosedConceptCandidates(this.data.runId, this.data.employee.id)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef), finalize(() => { this.loading = false; }))
      .subscribe({ next: response => {
          this.candidates = response.candidates;
          this.warnings = response.warnings;
          this.typeOptions = this.types.map(type => ({ id: type.code, name: `${type.label} (${this.count(type.code)})` }));
        },
        error: () => { this.loadFailed = true; this.errorMessage = 'No fue posible consultar los registros disponibles. Cierra y vuelve a abrir el formulario para reintentar la consulta.'; } });
  }
  get projection(): { earnings: number; deductions: number; net: number } | null {
    const employee = this.data.employee;
    const e = cents(employee.earnings), d = cents(employee.deductions), n = cents(employee.net);
    const value = cents(this.removing ? this.concept?.amount ?? '' : this.amount);
    if (e === null || d === null || n === null || e - d !== n || value === null || value <= 0) return null;
    if (!this.removing) {
      if (!this.selected) return null;
      if (this.isLoan ? value > (cents(this.selected.max_amount ?? '') ?? 0) : value !== cents(this.selected.amount ?? '')) return null;
    }
    const earning = this.removing ? this.concept?.direction === 'earning' : ['COMPENSATION','OVERTIME','SUNDAY_WORKED'].includes(this.code);
    const delta = this.removing ? -value : value;
    const earnings = e + (earning ? delta : 0), deductions = d + (earning ? 0 : delta);
    const net = earnings - deductions;
    if (earnings < 0 || deductions < 0 || net < 0 || earnings > 99_999_999_999_999 || deductions > 99_999_999_999_999) return null;
    return { earnings: earnings / 100, deductions: deductions / 100, net: net / 100 };
  }
  get canSave(): boolean { return this.allowed && !this.loading && !this.saving && !this.loadFailed && !this.writeFailed && this.confirmed && this.reason.trim().length > 0 && this.reason.trim().length <= 500 && this.projection !== null; }
  get impact(): string {
    const code = this.removing ? this.concept?.code : this.code;
    if (code === 'COMPENSATION') return this.removing ? 'Se cancelará la compensación de origen. No afecta proyectos. No uses esta operación para trasladar una compensación válida.' : 'Se incorporará la compensación aprobada, sin afectar proyectos.';
    if (code === 'OVERTIME' || code === 'SUNDAY_WORKED') return this.removing ? 'Se cancelará el registro de Mano de Obra y se desactivará su gasto. No uses esta operación si el trabajo fue válido o tiene pagos externos.' : 'Se utilizará el registro autorizado y su gasto existente, sin generar otro.';
    if (code === 'LOAN_PLANNED_DEDUCTION') return this.removing ? 'Se revertirá el abono y se restaurará el saldo real del préstamo.' : 'Se aplicará un abono definitivo al préstamo, respetando las demás reservas.';
    if (code === 'ABSENCE_DEDUCTION') return this.removing ? 'Se retirará el descuento agrupado completo y se restaurarán los días pagados registrados en la nómina. No se modifican asistencias.' : 'Se incorporarán las faltas confirmadas adicionales y se ajustarán los días pagados históricos.';
    return 'Se modifica únicamente la nómina; no se cambia la asistencia de origen.';
  }
  onAction(action: string): void { if (action === 'save') this.save(); else if (action === 'cancel' || action === 'close') this.close(); }
  close(): void {
    if (this.saving) return;
    // La consulta de candidatos y los cambios sin guardar no modifican la nómina.
    // Tras una escritura fallida, se consulta el estado vigente por seguridad.
    this.dialogRef.close(this.writeFailed ? {
      refreshRequired: true,
      outcome: 'write_failed',
      run_id: this.data.runId,
      employee_id: this.data.employee.id,
    } : false);
  }
  save(): void {
    if (!this.canSave || typeof globalThis.crypto?.randomUUID !== 'function') { if (this.canSave) this.errorMessage = 'Usa HTTPS o localhost para generar la solicitud segura.'; return; }
    const common = { employee_id: this.data.employee.id, reason: this.reason.trim(), request_id: globalThis.crypto.randomUUID() };
    const concept = this.concept, selected = this.selected, scope = this.scope;
    const value = cents(this.removing ? concept?.amount ?? '' : this.amount);
    if (value === null) return;
    const request = this.removing && concept && scope ? this.service.removeClosedConcept(this.data.runId, { ...common, line_key: concept.line_key, expected_amount: money(value), correction_scope: scope })
      : !this.removing && selected ? this.service.addClosedConcept(this.data.runId, { ...common, concept_code: selected.concept_code, ...(selected.source_record_id ? { source_record_id: selected.source_record_id } : {}), amount: money(value) }) : null;
    if (!request) return;
    this.saving = true;
    this.form.disable({ emitEvent: false });
    const priorDisable = this.dialogRef.disableClose;
    this.dialogRef.disableClose = true;
    request.pipe(take(1), takeUntilDestroyed(this.destroyRef), finalize(() => { this.saving = false; this.dialogRef.disableClose = priorDisable; }))
      .subscribe({ next: result => this.dialogRef.close({
        ...result,
        refreshRequired: true,
        outcome: 'saved',
      }), error: (error: HttpErrorResponse) => {
        this.writeFailed = true;
        const detail = error.error?.message;
        this.errorMessage = (typeof detail === 'string' ? detail : 'No se pudo confirmar la operación.') + ' Cierra este formulario para consultar el estado actual antes de hacer otro cambio.';
      } });
  }
}
