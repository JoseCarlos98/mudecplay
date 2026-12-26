import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  ReactiveFormsModule,
  FormBuilder,
  Validators,
  ValidatorFn,
} from '@angular/forms';
import { finalize } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';

import { ModuleHeader } from '../../../../shared/ui/module-header/module-header';
import { ModuleHeaderConfig } from '../../../../shared/ui/module-header/interfaces/module-header-interface';
import {
  BtnsSection,
  ModuleFooterAction,
} from '../../../../shared/ui/btns-section/btns-section';
import { InputField } from '../../../../shared/ui/input-field/input-field';
import { LoadingOverlay } from '../../../../shared/ui/loading-overlay/loading-overlay';

import { WarehouseService } from '../../services/warehouse.service';
import * as entity from '../../interfaces/warehouse-interfaces';

const HEADER_CONFIG: ModuleHeaderConfig = {
  modal: true,
  help: {
    title: 'Cancelar gasto de almacén',
    message: 'El gasto y sus lotes dejarán de estar disponibles. Si existen salidas activas a proyectos, el sistema regresará esas asignaciones automáticamente y retirará su impacto de los reportes. Revisa los importes y registra el motivo antes de confirmar.',
  },
};

const nonBlankReason: ValidatorFn = (control) =>
  typeof control.value === 'string' && !control.value.trim()
    ? { required: true }
    : null;

export type ModalWarehouseCancelData = {
  expenseId?: number;
  id?: number;
};

@Component({
  selector: 'app-modal-warehouse-cancel',
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatIconModule,

    ModuleHeader,
    BtnsSection,
    InputField,
    LoadingOverlay,
  ],
  templateUrl: './modal-warehouse-cancel.html',
  styleUrl: './modal-warehouse-cancel.scss',
})
export class ModalWarehouseCancel implements OnInit {
  readonly data = inject<ModalWarehouseCancelData>(MAT_DIALOG_DATA);

  private readonly warehouseService = inject(WarehouseService);
  private readonly dialogRef = inject(MatDialogRef<ModalWarehouseCancel>);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly snackBar = inject(MatSnackBar);

  readonly headerConfig = HEADER_CONFIG;

  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly preview = signal<entity.WarehouseCancelPreviewDto | null>(null);

  readonly expenseId = computed(() =>
    Number(this.data?.expenseId ?? this.data?.id ?? 0),
  );

  form = this.fb.group({
    reason: this.fb.control<string>('', {
      nonNullable: true,
      validators: [Validators.required, nonBlankReason, Validators.maxLength(500)],
    }),
  });

  ngOnInit(): void {
    this.loadPreview();
  }

  get hasValidPreview(): boolean {
    const id = this.expenseId();
    const preview = this.preview();

    return Number.isSafeInteger(id) && id > 0 &&
      !!preview && Number(preview.expense?.id) === id &&
      !!preview.summary && Array.isArray(preview.lots) && preview.lots.length > 0 &&
      Array.isArray(preview.active_outputs);
  }

  get canSave(): boolean {
    return this.hasValidPreview && !this.loading() && !this.saving() &&
      this.form.valid && !!this.form.controls.reason.value.trim();
  }

  get hasProjectImpact(): boolean {
    return !!this.preview()?.summary?.has_project_impact;
  }

  get activeOutputsCount(): number {
    return Number(this.preview()?.summary?.active_outputs_count ?? 0);
  }

  get totalAmountToRemove(): number {
    return Number(
      this.preview()?.summary?.total_amount_to_remove_from_projects ?? 0,
    );
  }

  get lotsCount(): number {
    return Number(this.preview()?.summary?.lots_count ?? 0);
  }

  get impactTitle(): string {
    return this.hasProjectImpact
      ? 'La cancelación afectará los proyectos asignados'
      : 'Este gasto no tiene impacto en proyectos';
  }

  get impactTotalLabel(): string {
    return this.hasProjectImpact
      ? 'Importe a retirar de proyectos (MXN)'
      : 'Impacto en proyectos (MXN)';
  }

  get beforeConfirmText(): string {
    return 'El gasto dejará de aparecer en el listado y el material de todos sus lotes dejará de estar disponible en almacén.';
  }

  loadPreview(): void {
    if (this.loading() || this.saving()) return;

    const id = this.expenseId();

    this.preview.set(null);

    if (!Number.isSafeInteger(id) || id <= 0) {
      this.notifyLocalError('No se recibió el gasto a cancelar.');
      return;
    }

    this.loading.set(true);

    this.warehouseService
      .getWarehouseCancelPreview(id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (response) => {
          this.preview.set(response);
          if (!this.hasValidPreview) {
            this.preview.set(null);
            this.notifyLocalError('No se recibió la información completa del gasto a cancelar.');
          }
        },
        error: (err) => {
          console.error('Error al cargar preview de cancelación:', err);
        },
      });
  }

  saveData(): void {
    if (this.saving() || this.loading() || !this.hasValidPreview) return;

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const id = this.expenseId();
    const reason = this.form.getRawValue().reason?.trim();

    if (!reason) {
      this.form.controls.reason.setErrors({ required: true });
      this.form.controls.reason.markAsTouched();
      return;
    }

    this.saving.set(true);

    this.warehouseService
      .cancelWarehouseExpense(id, { reason })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (response) => {
          if (response.success) {
            this.dialogRef.close(true);
          }
        },
        error: (err) => {
          console.error('Error al cancelar gasto de almacén:', err);
        },
      });
  }

  onBtnsSectionAction(action: ModuleFooterAction): void {
    switch (action) {
      case 'cancel':
        this.closeModal();
        break;

      default:
        break;
    }
  }

  closeModal(saved = false): void {
    if (this.saving()) return;
    this.dialogRef.close(saved);
  }

  private notifyLocalError(message: string): void {
    // Los errores HTTP ya se notifican en el interceptor global.
    // Solo se notifica aquí una referencia o respuesta inválida local.
    this.snackBar.open(message, '', {
      horizontalPosition: 'end',
      verticalPosition: 'top',
      duration: 6000,
      panelClass: ['snackbar-error'],
    });
  }

  formatQuantity(
    value: number | string | null | undefined,
    unit?: string | null,
  ): string {
    const quantity = Number(value ?? 0).toLocaleString('es-MX', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 4,
    });

    return `${quantity} ${unit ?? ''}`.trim();
  }

  getLotStatusLabel(status: string | null | undefined): string {
    const labels: Record<string, string> = {
      available: 'Disponible',
      partial: 'Parcial',
      depleted: 'Agotado',
      cancelled: 'Cancelado',
    };

    return labels[String(status ?? '')] ?? String(status ?? '-');
  }

  getLotStatusClass(status: string | null | undefined): string {
    const classes: Record<string, string> = {
      available: 'c-form-status--success',
      partial: 'c-form-status--info',
      depleted: 'c-form-status--warning',
      cancelled: 'c-form-status--neutral',
    };
    return classes[String(status ?? '')] ?? 'c-form-status--neutral';
  }
}
