import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { finalize, Subscription } from 'rxjs';
import Panzoom from '@panzoom/panzoom';

import { ModuleHeaderConfig } from '../../../../../../shared/ui/module-header/interfaces/module-header-interface';
import { ModuleHeader } from '../../../../../../shared/ui/module-header/module-header';
import { LoadingOverlay } from '../../../../../../shared/ui/loading-overlay/loading-overlay';
import { BtnsSection } from '../../../../../../shared/ui/btns-section/btns-section';

import { PendingTicketPhotoRow } from '../../../../interfaces/purchase-orders.interfaces';
import { PurchaseOrdersService } from '../../../../services/purchase-orders.service';
import { ExpenseService } from '../../../../../expenses/services/expense.service';
import { ExpenseTicketPhoto } from '../../../../../expenses/interfaces/expense-interfaces';

interface ModalSeePhotoData extends PendingTicketPhotoRow {
  // Solo se suministran cuando el modal se abre desde Gastos.
  expenseId?: number;
  expensePhotos?: ExpenseTicketPhoto[];
}

const HEADER_CONFIG: ModuleHeaderConfig = {
  modal: true,
};

@Component({
  selector: 'app-modal-see-photo',
  standalone: true,
  imports: [
    CommonModule,
    MatIconModule,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    ModuleHeader,
    LoadingOverlay,
    BtnsSection,
  ],
  templateUrl: './modal-see-photo.html',
  styleUrl: './modal-see-photo.scss',
})
export class ModalSeePhoto implements OnInit, OnDestroy {
  readonly data = inject<ModalSeePhotoData>(MAT_DIALOG_DATA);

  @ViewChild('photoViewport') photoViewport?: ElementRef<HTMLElement>;
  @ViewChild('photoImage') photoImage?: ElementRef<HTMLImageElement>;

  private readonly dialogRef = inject(MatDialogRef<ModalSeePhoto>);
  private readonly purchaseOrdersService = inject(PurchaseOrdersService);
  private readonly expenseService = inject(ExpenseService);

  private panzoom?: ReturnType<typeof Panzoom>;
  private wheelTarget?: HTMLElement;
  private photoRequest?: Subscription;
  private downloadRequest?: Subscription;

  readonly headerConfig = HEADER_CONFIG;
  readonly loadingPhoto = signal(false);
  readonly zoomReady = signal(false);
  readonly downloadingPhoto = signal(false);

  // La O.C. sigue entregando una sola foto; Gastos puede entregar varias.
  readonly expensePhotos = this.data.expensePhotos ?? [];
  selectedPhotoId = this.data.id;
  downloadError: string | null = null;

  get isExpenseMode(): boolean {
    return Number.isInteger(Number(this.data.expenseId)) && Number(this.data.expenseId) > 0;
  }

  private get selectedExpensePhoto(): ExpenseTicketPhoto | undefined {
    return this.expensePhotos.find((photo) => photo.id === this.selectedPhotoId);
  }

  photoUrl: string | null = null;
  imageError = false;
  errorMessage: string | null = null;

  ngOnInit(): void {
    this.loadPhotoUrl();
  }

  ngOnDestroy(): void {
    this.destroyPanzoom();
    this.photoRequest?.unsubscribe();
    this.downloadRequest?.unsubscribe();
  }

  get fileName(): string {
    return this.selectedExpensePhoto?.file_name || this.data?.file_name || 'Foto del ticket';
  }

  get projectName(): string {
    return this.selectedExpensePhoto?.project_name || this.data?.project_name || 'Sin proyecto';
  }

  get uploadedByName(): string {
    return this.selectedExpensePhoto?.uploaded_by_name || this.data?.uploaded_by_name || 'Sin dato';
  }

  get createdAt(): string {
    return this.formatDateTime(
      this.selectedExpensePhoto?.created_at_date ||
      this.selectedExpensePhoto?.created_at ||
      this.data?.created_at_date || this.data?.created_at,
    );
  }

  get statusLabel(): string {
    return this.selectedExpensePhoto?.status_label || this.data?.status_label || 'Sin estatus';
  }

  private formatDateTime(value: string | Date | null | undefined): string {
    if (!value) return 'Sin fecha';

    if (value instanceof Date) {
      return this.formatValidDate(value);
    }

    const raw = String(value).trim();

    if (!raw) return 'Sin fecha';

    /**
     * Si ya viene formateada desde otro mapper,
     * la dejamos igual para no romper pantallas existentes.
     */
    const isDateLike = /^\d{4}-\d{2}-\d{2}/.test(raw);

    if (!isDateLike) {
      return raw;
    }

    /**
     * Si llega como fecha simple: 2026-06-22
     * se crea local para evitar desfase por zona horaria.
     */
    if (raw.length === 10) {
      const [year, month, day] = raw.split('-').map(Number);

      if (!year || !month || !day) return 'Sin fecha';

      return this.formatValidDate(new Date(year, month - 1, day), false);
    }

    /**
     * Si llega como timestamp ISO: 2026-06-22T16:49:27.000Z
     * sí se muestra como fecha/hora local.
     */
    const date = new Date(raw);

    if (Number.isNaN(date.getTime())) return 'Sin fecha';

    return this.formatValidDate(date, true);
  }

  private formatValidDate(date: Date, withTime = true): string {
    return new Intl.DateTimeFormat('es-MX', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      ...(withTime
        ? {
          hour: '2-digit',
          minute: '2-digit',
        }
        : {}),
    })
      .format(date)
      .replace(/\./g, '');
  }

  onBtnsSectionAction(action: string): void {
    switch (action) {
      case 'save':
        this.openInNewTab();
        break;

      case 'cancel':
        this.closeModal();
        break;
    }
  }

  selectPhoto(photoId: number): void {
    if (this.selectedPhotoId === photoId) return;
    this.selectedPhotoId = photoId;
    this.loadPhotoUrl();
  }

  loadPhotoUrl(): void {
    const photoId = this.selectedPhotoId;

    if (!photoId) {
      this.errorMessage = 'No se encontró el identificador de la foto.';
      return;
    }

    // Cancela una petición anterior cuando el usuario cambia de fotografía.
    this.photoRequest?.unsubscribe();
    this.destroyPanzoom();

    this.loadingPhoto.set(true);
    this.zoomReady.set(false);
    this.errorMessage = null;
    this.imageError = false;
    this.photoUrl = null;
    this.downloadError = null;

    const request$ = this.isExpenseMode
      ? this.expenseService.getTicketPhotoViewUrlByExpense(
          this.data.expenseId!,
          photoId,
        )
      : this.purchaseOrdersService.getTicketPhotoViewUrl(photoId);

    this.photoRequest = request$
      .pipe(finalize(() => this.loadingPhoto.set(false)))
      .subscribe({
        next: (response) => {
          this.photoUrl = response.url;
        },
        error: (err) => {
          console.error('Error al obtener URL temporal de la foto:', err);
          this.errorMessage =
            err?.error?.message || 'No se pudo cargar la foto del ticket.';
        },
      });
  }

  downloadPhoto(): void {
    if (!this.selectedPhotoId || this.downloadingPhoto()) {
      return;
    }

    this.downloadingPhoto.set(true);
    this.downloadError = null;

    const request$ = this.isExpenseMode
      ? this.expenseService.getTicketPhotoDownloadUrlByExpense(
          this.data.expenseId!,
          this.selectedPhotoId,
        )
      : this.purchaseOrdersService.getTicketPhotoDownloadUrl(
          this.selectedPhotoId,
        );

    this.downloadRequest = request$
      .pipe(finalize(() => this.downloadingPhoto.set(false)))
      .subscribe({
        next: (response) => {
          // S3 enviará Content-Disposition: attachment desde la URL firmada.
          // No hacemos fetch del objeto para evitar requisitos de CORS.
          const anchor = document.createElement('a');
          anchor.href = response.url;
          anchor.download = response.file_name || this.fileName;
          anchor.rel = 'noopener noreferrer';
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
        },
        error: (err) => {
          console.error('Error al descargar fotografía:', err);
          this.downloadError =
            err?.error?.message || 'No se pudo descargar la fotografía.';
        },
      });
  }

  onImageLoaded(): void {
    this.setupPanzoom();
  }

  onImageError(): void {
    this.destroyPanzoom();
    this.imageError = true;
    this.errorMessage = 'No se pudo mostrar la imagen.';
  }

  zoomIn(): void {
    if (!this.panzoom) return;

    this.panzoom.zoomIn({
      animate: true,
    });
  }

  zoomOut(): void {
    if (!this.panzoom) return;

    const currentScale = this.panzoom.getScale();

    if (currentScale <= 1.01) {
      this.resetZoom();
      return;
    }

    this.panzoom.zoomOut({
      animate: true,
    });
  }

  resetZoom(): void {
    if (!this.panzoom) return;

    this.panzoom.reset({
      animate: true,
    });
  }

  openInNewTab(): void {
    if (!this.photoUrl) return;

    window.open(this.photoUrl, '_blank', 'noopener,noreferrer');
  }

  closeModal(): void {
    this.dialogRef.close(false);
  }

  private setupPanzoom(): void {
    const image = this.photoImage?.nativeElement;
    const viewport = this.photoViewport?.nativeElement;

    if (!image || !viewport) return;

    this.destroyPanzoom();

    this.panzoom = Panzoom(image, {
      minScale: 1,
      maxScale: 12,
      step: 0.5,
      startScale: 1,
      canvas: true,
    });

    this.wheelTarget = viewport;
    this.wheelTarget.addEventListener('wheel', this.handleWheel, {
      passive: false,
    });

    this.zoomReady.set(true);

    requestAnimationFrame(() => {
      this.panzoom?.reset({
        animate: false,
      });
    });
  }

  private destroyPanzoom(): void {
    if (this.wheelTarget) {
      this.wheelTarget.removeEventListener('wheel', this.handleWheel);
      this.wheelTarget = undefined;
    }

    this.panzoom?.destroy();
    this.panzoom = undefined;
    this.zoomReady.set(false);
  }

  private readonly handleWheel = (event: WheelEvent): void => {
    if (!this.panzoom) return;

    event.preventDefault();
    this.panzoom.zoomWithWheel(event);
  };
}

