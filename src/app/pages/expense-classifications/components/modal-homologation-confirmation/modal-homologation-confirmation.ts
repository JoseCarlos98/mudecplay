import { Component, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { ModuleHeader } from '../../../../shared/ui/module-header/module-header';
import { ModuleHeaderConfig } from '../../../../shared/ui/module-header/interfaces/module-header-interface';
import { BtnsSection, ModuleFooterAction } from '../../../../shared/ui/btns-section/btns-section';

export interface HomologationConfirmationItem {
  key: string;
  displayName: string;
  sourceType: 'concept' | 'product';
  pendingPurchaseOrderCount: number;
}

export interface HomologationConfirmationData {
  kind: 'homologate' | 'deactivate' | 'reactivate';
  title: string;
  subjectLabel: string;
  subjectName: string;
  confirmLabel: string;
  noteTitle: string;
  note: string;
  fields?: readonly { label: string; value: string }[];
  selection?: {
    items: readonly HomologationConfirmationItem[];
    outsideFilterCount: number;
  };
}

/** Confirmación informativa: nunca ejecuta peticiones ni cambia la selección. */
@Component({
  selector: 'app-modal-homologation-confirmation',
  standalone: true,
  imports: [MatIconModule, ModuleHeader, BtnsSection],
  templateUrl: './modal-homologation-confirmation.html',
  styleUrl: './modal-homologation-confirmation.scss',
})
export class ModalHomologationConfirmation {
  readonly data = inject<HomologationConfirmationData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<ModalHomologationConfirmation, boolean>);
  readonly headerConfig: ModuleHeaderConfig = { modal: true };
  readonly expanded = signal(false);
  private readonly previewLimit = 8;
  readonly selection = this.data.selection;
  readonly selectedItems = this.selection?.items ?? [];
  readonly conceptCount = this.selectedItems.filter(item => item.sourceType === 'concept').length;
  readonly productCount = this.selectedItems.length - this.conceptCount;
  readonly pendingOrderCount = this.selectedItems.reduce((total, item) => total + item.pendingPurchaseOrderCount, 0);
  readonly previewItems = this.selectedItems.slice(0, this.previewLimit);
  private closing = false;

  get visibleItems(): readonly HomologationConfirmationItem[] {
    return this.expanded() ? this.selectedItems : this.previewItems;
  }

  get hasMoreItems(): boolean {
    return this.selectedItems.length > this.previewLimit;
  }

  get canConfirm(): boolean {
    return this.data.kind !== 'homologate' || this.selectedItems.length > 0;
  }

  onFooterAction(action: ModuleFooterAction): void {
    if (action === 'cancel') this.closeModal();
    if (action === 'continue' && this.canConfirm) this.finish(true);
  }

  closeModal(): void {
    this.finish(false);
  }

  private finish(confirmed: boolean): void {
    if (this.closing) return;
    this.closing = true;
    this.dialogRef.close(confirmed);
  }
}
