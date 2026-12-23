import { CommonModule } from '@angular/common';
import { Component, DestroyRef, EventEmitter, OnInit, Output, TemplateRef, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { DataTable } from '../../../../shared/ui/data-table/data-table';
import { ColumnsConfig, DataTableActionEvent, DataTableExtraAction } from '../../../../shared/ui/data-table/interfaces/table-interfaces';
import { InputField } from '../../../../shared/ui/input-field/input-field';
import { InputSelect } from '../../../../shared/ui/input-select/input-select';
import { InputDate, DateRangeValue } from '../../../../shared/ui/input-date/input-date';
import { BtnsSection } from '../../../../shared/ui/btns-section/btns-section';
import { LoadingOverlay } from '../../../../shared/ui/loading-overlay/loading-overlay';
import { Catalog } from '../../../../shared/interfaces/general-interfaces';
import { DialogService } from '../../../../shared/services/dialog.service';
import { PermissionsService } from '../../../../auth/services/permissions.service';
import { PurchaseOrdersService } from '../../services/purchase-orders.service';
import { ProjectChangeFilters, ProjectChangePaginatedResponse, ProjectChangeRequest } from '../../interfaces/purchase-orders.interfaces';
import { ModalProjectChange, ProjectChangeModalData } from '../modal-project-change/modal-project-change';

type RequestRow = ProjectChangeRequest & { status_label: string; created_at_label: string; reviewed_at_label: string };

@Component({
  selector: 'app-project-change-requests',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatPaginatorModule, DataTable, InputField, InputSelect, InputDate, BtnsSection, LoadingOverlay],
  templateUrl: './project-change-requests.html',
  styleUrl: './project-change-requests.scss',
})
export class ProjectChangeRequests implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly service = inject(PurchaseOrdersService);
  private readonly dialog = inject(DialogService);
  private readonly permissions = inject(PermissionsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  @Output() readonly requestsChanged = new EventEmitter<void>();
  readonly sharedHeader = input<TemplateRef<unknown> | null>(null);
  readonly loading = signal(false);
  readonly resolving = signal(false);
  readonly error = signal('');
  readonly statusOptions: Catalog[] = [
    { id: 'pending', name: 'Pendientes' }, { id: 'approved', name: 'Autorizadas' },
    { id: 'rejected', name: 'Rechazadas' }, { id: 'all', name: 'Todas' },
  ];
  readonly formFilters = this.fb.group({
    search: this.fb.control<string | null>(null),
    status: this.fb.control<string | null>('pending'),
    dateRange: this.fb.control<DateRangeValue | null>(null),
  });
  filters: ProjectChangeFilters = { page: 1, limit: 10, status: 'pending' };
  response: ProjectChangePaginatedResponse | null = null;
  rows: RequestRow[] = [];
  readonly columnsConfig: ColumnsConfig[] = [
    { key: 'folio', label: 'Folio' },
    { key: 'concept', label: 'Concepto' },
    { key: 'requested_amount', label: 'Monto solicitado', type: 'money', align: 'right' },
    { key: 'previous_project_name_snapshot', label: 'Proyecto actual / anterior', fallback: 'Sin proyecto' },
    { key: 'new_project_name_snapshot', label: 'Proyecto solicitado' },
    { key: 'reason', label: 'Motivo' },
    { key: 'requested_by_name_snapshot', label: 'Solicitante' },
    { key: 'created_at_label', label: 'Fecha de solicitud' },
    { key: 'status_label', label: 'Estatus', type: 'chip', variantResolver: (row: RequestRow) => row.status === 'pending' ? 'chip-warning' : row.status === 'approved' ? 'chip-success' : 'chip-danger' },
    { key: 'reviewed_by_name_snapshot', label: 'Resolvió' },
    { key: 'reviewed_at_label', label: 'Fecha de resolución' },
    { key: 'rejection_reason', label: 'Motivo de rechazo' },
  ];
  readonly displayedColumns = [...this.columnsConfig.map(c => c.key), 'actions'];
  readonly extraActions: DataTableExtraAction<RequestRow>[] = [
    { type: 'view', icon: 'visibility', tooltip: 'Ver orden de compra' },
    { type: 'approve', icon: 'verified', tooltip: 'Autorizar cambio', visible: row => row.status === 'pending', disabled: () => this.resolving() || this.loading() },
    { type: 'reject', icon: 'block', tooltip: 'Rechazar cambio', visible: row => row.status === 'pending', disabled: () => this.resolving() || this.loading() },
  ];
  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    if (params.get('tab') === 'project-changes') {
      const status = params.get('pcStatus') as ProjectChangeFilters['status'];
      const page = Number(params.get('pcPage'));
      const limit = Number(params.get('pcLimit'));
      const startDate = params.get('pcStartDate');
      const endDate = params.get('pcEndDate');
      this.filters = {
        page: Number.isSafeInteger(page) && page > 0 ? page : 1,
        limit: [5, 10, 25, 50].includes(limit) ? limit : 10,
        status: ['pending', 'approved', 'rejected', 'all'].includes(status) ? status : 'pending',
        search: params.get('pcSearch'), startDate, endDate,
      };
      this.formFilters.patchValue({ search: this.filters.search ?? null, status: this.filters.status,
        dateRange: startDate || endDate ? { startDate, endDate } : null }, { emitEvent: false });
    }
    this.load();
  }
  private async openOrder(row: RequestRow): Promise<void> {
    const tree = this.router.createUrlTree([], { relativeTo: this.route, queryParamsHandling: 'merge', queryParams: {
      tab: 'project-changes', pcPage: this.filters.page, pcLimit: this.filters.limit,
      pcStatus: this.filters.status, pcSearch: this.filters.search || null,
      pcStartDate: this.filters.startDate || null, pcEndDate: this.filters.endDate || null,
    } });
    try {
      // Reemplaza la entrada del listado, no agrega una navegación extra al historial.
      if (this.router.url !== this.router.serializeUrl(tree)) {
        const updated = await this.router.navigateByUrl(tree, { replaceUrl: true });
        if (!updated) return;
      }
      await this.router.navigateByUrl(`/ordenes-compra/detalle/${row.purchase_order_id}`);
    } catch (err) { this.error.set(this.message(err, 'No se pudo abrir el detalle de la orden.')); }
  }
  get hasActiveFilters(): boolean { const f = this.formFilters.getRawValue(); return !!(f.search?.trim() || f.dateRange?.startDate || f.dateRange?.endDate || f.status !== 'pending'); }
  onFilters(action: string): void {
    if (action === 'clean') this.formFilters.reset({ search: null, status: 'pending', dateRange: null });
    if (action !== 'clean' && action !== 'search') return;
    this.search();
  }
  search(): void {
    if (this.loading() || this.resolving()) return;
    const f = this.formFilters.getRawValue();
    if (f.dateRange?.startDate && f.dateRange?.endDate && f.dateRange.startDate > f.dateRange.endDate) { this.error.set('La fecha final debe ser igual o posterior a la inicial.'); return; }
    const status = f.status as ProjectChangeFilters['status'];
    this.filters = { ...this.filters, page: 1, status: ['pending', 'approved', 'rejected', 'all'].includes(status) ? status : 'pending', search: f.search?.trim(), startDate: f.dateRange?.startDate, endDate: f.dateRange?.endDate };
    this.load();
  }
  onPageChange(event: PageEvent): void {
    if (this.loading() || this.resolving()) return;
    this.filters = { ...this.filters, page: event.pageIndex + 1, limit: event.pageSize };
    this.load();
  }
  private formatDate(value: string | null): string {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });
  }
  load(): void {
    if (!this.permissions.hasRole('ORDENES_COMPRA_PROYECTO_AUTORIZADOR') || this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    this.service.getProjectChangeRequests(this.filters).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false))).subscribe({
      next: response => {
        // Si la última fila de la página se resuelve, regresar a la última página válida.
        if (this.filters.page > 1 && !response.data.length) {
          this.filters = { ...this.filters, page: Math.max(1, Math.min(this.filters.page - 1, response.pagination.total_pages)) };
          this.loading.set(false);
          queueMicrotask(() => this.load());
          return;
        }
        this.response = response;
        this.rows = response.data.map(row => ({ ...row, status_label: row.status === 'pending' ? 'Pendiente' : row.status === 'approved' ? 'Autorizada' : 'Rechazada', created_at_label: this.formatDate(row.created_at), reviewed_at_label: this.formatDate(row.reviewed_at) }));
      },
      error: err => { this.error.set(this.message(err, 'No se pudieron consultar las solicitudes.')); },
    });
  }
  onTableAction(event: DataTableActionEvent<RequestRow>): void {
    const row = event.row;
    if (event.type === 'view') { void this.openOrder(row); return; }
    if (!this.permissions.hasRole('ORDENES_COMPRA_PROYECTO_AUTORIZADOR') || row.status !== 'pending' || this.resolving() || this.loading()) return;
    if (event.type !== 'approve' && event.type !== 'reject') return;
    this.resolving.set(true);
    const data: ProjectChangeModalData = { mode: event.type, request: row };
    this.dialog.open(ModalProjectChange, data, 'small').afterClosed().pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.resolving.set(false))).subscribe(saved => {
      this.resolving.set(false);
      if (saved) this.refreshAfterResolution();
    });
  }
  private refreshAfterResolution(): void { this.requestsChanged.emit(); this.load(); }
  private message(err: any, fallback: string): string { const m = err?.error?.message; return Array.isArray(m) ? m.join(' · ') : m || fallback; }
}
