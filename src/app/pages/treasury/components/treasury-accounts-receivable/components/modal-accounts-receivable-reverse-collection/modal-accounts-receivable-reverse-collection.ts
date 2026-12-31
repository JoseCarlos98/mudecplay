import { CommonModule } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import { ModuleHeader } from '../../../../../../shared/ui/module-header/module-header';
import { ModuleHeaderConfig } from '../../../../../../shared/ui/module-header/interfaces/module-header-interface';
import { BtnsSection, ModuleFooterAction } from '../../../../../../shared/ui/btns-section/btns-section';
import { InputField } from '../../../../../../shared/ui/input-field/input-field';
import { LoadingOverlay } from '../../../../../../shared/ui/loading-overlay/loading-overlay';
import { PermissionsService } from '../../../../../../auth/services/permissions.service';
import { roundMoney } from '../../../../../../shared/helpers/general-helpers';
import * as entity from '../../interfaces/treasury-accounts-receivable.interfaces';
import { TreasuryAccountsReceivableService } from '../../services/treasury-accounts-receivable.service';

const HEADER_CONFIG: ModuleHeaderConfig = { modal: true };

// La operación real siempre se ejecuta y se revalida en el backend.
// El snapshot de historial permite anticipar los mismos requisitos e importes.
export function isBankCollectionReversible(
  movement: entity.TreasuryReceivableBankMovementHistoryMovement | null,
  collection: entity.TreasuryReceivableBankMovementHistoryCollection,
): boolean {
  if (!movement || movement.movement_type !== 'inflow' ||
      !['matched', 'partially_matched', 'manually_closed'].includes(movement.status) ||
      !/^\d+$/.test(String(collection.id)) || String(collection.id) === '0' ||
      collection.status !== 'active') {
    return false;
  }

  const applications = collection.applications ?? [];
  const amount = Number(collection.amount);
  const available = Number(movement.available_amount);
  const applied = Number(movement.applied_amount);
  const closed = Number(movement.manual_closed_amount);
  const original = Number(movement.amount);
  if (![amount, available, applied, closed, original].every(value =>
    Number.isFinite(value) && value >= 0) || amount <= 0 ||
    roundMoney(amount) > roundMoney(applied) ||
    roundMoney(available + applied + closed) !== roundMoney(original) ||
    !applications.length ||
    applications.some(application => application.status !== 'active' ||
      !Number.isFinite(Number(application.applied_amount)) ||
      Number(application.applied_amount) < 0)) {
    return false;
  }

  // Sumar las aplicaciones en centavos, como hace reverseCollection.
  const applicationTotal = applications.reduce(
    (total, application) => total + Math.round((Number(application.applied_amount) + Number.EPSILON) * 100), 0);
  return applicationTotal === Math.round((amount + Number.EPSILON) * 100);
}

@Component({
  selector: 'app-modal-accounts-receivable-reverse-collection',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule, MatIconModule, MatTooltipModule,
    ModuleHeader, BtnsSection, InputField, LoadingOverlay,
  ],
  templateUrl: './modal-accounts-receivable-reverse-collection.html',
  styleUrl: './modal-accounts-receivable-reverse-collection.scss',
})
export class ModalAccountsReceivableReverseCollection {
  readonly data = inject<entity.TreasuryReverseCollectionModalData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(
    MatDialogRef<ModalAccountsReceivableReverseCollection, entity.TreasuryReverseCollectionResponse | null>,
  );
  private readonly service = inject(TreasuryAccountsReceivableService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly permissions = inject(PermissionsService);
  readonly headerConfig = HEADER_CONFIG;
  readonly saving = signal(false);

  readonly form = this.fb.group({
    reason: this.fb.control('', {
      nonNullable: true,
      validators: [
        Validators.required,
        control => {
          const length = String(control.value ?? '').trim().length;
          return length >= 5 ? null : {
            minlength: { requiredLength: 5, actualLength: length },
          };
        },
        Validators.maxLength(500),
      ],
    }),
  });

  get collection(): entity.TreasuryReceivableBankMovementHistoryCollection {
    return this.data.collection;
  }

  get movement(): entity.TreasuryReceivableBankMovementHistoryMovement {
    return this.data.movement;
  }

  get activeApplications(): entity.TreasuryReceivableBankMovementHistoryApplication[] {
    return (this.collection.applications ?? []).filter(application => application.status === 'active');
  }

  get collectionAmount(): number {
    return Number(this.collection.amount);
  }

  get currentAvailableAmount(): number {
    return Number(this.movement.available_amount);
  }

  get manualClosedAmount(): number {
    return Number(this.movement.manual_closed_amount);
  }

  get availableAfterReverse(): number {
    return roundMoney(this.currentAvailableAmount + this.collectionAmount);
  }

  get appliedAfterReverse(): number {
    return roundMoney(Math.max(0, Number(this.movement.applied_amount) - this.collectionAmount));
  }

  get restoredApplicationsAmount(): number {
    return roundMoney(this.activeApplications.reduce(
      (total, application) => total + Number(application.applied_amount), 0));
  }

  get referenceDisplay(): string {
    return this.movement.bank_reference?.trim() ||
      this.movement.receipt_number?.trim() ||
      this.movement.tracking_key?.trim() ||
      `Movimiento ${this.movement.id}`;
  }

  get accountDisplay(): string {
    const alias = this.movement.bank_account?.alias?.trim();
    const identifier = this.movement.bank_account?.account_identifier?.trim();
    return [alias, identifier && identifier !== alias ? identifier : null]
      .filter(Boolean).join(' · ') || 'Sin cuenta';
  }

  get validSnapshot(): boolean {
    return isBankCollectionReversible(this.movement, this.collection);
  }

  get canSave(): boolean {
    return !this.saving() && this.permissions.isAdmin() &&
      this.form.valid && this.validSnapshot;
  }

  saveData(): void {
    if (this.saving()) return;
    if (!this.canSave) {
      this.form.markAllAsTouched();
      return;
    }
    const reason = this.form.getRawValue().reason.trim();
    if (reason.length < 5 || reason.length > 500) {
      this.form.markAllAsTouched();
      return;
    }

    const payload: entity.TreasuryReverseCollectionPayload = { reason };
    this.saving.set(true);
    this.service.reverseCollection(this.collection.id, payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: response => {
          if (response?.success) {
            this.dialogRef.close(response);
          }
        },
        error: (error: unknown) => {
          // El interceptor HTTP conserva el mensaje de error del backend.
          console.error('Error al revertir el cobro bancario:', error);
        },
      });
  }

  onBtnsSectionAction(action: ModuleFooterAction): void {
    if (action === 'save') this.saveData();
    if (action === 'cancel') this.closeModal();
  }

  closeModal(): void {
    if (this.saving()) return;
    this.dialogRef.close(null);
  }
}
