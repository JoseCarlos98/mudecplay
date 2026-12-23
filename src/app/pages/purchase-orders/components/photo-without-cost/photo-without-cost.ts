import { CommonModule, Location } from '@angular/common';
import { Component, DestroyRef, OnInit, TemplateRef, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';

// Angular Material
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';

// UI compartidos
import { ModuleHeader } from '../../../../shared/ui/module-header/module-header';
import { ModuleHeaderConfig } from '../../../../shared/ui/module-header/interfaces/module-header-interface';
import { DataTable } from '../../../../shared/ui/data-table/data-table';
import {
  ColumnsConfig,
  ColumnVariant,
  DataTableActionEvent,
  DataTableExtraAction,
} from '../../../../shared/ui/data-table/interfaces/table-interfaces';
import { SearchMultiSelect } from '../../../../shared/ui/autocomplete-multiple/autocomplete-multiple';
import { BtnsSection } from '../../../../shared/ui/btns-section/btns-section';
import { LoadingOverlay } from '../../../../shared/ui/loading-overlay/loading-overlay';

// Servicios
import { LocalStorageService } from '../../../../shared/services/local-storage.service';
import { DialogService } from '../../../../shared/services/dialog.service';
import { PurchaseOrdersService } from '../../services/purchase-orders.service';
import { AuthService } from '../../../../auth/services/auth.service';
import { PermissionsService } from '../../../../auth/services/permissions.service';
import { ORDER_DETAIL_ROLES, TicketOrderContext, readTicketNavigationState, normalizeTicketProjects, validTicketId, canReadPendingTickets } from '../../helpers/ticket-navigation';

// Interfaces
import { Catalog } from '../../../../shared/interfaces/general-interfaces';
import * as entity from '../../interfaces/purchase-orders.interfaces';

// Componentes
import { ModalSeePhoto } from './components/modal-see-photo/modal-see-photo';
import { ChangeProyect } from './components/change-proyect/change-proyect';

// ==========================
//  CONSTANTES DEL MÓDULO
// ==========================
const PHOTO_WITHOUT_COST_FILTERS_KEY = 'mp_purchase_order_pending_photos_filters_v1';

const PHOTOS_WITHOUT_EXPENSE_ROLE = 'ORDENES_COMPRA_FOTOS_SIN_GASTO_EDITOR';
const ADMIN_GENERAL_ROLE = 'ADMIN_GENERAL';

const HEADER_CONFIG: ModuleHeaderConfig = {
  showNew: true,
  newLabel: 'Subir ticket',
  newRoles: ['ORDENES_COMPRA_TICKETS_SUBIDOR'],
  help: {
    title: 'Tickets por conciliar',
    message: 'Aquí aparecen los comprobantes pendientes de relacionar con una orden de compra autorizada.',
  },
};

const COLUMNS_CONFIG: ColumnsConfig[] = [
  {
    key: 'file_name',
    label: 'Archivo',
  },
  {
    key: 'project_name',
    label: 'Proyecto',
  },
  {
    key: 'uploaded_by_name',
    label: 'Subido por',
  },
  {
    key: 'created_at_date',
    label: 'Fecha',
    type: 'date',
  },
  {
    key: 'status_label',
    label: 'Estatus',
    type: 'chip',
    variantResolver: (row: entity.PendingTicketPhotoRow) =>
      resolvePhotoStatusVariant(row),
  },
];

const DISPLAYED_COLUMNS: string[] = [
  ...COLUMNS_CONFIG.map((column) => column.key),
  'actions',
];

const PAGE_SIZE_OPTIONS: number[] = [5, 10, 25, 50];

type PhotoWithoutCostTableExtraAction =
  DataTableExtraAction<entity.PendingTicketPhotoRow>;

type PhotoWithoutCostAction =
  DataTableActionEvent<entity.PendingTicketPhotoRow>;

interface PendingTicketPhotosTableData {
  data: entity.PendingTicketPhotoRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

function resolvePhotoStatusVariant(
  row: entity.PendingTicketPhotoRow,
): ColumnVariant {
  switch (row.status) {
    case 'reconciled':
      return 'chip-success';

    case 'discarded':
      return 'chip-danger';

    case 'pending':
    default:
      return 'chip-warning';
  }
}

@Component({
  selector: 'app-photo-without-cost',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,

    // UI
    ModuleHeader,
    DataTable,
    SearchMultiSelect,
    BtnsSection,
    LoadingOverlay,

    // Angular Material
    MatIconModule,
    MatPaginatorModule,
  ],
  templateUrl: './photo-without-cost.html',
  styleUrl: './photo-without-cost.scss',
})
export class PhotoWithoutCost implements OnInit {
  // ==========================
  //  INYECCIONES
  // ==========================
  private readonly purchaseOrdersService = inject(PurchaseOrdersService);
  private readonly fb = inject(FormBuilder);
  private readonly storage = inject(LocalStorageService);
  private readonly router = inject(Router);
  private readonly dialogService = inject(DialogService);
  private readonly auth = inject(AuthService);
  private readonly permissions = inject(PermissionsService);
  private readonly location = inject(Location);
  private readonly destroyRef = inject(DestroyRef);

  readonly embedded = input(false);
  readonly sharedHeader = input<TemplateRef<unknown> | null>(null);
  orderContext: TicketOrderContext | null = null;
  readonly loadError = signal(false);
  private requestSequence = 0;

  // ==========================
  //  CONFIG UI
  // ==========================
  get headerConfig(): ModuleHeaderConfig {
    return this.orderContext ? {
      ...HEADER_CONFIG, showBack: this.permissions.hasAnyRole(ORDER_DETAIL_ROLES),
      backLabel: 'Volver al detalle de la O.C.',
    } : HEADER_CONFIG;
  }

  get canUploadTickets(): boolean {
    return this.permissions.hasRole('ORDENES_COMPRA_TICKETS_SUBIDOR');
  }
  get canOperateTickets(): boolean {
    return this.permissions.hasRole('ORDENES_COMPRA_FOTOS_SIN_GASTO_EDITOR');
  }
  get canReadTickets(): boolean {
    return this.canOperateTickets ||
      (this.embedded() && canReadPendingTickets(role => this.permissions.hasRole(role)));
  }
  readonly columnsConfig = COLUMNS_CONFIG;
  readonly displayedColumns = DISPLAYED_COLUMNS;
  readonly pageSizeOptions = PAGE_SIZE_OPTIONS;

  readonly loadingTable = signal(false);

  readonly extraActions: PhotoWithoutCostTableExtraAction[] = [
    {
      type: 'viewPhoto',
      icon: 'visibility',
      tooltip: () => 'Ver foto',
      visible: () => true,
      disabled: (row) => !row.public_url,
    },
    {
      type: 'changeProject',
      icon: 'edit',
      tooltip: () => 'Cambiar proyecto',
      visible: (row) => this.canChangePhotoProject(row),
      disabled: (row) => row.status !== 'pending',
    },
    {
      type: 'reconcilePhoto',
      icon: 'fact_check',
      tooltip: () => this.orderContext ? 'Conciliar con ' + this.orderContext.folio : 'Conciliar con O.C.',
      visible: () => this.canOperateTickets,
      disabled: (row) => row.status !== 'pending',
    },
    {
      type: 'deletePhoto',
      icon: 'delete',
      tooltip: () => 'Eliminar foto',
      visible: () => this.isAdminGeneral,
      disabled: (row) => row.status !== 'pending',
    },
  ];

  // ==========================
  //  ESTADO / DATA
  // ==========================
  filters: entity.FiltersTicketPhotos = {
    page: 1,
    limit: 5,
    project_ids: [],
  };
  private appliedProjects: Catalog[] = [];

  photoTicketsTableData: PendingTicketPhotosTableData = {
    data: [],
    total: 0,
    page: 1,
    limit: 5,
    totalPages: 0,
  };

  formFilters = this.fb.group({
    projects: this.fb.nonNullable.control<Catalog[]>([]),
  });

  // ==========================
  //  CICLO DE VIDA
  // ==========================
  ngOnInit(): void {
    if (!this.canReadTickets) return;
    if (!this.embedded() && this.permissions.hasAnyRole(ORDER_DETAIL_ROLES)) {
      const state = readTicketNavigationState(this.router.getCurrentNavigation()?.extras.state ?? this.location.getState());
      this.orderContext = state.ticketOrderContext ?? null;
    }
    if (this.orderContext) {
      this.formFilters.patchValue({
        projects: this.orderContext.project ? [this.orderContext.project] : [],
      }, { emitEvent: false });
      this.filters = this.buildBackendFiltersFromUi();
      this.loadPhotos();
    } else {
      this.restoreFiltersFromStorage();
    }
  }

  returnToOrder(): void {
    if (!this.orderContext || !this.permissions.hasAnyRole(ORDER_DETAIL_ROLES)) return;
    void this.router.navigate(['/ordenes-compra/detalle', this.orderContext.orderId], {
      replaceUrl: true, state: { purchaseOrderDetailWithoutHistory: true },
    });
  }

  leaveOrderContext(): void {
    this.orderContext = null;
    // La salida contextual no modifica los filtros ordinarios guardados.
    this.formFilters.reset({ projects: [] }, { emitEvent: false });
    this.appliedProjects = [];
    this.filters = { page: 1, limit: 5, project_ids: [] };
    this.location.replaceState(this.router.url, '', {
      ...(this.location.getState() as object), ticketOrderContext: null, ticketReturnTarget: undefined,
    });
    this.restoreFiltersFromStorage();
  }

  // ==========================
  //  GETTERS UI
  // ==========================
  get hasActiveFilters(): boolean {
    const value = this.formFilters.getRawValue();

    return normalizeTicketProjects(value.projects).length > 0 ||
      this.appliedProjects.length > 0;
  }

  get photos(): entity.PendingTicketPhotoRow[] {
    return this.photoTicketsTableData?.data ?? [];
  }

  get totalPhotos(): number {
    return this.photoTicketsTableData?.total ?? 0;
  }

  get isAdminGeneral(): boolean {
    return this.hasRole(ADMIN_GENERAL_ROLE);
  }

  // ==========================
  //  HELPER: UI → FILTROS BACKEND
  // ==========================
  private buildBackendFiltersFromUi(): entity.FiltersTicketPhotos {
    this.appliedProjects = normalizeTicketProjects(this.formFilters.getRawValue().projects);
    return {
      page: 1,
      limit: this.filters.limit,
      project_ids: this.appliedProjects.map(project => Number(project.id)),
    };
  }

  // ==========================
  //  FILTROS + BÚSQUEDA
  // ==========================
  searchWithFilters(): void {
    this.filters = this.buildBackendFiltersFromUi();

    this.saveFiltersToStorage();
    this.loadPhotos();
  }

  clearAllAndSearch(): void {
    this.formFilters.reset(
      {
        projects: [],
      },
      { emitEvent: false },
    );

    this.appliedProjects = [];
    this.filters = {
      page: 1,
      limit: this.filters.limit,
      project_ids: [],
    };

    if (!this.orderContext) this.storage.removeItem(PHOTO_WITHOUT_COST_FILTERS_KEY);
    this.loadPhotos();
  }

  // ==========================
  //  DATA
  // ==========================
  loadPhotos(): void {
    if (!this.canReadTickets) return;
    const sequence = ++this.requestSequence;
    this.loadingTable.set(true);
    this.loadError.set(false);

    this.purchaseOrdersService
      .getPendingTicketPhotos({ ...this.filters })
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
        if (sequence === this.requestSequence) this.loadingTable.set(false);
      }))
      .subscribe({
        next: (response) => {
          if (sequence !== this.requestSequence) return;
          const lastPage = Math.max(response.totalPages || 0, 1);
          if (this.filters.page > lastPage) {
            this.filters.page = lastPage;
            this.saveFiltersToStorage();
            this.loadPhotos();
            return;
          }
          this.photoTicketsTableData = {
            ...response,
            data: (response.data ?? []).map((photo) =>
              this.mapPhotoRow(photo),
            ),
          };
        },
        error: (err) => {
          if (sequence !== this.requestSequence) return;
          this.loadError.set(true);
          console.error('Error al cargar fotos pendientes:', err);

          this.photoTicketsTableData = {
            data: [],
            total: 0,
            page: this.filters.page,
            limit: this.filters.limit,
            totalPages: 0,
          };
        },
      });
  }

  private mapPhotoRow(
    photo: entity.PurchaseOrderTicketPhotoDto,
  ): entity.PendingTicketPhotoRow {
    const createdAt = photo.created_at ?? photo.createdAt ?? '';

    const publicUrl =
      photo.public_url ??
      photo.publicUrl ??
      photo.preview_url ??
      photo.previewUrl ??
      photo.url ??
      null;

    return {
      id: photo.id,
      preview_url: publicUrl,
      file_name:
        photo.file_name ??
        photo.fileName ??
        photo.filename ??
        'Foto sin nombre',
      project_name: photo.project?.name ?? 'Sin proyecto',
      uploaded_by_name:
        photo.uploaded_by_user?.name ??
        photo.uploadedByUser?.name ??
        photo.user?.name ??
        'Sin dato',
      uploaded_by_user_id:
        photo.uploaded_by_user?.id ??
        photo.uploadedByUser?.id ??
        photo.user?.id ??
        null,
      status: photo.status ?? 'pending',
      status_label: this.getPhotoStatusLabel(photo.status ?? 'pending'),
      project_id: photo.project?.id ?? null,
      created_at: createdAt,
      created_at_date: createdAt,
      public_url: publicUrl,
    };
  }

  private removePhotoFromCurrentTable(photoId: number): void {
    const nextData = this.photos.filter(
      (photo) => Number(photo.id) !== Number(photoId),
    );

    this.photoTicketsTableData = {
      ...this.photoTicketsTableData,
      data: nextData,
      total: Math.max(Number(this.photoTicketsTableData.total ?? 0) - 1, 0),
    };
  }

  // ==========================
  //  PAGINACIÓN
  // ==========================
  onPageChange(event: PageEvent): void {
    this.filters.page = event.pageIndex + 1;
    this.filters.limit = event.pageSize;

    this.saveFiltersToStorage();
    this.loadPhotos();
  }

  // ==========================
  //  ACCIONES HEADER
  // ==========================
  onHeaderAction(action: string): void {
    switch (action) {
      case 'new':
        if (!this.canUploadTickets) return;
        void this.router.navigate(['/ordenes-compra/subir-ticket-gasto'], {
          state: { ticketOrderContext: this.orderContext,
            ticketReturnTarget: this.embedded() ? 'tickets-tab' : 'tickets-list' },
        });
        break;
      case 'back':
        this.returnToOrder();
        break;

      default:
        break;
    }
  }

  // ==========================
  //  ACCIONES FOOTER-FILTROS
  // ==========================
  onBtnsSectionAction(action: string): void {
    switch (action) {
      case 'search':
        this.searchWithFilters();
        break;

      case 'clean':
        this.clearAllAndSearch();
        break;

      default:
        break;
    }
  }

  // ==========================
  //  ACCIONES TABLA
  // ==========================
  onTableAction(event: PhotoWithoutCostAction): void {
    if (!this.canReadTickets) return;
    if (event.type !== 'viewPhoto' && !this.canOperateTickets) return;
    switch (event.type) {
      case 'viewPhoto':
        this.viewPhoto(event.row);
        break;

      case 'changeProject':
        this.changeProject(event.row);
        break;

      case 'reconcilePhoto':
        this.reconcilePhoto(event.row);
        break;

      case 'deletePhoto':
        this.deletePhoto(event.row);
        break;

      default:
        break;
    }
  }

  private viewPhoto(row: entity.PendingTicketPhotoRow): void {
    if (!row?.id) return;

    this.dialogService.open(ModalSeePhoto, row, 'medium');
  }

  private changeProject(row: entity.PendingTicketPhotoRow): void {
    if (!row?.id || !this.canChangePhotoProject(row)) return;

    this.dialogService
      .open(ChangeProyect, row, 'small')
      .afterClosed()
      .subscribe((result) => {
        if (!result) return;

        this.loadPhotos();
      });
  }

  private reconcilePhoto(row: entity.PendingTicketPhotoRow): void {
    if (!row?.id || row.status !== 'pending' || !this.canOperateTickets) return;

    void this.router.navigate(['/ordenes-compra/fotos-sin-gasto', row.id, 'conciliar'], {
      state: { ticketOrderContext: this.orderContext,
        ticketReturnTarget: this.embedded() ? 'tickets-tab' : 'tickets-list' },
    });
  }

  private deletePhoto(row: entity.PendingTicketPhotoRow): void {
    if (!row?.id || row.status !== 'pending' || !this.isAdminGeneral) return;

    this.dialogService
      .confirm({
        size: 'mini',
        message: `¿Quieres eliminar la foto:\n"${row.file_name}"?\n\nEsta acción eliminará la foto del sistema.`,
        confirmText: 'Eliminar',
        cancelText: 'Cancelar',
      })
      .subscribe((confirmed) => {
        if (!confirmed) return;

        this.purchaseOrdersService.deleteTicketPhoto(row.id).subscribe({
          next: () => {
            if (this.photos.length === 1 && this.filters.page > 1) {
              this.filters.page = this.filters.page - 1;
              this.saveFiltersToStorage();
            }

            this.removePhotoFromCurrentTable(row.id);
            this.loadPhotos();
          },
          error: (err) => {
            console.error('Error al eliminar foto:', err);

            this.dialogService
              .confirm({
                size: 'small',
                title: 'No se pudo eliminar',
                message:
                  err?.error?.message ||
                  'Ocurrió un error al eliminar la foto.',
                confirmText: 'OK',
                cancelText: '',
              })
              .subscribe();
          },
        });
      });
  }

  // ==========================
  //  LOCAL STORAGE
  // ==========================
  private restoreFiltersFromStorage(): void {
    const saved = this.storage.getItem<entity.FiltersTicketPhotos & {
      projects?: Catalog[];
      project?: Catalog | null;
    }>(
      PHOTO_WITHOUT_COST_FILTERS_KEY,
    );

    if (!saved) {
      this.loadPhotos();
      return;
    }

    // Compatibilidad con el filtro singular guardado antes de OC-03.1.
    const savedIds = Array.isArray(saved.project_ids)
      ? saved.project_ids : saved.project_id ? [saved.project_id] : [];
    const savedCatalog = normalizeTicketProjects(Array.isArray(saved.projects)
      ? saved.projects : saved.project ? [saved.project] : []);
    this.appliedProjects = normalizeTicketProjects(savedIds).map(project =>
      savedCatalog.find(item => item.id === project.id) ?? project);
    this.filters = {
      page: validTicketId(saved.page) ?? 1,
      limit: PAGE_SIZE_OPTIONS.includes(saved.limit) ? saved.limit : this.filters.limit,
      project_ids: this.appliedProjects.map(project => Number(project.id)),
    };

    this.formFilters.patchValue({ projects: [...this.appliedProjects] }, { emitEvent: false });

    this.loadPhotos();
  }

  private saveFiltersToStorage(): void {
    if (this.orderContext) return;
    this.storage.setItem(PHOTO_WITHOUT_COST_FILTERS_KEY, {
      projects: this.appliedProjects,
      page: this.filters.page,
      limit: this.filters.limit,
      project_ids: this.filters.project_ids ?? [],
    });
  }

  // ==========================
  //  PERMISOS
  // ==========================
  private canChangePhotoProject(row: entity.PendingTicketPhotoRow): boolean {
    if (!row || row.status !== 'pending') {
      return false;
    }

    if (this.isAdminGeneral) {
      return true;
    }

    if (!this.hasRole(PHOTOS_WITHOUT_EXPENSE_ROLE)) {
      return false;
    }

    const currentUserId = this.getCurrentUserId();
    const uploadedByUserId = Number(row.uploaded_by_user_id ?? 0);

    return (
      !!currentUserId &&
      uploadedByUserId > 0 &&
      uploadedByUserId === currentUserId
    );
  }

  private hasRole(roleCode: string): boolean {
    const roles = this.auth.currentUser()?.roles ?? [];

    return roles.some((role: any) => {
      if (!role) return false;

      if (typeof role === 'string') {
        return role.trim().toUpperCase() === roleCode;
      }

      const value =
        role.code ??
        role.name ??
        role.role ??
        role.roleCode ??
        role.role_code ??
        null;

      return String(value || '').trim().toUpperCase() === roleCode;
    });
  }

  private getCurrentUserId(): number | null {
    const user: any = this.auth.currentUser();

    const rawId =
      user?.id ??
      user?.userId ??
      user?.user_id ??
      user?.sub ??
      null;

    const userId = Number(rawId);

    return Number.isFinite(userId) && userId > 0 ? userId : null;
  }

  // ==========================
  //  HELPERS
  // ==========================
  private getPhotoStatusLabel(status: string): string {
    switch (status) {
      case 'reconciled':
        return 'Conciliada';

      case 'discarded':
        return 'Descartada';

      case 'pending':
      default:
        return 'Pendiente';
    }
  }

}