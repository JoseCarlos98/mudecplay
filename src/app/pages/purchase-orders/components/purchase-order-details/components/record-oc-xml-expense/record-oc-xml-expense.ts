import {
  CommonModule,
  Location,
} from '@angular/common';
import { Component, OnInit, inject, signal } from "@angular/core";
import { FormBuilder, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { ActivatedRoute } from "@angular/router";
import { MatIconModule } from "@angular/material/icon";
import { finalize, switchMap, throwError } from "rxjs";

import {
  BtnsSection,
  ModuleFooterAction,
} from "../../../../../../shared/ui/btns-section/btns-section";

import { ModuleHeader } from "../../../../../../shared/ui/module-header/module-header";
import { ModuleHeaderConfig } from "../../../../../../shared/ui/module-header/interfaces/module-header-interface";
import { LoadingOverlay } from "../../../../../../shared/ui/loading-overlay/loading-overlay";
import {
  DateRangeValue,
  InputDate,
} from "../../../../../../shared/ui/input-date/input-date";
import { InputField } from "../../../../../../shared/ui/input-field/input-field";
import { DialogService } from "../../../../../../shared/services/dialog.service";
import { ModalSeePhoto } from "../../../photo-without-cost/components/modal-see-photo/modal-see-photo";
import { DataTable } from "../../../../../../shared/ui/data-table/data-table";
import { ColumnsConfig, DataTableActionEvent } from "../../../../../../shared/ui/data-table/interfaces/table-interfaces";
import { Catalog } from "../../../../../../shared/interfaces/general-interfaces";

import { PurchaseOrdersService } from "../../../../services/purchase-orders.service";
import {
  AvailableXmlExpenseDto,
  AvailableXmlExpenseItemDto,
  FiltersAvailableXmlExpenses,
  LinkExistingXmlExpenseDto,
  PendingTicketPhotoRow,
  PurchaseOrderFlowDetailResponse,
  PurchaseOrderTicketPhotoDto,
} from "../../../../interfaces/purchase-orders.interfaces";
import { SearchMultiSelect } from "../../../../../../shared/ui/autocomplete-multiple/autocomplete-multiple";

const HEADER_CONFIG: ModuleHeaderConfig = {
  formFull: true,
  help: {
    title: "Relacionar gasto XML",
    message: "Vincula el ticket con un XML existente en Gastos; no se crea un gasto nuevo.",
    items: [
      "Selecciona las partidas que corresponden a esta O.C.",
      "Las partidas sin proyecto que relaciones se asignarán al proyecto de la O.C.",
      "El pago se gestiona desde Tesorería.",
    ],
    kind: "info",
  },
};

@Component({
  selector: "app-record-oc-xml-expense",
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,

    ModuleHeader,
    LoadingOverlay,
    InputDate,
    InputField,
    DataTable,
    BtnsSection,
    SearchMultiSelect,

    MatIconModule,
  ],
  templateUrl: "./record-oc-xml-expense.html",
  styleUrl: "./record-oc-xml-expense.scss",
})
export class RecordOcXmlExpense implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly fb = inject(FormBuilder);
  private readonly purchaseOrdersService = inject(PurchaseOrdersService);

  private readonly dialogService = inject(DialogService);

  readonly pageTitle = "Relacionar gasto XML";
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

  availableXmlExpenses: AvailableXmlExpenseDto[] = [];
  selectedXmlExpense: AvailableXmlExpenseDto | null = null;
  selectedItemIds: number[] = [];

  errorMessage: string | null = null;
  photoError: string | null = null;
  saveError: string | null = null;
  xmlListError: string | null = null;

  readonly xmlColumns: ColumnsConfig[] = [
    {
      key: "select", label: "Elegir", type: "select", align: "center",
      selectActionType: "selectXml",
      selectedResolver: (row: AvailableXmlExpenseDto) => this.isXmlExpenseSelected(row),
      selectDisabledResolver: (row: AvailableXmlExpenseDto) =>
        !row.can_select || this.isBlockedByFlow || this.hasExistingPhotoLink ||
        this.loadingXmlExpenses() || this.saving(),
      selectTooltip: (row: AvailableXmlExpenseDto) =>
        !row.can_select ? "Este XML no está disponible para relacionar" : "Elegir XML",
    },
    { key: "internal_folio", label: "Folio / UUID" },
    { key: "date", label: "Fecha", fallback: "Sin fecha" },
    { key: "supplier", label: "Proveedor", type: "relation", path: "company_name", fallback: "Sin proveedor" },
    { key: "total_amount", label: "Total XML", type: "money", align: "right" },
    { key: "available_amount", label: "Disponible", type: "money", align: "right" },
    { key: "available_items_count", label: "Partidas", align: "center" },
    { key: "project", label: "Proyecto / asignación" },
  ];
  readonly xmlDisplayedColumns = this.xmlColumns.map((column) => column.key);
  readonly xmlActionPermissions = { showEdit: false, showDelete: false };


  form: FormGroup = this.fb.group({
    dateRange: this.fb.control<DateRangeValue | null>(null),
    search: this.fb.control<string | null>(null),
    suppliersIds: this.fb.control<Catalog[]>([]),
    amount: this.fb.control<number | string | null>(null),
    notes: this.fb.control<string | null>(null),
  });

  ngOnInit(): void {
    this.photoId = this.getPhotoIdFromRoute();

    if (!this.photoId) {
      this.errorMessage = "No se encontró el identificador de la foto.";
      return;
    }

    this.loadInitialData();
  }

  get projectName(): string {
    return (
      this.order?.project?.name ?? this.photo?.project_name ?? "Sin proyecto"
    );
  }

  get requesterName(): string {
    return (
      this.order?.requested_by_employee?.name ??
      this.order?.requested_by_name ??
      "Sin solicitante"
    );
  }

  get requestedAmount(): number {
    return Number(this.order?.requested_amount ?? 0);
  }

  get destinationLabel(): string {
    return this.order?.destination_type_label ?? "Sin destino";
  }

  get invoiceLabel(): string {
    return this.order?.will_have_invoice_label ?? "Sin dato";
  }

  get flowTypeLabel(): string {
    if (!this.order) return "Sin flujo";

    return `${this.destinationLabel} · ${this.invoiceLabel}`;
  }

  get ticketFileName(): string {
    return this.photo?.file_name ?? "Foto del ticket";
  }

  get uploadedByName(): string {
    return this.photo?.uploaded_by_name ?? "Sin dato";
  }

  get uploadedAt(): string {
    return this.photo?.created_at_date ?? "Sin fecha";
  }

  get orderConcept(): string {
    return this.order?.concept ?? "Sin concepto";
  }

  get orderNotes(): string {
    return this.order?.notes || "Sin notas registradas.";
  }

  get isDirectWithInvoice(): boolean {
    return (
      this.order?.destination_type === "direct" &&
      this.order?.will_have_invoice === true
    );
  }

  get isBlockedByFlow(): boolean {
    return !!this.order && !this.isDirectWithInvoice;
  }

  get hasExistingPhotoLink(): boolean {
    if (!this.photoId || !this.order?.expense_links?.length) return false;

    return this.order.expense_links.some((link) => {
      const ticketPhotoId = Number(
        (link as any).ticket_photo?.id ?? link.ticket_photo_id ?? 0,
      );

      return ticketPhotoId === this.photoId;
    });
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

  get selectedItems(): AvailableXmlExpenseItemDto[] {
    if (!this.selectedXmlExpense) return [];

    return (this.selectedXmlExpense.available_items ?? []).filter((item) =>
      this.selectedItemIds.includes(Number(item.id)),
    );
  }

  get selectedItemsCount(): number {
    return this.selectedItems.length;
  }

  get selectedAmount(): number {
    return this.round2(
      this.selectedItems.reduce(
        (sum, item) => sum + Number(item.amount ?? 0),
        0,
      ),
    );
  }

  get amountDifference(): number {
    return this.round2(this.selectedAmount - this.requestedAmount);
  }

  get canSave(): boolean {
    const hasValidAmount =
      this.selectedAmount > 0 || this.isZeroAmountXmlSpecialCase;

    return (
      !!this.photoId &&
      !!this.selectedXmlExpense &&
      !!this.selectedXmlExpense.can_select &&
      this.selectedItemIds.length > 0 &&
      hasValidAmount &&
      this.isDirectWithInvoice &&
      !this.hasExistingPhotoLink &&
      !this.loadingPage() &&
      !this.loadingXmlExpenses() &&
      !this.saving()
    );
  }

  onHeaderAction(action: string): void {
    switch (action) {
      case "back":
      case "close":
      case "cancel":
        this.goBack();
        break;

      default:
        break;
    }
  }

  onFilterAction(action: ModuleFooterAction): void {
    switch (action) {
      case "search":
        this.applyFilters();
        break;

      case "clean":
        this.clearFilters();
        break;

      default:
        break;
    }
  }

  onFooterAction(action: ModuleFooterAction): void {
    switch (action) {
      case "save":
        this.saveExpense();
        break;

      case "cancel":
        this.goBack();
        break;

      default:
        break;
    }
  }

  applyFilters(): void {
    this.loadAvailableXmlExpenses();
  }

  clearFilters(): void {
    if (this.loadingXmlExpenses() || this.saving()) return;
    this.form.patchValue(
      {
        dateRange: null,
        search: null,
        suppliersIds: [],
        amount: null,
      },
      { emitEvent: false },
    );

    this.loadAvailableXmlExpenses();
  }

  onXmlTableAction(event: DataTableActionEvent<AvailableXmlExpenseDto>): void {
    if (event.type === "selectXml") this.selectXmlExpense(event.row);
  }

  selectXmlExpense(expense: AvailableXmlExpenseDto): void {
    if (
      !expense?.can_select || this.loadingXmlExpenses() || this.saving() ||
      this.hasExistingPhotoLink || !this.isDirectWithInvoice
    ) return;
    if (this.isXmlExpenseSelected(expense)) return;

    this.selectedXmlExpense = expense;
    this.selectedItemIds = (expense.available_item_ids ?? []).map(Number);
    this.saveError = null;
    // La tabla global usa OnPush: refrescar la marca de selección.
    this.availableXmlExpenses = [...this.availableXmlExpenses];
  }

  clearSelectedXmlExpense(): void {
    this.selectedXmlExpense = null;
    this.selectedItemIds = [];
    this.availableXmlExpenses = [...this.availableXmlExpenses];
  }

  isXmlExpenseSelected(expense: AvailableXmlExpenseDto): boolean {
    return Number(this.selectedXmlExpense?.id ?? 0) === Number(expense.id);
  }

  toggleXmlItem(item: AvailableXmlExpenseItemDto): void {
    const itemId = Number(item.id);

    if (!itemId || this.saving() || this.loadingXmlExpenses()) return;
    if (!(this.selectedXmlExpense?.available_item_ids ?? []).some(id => Number(id) === itemId)) return;

    if (this.selectedItemIds.includes(itemId)) {
      this.selectedItemIds = this.selectedItemIds.filter((id) => id !== itemId);
      return;
    }

    this.selectedItemIds = [...this.selectedItemIds, itemId];
  }

  isXmlItemSelected(item: AvailableXmlExpenseItemDto): boolean {
    return this.selectedItemIds.includes(Number(item.id));
  }

  selectAllItems(): void {
    if (!this.selectedXmlExpense || this.saving() || this.loadingXmlExpenses()) return;

    this.selectedItemIds = (
      this.selectedXmlExpense.available_item_ids ?? []
    ).map(Number);
  }

  clearSelectedItems(): void {
    if (this.saving() || this.loadingXmlExpenses()) return;
    this.selectedItemIds = [];
  }

  saveExpense(): void {
    if (this.saving()) return;

    if (
      !this.canSave ||
      !this.photoId ||
      !this.selectedXmlExpense
    ) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();

    const payload: LinkExistingXmlExpenseDto = {
      expense_id: Number(this.selectedXmlExpense.id),
      expense_item_ids: this.selectedItemIds.map(Number),
      notes: raw.notes?.trim() || null,
    };

    this.saveError = null;
    this.saving.set(true);

    this.purchaseOrdersService
      .linkExistingXmlExpenseToTicketPhoto(
        this.photoId,
        payload,
      )
      .pipe(
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.goBack();
        },
        error: (err) => {
          console.error(
            'Error relacionando gasto XML con O.C.:',
            err,
          );

          this.saveError =
            err?.error?.message ||
            'No se pudo relacionar el gasto XML con la orden de compra.';
        },
      });
  }

  openPhoto(): void {
    if (!this.photo || this.saving()) return;
    this.dialogService.open(ModalSeePhoto, this.photo, "medium");
  }

  openPhotoInNewTab(): void {
    if (!this.photoUrl || this.imageError || this.saving()) return;

    window.open(this.photoUrl, "_blank", "noopener,noreferrer");
  }

  onImageError(): void {
    this.imageError = true;
    this.photoError = "No se pudo mostrar la imagen.";
  }

  goBack(): void {
    if (!this.saving()) this.location.back();
  }

  trackByExpenseId(_: number, expense: AvailableXmlExpenseDto): number {
    return Number(expense.id);
  }

  trackByItemId(_: number, item: AvailableXmlExpenseItemDto): number {
    return Number(item.id);
  }

  getAvailableItemName(item: AvailableXmlExpenseItemDto): string {
    return item.product?.name ?? item.concept ?? "Partida sin nombre";
  }

  hasPendingProjectExpense(expense: AvailableXmlExpenseDto): boolean {
    return (expense.available_items ?? []).some((item) => !item.project?.id);
  }

  getExpenseProjectLabel(expense: AvailableXmlExpenseDto): string {
    const items = expense.available_items ?? [];

    const projectNames = Array.from(
      new Set(
        items
          .map((item) => item.project?.name)
          .filter((name): name is string => !!name),
      ),
    );

    const hasPendingProject = this.hasPendingProjectExpense(expense);

    if (hasPendingProject && projectNames.length === 0) {
      return "Proyecto pendiente";
    }

    if (hasPendingProject) {
      return "Proyecto mixto";
    }

    return projectNames[0] ?? this.projectName;
  }

  getExpenseProjectHelp(expense: AvailableXmlExpenseDto): string {
    if (this.hasPendingProjectExpense(expense)) {
      return `Se asignará a: ${this.projectName}`;
    }

    return "Ya pertenece al proyecto de la O.C.";
  }

  isPendingProjectItem(item: AvailableXmlExpenseItemDto): boolean {
    return !item.project?.id;
  }

  getAvailableItemProjectLabel(item: AvailableXmlExpenseItemDto): string {
    return item.project?.name ?? "Proyecto pendiente";
  }

  getAvailableItemProjectHelp(item: AvailableXmlExpenseItemDto): string {
    if (this.isPendingProjectItem(item)) {
      return `Se asignará a: ${this.projectName}`;
    }

    return "Ya pertenece al proyecto de la O.C.";
  }

  loadInitialData(): void {
    if (!this.photoId || this.loadingPage() || this.saving()) return;

    this.errorMessage = null;
    this.loadingPage.set(true);

    this.purchaseOrdersService
      .getTicketPhotoById(this.photoId)
      .pipe(
        switchMap((photo) => {
          this.photo = this.mapTicketPhotoToRow(photo);
          this.loadPhotoUrl();
          const orderId = photo.purchase_order?.id ?? photo.purchaseOrder?.id ?? null;
          if (!orderId) return throwError(() => new Error("La foto no tiene una orden de compra conciliada."));
          return this.purchaseOrdersService.getFlowDetail(orderId);
        }),
        finalize(() => this.loadingPage.set(false)),
      )
      .subscribe({
        next: (response) => {
          this.order = (response?.data ?? response) as PurchaseOrderFlowDetailResponse;
          if (this.isDirectWithInvoice && !this.hasExistingPhotoLink) {
            this.loadAvailableXmlExpenses();
          }
        },
        error: (err) => {
          console.error("Error cargando foto y O.C.:", err);
          this.errorMessage = err?.error?.message ||
            (err instanceof Error && err.message ? err.message : "No se pudo cargar la información de la O.C.");
        },
      });
  }

  private loadAvailableXmlExpenses(): void {
    if (!this.order?.id || this.loadingXmlExpenses() || this.saving() ||
        this.hasExistingPhotoLink || !this.isDirectWithInvoice) return;

    const raw = this.form.getRawValue();
    const amount = this.toNumberOrNull(raw.amount);

    const filters: FiltersAvailableXmlExpenses = {
      search: raw.search?.trim() || null,
      supplierIds: this.getSupplierIds(raw.suppliersIds),
      amount,
      date_from: raw.dateRange?.startDate ?? null,
      date_to: raw.dateRange?.endDate ?? null,
    };

    this.xmlListError = null;
    this.loadingXmlExpenses.set(true);

    this.purchaseOrdersService
      .getAvailableXmlExpensesForPurchaseOrder(
        this.order.id,
        filters,
      )
      .pipe(
        finalize(() =>
          this.loadingXmlExpenses.set(false),
        ),
      )
      .subscribe({
        next: (response) => {
          this.availableXmlExpenses =
            response.data ?? [];

          if (this.selectedXmlExpense) {
            const refreshed = this.availableXmlExpenses.find(
              expense => Number(expense.id) === Number(this.selectedXmlExpense?.id),
            );
            if (!refreshed?.can_select) {
              this.clearSelectedXmlExpense();
            } else {
              const availableIds = new Set((refreshed.available_item_ids ?? []).map(Number));
              this.selectedXmlExpense = refreshed;
              this.selectedItemIds = this.selectedItemIds.filter(id => availableIds.has(id));
            }
          }
        },
        error: (err) => {
          console.error(
            'Error cargando gastos XML disponibles:',
            err,
          );

          this.availableXmlExpenses = [];
          this.clearSelectedXmlExpense();
          this.xmlListError =
            err?.error?.message ||
            'No se pudieron cargar los gastos XML disponibles.';
        },
      });
  }

  private getSupplierIds(
    values: Catalog[] | null | undefined,
  ): number[] {
    return Array.from(
      new Set(
        (values ?? [])
          .map((supplier) => Number(supplier?.id))
          .filter(
            (id) =>
              Number.isInteger(id) &&
              id > 0,
          ),
      ),
    );
  }

  loadPhotoUrl(): void {
    if (!this.photoId || this.loadingPhoto()) return;
    this.photoError = null;

    this.loadingPhoto.set(true);
    this.photoUrl = null;
    this.imageError = false;

    this.purchaseOrdersService
      .getTicketPhotoViewUrl(this.photoId)
      .pipe(finalize(() => this.loadingPhoto.set(false)))
      .subscribe({
        next: (response) => {
          this.photoUrl = response.url;
        },
        error: (err) => {
          console.error("Error cargando URL temporal de foto:", err);
          this.photoError = "No se pudo cargar la foto del ticket.";
        },
      });
  }

  private mapTicketPhotoToRow(
    photo: PurchaseOrderTicketPhotoDto,
  ): PendingTicketPhotoRow {
    const createdAt = photo.created_at ?? photo.createdAt ?? "";
    const status = photo.status ?? "pending";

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
        "Foto del ticket",
      project_name: photo.project?.name ?? "Sin proyecto",
      uploaded_by_name:
        photo.uploaded_by_user?.name ??
        photo.uploadedByUser?.name ??
        photo.user?.name ??
        "Sin dato",
      status,
      status_label: this.getPhotoStatusLabel(status),
      created_at: createdAt,
      created_at_date: this.formatDateTime(createdAt),
      public_url: publicUrl,
    } as PendingTicketPhotoRow;
  }

  private getPhotoStatusLabel(status: string): string {
    switch (status) {
      case "reconciled":
        return "Foto conciliada";

      case "discarded":
        return "Descartada";

      case "pending":
      default:
        return "Pendiente";
    }
  }

  private getPhotoIdFromRoute(): number | null {
    const rawPhotoId =
      this.route.snapshot.paramMap.get("photoId") ??
      this.route.snapshot.paramMap.get("id");

    const photoId = Number(rawPhotoId);

    return Number.isFinite(photoId) && photoId > 0 ? photoId : null;
  }

  private toNumberOrNull(value: unknown): number | null {
    if (value === null || value === undefined || value === "") return null;

    const cleanValue =
      typeof value === "string" ? value.replace(/[$,\s]/g, "") : value;

    const parsed = Number(cleanValue);

    return Number.isFinite(parsed) ? parsed : null;
  }

  private getCatalogId(
    value: Catalog | number | string | null | undefined,
  ): number | null {
    if (value === null || value === undefined || value === "") {
      return null;
    }

    const id = typeof value === "object" ? Number(value.id) : Number(value);

    return Number.isInteger(id) && id > 0 ? id : null;
  }

  private round2(value: number): number {
    return Number(Number(value ?? 0).toFixed(2));
  }

  private formatDateTime(value: string | Date | null | undefined): string {
    if (!value) return "Sin fecha";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "Sin fecha";

    return date
      .toLocaleString("es-MX", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
      .replace(",", "");
  }

  formatMoney(value: number | string | null | undefined): string {
    const amount = Number(value ?? 0);

    return amount.toLocaleString("es-MX", {
      style: "currency",
      currency: "MXN",
    });
  }

  get isZeroAmountXmlSpecialCase(): boolean {
    const selectedAmount = this.round2(this.selectedAmount);

    return (
      this.isDirectWithInvoice &&
      Boolean(this.order?.is_zero_amount_invoice) &&
      !!this.selectedXmlExpense?.can_select &&
      this.selectedItemIds.length > 0 &&
      selectedAmount === 0
    );
  }

  get shouldShowAmountDifferenceWarning(): boolean {
    return (
      !!this.selectedXmlExpense &&
      this.amountDifference !== 0 &&
      !this.isZeroAmountXmlSpecialCase
    );
  }

  get shouldShowZeroAmountXmlInfo(): boolean {
    return this.isZeroAmountXmlSpecialCase;
  }
}
