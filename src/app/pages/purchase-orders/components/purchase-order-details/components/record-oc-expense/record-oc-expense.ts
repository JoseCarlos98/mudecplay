import {
  CommonModule,
  Location,
} from '@angular/common';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import {
  FormArray,
  FormBuilder,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { finalize, switchMap, throwError } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { ModuleHeader } from '../../../../../../shared/ui/module-header/module-header';
import { ModuleHeaderConfig } from '../../../../../../shared/ui/module-header/interfaces/module-header-interface';
import { InputDate } from '../../../../../../shared/ui/input-date/input-date';
import { InputField } from '../../../../../../shared/ui/input-field/input-field';
import { Autocomplete } from '../../../../../../shared/ui/autocomplete/autocomplete';
import { LoadingOverlay } from '../../../../../../shared/ui/loading-overlay/loading-overlay';

import { DialogService } from '../../../../../../shared/services/dialog.service';
import { ModalSeePhoto } from '../../../photo-without-cost/components/modal-see-photo/modal-see-photo';
import { Catalog } from '../../../../../../shared/interfaces/general-interfaces';

import { PurchaseOrdersService } from '../../../../services/purchase-orders.service';

import {
  CreateDirectExpenseFromTicketDto,
  PendingTicketPhotoRow,
  PurchaseOrderFlowDetailResponse,
  PurchaseOrderTicketPhotoDto,
} from '../../../../interfaces/purchase-orders.interfaces';
import { BtnsSection, ModuleFooterAction } from '../../../../../../shared/ui/btns-section/btns-section';

const HEADER_CONFIG: ModuleHeaderConfig = {
  formFull: true,
  help: {
    title: 'Registro de gasto directo sin factura',
    message: 'Captura los conceptos del ticket conciliado con esta orden.',
    items: [
      'El proyecto se obtiene de la O.C.; el proveedor es opcional.',
      'Puedes agregar varios conceptos y editar su descripción.',
      'El gasto queda pendiente de pago en Tesorería.',
    ],
    kind: 'info',
  },
};

type RecordExpenseItemForm = {
  product: FormControl<Catalog | number | string | null>;
  concept: FormControl<string>;
  amount: FormControl<number | null>;
};

type RecordExpenseForm = {
  date: FormControl<string | null>;
  supplier: FormControl<Catalog | number | string | null>;
  project: FormControl<string>;
  notes: FormControl<string | null>;
  items: FormArray<FormGroup<RecordExpenseItemForm>>;
};

@Component({
  selector: 'app-record-oc-expense',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,

    // UI
    ModuleHeader,
    InputDate,
    InputField,
    Autocomplete,
    LoadingOverlay,
    BtnsSection,
    // Material
    MatIconModule,
  ],
  templateUrl: './record-oc-expense.html',
  styleUrl: './record-oc-expense.scss',
})
export class RecordOcExpense implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly fb = inject(FormBuilder);
  private readonly purchaseOrdersService = inject(PurchaseOrdersService);

  private readonly dialogService = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageTitle = 'Registrar gasto de O.C.';
  readonly headerConfig = HEADER_CONFIG;

  readonly loadingPage = signal(false);
  readonly loadingPhoto = signal(false);
  readonly saving = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly saveError = signal<string | null>(null);

  photoId: number | null = null;

  photo: PendingTicketPhotoRow | null = null;
  photoUrl: string | null = null;
  imageError = false;
  errorMessage: string | null = null;

  order: PurchaseOrderFlowDetailResponse | null = null;

  form = this.fb.group<RecordExpenseForm>({
    date: this.fb.control<string | null>(null, {
      validators: [Validators.required],
    }),
    supplier: this.fb.control<Catalog | number | string | null>(null),
    project: this.fb.control(
      { value: '', disabled: true },
      {
        nonNullable: true,
      },
    ),
    notes: this.fb.control<string | null>(null),
    items: this.fb.array<FormGroup<RecordExpenseItemForm>>([]),
  });

  ngOnInit(): void {
    this.photoId = this.getPhotoIdFromRoute();

    if (!this.photoId) {
      this.loadError.set('No se encontró el identificador del ticket.');
      return;
    }

    this.addItem();
    this.loadInitialData();
  }

  get itemsArray(): FormArray<FormGroup<RecordExpenseItemForm>> {
    return this.form.controls.items;
  }

  get orderFolio(): string {
    return this.order?.folio ?? 'Sin folio';
  }

  get projectName(): string {
    return this.order?.project?.name ?? this.photo?.project_name ?? 'Sin proyecto';
  }

  get destinationLabel(): string {
    return this.order?.destination_type_label ?? 'Sin destino';
  }

  get invoiceLabel(): string {
    return this.order?.will_have_invoice_label ?? 'Sin dato';
  }

  get requesterName(): string {
    return (
      this.order?.requested_by_employee?.name ??
      this.order?.requested_by_name ??
      'Sin solicitante'
    );
  }

  get requestedAmount(): number {
    return Number(this.order?.requested_amount ?? 0);
  }

  get ticketFileName(): string {
    return this.photo?.file_name ?? 'Foto del ticket';
  }

  get uploadedByName(): string {
    return this.photo?.uploaded_by_name ?? 'Sin dato';
  }

  get uploadedAt(): string {
    return this.photo?.created_at_date ?? 'Sin fecha';
  }

  get orderConcept(): string {
    return this.order?.concept ?? 'Sin concepto';
  }

  get orderNotes(): string {
    return this.order?.notes || 'Sin notas registradas.';
  }

  get totalAmount(): number {
    return this.itemsArray.controls.reduce((total, group) => {
      return total + Number(group.controls.amount.value ?? 0);
    }, 0);
  }

  get itemsCount(): number {
    return this.itemsArray.length;
  }

  get canSave(): boolean {
    const supplier = this.form.controls.supplier.value;
    return (
      !this.loadingPage() &&
      !this.loadError() &&
      !this.registrationBlockReason &&
      !!this.photoId &&
      this.form.valid &&
      this.itemsCount > 0 &&
      Number.isFinite(this.totalAmount) &&
      this.totalAmount > 0 &&
      (supplier === null || supplier === '' || this.getCatalogId(supplier) !== null) &&
      this.itemsArray.controls.every(({ controls }) =>
        this.getCatalogId(controls.product.value) !== null &&
        !!controls.concept.value.trim() &&
        Number.isFinite(Number(controls.amount.value)) &&
        Number(controls.amount.value) >= 0.01
      ) &&
      !this.saving()
    );
  }

  get isDirectWithoutInvoice(): boolean {
    return (
      this.order?.destination_type === 'direct' &&
      this.order?.will_have_invoice === false
    );
  }

  /** Refleja requisitos existentes del servidor; la API sigue validando
   * el estado, los saldos y las relaciones dentro de su transacción. */
  get registrationBlockReason(): string | null {
    if (!this.order || !this.photo) return 'No se encontró la O.C. conciliada.';
    if (this.photo.status !== 'reconciled' ||
        Number(this.photo.purchase_order?.id) !== Number(this.order.id)) {
      return 'El ticket debe estar conciliado con esta O.C.';
    }
    if (this.order.status !== 'authorized') return 'La O.C. debe estar autorizada.';
    if (!this.isDirectWithoutInvoice) return 'Esta O.C. debe seguir su flujo de registro correspondiente.';
    if (!(this.order.project?.id ?? this.photo.project_id)) {
      return 'La O.C. no tiene un proyecto asignado.';
    }
    if (this.order.expense_links?.some(link =>
      Number(link.ticket_photo_id ?? link.ticket_photo?.id ?? link.ticketPhoto?.id) === this.photoId
    )) {
      return 'Este ticket ya tiene un gasto registrado.';
    }
    return null;
  }

  /** Solo compara este gasto con el monto solicitado, no con un saldo de la O.C. */
  get exceedsRequestedAmount(): boolean {
    return Math.round(this.totalAmount * 100) > Math.round(this.requestedAmount * 100);
  }

  onHeaderAction(action: string): void {
    switch (action) {
      case 'back':
      case 'close':
      case 'cancel':
        this.goBack();
        break;

      default:
        break;
    }
  }

  addItem(): void {
    if (this.saving()) return;
    this.itemsArray.push(
      this.fb.group<RecordExpenseItemForm>({
        product: this.fb.control<Catalog | number | string | null>(null, {
          validators: [Validators.required],
        }),
        concept: this.fb.control<string>('', {
          nonNullable: true,
          validators: [Validators.required, Validators.maxLength(500)],
        }),
        amount: this.fb.control<number | null>(null, {
          validators: [Validators.required, Validators.min(0.01)],
        }),
      }),
    );

  }

  removeItem(index: number): void {
    if (this.saving() || this.itemsArray.length <= 1) return;

    this.itemsArray.removeAt(index);
  }

  onProductSelected(
    index: number,
    product: Catalog,
  ): void {
    const group =
      this.itemsArray.at(index);

    if (!group || this.saving()) return;

    const productName =
      String(product?.name ?? '')
        .trim()
        .replace(/\s+/g, ' ');

    if (!productName) return;

    group.controls.concept.setValue(
      productName,
    );

    group.controls.concept.markAsDirty();
    group.controls.concept.updateValueAndValidity();
  }

  saveExpense(): void {
    if (!this.canSave || !this.photoId) return;

    const payload = this.buildPayload();

    this.saveError.set(null);
    this.saving.set(true);

    this.purchaseOrdersService
      .createDirectExpenseFromTicketPhoto(this.photoId, payload)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.saving.set(false)))
      .subscribe({
        next: response => {
          if (response.success === false) {
            this.saveError.set(response.message || 'No se pudo registrar el gasto.');
            return;
          }
          this.saving.set(false);
          this.goBack();
        },
        error: (err) => {
          this.saveError.set(this.getErrorMessage(err, 'No se pudo registrar el gasto. Intenta nuevamente.'));
        },
      });
  }

  openPhoto(): void {
    if (!this.photo || this.saving()) return;
    this.dialogService.open(ModalSeePhoto, this.photo, 'medium');
  }

  openPhotoInNewTab(): void {
    if (!this.photoUrl || this.imageError) return;

    window.open(this.photoUrl, '_blank', 'noopener,noreferrer');
  }

  onImageError(): void {
    this.imageError = true;
    this.errorMessage = 'No se pudo mostrar la imagen.';
  }

  goBack(): void {
    if (!this.saving()) this.location.back();
  }

  loadInitialData(): void {
    if (!this.photoId || this.loadingPage() || this.saving()) return;

    this.loadingPage.set(true);
    this.loadError.set(null);
    this.order = null;
    this.photo = null;

    this.purchaseOrdersService
      .getTicketPhotoById(this.photoId)
      .pipe(
        switchMap(photo => {
          this.photo = this.mapTicketPhotoToRow(photo);
          const orderId = this.photo.purchase_order?.id;
          if (!orderId) {
            return throwError(() => new Error('El ticket no tiene una O.C. conciliada.'));
          }
          return this.purchaseOrdersService.getFlowDetail(orderId);
        }),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingPage.set(false)),
      )
      .subscribe({
        next: response => {
          this.order = (response?.data ?? response) as PurchaseOrderFlowDetailResponse;
          this.syncProjectControl();
          this.loadPhotoUrl();
        },
        error: err => {
          this.loadError.set(this.getErrorMessage(err, 'No se pudo cargar la información de la O.C.'));
        },
      });
  }

  loadPhotoUrl(): void {
    if (!this.photoId || this.loadingPhoto()) return;

    this.loadingPhoto.set(true);
    this.photoUrl = null;
    this.imageError = false;
    this.errorMessage = null;

    this.purchaseOrdersService
      .getTicketPhotoViewUrl(this.photoId)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loadingPhoto.set(false)))
      .subscribe({
        next: response => {
          this.photoUrl = response.url;
        },
        error: () => {
          this.errorMessage = 'No se pudo cargar la imagen del ticket.';
        },
      });
  }

  private getErrorMessage(error: any, fallback: string): string {
    const message = error?.error?.message ?? (error instanceof Error ? error.message : null);
    if (Array.isArray(message)) return message.join(' ');
    return typeof message === 'string' && message.trim() ? message : fallback;
  }

  private buildPayload(): CreateDirectExpenseFromTicketDto {
    const value = this.form.getRawValue();

    return {
      date: value.date || this.getToday(),
      supplier_id: this.getCatalogId(value.supplier),
      notes: value.notes?.trim() || null,
      items: (value.items ?? []).map((item) => {
        const amount = this.toNumberOrZero(item.amount);

        return {
          product_id: this.getCatalogId(item.product) ?? 0,
          concept: item.concept?.trim() || null,
          amount,
          payment_amount: 0,
          payment_date: null,
        };
      }),
    };
  }

  private syncProjectControl(): void {
    this.form.controls.project.setValue(this.projectName, {
      emitEvent: false,
    });
  }

  private mapTicketPhotoToRow(
    photo: PurchaseOrderTicketPhotoDto,
  ): PendingTicketPhotoRow {
    const createdAt = photo.created_at ?? photo.createdAt ?? '';
    const status = photo.status ?? 'pending';

    const publicUrl =
      photo.public_url ??
      photo.publicUrl ??
      photo.preview_url ??
      photo.previewUrl ??
      photo.url ??
      null;

    return {
      id: Number(photo.id ?? 0),
      project_id: photo.project?.id ?? null,
      purchase_order: photo.purchase_order ?? photo.purchaseOrder ?? null,
      preview_url: publicUrl,
      file_name:
        photo.file_name ??
        photo.fileName ??
        photo.filename ??
        'Foto del ticket',
      project_name: photo.project?.name ?? 'Sin proyecto',
      uploaded_by_name:
        photo.uploaded_by_user?.name ??
        photo.uploadedByUser?.name ??
        photo.user?.name ??
        'Sin dato',
      status,
      status_label: this.getPhotoStatusLabel(status),
      created_at: createdAt,
      created_at_date: this.formatDateTime(createdAt),
      public_url: publicUrl,
    };
  }

  onFooterAction(action: ModuleFooterAction | string): void {
    switch (action) {
      case 'cancel':
        this.goBack();
        break;

      case 'save':
        this.saveExpense();
        break;
    }
  }

  private getPhotoStatusLabel(status: string): string {
    switch (status) {
      case 'reconciled':
        return 'Ticket conciliado';

      case 'discarded':
        return 'Descartada';

      case 'pending':
      default:
        return 'Pendiente';
    }
  }

  private getCatalogId(value: Catalog | number | string | null | undefined): number | null {
    const parsed = Number(typeof value === 'object' && value !== null ? value.id : value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }

  private toNumberOrZero(value: unknown): number {
    const parsed = Number(value ?? 0);

    return Number.isFinite(parsed) ? parsed : 0;
  }

  private getPhotoIdFromRoute(): number | null {
    const rawPhotoId =
      this.route.snapshot.paramMap.get('photoId') ??
      this.route.snapshot.paramMap.get('id');

    const photoId = Number(rawPhotoId);

    return Number.isSafeInteger(photoId) && photoId > 0 ? photoId : null;
  }

  private getToday(): string {
    const date = new Date();

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }

  private formatDateTime(value: string | Date | null | undefined): string {
    if (!value) return 'Sin fecha';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return 'Sin fecha';

    return date
      .toLocaleString('es-MX', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
      .replace(',', '');
  }

  formatMoney(value: number | string | null | undefined): string {
    const amount = Number(value ?? 0);

    return amount.toLocaleString('es-MX', {
      style: 'currency',
      currency: 'MXN',
    });
  }
}