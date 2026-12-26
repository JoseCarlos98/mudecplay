import { finalize } from 'rxjs';
import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
  ValidatorFn,
} from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

// Angular Material
import { MatIconModule } from '@angular/material/icon';

// UI compartidos
import { ModuleHeader } from '../../../../shared/ui/module-header/module-header';
import { ModuleHeaderConfig } from '../../../../shared/ui/module-header/interfaces/module-header-interface';
import { Autocomplete } from '../../../../shared/ui/autocomplete/autocomplete';
import { InputField } from '../../../../shared/ui/input-field/input-field';
import { BtnsSection } from '../../../../shared/ui/btns-section/btns-section';

// Servicios
import { WarehouseService } from '../../services/warehouse.service';

// Interfaces
import { Catalog } from '../../../../shared/interfaces/general-interfaces';
import * as entity from '../../interfaces/warehouse-interfaces';
import { toIdForm } from '../../../../shared/helpers/general-helpers';

const HEADER_CONFIG: ModuleHeaderConfig = {
  modal: true,
  help: {
    title: 'Asignar material',
    message: 'Registra una salida del lote hacia un proyecto. La cantidad disponible se reduce y el costo de esa salida se asigna al proyecto seleccionado.',
  },
};

const validQuantityPrecision: ValidatorFn = (control) => {
  const value = control.value;
  return value == null || (Number.isFinite(value) && Number(value.toFixed(4)) === value)
    ? null
    : { quantityPrecision: true };
};

@Component({
  selector: 'app-modal-warehouse-lots',
  imports: [
    CommonModule,
    ReactiveFormsModule,

    // UI
    ModuleHeader,
    Autocomplete,
    InputField,
    BtnsSection,

    // Material
    MatIconModule,
  ],
  templateUrl: './modal-warehouse-lots.html',
  styleUrl: './modal-warehouse-lots.scss',
})
export class ModalWarehouseLots implements OnInit {
  readonly saving = signal(false);

  readonly data = inject<entity.WarehouseLotResponseDto>(MAT_DIALOG_DATA);

  private readonly warehouseService = inject(WarehouseService);
  private readonly dialogRef = inject(MatDialogRef<ModalWarehouseLots>);
  private readonly fb = inject(FormBuilder);

  readonly headerConfig = HEADER_CONFIG;

  form = this.fb.group({
    project_id: this.fb.control<Catalog | null>(null, {
      validators: Validators.required,
    }),
    quantity: this.fb.control<number | null>(null, {
      validators: [Validators.required, Validators.min(0.0001)],
    }),
    notes: this.fb.control<string | null>(null, { validators: Validators.maxLength(500) }),
  });

  ngOnInit(): void {
    this.form.get('quantity')?.setValidators([
      Validators.required,
      Validators.min(0.0001),
      Validators.max(Number(this.data.available_quantity ?? 0)),
      validQuantityPrecision,
    ]);

    this.form.get('quantity')?.updateValueAndValidity({ emitEvent: false });
  }

  get availableText(): string {
    return this.formatQuantity(this.data.available_quantity, this.data.unit);
  }

  get canAssign(): boolean {
    return this.data.status !== 'cancelled' && Number(this.data.available_quantity) > 0;
  }

  get canSave(): boolean {
    const projectId = toIdForm(this.form.controls.project_id.value);
    return this.canAssign && !this.saving() && this.form.valid &&
      projectId !== null && Number.isSafeInteger(projectId) && projectId > 0;
  }

  get assignedPreviewAmount(): number {
    const quantity = Number(this.form.controls.quantity.value ?? 0);
    const unitCost = Number(this.data.unit_cost ?? 0);
    if (!this.canAssign || this.form.controls.quantity.invalid) return 0;
    return Number((quantity * unitCost).toFixed(2));
  }

  get availableAfterAssignmentText(): string {
    if (!this.canAssign || this.form.controls.quantity.invalid) return '—';
    const remaining = Number(this.data.available_quantity) - Number(this.form.controls.quantity.value);
    return this.formatQuantity(remaining, this.data.unit);
  }

  private formatQuantity(value: number, unit?: string | null): string {
    const quantity = Number(value ?? 0).toLocaleString('es-MX', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 4,
    });

    return `${quantity} ${unit ?? ''}`.trim();
  }

  saveData(): void {
    if (this.saving() || !this.canAssign) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();

    const projectId = toIdForm(raw.project_id);
    const quantity = Number(raw.quantity ?? 0);
    const available = Number(this.data.available_quantity ?? 0);

    if (projectId === null || !Number.isSafeInteger(projectId) || projectId <= 0) {
      this.form.get('project_id')?.setErrors({ required: true });
      this.form.get('project_id')?.markAsTouched();
      return;
    }

    if (!Number.isFinite(quantity) || Number(quantity.toFixed(4)) !== quantity) {
      this.form.get('quantity')?.setErrors({ quantityPrecision: true });
      this.form.get('quantity')?.markAsTouched();
      return;
    }

    if (quantity <= 0) {
      this.form.get('quantity')?.setErrors({ min: true });
      this.form.get('quantity')?.markAsTouched();
      return;
    }

    if (quantity > available) {
      this.form.get('quantity')?.setErrors({ max: true });
      this.form.get('quantity')?.markAsTouched();
      return;
    }

    const payload: entity.AssignWarehouseLotDto = {
      project_id: projectId,
      quantity,
      notes: raw.notes?.trim() || null,
    };

    this.saving.set(true);
    this.warehouseService.assignWarehouseLot(this.data.id, payload).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (response) => {
        if (response.success) this.closeModal(true);
      },
      error: (err) => console.error('Error al asignar material:', err),
    });
  }

  onBtnsSectionAction(action: string): void {
    switch (action) {
      case 'cancel':
        this.closeModal();
        break;
    }
  }

  closeModal(saved?: boolean): void {
    if (this.saving() && !saved) return;
    this.dialogRef.close(!!saved);
  }
}
