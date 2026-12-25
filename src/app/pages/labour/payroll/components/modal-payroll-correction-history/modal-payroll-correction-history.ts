import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { finalize, take } from 'rxjs';

import { ModuleHeader } from '../../../../../shared/ui/module-header/module-header';
import { ModuleHeaderConfig } from '../../../../../shared/ui/module-header/interfaces/module-header-interface';
import { BtnsSection } from '../../../../../shared/ui/btns-section/btns-section';
import { LoadingOverlay } from '../../../../../shared/ui/loading-overlay/loading-overlay';
import { AuthService } from '../../../../../auth/services/auth.service';
import { PayrollService } from '../../services/payroll.service';
import { PayrollCorrectionHistoryItem, PayrollCorrectionSnapshot, PayrollLoanSourceChanges, PayrollPreviewEmployee } from '../../interfaces/payroll-interfaces';

export interface PayrollCorrectionHistoryDialogData {
  runId: string;
  periodId: string;
  employees: PayrollPreviewEmployee[];
}

@Component({
  selector: 'app-modal-payroll-correction-history',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatButtonModule, MatTooltipModule, ModuleHeader, BtnsSection, LoadingOverlay],
  templateUrl: './modal-payroll-correction-history.html',
  styleUrl: './modal-payroll-correction-history.scss',
})
export class ModalPayrollCorrectionHistory implements OnInit {
  readonly data = inject<PayrollCorrectionHistoryDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<ModalPayrollCorrectionHistory>);
  private readonly service = inject(PayrollService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  readonly headerConfig: ModuleHeaderConfig = {
    modal: true,
    help: {
      title: 'Cómo consultar el historial',
      message: 'Cada registro muestra lo que cambió en una nómina cerrada. Es una consulta de solo lectura.',
      items: [
        'Anterior y posterior corresponden al momento de cada operación, no necesariamente a los importes actuales.',
        'La variación neta es la diferencia del neto posterior respecto al anterior; no representa un pago.',
        'El motivo, el usuario y la fecha permiten identificar la operación sin modificar la autorización original.',
      ],
      kind: 'info',
    },
  };
  rows: PayrollCorrectionHistoryItem[] = [];
  loading = false;
  loadFailed = false;

  private readonly labels: Readonly<Record<string, string>> = {
    WEEK_BASE: 'Sueldo semanal',
    ABSENCE_DEDUCTION: 'Descuento por falta',
    TARDINESS_DEDUCTION: 'Descuento por retardo',
    OVERTIME: 'Horas extras',
    SUNDAY_WORKED: 'Domingo trabajado',
    COMPENSATION: 'Compensación',
    LOAN_PLANNED_DEDUCTION: 'Descuento de préstamo',
  };

  ngOnInit(): void { this.load(); }

  load(): void {
    if (this.loading) return;
    if (!this.auth.hasRole('NOMINA_EDITOR') && !this.auth.hasRole('ADMIN_GENERAL')) {
      this.close();
      return;
    }
    this.loading = true;
    this.loadFailed = false;
    this.rows = [];
    this.service.getCorrectionHistory(this.data.runId).pipe(
      take(1), takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.loading = false; }),
    ).subscribe({
      next: rows => { this.rows = rows; },
      error: error => {
        this.loadFailed = true;
        console.error('No fue posible consultar el historial de correcciones:', error);
      },
    });
  }

  employeeName(id: number): string {
    return this.data.employees.find(employee => employee.id === id)?.name || `Empleado #${id}`;
  }

  operationStatusClass(row: PayrollCorrectionHistoryItem): string {
    const operation = row.operation ?? row.after.operation;
    return operation === 'add' ? 'c-form-status--success' : operation === 'remove' ? 'c-form-status--danger' : 'c-form-status--info';
  }

  operationLabel(row: PayrollCorrectionHistoryItem): string {
    const operation = row.operation ?? row.after.operation;
    return operation === 'add' ? 'Incorporación' : operation === 'remove' ? 'Retiro' : 'Corrección';
  }

  conceptLabel(code: string): string { return this.labels[code] ?? code; }

  conceptDescription(row: PayrollCorrectionHistoryItem): string {
    const loan = this.loanChanges(row.after);
    if (loan) return `Préstamo #${loan.loan_id} · Abono ${loan.repayment_id ? `#${loan.repayment_id}` : 'sin folio'}`;
    return row.after.line_snapshot?.description?.trim() ||
      row.before.line_snapshot?.description?.trim() || this.conceptLabel(row.after.concept_code);
  }

  loanChanges(snapshot: PayrollCorrectionSnapshot): PayrollLoanSourceChanges | null {
    const changes = snapshot.source_changes;
    return snapshot.concept_code === 'LOAN_PLANNED_DEDUCTION' && changes && 'loan_id' in changes && 'repayment_status' in changes
      ? changes : null;
  }

  repaymentStatusLabel(status: PayrollLoanSourceChanges['repayment_status']): string {
    return status === 'applied' ? 'Aplicado' : status === 'reversed' ? 'Revertido' : 'Sin abono';
  }

  loanStatusLabel(status: PayrollLoanSourceChanges['loan_status']): string {
    return status === 'settled' ? 'Liquidado' : 'Activo';
  }

  netDifference(row: PayrollCorrectionHistoryItem): number {
    return (Math.round(Number(row.after.net) * 100) - Math.round(Number(row.before.net) * 100)) / 100;
  }

  onAction(action: string): void {
    if (action === 'close' || action === 'cancel') this.close();
  }

  close(): void { this.dialogRef.close(); }
}
