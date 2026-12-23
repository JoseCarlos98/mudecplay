import { CommonModule, Location } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MatNativeDateModule } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { finalize } from 'rxjs';

import { ModuleHeaderConfig } from '../../../../../../shared/ui/module-header/interfaces/module-header-interface';
import {
  ColumnsConfig,
  DataTableActionEvent,
  DataTableExtraAction,
} from '../../../../../../shared/ui/data-table/interfaces/table-interfaces';

import {
  PendingTicketPhotoRow,
  PurchaseOrderFilters,
  PurchaseOrderResponseDto,
} from '../../../../interfaces/purchase-orders.interfaces';

import { Catalog } from '../../../../../../shared/interfaces/general-interfaces';

import { ModuleHeader } from '../../../../../../shared/ui/module-header/module-header';
import { DataTable } from '../../../../../../shared/ui/data-table/data-table';
import { DateRangeValue, InputDate } from '../../../../../../shared/ui/input-date/input-date';
import { InputField } from '../../../../../../shared/ui/input-field/input-field';
import { BtnsSection } from '../../../../../../shared/ui/btns-section/btns-section';
import { LoadingOverlay } from '../../../../../../shared/ui/loading-overlay/loading-overlay';
import { SearchMultiSelect } from '../../../../../../shared/ui/autocomplete-multiple/autocomplete-multiple';
import { InputSelect } from '../../../../../../shared/ui/input-select/input-select';

import { PurchaseOrdersService } from '../../../../services/purchase-orders.service';
import { ModalSeePhoto } from '../modal-see-photo/modal-see-photo';
import { PermissionsService } from '../../../../../../auth/services/permissions.service';
import { ORDER_DETAIL_ROLES, TicketOrderContext, TicketReturnTarget, readTicketNavigationState, ticketErrorMessage, validTicketId } from '../../../../helpers/ticket-navigation';

const HEADER_CONFIG: ModuleHeaderConfig = {
  formFull: true,
  help: {
    title: 'Conciliar ticket',
    message: 'Relaciona un comprobante pendiente con una O.C. autorizada. La conciliación no crea un gasto ni realiza un pago.',
  },
};

type TicketFilter = 'all' | 'with_photo' | 'without_photo';

type ReconcilePurchaseOrderFilters = PurchaseOrderFilters & {
  ticket_filter?: TicketFilter;
};

const TICKET_FILTER_OPTIONS: Catalog[] = [
  { id: 'all', name: 'Todos' },
  { id: 'with_photo', name: 'Con foto' },
  { id: 'without_photo', name: 'Sin foto' },
];

type ReconcileOrderRow = PurchaseOrderResponseDto & {
  selected: boolean;
  project_name: string;
  requested_by_display: string;
  destination_name: string;
  invoice_name: string;
  status_name: string;
  created_at_date: string;
};

const COLUMNS_CONFIG: ColumnsConfig[] = [
  {
    key: 'selected',
    label: 'Elegir',
    type: 'select',
    align: 'center',
    selectActionType: 'selectPurchaseOrder',
    selectedResolver: (row: ReconcileOrderRow) => !!row.selected,
    selectTooltip: (row: ReconcileOrderRow) =>
      row.selected ? 'O.C. seleccionada' : 'Seleccionar O.C.',
  },
  {
    key: 'folio',
    label: 'Folio O.C.',
  },
  {
    key: 'project_name',
    label: 'Proyecto',
  },
  {
    key: 'concept',
    label: 'Concepto',
  },
  {
    key: 'requested_amount',
    label: 'Importe',
    type: 'money',
    align: 'right',
  },
  {
    key: 'created_at_date',
    label: 'Fecha O.C.',
    type: 'date',
  },
];

const DISPLAYED_COLUMNS: string[] = COLUMNS_CONFIG.map(
  (column) => column.key,
);

interface ReconcileOrdersTableData {
  data: ReconcileOrderRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

type ReconcileOrderAction = DataTableActionEvent<ReconcileOrderRow>;

@Component({
  selector: 'app-photo-reconcile',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,

    ModuleHeader,
    DataTable,
    InputDate,
    InputField,
    BtnsSection,
    LoadingOverlay,
    SearchMultiSelect,
    InputSelect,

    MatIconModule,
    MatPaginatorModule,
    MatDatepickerModule,
    MatNativeDateModule,
  ],
  templateUrl: './photo-reconcile.html',
  styleUrl: './photo-reconcile.scss',
})
export class PhotoReconcile implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly purchaseOrdersService = inject(PurchaseOrdersService);
  private readonly fb = inject(FormBuilder);
  private readonly permissions = inject(PermissionsService);
  private readonly location = inject(Location);
  private readonly destroyRef = inject(DestroyRef);
  orderContext: TicketOrderContext | null = null;
  returnTarget: TicketReturnTarget = 'tickets-list';
  readonly loadingPhotoDetail = signal(false);
  readonly ordersError = signal('');
  readonly saveError = signal('');
  readonly photoDetailError = signal('');
  private requestSequence = 0;

  readonly pageTitle = 'Conciliar ticket con O.C.';
  readonly headerConfig = HEADER_CONFIG;
  readonly columnsConfig = COLUMNS_CONFIG;
  readonly displayedColumns = DISPLAYED_COLUMNS;
  readonly pageSizeOptions: number[] = [5, 10, 25];

  readonly loadingPhoto = signal(false);
  readonly loadingOrders = signal(false);
  readonly saving = signal(false);

  readonly extraActions: DataTableExtraAction<ReconcileOrderRow>[] = [];
  readonly ticketFilterOptions = TICKET_FILTER_OPTIONS;

  photoId: number | null = null;
  data: PendingTicketPhotoRow | null = null;

  photoUrl: string | null = null;
  imageError = false;
  errorMessage: string | null = null;

  selectedOrder: ReconcileOrderRow | null = null;

  filters: ReconcilePurchaseOrderFilters = {
    page: 1,
    limit: 10,
    search: '',
    status: null,
    destination_type: null,
    will_have_invoice: null,
    project_id: null,
    startDate: null,
    endDate: null,
    ticket_filter: 'without_photo',
  };

  ordersTableData: ReconcileOrdersTableData = {
    data: [],
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 0,
  };

  formFilters = this.fb.group({
    dateRange: this.fb.control<DateRangeValue | null>(null),
    search: this.fb.control<string>(''),
    projects: this.fb.control<Catalog[]>([]),
    ticket_filter: this.fb.control<TicketFilter>('without_photo'),
  });

  ngOnInit(): void {
    this.photoId = this.getPhotoIdFromRoute();

    if (!this.photoId) {
      this.errorMessage = 'No se encontró el identificador de la foto.';
      this.photoDetailError.set(this.errorMessage);
      return;
    }

    const state = readTicketNavigationState(
      this.router.getCurrentNavigation()?.extras.state ?? this.location.getState(),
    );
    if (this.permissions.hasAnyRole(ORDER_DETAIL_ROLES)) {
      this.orderContext = state.ticketOrderContext ?? null;
    }
    this.returnTarget = state.ticketReturnTarget ?? 'tickets-list';
    // Consultar el ticket vigente y su estado real; el estado de navegación no lo valida.
    this.loadTicketPhotoDetail();
  }

  get fileName(): string {
    return this.data?.file_name || 'Foto del ticket';
  }

  get projectName(): string {
    return this.data?.project_name || 'Sin proyecto';
  }

  get uploadedByName(): string {
    return this.data?.uploaded_by_name || 'Sin dato';
  }

  get createdAt(): string {
    return this.data?.created_at_date || this.data?.created_at || 'Sin fecha';
  }

  get orders(): ReconcileOrderRow[] {
    return this.ordersTableData?.data ?? [];
  }

  get totalOrders(): number {
    return this.ordersTableData?.total ?? 0;
  }

  get canReconcile(): boolean {
    return this.permissions.hasRole('ORDENES_COMPRA_FOTOS_SIN_GASTO_EDITOR') &&
      !!this.photoId && this.data?.id === this.photoId && this.data?.status === 'pending' &&
      !!this.selectedOrder?.id && this.orders.some(order => order.id === this.selectedOrder?.id) && (!this.orderContext || this.selectedOrder.id === this.orderContext.orderId) &&
      !this.loadingPhotoDetail() && !this.loadingOrders() && !this.ordersError() && !this.saving();
  }

  get projectWillChange(): boolean {
    const targetProject = validTicketId(this.selectedOrder?.project?.id);
    return !!targetProject && validTicketId(this.data?.project_id) !== targetProject;
  }

  get hasActiveFilters(): boolean {
    const value = this.formFilters.getRawValue();

    const selectedProjectId = this.resolveSelectedProjectId(value.projects ?? []);
    const initialProjectId = this.data?.project_id
      ? Number(this.data.project_id)
      : null;

    const hasDates = !!(
      value.dateRange?.startDate ||
      value.dateRange?.endDate
    );

    const hasSearch = !!value.search?.trim();
    const hasProjectChanged = selectedProjectId !== initialProjectId;
    const hasTicketFilter = value.ticket_filter !== 'all';

    return hasDates || hasSearch || hasProjectChanged || hasTicketFilter;
  }

  private getPhotoIdFromRoute(): number | null {
    const rawPhotoId = this.route.snapshot.paramMap.get('photoId');
    return validTicketId(rawPhotoId);
  }

  loadTicketPhotoDetail(): void {
    if (!this.photoId) {
      this.errorMessage = 'No se encontró el identificador de la foto.';
      return;
    }

    if (this.loadingPhotoDetail() || this.saving()) return;
    ++this.requestSequence;
    this.loadingOrders.set(false);
    this.ordersTableData = { data: [], total: 0, page: 1, limit: this.filters.limit, totalPages: 0 };
    this.photoUrl = null;
    this.loadingPhotoDetail.set(true);
    this.photoDetailError.set('');
    this.data = null;
    this.selectedOrder = null;
    this.errorMessage = null;

    this.purchaseOrdersService
      .getTicketPhotoById(this.photoId)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loadingPhotoDetail.set(false)))
      .subscribe({
        next: (photo) => {
          const mappedPhoto = this.mapTicketPhotoToRow(photo);

          this.setPhotoData(mappedPhoto);
          this.loadPhotoUrl();
          if (mappedPhoto.status === 'pending' && mappedPhoto.id === this.photoId) {
            this.loadAvailableOrders();
          } else {
            this.photoDetailError.set('Este ticket ya no está pendiente de conciliación.');
          }
        },
        error: (err) => {
          console.error('Error al cargar detalle de la foto:', err);

          this.photoDetailError.set(ticketErrorMessage(err, 'No se pudo consultar el ticket. Intenta nuevamente.'));
          this.errorMessage = 'No se pudo consultar la información del ticket.';
        },
      });
  }

  private setPhotoData(photo: PendingTicketPhotoRow): void {
    this.data = photo;

    this.formFilters.patchValue(
      {
        projects: this.getInitialProjects(),
        ticket_filter: this.orderContext ? 'all' : 'without_photo',
      },
      { emitEvent: false },
    );

    this.filters = this.buildFiltersFromForm(1, this.filters.limit);
  }

  private mapTicketPhotoToRow(photo: any): PendingTicketPhotoRow {
    const createdAt = photo.created_at ?? photo.createdAt ?? '';

    const publicUrl =
      photo.public_url ??
      photo.publicUrl ??
      photo.preview_url ??
      photo.previewUrl ??
      photo.url ??
      null;

    const status = photo.status ?? 'unknown';

    return {
      id: Number(photo.id ?? 0),
      project_id: photo.project?.id ?? null,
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

  private getPhotoStatusLabel(status: string): string {
    switch (status) {
      case 'reconciled':
        return 'Conciliada';

      case 'discarded':
        return 'Descartada';

      case 'pending':
        return 'Pendiente';
      default:
        return 'Sin dato';
    }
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

  loadPhotoUrl(): void {
    if (!this.photoId) {
      this.errorMessage = 'No se encontró el identificador de la foto.';
      return;
    }

    this.loadingPhoto.set(true);
    this.photoUrl = null;
    this.imageError = false;
    this.errorMessage = null;

    this.purchaseOrdersService
      .getTicketPhotoViewUrl(this.photoId)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loadingPhoto.set(false)))
      .subscribe({
        next: (response) => {
          this.photoUrl = response.url;
        },
        error: (err) => {
          console.error('Error al cargar foto para conciliación:', err);

          this.errorMessage =
            err?.error?.message ||
            'No se pudo cargar la foto del ticket.';
        },
      });
  }

  onImageError(): void {
    this.imageError = true;
    this.errorMessage = 'No se pudo mostrar la imagen.';
  }

  openPhotoModal(): void {
    if (!this.data?.id || !this.photoUrl || this.imageError) return;

    this.dialog.open(ModalSeePhoto, {
      width: '900px',
      maxWidth: '95vw',
      maxHeight: '95vh',
      data: this.data,
      autoFocus: false,
    });
  }

loadAvailableOrders(): void {
  if (this.saving() || this.data?.status !== 'pending' || !this.permissions.hasRole('ORDENES_COMPRA_FOTOS_SIN_GASTO_EDITOR')) return;
  const sequence = ++this.requestSequence;
  this.loadingOrders.set(true);
  this.ordersError.set('');
  this.saveError.set('');

  this.purchaseOrdersService
    .getAvailableForReconciliation({ ...this.filters })
    .pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => { if (sequence === this.requestSequence) this.loadingOrders.set(false); }),
    )
    .subscribe({
      next: (response) => {
        if (sequence !== this.requestSequence) return;
        const available = (response.data ?? []).filter(order => !this.orderContext || order.id === this.orderContext.orderId);
        this.ordersTableData = {
          data: available.map(order => this.mapPurchaseOrderRow(order)),
          total: this.orderContext ? available.length : response.total,
          page: response.page,
          limit: response.limit,
          totalPages: response.totalPages,
        };
        if (this.orderContext) {
          // Únicamente preseleccionar la identidad exacta devuelta como elegible por el servidor.
          const row = this.orders.find(order => order.id === this.orderContext?.orderId);
          this.selectedOrder = null;
          if (row) this.selectOrder(row);
        } else if (!this.orders.some(order => order.id === this.selectedOrder?.id)) {
          this.selectedOrder = null;
        }
      },

      error: (error) => {
        if (sequence !== this.requestSequence) return;
        this.selectedOrder = null;
        this.ordersError.set(ticketErrorMessage(error, 'No se pudieron consultar las O.C. disponibles.'));
        console.error(
          'Error al cargar O.C. disponibles:',
          error,
        );

        this.ordersTableData = {
          data: [],
          total: 0,
          page: this.filters.page,
          limit: this.filters.limit,
          totalPages: 0,
        };
      },
    });
}

  private mapPurchaseOrderRow(
    row: PurchaseOrderResponseDto,
  ): ReconcileOrderRow {
    return {
      ...row,
      selected: this.selectedOrder?.id === row.id,
      project_name: row.project?.name ?? 'Sin proyecto',
      requested_by_display:
        row.requested_by_employee?.name ??
        row.requested_by_name ??
        'Sin solicitante',
      destination_name: row.destination_type_label ?? row.destination_type,
      invoice_name: row.will_have_invoice_label ?? 'Sin dato',
      status_name: row.status_label ?? row.status,
      created_at_date: row.created_at,
    };
  }

  searchWithFilters(): void {
    if (this.saving()) return;
    this.filters = this.buildFiltersFromForm(1, this.filters.limit);

    this.selectedOrder = null;
    this.loadAvailableOrders();
  }

  clearAllAndSearch(): void {
    if (this.saving()) return;
    this.formFilters.reset(
      {
        dateRange: null,
        search: '',
        projects: this.getInitialProjects(),
        ticket_filter: 'all',
      },
      { emitEvent: false },
    );

    this.filters = this.buildFiltersFromForm(1, this.filters.limit);

    this.selectedOrder = null;
    this.loadAvailableOrders();
  }

  private buildFiltersFromForm(
    page: number,
    limit: number,
  ): ReconcilePurchaseOrderFilters {
    const value = this.formFilters.getRawValue();
    if (this.orderContext) {
      return { ...this.filters, page: 1, limit,
        purchase_order_id: this.orderContext.orderId,
        search: '', project_id: null, startDate: null, endDate: null, ticket_filter: 'all',
      };
    }
    return {
      ...this.filters,
      purchase_order_id: null,
      page,
      limit,
      search: value.search?.trim() || '',
      project_id: this.resolveSelectedProjectId(value.projects ?? []),
      startDate: value.dateRange?.startDate ?? null,
      endDate: value.dateRange?.endDate ?? null,
      ticket_filter: value.ticket_filter ?? 'all',
    };
  }

  private getInitialProjects(): Catalog[] {
    if (!this.data?.project_id) return [];

    return [
      {
        id: Number(this.data.project_id),
        name: this.data?.project_name || 'Proyecto de la foto',
      },
    ];
  }

  private resolveSelectedProjectId(projects: Catalog[]): number | null {
    const project = projects?.[0];

    if (!project?.id) return null;

    const projectId = Number(project.id);

    return Number.isFinite(projectId) && projectId > 0 ? projectId : null;
  }

  onHeaderAction(action: string): void {
    switch (action) {
      case 'back':
      case 'cancel':
      case 'close':
        this.goBackToPhotos();
        break;

      default:
        break;
    }
  }

  onBtnsSectionAction(action: string): void {
    switch (action) {
      case 'search':
        this.searchWithFilters();
        break;

      case 'clean':
        this.clearAllAndSearch();
        break;

      case 'save':
        this.reconcile();
        break;

      case 'cancel':
        this.goBackToPhotos();
        break;

      default:
        break;
    }
  }

  onPageChange(event: PageEvent): void {
    if (this.saving()) return;
    this.selectedOrder = null;
    this.filters = this.buildFiltersFromForm(
      event.pageIndex + 1,
      event.pageSize,
    );

    this.loadAvailableOrders();
  }

  onTableAction(event: ReconcileOrderAction): void {
    switch (event.type) {
      case 'selectPurchaseOrder':
        this.selectOrder(event.row);
        break;

      default:
        break;
    }
  }

  private selectOrder(row: ReconcileOrderRow): void {
    if (!row?.id || this.saving() ||
        (this.orderContext && row.id !== this.orderContext.orderId) ||
        !this.orders.some(order => order.id === row.id)) return;
    const selectedRow: ReconcileOrderRow = {
      ...row,
      selected: true,
    };

    this.selectedOrder = selectedRow;

    this.ordersTableData = {
      ...this.ordersTableData,
      data: this.orders.map((order) => ({
        ...order,
        selected: order.id === selectedRow.id,
      })),
    };
  }

  reconcile(): void {
    if (!this.canReconcile || !this.selectedOrder?.id || !this.photoId) {
      return;
    }

    this.saving.set(true);
    this.saveError.set('');
    const orderId = this.selectedOrder.id;

    this.purchaseOrdersService
      .reconcileTicketPhoto(this.photoId, {
        purchase_order_id: orderId,
        notes: null,
      })
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.saving.set(false)))
      .subscribe({
        next: (response) => {
          if (!response.success) {
            this.saveError.set(response.message || 'No se pudo confirmar la conciliación.');
            return;
          }
          if (this.permissions.hasAnyRole(ORDER_DETAIL_ROLES)) {
            // La siguiente acción vive en el detalle (XML/manual, directo/almacén).
            void this.router.navigate(['/ordenes-compra/detalle', orderId], {
              replaceUrl: true,
              state: this.orderContext ? { purchaseOrderDetailWithoutHistory: true }
                : { ticketReturnTarget: this.returnTarget },
            });
          } else {
            this.navigateToTickets(false);
          }
        },
        error: (err) => {
          console.error('Error al conciliar foto:', err);
          this.saveError.set(ticketErrorMessage(err, 'No se pudo conciliar el ticket. Revisa la orden e intenta nuevamente.'));
        },
      });
  }

  goBackToPhotos(): void {
    if (this.saving()) return;
    if (this.orderContext && this.returnTarget === 'order-detail' && this.permissions.hasAnyRole(ORDER_DETAIL_ROLES)) {
      void this.router.navigate(['/ordenes-compra/detalle', this.orderContext.orderId], {
        replaceUrl: true, state: { purchaseOrderDetailWithoutHistory: true },
      });
      return;
    }
    this.navigateToTickets(true);
  }

  private navigateToTickets(keepContext: boolean): void {
    if (this.returnTarget === 'tickets-tab' && this.permissions.hasAnyRole(ORDER_DETAIL_ROLES)) {
      void this.router.navigate(['/ordenes-compra'], { queryParams: { tab: 'tickets' }, replaceUrl: true });
      return;
    }
    void this.router.navigate(['/ordenes-compra/fotos-sin-gasto'], {
      replaceUrl: true, state: { ticketOrderContext: keepContext ? this.orderContext : null },
    });
  }
}