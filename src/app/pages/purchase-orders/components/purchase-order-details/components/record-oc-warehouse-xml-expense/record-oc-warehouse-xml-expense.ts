import {
  CommonModule,
  Location,
} from '@angular/common';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { finalize, switchMap, throwError } from 'rxjs';

import {
  BtnsSection,
  ModuleFooterAction,
} from '../../../../../../shared/ui/btns-section/btns-section';
import { ModuleHeader } from '../../../../../../shared/ui/module-header/module-header';
import { ModuleHeaderConfig } from '../../../../../../shared/ui/module-header/interfaces/module-header-interface';
import { LoadingOverlay } from '../../../../../../shared/ui/loading-overlay/loading-overlay';
import {
  DateRangeValue,
  InputDate,
} from '../../../../../../shared/ui/input-date/input-date';
import { InputField } from '../../../../../../shared/ui/input-field/input-field';
import { SearchMultiSelect } from '../../../../../../shared/ui/autocomplete-multiple/autocomplete-multiple';
import { Catalog } from '../../../../../../shared/interfaces/general-interfaces';
import { DialogService } from '../../../../../../shared/services/dialog.service';
import { ModalSeePhoto } from '../../../photo-without-cost/components/modal-see-photo/modal-see-photo';
import { DataTable } from '../../../../../../shared/ui/data-table/data-table';
import { ColumnsConfig, DataTableActionEvent } from '../../../../../../shared/ui/data-table/interfaces/table-interfaces';

import { PurchaseOrdersService } from '../../../../services/purchase-orders.service';
import {
  AvailableWarehouseXmlExpenseDto,
  AvailableWarehouseXmlExpenseItemDto,
  FiltersAvailableWarehouseXmlExpenses,
  LinkExistingWarehouseXmlExpenseDto,
  PendingTicketPhotoRow,
  PurchaseOrderFlowDetailResponse,
  PurchaseOrderTicketPhotoDto,
} from '../../../../interfaces/purchase-orders.interfaces';

const HEADER_CONFIG: ModuleHeaderConfig = {
  formFull: true,
  help: {
    title: 'Relacionar XML almacén',
    message: 'Relaciona el ticket y la O.C. con un XML existente de almacén en Gastos; no se crea un gasto nuevo.',
    items: [
      'Selecciona las partidas de almacén que corresponden a la O.C.',
      'La compra permanece como inventario. El proyecto de referencia se impactará al asignar el material desde Almacén.',
      'Los pagos se gestionan desde Tesorería.',
    ],
    kind: 'info',
  },
};

@Component({
  selector: 'app-record-oc-warehouse-xml-expense',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,

    ModuleHeader,
    LoadingOverlay,
    InputDate,
    InputField,
    SearchMultiSelect,
    DataTable,
    BtnsSection,

    MatIconModule,
  ],
  templateUrl: './record-oc-warehouse-xml-expense.html',
  styleUrl: './record-oc-warehouse-xml-expense.scss',
})
export class RecordOcWarehouseXmlExpense implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly fb = inject(FormBuilder);
  private readonly purchaseOrdersService = inject(PurchaseOrdersService);

  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogService = inject(DialogService);

  readonly pageTitle = 'Relacionar XML almacén';
  readonly headerConfig = HEADER_CONFIG;

  readonly loadingPage = signal(false);
  readonly loadingPhoto = signal(false);
  readonly loadingXmlExpenses = signal(false);
  readonly saving = signal(false);

  photoId: number | null = null;

  photo: PendingTicketPhotoRow | null = null;
  photoUrl: string | null = null;
  imageError = false;

  order: PurchaseOrderFlowDetailResponse | null = null;

  availableWarehouseXmlExpenses: AvailableWarehouseXmlExpenseDto[] = [];
  selectedWarehouseXmlExpense: AvailableWarehouseXmlExpenseDto | null = null;
  selectedItemIds: number[] = [];

  errorMessage: string | null = null;
  photoError: string | null = null;
  saveError: string | null = null;
  xmlListError: string | null = null;

  readonly xmlColumns: ColumnsConfig[] = [
    {
      key: 'select', label: 'Elegir', type: 'select', align: 'center',
      selectActionType: 'selectXml',
      selectedResolver: (row: AvailableWarehouseXmlExpenseDto) => this.isXmlExpenseSelected(row),
      selectDisabledResolver: (row: AvailableWarehouseXmlExpenseDto) =>
        !row.can_select || !!this.registrationBlockReason || this.loadingXmlExpenses() || this.saving(),
      selectTooltip: (row: AvailableWarehouseXmlExpenseDto) =>
        !row.can_select ? 'Este XML no está disponible para relacionar' : 'Elegir XML',
    },
    { key: 'internal_folio', label: 'Folio / UUID' },
    { key: 'date', label: 'Fecha', fallback: 'Sin fecha' },
    { key: 'supplier', label: 'Proveedor', type: 'relation', path: 'company_name', fallback: 'Sin proveedor' },
    { key: 'total_amount', label: 'Total XML', type: 'money', align: 'right' },
    { key: 'available_amount', label: 'Disponible', type: 'money', align: 'right' },
    { key: 'available_items_count', label: 'Partidas', align: 'center' },
  ];
  readonly xmlDisplayedColumns = this.xmlColumns.map(column => column.key);
  readonly xmlActionPermissions = { showEdit: false, showDelete: false };

  form = this.fb.group({
    dateRange: this.fb.control<DateRangeValue | null>(null),
    search: this.fb.control<string | null>(null),
    suppliersIds: this.fb.control<Catalog[]>([]),
    amount: this.fb.control<number | string | null>(null),
    notes: this.fb.control<string | null>(null),
  });

  ngOnInit(): void {
    this.photoId = this.getPhotoIdFromRoute();

    if (!this.photoId) {
      this.errorMessage = 'No se encontró el identificador de la foto.';
      return;
    }

    this.loadInitialData();
  }

  get projectName(): string {
    return (
      this.order?.project?.name ??
      this.photo?.project_name ??
      'Sin proyecto'
    );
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

  get destinationLabel(): string {
    return this.order?.destination_type_label ?? 'Sin destino';
  }

  get invoiceLabel(): string {
    return this.order?.will_have_invoice_label ?? 'Sin dato';
  }

  get flowTypeLabel(): string {
    if (!this.order) return 'Sin flujo';

    return `${this.destinationLabel} · ${this.invoiceLabel}`;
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

  get isWarehouseWithInvoice(): boolean {
    return (
      this.order?.destination_type === 'warehouse' &&
      this.order?.will_have_invoice === true
    );
  }

  get isBlockedByFlow(): boolean {
    return !!this.order && !this.isWarehouseWithInvoice;
  }

  get hasExistingPhotoLink(): boolean {
    if (!this.photoId || !this.order?.expense_links?.length) {
      return false;
    }

    return this.order.expense_links.some((link) => {
      const ticketPhotoId = Number(
        (link as any).ticket_photo?.id ??
        (link as any).ticketPhoto?.id ??
        link.ticket_photo_id ??
        0,
      );

      return ticketPhotoId === this.photoId;
    });
  }

  get registrationBlockReason(): string | null {
    if (!this.order || !this.photo) return 'No se encontró la O.C. conciliada.';
    if (this.photo.status !== 'reconciled' ||
        Number(this.photo.purchase_order?.id) !== Number(this.order.id)) {
      return 'El ticket debe estar conciliado con esta O.C.';
    }
    if (this.order.status !== 'authorized') return 'La O.C. debe estar autorizada.';
    if (!this.isWarehouseWithInvoice) return 'Esta O.C. es ' + this.flowTypeLabel + '. Debe seguir el flujo correspondiente.';
    if (this.hasExistingPhotoLink) return 'Este ticket ya tiene un gasto relacionado. Regresa al detalle de la O.C.';
    return null;
  }

  get hasActiveXmlFilters(): boolean {
    const raw = this.form.getRawValue();

    const hasDates = !!(
      raw.dateRange?.startDate ||
      raw.dateRange?.endDate
    );

    return !!(
      hasDates ||
      raw.search?.trim() ||
      (raw.suppliersIds?.length ?? 0) > 0 ||
      this.toNumberOrNull(raw.amount) !== null
    );
  }

  get selectedItems(): AvailableWarehouseXmlExpenseItemDto[] {
    if (!this.selectedWarehouseXmlExpense) return [];

    return (
      this.selectedWarehouseXmlExpense.available_items ?? []
    ).filter((item) =>
      this.selectedItemIds.includes(Number(item.id)),
    );
  }

  get selectedItemsCount(): number {
    return this.selectedItems.length;
  }

  get hasSelectedWarehouseQuantity(): boolean {
    return this.selectedItems.some((item) => {
      const quantity = Number(item.quantity ?? 0);
      const productId = Number(item.product?.id ?? 0);

      return (
        item.item_type === 'warehouse' &&
        productId > 0 &&
        quantity > 0
      );
    });
  }

  get selectedAmount(): number {
    return this.round2(
      this.selectedItems.reduce(
        (sum, item) => sum + Number(item.amount ?? 0),
        0,
      ),
    );
  }

  get isZeroAmountWarehouseXmlSpecialCase(): boolean {
    const selectedAmount = this.round2(this.selectedAmount);

    return (
      this.isWarehouseWithInvoice &&
      Boolean(this.order?.is_zero_amount_invoice) &&
      !!this.selectedWarehouseXmlExpense?.can_select &&
      this.selectedItemIds.length > 0 &&
      this.hasSelectedWarehouseQuantity &&
      selectedAmount === 0
    );
  }

  get shouldShowAmountDifferenceWarning(): boolean {
    return (
      !!this.selectedWarehouseXmlExpense &&
      this.amountDifference !== 0 &&
      !this.isZeroAmountWarehouseXmlSpecialCase
    );
  }

  get shouldShowZeroAmountXmlInfo(): boolean {
    return this.isZeroAmountWarehouseXmlSpecialCase;
  }

  get amountDifference(): number {
    return this.round2(
      this.selectedAmount - this.requestedAmount,
    );
  }

  abs(value: number): number {
    return Math.abs(Number(value ?? 0));
  }

  get canSave(): boolean {
    const hasValidAmount =
      this.selectedAmount > 0 ||
      this.isZeroAmountWarehouseXmlSpecialCase;

    return (
      !!this.photoId &&
      !!this.selectedWarehouseXmlExpense &&
      !!this.selectedWarehouseXmlExpense.can_select &&
      this.selectedItemIds.length > 0 &&
      this.hasSelectedWarehouseQuantity &&
      hasValidAmount &&
      this.isWarehouseWithInvoice &&
      !this.hasExistingPhotoLink &&
      !this.registrationBlockReason &&
      !this.loadingPage() &&
      !this.loadingXmlExpenses() &&
      !this.saving()
    );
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

  onFilterAction(action: ModuleFooterAction): void {
    switch (action) {
      case 'search':
        this.applyFilters();
        break;

      case 'clean':
        this.clearFilters();
        break;

      default:
        break;
    }
  }

  onFooterAction(action: ModuleFooterAction): void {
    switch (action) {
      case 'save':
        this.saveRelation();
        break;

      case 'cancel':
        this.goBack();
        break;

      default:
        break;
    }
  }

  applyFilters(): void {
    this.loadAvailableWarehouseXmlExpenses();
  }

  clearFilters(): void {
    if (this.loadingXmlExpenses() || this.saving() || this.registrationBlockReason) return;
    this.form.patchValue(
      {
        dateRange: null,
        search: null,
        suppliersIds: [],
        amount: null,
      },
      { emitEvent: false },
    );

    this.loadAvailableWarehouseXmlExpenses();
  }

  onXmlTableAction(event: DataTableActionEvent<AvailableWarehouseXmlExpenseDto>): void {
    if (event.type === 'selectXml') this.selectXmlExpense(event.row);
  }

  selectXmlExpense(
    expense: AvailableWarehouseXmlExpenseDto,
  ): void {
    if (
      !expense?.can_select || this.registrationBlockReason ||
      this.loadingXmlExpenses() || this.saving()
    ) return;
    if (this.isXmlExpenseSelected(expense)) return;

    this.selectedWarehouseXmlExpense = expense;

    this.selectedItemIds = (
      expense.available_item_ids ?? []
    )
      .map(Number)
      .filter((id) => Number.isFinite(id) && id > 0);

    this.saveError = null;
    // DataTable es OnPush; una nueva referencia actualiza el radio elegido.
    this.availableWarehouseXmlExpenses = [...this.availableWarehouseXmlExpenses];
  }

  clearSelectedWarehouseXmlExpense(): void {
    this.selectedWarehouseXmlExpense = null;
    this.selectedItemIds = [];
    this.availableWarehouseXmlExpenses = [...this.availableWarehouseXmlExpenses];
  }

  isXmlExpenseSelected(
    expense: AvailableWarehouseXmlExpenseDto,
  ): boolean {
    return (
      Number(this.selectedWarehouseXmlExpense?.id ?? 0) ===
      Number(expense.id)
    );
  }

  toggleXmlItem(
    item: AvailableWarehouseXmlExpenseItemDto,
  ): void {
    const itemId = Number(item.id);

    if (!itemId || this.registrationBlockReason || this.saving() || this.loadingXmlExpenses()) return;
    if (!(this.selectedWarehouseXmlExpense?.available_item_ids ?? []).some(id => Number(id) === itemId)) return;

    if (this.selectedItemIds.includes(itemId)) {
      this.selectedItemIds =
        this.selectedItemIds.filter(
          (id) => id !== itemId,
        );
      return;
    }

    this.selectedItemIds = [
      ...this.selectedItemIds,
      itemId,
    ];
  }

  isXmlItemSelected(
    item: AvailableWarehouseXmlExpenseItemDto,
  ): boolean {
    return this.selectedItemIds.includes(
      Number(item.id),
    );
  }

  selectAllItems(): void {
    if (
      !this.selectedWarehouseXmlExpense ||
      this.registrationBlockReason || this.saving() || this.loadingXmlExpenses()
    ) {
      return;
    }

    this.selectedItemIds = (
      this.selectedWarehouseXmlExpense
        .available_item_ids ?? []
    )
      .map(Number)
      .filter((id) => Number.isFinite(id) && id > 0);
  }

  clearSelectedItems(): void {
    if (this.registrationBlockReason || this.saving() || this.loadingXmlExpenses()) return;

    this.selectedItemIds = [];
  }

  saveRelation(): void {
    if (this.saving()) return;

    if (
      !this.canSave ||
      !this.photoId ||
      !this.selectedWarehouseXmlExpense
    ) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();

    const payload: LinkExistingWarehouseXmlExpenseDto = {
      expense_id: Number(
        this.selectedWarehouseXmlExpense.id,
      ),
      expense_item_ids:
        this.selectedItemIds.map(Number),
      notes: raw.notes?.trim() || null,
    };

    this.saveError = null;
    this.saving.set(true);

    this.purchaseOrdersService
      .linkExistingWarehouseXmlExpenseToTicketPhoto(
        this.photoId,
        payload,
      )
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.saving.set(false)))
      .subscribe({
        next: response => {
          if (response.success === false) {
            this.saveError = response.message || 'No se pudo relacionar el XML de almacén.';
            return;
          }
          this.saving.set(false);
          this.goBack();
        },
        error: (err) => {
          console.error(
            'Error relacionando XML de almacén con O.C.:',
            err,
          );

          this.saveError =
            err?.error?.message ||
            'No se pudo relacionar el XML de almacén con la orden de compra.';
        },
      });
  }

  openPhoto(): void {
    if (!this.photo || this.saving()) return;
    this.dialogService.open(ModalSeePhoto, this.photo, 'medium');
  }

  openPhotoInNewTab(): void {
    if (!this.photoUrl || this.imageError || this.saving()) return;

    window.open(
      this.photoUrl,
      '_blank',
      'noopener,noreferrer',
    );
  }

  onImageError(): void {
    this.imageError = true;
    this.photoError = 'No se pudo mostrar la imagen.';
  }

  goBack(): void {
    if (!this.saving()) this.location.back();
  }

  getAvailableItemName(
    item: AvailableWarehouseXmlExpenseItemDto,
  ): string {
    return (
      item.product?.name ??
      item.concept ??
      'Partida sin nombre'
    );
  }

  getItemUnitText(
    item: AvailableWarehouseXmlExpenseItemDto,
  ): string {
    const quantity = item.quantity ?? '—';
    const unit =
      item.unit || item.unit_name || '';

    return `${quantity} ${unit}`.trim();
  }

  getItemUnitPrice(
    item: AvailableWarehouseXmlExpenseItemDto,
  ): number {
    return Number(item.unit_price ?? 0);
  }

  loadInitialData(): void {
    if (!this.photoId || this.loadingPage() || this.saving()) return;

    this.errorMessage = null;
    this.order = null;
    this.photo = null;
    this.loadingPage.set(true);

    this.purchaseOrdersService
      .getTicketPhotoById(this.photoId)
      .pipe(
        switchMap(photo => {
          this.photo = this.mapTicketPhotoToRow(photo);
          const orderId = this.photo.purchase_order?.id;
          if (!orderId) {
            return throwError(() => new Error('La foto no tiene una orden de compra conciliada.'));
          }
          return this.purchaseOrdersService.getFlowDetail(orderId);
        }),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingPage.set(false)),
      )
      .subscribe({
        next: response => {
          this.order = (response?.data ?? response) as PurchaseOrderFlowDetailResponse;
          this.loadPhotoUrl();
          if (!this.registrationBlockReason) this.loadAvailableWarehouseXmlExpenses();
        },
        error: err => {
          console.error('Error cargando foto y O.C.:', err);
          this.errorMessage = err?.error?.message ||
            (err instanceof Error && err.message ? err.message : 'No se pudo cargar la información de la O.C.');
        },
      });
  }

  private loadAvailableWarehouseXmlExpenses(): void {
    if (!this.order?.id || this.registrationBlockReason ||
        this.loadingXmlExpenses() || this.saving()) return;

    const raw = this.form.getRawValue();
    const amount =
      this.toNumberOrNull(raw.amount);

    const filters: FiltersAvailableWarehouseXmlExpenses = {
      search: raw.search?.trim() || null,
      supplierIds: this.getSupplierIds(
        raw.suppliersIds,
      ),
      amount,
      date_from:
        raw.dateRange?.startDate ?? null,
      date_to:
        raw.dateRange?.endDate ?? null,
    };

    this.xmlListError = null;
    this.loadingXmlExpenses.set(true);

    this.purchaseOrdersService
      .getAvailableWarehouseXmlExpensesForPurchaseOrder(
        this.order.id,
        filters,
      )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() =>
          this.loadingXmlExpenses.set(false),
        ),
      )
      .subscribe({
        next: (response) => {
          this.availableWarehouseXmlExpenses =
            response.data ?? [];

          if (this.selectedWarehouseXmlExpense) {
            const refreshed = this.availableWarehouseXmlExpenses.find(
              expense => Number(expense.id) === Number(this.selectedWarehouseXmlExpense?.id),
            );
            if (!refreshed?.can_select) {
              this.clearSelectedWarehouseXmlExpense();
            } else {
              const availableIds = new Set((refreshed.available_item_ids ?? []).map(Number));
              this.selectedWarehouseXmlExpense = refreshed;
              this.selectedItemIds = this.selectedItemIds.filter(id => availableIds.has(id));
            }
          }
        },
        error: (err) => {
          console.error(
            'Error cargando XML de almacén disponibles:',
            err,
          );

          this.availableWarehouseXmlExpenses = [];
          this.clearSelectedWarehouseXmlExpense();
          this.xmlListError = err?.error?.message || 'No se pudieron cargar los XML de almacén disponibles.';
        },
      });
  }



  loadPhotoUrl(): void {
    if (!this.photoId || this.loadingPhoto() || this.saving()) return;
    this.photoError = null;

    this.loadingPhoto.set(true);
    this.photoUrl = null;
    this.imageError = false;

    this.purchaseOrdersService
      .getTicketPhotoViewUrl(this.photoId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingPhoto.set(false)),
      )
      .subscribe({
        next: (response) => {
          this.photoUrl = response.url;
        },
        error: (err) => {
          console.error(
            'Error cargando URL temporal de foto:',
            err,
          );

          this.photoError = 'No se pudo cargar la foto del ticket.';
        },
      });
  }

  private mapTicketPhotoToRow(
    photo: PurchaseOrderTicketPhotoDto,
  ): PendingTicketPhotoRow {
    const createdAt =
      photo.created_at ?? photo.createdAt ?? '';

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
      preview_url: publicUrl,
      file_name:
        photo.file_name ??
        photo.fileName ??
        photo.filename ??
        'Foto del ticket',
      project_name:
        photo.project?.name ?? 'Sin proyecto',
      uploaded_by_name:
        photo.uploaded_by_user?.name ??
        photo.uploadedByUser?.name ??
        photo.user?.name ??
        'Sin dato',
      status,
      status_label:
        this.getPhotoStatusLabel(status),
      created_at: createdAt,
      created_at_date:
        this.formatDateTime(createdAt),
      public_url: publicUrl,
      purchase_order:
        photo.purchase_order ??
        photo.purchaseOrder ??
        null,
    };
  }

  private getPhotoStatusLabel(
    status: string,
  ): string {
    switch (status) {
      case 'reconciled':
        return 'Foto conciliada';

      case 'discarded':
        return 'Descartada';

      case 'pending':
      default:
        return 'Pendiente';
    }
  }

  private getPhotoIdFromRoute(): number | null {
    const rawPhotoId =
      this.route.snapshot.paramMap.get(
        'photoId',
      ) ??
      this.route.snapshot.paramMap.get('id');

    const photoId = Number(rawPhotoId);

    return Number.isFinite(photoId) &&
      photoId > 0
      ? photoId
      : null;
  }

  private toNumberOrNull(
    value: unknown,
  ): number | null {
    if (
      value === null ||
      value === undefined ||
      value === ''
    ) {
      return null;
    }

    const cleanValue =
      typeof value === 'string'
        ? value.replace(/[$,\s]/g, '')
        : value;

    const parsed = Number(cleanValue);

    return Number.isFinite(parsed)
      ? parsed
      : null;
  }

  private getSupplierIds(
    values: Catalog[] | null | undefined,
  ): number[] {
    return Array.from(
      new Set(
        (values ?? [])
          .map((supplier) =>
            Number(supplier?.id),
          )
          .filter(
            (id) =>
              Number.isInteger(id) &&
              id > 0,
          ),
      ),
    );
  }

  private round2(value: number): number {
    return Number(
      Number(value ?? 0).toFixed(2),
    );
  }

  private formatDateTime(
    value: string | Date | null | undefined,
  ): string {
    if (!value) return 'Sin fecha';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return 'Sin fecha';
    }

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

  formatMoney(
    value:
      | number
      | string
      | null
      | undefined,
  ): string {
    const amount = Number(value ?? 0);

    return amount.toLocaleString('es-MX', {
      style: 'currency',
      currency: 'MXN',
    });
  }
}