import { CommonModule } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { ModuleHeader } from '../../../../shared/ui/module-header/module-header';
import { ModuleHeaderConfig } from '../../../../shared/ui/module-header/interfaces/module-header-interface';
import { BtnsSection } from '../../../../shared/ui/btns-section/btns-section';
import { InputField } from '../../../../shared/ui/input-field/input-field';
import { Autocomplete } from '../../../../shared/ui/autocomplete/autocomplete';
import { LoadingOverlay } from '../../../../shared/ui/loading-overlay/loading-overlay';
import { Catalog } from '../../../../shared/interfaces/general-interfaces';
import { toIdForm } from '../../../../shared/helpers/general-helpers';
import { PurchaseOrdersService } from '../../services/purchase-orders.service';
import { ProjectChangeRequest, PurchaseOrderResponseDto } from '../../interfaces/purchase-orders.interfaces';

export type ProjectChangeModalData =
  | { mode: 'request'; order: PurchaseOrderResponseDto }
  | { mode: 'approve' | 'reject'; request: ProjectChangeRequest };

@Component({
  selector: 'app-modal-project-change',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatIconModule, ModuleHeader, BtnsSection, InputField, Autocomplete, LoadingOverlay],
  templateUrl: './modal-project-change.html',
  styleUrl: './modal-project-change.scss',
})
export class ModalProjectChange {
  readonly data = inject<ProjectChangeModalData>(MAT_DIALOG_DATA);
  private readonly fb = inject(FormBuilder);
  private readonly dialogRef = inject(MatDialogRef<ModalProjectChange>);
  private readonly service = inject(PurchaseOrdersService);
  private readonly destroyRef = inject(DestroyRef);
  readonly headerConfig: ModuleHeaderConfig = { modal: true };
  readonly saving = signal(false);
  readonly errorMessage = signal('');
  private selectedCatalogId: string | number | null = null;
  readonly form = this.fb.group({
    project: this.fb.control<unknown>(null, this.data.mode === 'request' ? [Validators.required] : []),
    reason: this.fb.control('', this.data.mode === 'approve' ? [] : [Validators.required, Validators.maxLength(500)]),
  });

  constructor() {
    // El autocomplete también emite texto libre: solo se acepta una opción seleccionada.
    this.form.controls.project.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.selectedCatalogId = null;
    });
  }

  get isReject(): boolean { return this.data.mode === 'reject'; }
  get isApprove(): boolean { return this.data.mode === 'approve'; }
  get isReview(): boolean { return this.data.mode !== 'request'; }
  get reviewRequest(): ProjectChangeRequest | null { return this.data.mode === 'request' ? null : this.data.request; }
  get title(): string { return this.isApprove ? 'Autorizar cambio de proyecto' : this.isReject ? 'Rechazar cambio de proyecto' : 'Cambiar proyecto'; }
  get saveLabel(): string { return this.isApprove ? 'Autorizar' : this.isReject ? 'Rechazar solicitud' : 'Enviar solicitud'; }
  get folio(): string { return this.data.mode === 'request' ? this.data.order.folio : this.data.request.folio ?? String(this.data.request.purchase_order_id); }
  get currentProject(): string { return this.data.mode === 'request' ? this.data.order.project?.name ?? 'Sin proyecto' : this.data.request.previous_project_name_snapshot ?? 'Sin proyecto'; }
  get newProjectName(): string { return this.data.mode !== 'request' ? this.data.request.new_project_name_snapshot : ''; }
  selectProject(option: Catalog): void { this.selectedCatalogId = option.id; }
  get selectedProjectId(): number | null {
    const value = this.form.controls.project.value;
    return value !== null && value === this.selectedCatalogId ? toIdForm(value) : null;
  }
  get sameProject(): boolean { return this.data.mode === 'request' && this.selectedProjectId !== null && this.selectedProjectId === this.data.order.project?.id; }
  get canSave(): boolean {
    const id = this.selectedProjectId;
    if (this.saving() || !this.form.valid) return false;
    if (this.isReview && this.reviewRequest?.status !== 'pending') return false;
    if (this.isApprove) return true;
    return !!this.form.controls.reason.value?.trim() &&
      (this.isReject || (id !== null && Number.isInteger(id) && id > 0 && !this.sameProject));
  }

  saveData(): void {
    if (!this.canSave) { this.form.markAllAsTouched(); return; }
    const reason = this.form.controls.reason.value?.trim() ?? '';
    this.saving.set(true);
    this.errorMessage.set('');
    const request$ = this.data.mode === 'request'
      ? this.service.createProjectChangeRequest(this.data.order.id, { new_project_id: this.selectedProjectId!, reason })
      : this.data.mode === 'approve'
        ? this.service.approveProjectChangeRequest(this.data.request.id)
        : this.service.rejectProjectChangeRequest(this.data.request.id, reason);
    request$.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.saving.set(false))).subscribe({
      next: () => this.dialogRef.close(true),
      error: (err) => {
        const message = err?.error?.message;
        this.errorMessage.set(Array.isArray(message) ? message.join(' · ') : message || 'No se pudo guardar la solicitud. Intenta nuevamente.');
      },
    });
  }
  onFooterAction(action: string): void { if (action === 'cancel') this.closeModal(); }
  closeModal(): void { if (!this.saving()) this.dialogRef.close(false); }
}
