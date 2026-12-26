import { ActivatedRoute, Router } from '@angular/router';
import { Location } from '@angular/common';
import { payrollDestinationUrl } from '../../utils/payroll-incident-route';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { InputField } from '../../../../../shared/ui/input-field/input-field';
import { CommonModule } from '@angular/common';
import { Component, DestroyRef, ElementRef, Injector, OnInit, ViewChild, afterNextRender, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { finalize, map, Observable, Subscription, switchMap, take } from 'rxjs';

import { ModuleHeader } from '../../../../../shared/ui/module-header/module-header';
import {
  ModuleHeaderAction,
  ModuleHeaderConfig,
} from '../../../../../shared/ui/module-header/interfaces/module-header-interface';
import { DataTable } from '../../../../../shared/ui/data-table/data-table';
import { ActionPopover } from '../../../../../shared/ui/data-table/components/action-popover/action-popover';
import { LoadingOverlay } from '../../../../../shared/ui/loading-overlay/loading-overlay';
import {
  ColumnsConfig,
  DataTableActionEvent,
  DataTableExtraAction,
  TableActionPermissions,
} from '../../../../../shared/ui/data-table/interfaces/table-interfaces';
import {
  PayrollLoanForDeduction,
  PayrollPeriodDto,
  PayrollPreviewConcept,
  PayrollPreviewEmployee,
  PayrollRunPreview,
  PayrollWarningView,
  PayrollWarningTarget,
} from '../../interfaces/payroll-interfaces';
import { PayrollService } from '../../services/payroll.service';
import { AuthService } from '../../../../../auth/services/auth.service';
import { DialogService } from '../../../../../shared/services/dialog.service';
import {
  ModalPayrollCorrection,
  PayrollCorrectionDialogData,
  type PayrollConceptActionDialogResult,
  getPayrollCorrectionScope,
} from '../modal-payroll-correction/modal-payroll-correction';

import { ModalPayrollCorrectionHistory, PayrollCorrectionHistoryDialogData } from '../modal-payroll-correction-history/modal-payroll-correction-history';

import { ModalPayrollConceptChange, PayrollConceptChangeData } from '../modal-payroll-concept-change/modal-payroll-concept-change';

interface PreviewEmployeeRow extends PayrollPreviewEmployee {
  employee_name: string;
  warningViews: PayrollWarningView[];
  paid_days_value: number;
  earnings_value: number;
  deductions_value: number;
  net_value: number;
}

interface PayrollDetailLoadResult {
  period: PayrollPeriodDto | null;
  preview: PayrollRunPreview | null;
  expectedRunId?: string;
}

const HEADER_CONFIG: ModuleHeaderConfig = {
  showBack: true,
  backLabel: 'Volver a períodos de nómina',
  help: {
    title: 'Cómo revisar la nómina',
    message: 'El detalle corresponde a la versión del cálculo que estás consultando.',
    items: [
      'Ver conceptos permite revisar ingresos, descuentos e incidencias de cada empleado.',
      'Las incidencias bloqueantes deben resolverse y recalcularse antes de cerrar.',
      'Las descargas corresponden a esta versión; el recibo interno individual está disponible al cerrar.',
      'Las propuestas de préstamos no reducen el saldo real hasta autorizar y cerrar la nómina.',
    ],
    kind: 'info',
  },
};

@Component({
  selector: 'app-payroll-detail',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, InputField, MatIconModule, MatButtonModule, MatTooltipModule, ModuleHeader, DataTable, ActionPopover, LoadingOverlay],
  templateUrl: './modal-payroll-preview.html',
  styleUrl: './modal-payroll-preview.scss',
})
export class PayrollDetail implements OnInit {
  private readonly service = inject(PayrollService);
  private readonly route = inject(ActivatedRoute);
  private readonly snackBar = inject(MatSnackBar);
  private periodRecord: PayrollPeriodDto | null = null;
  private currentPeriodId = '';
  private detailRequest?: Subscription;
  private loanRequest?: Subscription;
  private reportRequest?: Subscription;
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly dialogs = inject(DialogService);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  private readonly location = inject(Location);

  @ViewChild('previewBody', { read: ElementRef })
  private previewBody?: ElementRef<HTMLElement>;
  @ViewChild('employeeList', { read: ElementRef })
  private employeeList?: ElementRef<HTMLElement>;
  @ViewChild('historyButton', { read: ElementRef })
  private historyButton?: ElementRef<HTMLButtonElement>;

  @ViewChild('employeeConcepts', { read: ElementRef })
  private employeeConcepts?: ElementRef<HTMLElement>;

  readonly headerConfig = HEADER_CONFIG;
  readonly permissions: TableActionPermissions = { showEdit: false, showDelete: false };
  readonly actions: DataTableExtraAction<PreviewEmployeeRow>[] = [
    { type: 'concepts', icon: 'receipt_long', tooltip: 'Ver conceptos y advertencias',
      disabled: () => this.employeeSelectionBlocked },
  ];
  readonly columnsConfig: ColumnsConfig[] = [
    { key: 'employee_name', label: 'Empleado' },
    { key: 'paid_days_value', label: 'Días', align: 'center' },
    { key: 'earnings_value', label: 'Ingresos', type: 'money', align: 'right' },
    { key: 'deductions_value', label: 'Descuentos', type: 'money', align: 'right' },
    { key: 'net_value', label: 'Neto', type: 'money', align: 'right' },
  ];
  readonly displayedColumns = [...this.columnsConfig.map(col => col.key), 'actions'];

  loading = false;
  preview: PayrollRunPreview | null = null;
  selected: PreviewEmployeeRow | null = null;
  employees: PreviewEmployeeRow[] = [];
  readonly employeeSearch = new FormControl('', { nonNullable: true });
  visibleEmployees: PreviewEmployeeRow[] = [];
  private employeeSearchSource?: PreviewEmployeeRow[];
  private appliedEmployeeSearch = '';
  readonly correctionImpact = [
    'Las horas extra y domingos trabajados actualizan el gasto y costo del proyecto.',
    'Las compensaciones actualizan su registro de origen sin afectar proyectos.',
    'Los préstamos actualizan el abono y su saldo.',
    'Los demás conceptos habilitados solo modifican la nómina.',
  ];
  noRuns = false;
  loadFailed = false;
  correctionOpen = false;
  historyOpen = false;
  loanPanelOpen = false;
  loanLoading = false;
  loanSaving = false;
  loanLoadFailed = false;
  loans: PayrollLoanForDeduction[] = [];
  loanAmountControls: Record<string, FormControl<number | null>> = {};
  private loanControlChanges = new Subscription();
  loanMessage = '';
  loanError = '';
  private currentRunId: string | undefined;

  reportBusy = false;
  reportError: string | null = null;
  downloadReport(format: 'pdf' | 'summary' | 'detail' | 'warnings', employeeId?: number): void {
    const run = this.preview?.run;
    if (!run || run.status==='voided' || this.loading || this.reportBusy || this.loadFailed || (employeeId !== undefined && run.status!=='closed')) return;
    this.reportBusy=true; this.reportError=null;
    this.reportRequest = this.service.downloadPayrollReport(String(run.id),format,employeeId).pipe(takeUntilDestroyed(this.destroyRef),finalize(()=>this.reportBusy=false)).subscribe({
      next: blob=>{
        if (!blob.size || !blob.type.toLowerCase().includes(format==='pdf'?'pdf':'csv')) {this.reportError='No se recibió un archivo válido.';return;}
        const url=URL.createObjectURL(blob);
        const anchor=document.createElement('a');anchor.href=url;anchor.download=employeeId!==undefined?`recibo-interno-nomina-${run.id}-${employeeId}.pdf`:`nomina-${run.id}-${format}.${format==='pdf'?'pdf':'csv'}`;
        document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
      },error:()=>{this.reportError='No se pudo generar la descarga. Consulta nuevamente el detalle cuando corresponda.';},
    });
  }

  get period(): PayrollPeriodDto | null { return this.preview?.period ?? this.periodRecord; }
  get isProvisional(): boolean { return this.preview?.run.status === 'draft'; }

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.loanControlChanges.unsubscribe());
    this.employeeSearch.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.applyEmployeeSearch()) {
          // Reiniciar únicamente el desplazamiento del listado al cambiar la búsqueda.
          const scroll = this.employeeList?.nativeElement.querySelector<HTMLElement>('.overflow-x-auto, .table-scroll');
          if (scroll) scroll.scrollTop = 0;
        }
      });
    // paramMap también cubre una navegación entre IDs que reutilice esta ruta.
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      this.openPeriod(params.get('id'), params.get('runId'));
    });
  }

  private openPeriod(periodId: string | null, runId: string | null): void {
    this.detailRequest?.unsubscribe();
    this.loanRequest?.unsubscribe();
    this.reportRequest?.unsubscribe();
    this.loading = false;
    this.preview = null;
    this.periodRecord = null;
    this.selected = null;
    this.employees = [];
    this.employeeSearch.setValue('', { emitEvent: false });
    this.visibleEmployees = [];
    this.noRuns = false;
    this.loadFailed = false;
    this.reportError = null;
    this.resetLoanPanel();
    this.currentPeriodId = periodId ?? '';
    this.currentRunId = runId ?? undefined;

    const validId = (id: string) => /^[1-9]\d{0,19}$/.test(id);
    if (!validId(this.currentPeriodId) || (runId !== null && !validId(runId))) {
      this.rejectDetail('El folio de nómina o del cálculo no es válido.');
      return;
    }
    this.load();
  }

  private rejectDetail(message: string): void {
    this.loadFailed = true;
    this.noRuns = false;
    this.preview = null;
    this.periodRecord = null;
    this.employees = [];
    this.visibleEmployees = [];
    this.selected = null;
    this.resetLoanPanel();
    this.snackBar.open(message, 'Cerrar', { duration: 4500, panelClass: ['snackbar-error'] });
  }

  private load(employeeId?: number, requestedRunId?: string, returnScrollTop?: number): void {
    if (this.loading || !this.currentPeriodId) return;
    this.loading = true;
    this.loadFailed = false;
    const periodId = this.currentPeriodId;
    const runId = requestedRunId ?? this.currentRunId;

    // No asumimos que el ID del período sea el ID del cálculo.
    // La respuesta del preview contiene el período; solo si no hay cálculos
    // consultamos los datos del período con el filtro de folio existente.
    const readRun = (id: string): Observable<PayrollDetailLoadResult> => this.service.getRunPreview(id).pipe(
      map(preview => ({ period: preview.period, preview, expectedRunId: id })),
    );
    const source$: Observable<PayrollDetailLoadResult> = runId
      ? readRun(runId)
      : this.service.getPeriodRuns(periodId).pipe(
          switchMap(runs => {
            const latest = runs.find(item => item.status !== 'voided');
            return latest
              ? readRun(String(latest.id))
              : this.service.getPeriods({ page: 1, limit: 5, period_id: periodId }).pipe(
                  map(response => ({
                    period: response.data.find(item => String(item.id) === periodId) ?? null,
                    preview: null,
                    expectedRunId: undefined,
                  })),
                );
          }),
        );

    this.detailRequest = source$
      .pipe(take(1), takeUntilDestroyed(this.destroyRef), finalize(() => { this.loading = false; }))
      .subscribe({
        next: ({ period, preview, expectedRunId }) => {
          // Una URL con un run de otro período nunca debe mostrar ni editar esa nómina.
          if (!period || String(period.id) !== periodId ||
              (expectedRunId !== undefined && String(preview?.run.id) !== expectedRunId)) {
            this.rejectDetail('El período o el cálculo indicado no corresponde a esta nómina.');
            return;
          }
          this.periodRecord = period;
          this.noRuns = preview === null;
          this.preview = preview;
          this.currentRunId = preview ? String(preview.run.id) : undefined;
          this.employees = (preview?.employees ?? []).map(employee => ({
            ...employee,
            warningViews: this.warningViews(employee),
            employee_name: employee.name || `Empleado #${employee.id}`,
            paid_days_value: Number(employee.paid_days ?? 0),
            earnings_value: Number(employee.earnings ?? 0),
            deductions_value: Number(employee.deductions ?? 0),
            net_value: Number(employee.net ?? 0),
          }));
          this.applyEmployeeSearch();
          this.selected = this.employees.find(employee => employee.id === employeeId) ?? null;
          if (returnScrollTop !== undefined && this.selected) {
            this.restoreEmployeeContext(this.selected.id, returnScrollTop);
          }
          if (this.loanPanelOpen) {
            if (this.selected && this.canManageDraftLoans) {
              this.fetchDraftLoans(String(preview!.run.id), this.selected.id);
            } else {
              this.resetLoanPanel();
            }
          }
        },
        error: error => {
          this.loadFailed = true;
          this.noRuns = false;
          this.preview = null;
          this.periodRecord = null;
          this.employees = [];
          this.visibleEmployees = [];
          this.selected = null;
          this.resetLoanPanel();
          console.error('No fue posible consultar el detalle de nómina:', error);
          // El interceptor existente muestra el error HTTP.
        },
      });
  }

  // Filtrar la vista, no la nómina: conserva importes, selección y reservas.
  private applyEmployeeSearch(): boolean {
    const normalize = (value: unknown): string => String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();
    const terms = normalize(this.employeeSearch.value).split(/\s+/).filter(Boolean);
    const query = terms.join(' ');
    // InputField normaliza el texto también al perder el foco; no recrear filas
    // ni mover el scroll si la búsqueda efectiva y los datos no cambiaron.
    if (this.employeeSearchSource === this.employees && this.appliedEmployeeSearch === query) return false;
    this.employeeSearchSource = this.employees;
    this.appliedEmployeeSearch = query;
    this.visibleEmployees = terms.length
      ? this.employees.filter(employee => {
          const name = normalize(employee.employee_name);
          return terms.every(term => name.includes(term));
        })
      : this.employees;
    return true;
  }

  get selectedOutsideEmployeeSearch(): boolean {
    return !!this.selected && !this.visibleEmployees.some(row => row.id === this.selected?.id);
  }

  get employeeSelectionBlocked(): boolean {
    return this.loading || this.loanLoading || this.loanSaving ||
      this.correctionOpen || this.historyOpen || this.loadFailed;
  }

  onEmployeeAction(event: DataTableActionEvent<PreviewEmployeeRow>): void {
    if (event.type === 'concepts') this.selectEmployee(event.row);
  }

  selectEmployee(row: PreviewEmployeeRow): void {
    if (this.employeeSelectionBlocked || !this.employees.some(employee => employee.id === row.id)) return;
    const changed = this.selected?.id !== row.id;
    if (changed) this.resetLoanPanel();
    this.selected = this.employees.find(employee => employee.id === row.id) ?? null;

    // En escritorio no mover el listado ni el scroll general. En un ancho
    // estrecho, donde los paneles se apilan, mostrar el desglose debajo.
    afterNextRender(() => {
      if (this.selected?.id !== row.id) return;
      const body = this.previewBody?.nativeElement;
      const list = this.employeeList?.nativeElement;
      const section = this.employeeConcepts?.nativeElement;
      if (!body || !list || !section) return;
      if (body.getBoundingClientRect().left >= list.getBoundingClientRect().right - 1) {
        if (changed) body.scrollTo({ top: 0, behavior: 'auto' });
      } else {
        section.scrollIntoView({ block: 'start', behavior: 'auto' });
      }
    }, { injector: this.injector });
  }

  // Las reservas sólo se editan en borradores de períodos abiertos.
  get canManageDraftLoans(): boolean {
    return !this.loadFailed && !this.correctionOpen && !this.historyOpen &&
      !!this.selected && this.preview?.run.status === 'draft' && this.period?.status === 'open' &&
      (this.auth.hasRole('NOMINA_EDITOR') || this.auth.hasRole('ADMIN_GENERAL'));
  }

  get loanBusy(): boolean {
    return this.loading || this.loanLoading || this.loanSaving;
  }

  private resetLoanPanel(): void {
    this.loanPanelOpen = false;
    this.loanLoadFailed = false;
    this.loans = [];
    this.clearLoanControls();
    this.loanMessage = '';
    this.loanError = '';
  }

  toggleLoanPanel(): void {
    if (!this.canManageDraftLoans || this.loanBusy) return;
    if (this.loanPanelOpen) {
      this.resetLoanPanel();
      return;
    }
    this.loanPanelOpen = true;
    this.loadDraftLoans();
  }

  private loadDraftLoans(): void {
    const runId = this.preview?.run.id;
    const employee = this.selected;
    if (!runId || !employee || !this.canManageDraftLoans || !this.loanPanelOpen || this.loanBusy) return;
    this.loanError = '';
    this.loanMessage = '';
    this.fetchDraftLoans(String(runId), employee.id);
  }

  private fetchDraftLoans(runId: string, employeeId: number): void {
    this.loanLoading = true;
    this.loanLoadFailed = false;
    this.loans = [];
    this.clearLoanControls();
    this.loanRequest = this.service.getActiveLoansForRun(runId, employeeId)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef), finalize(() => { this.loanLoading = false; }))
      .subscribe({
        next: loans => {
          this.loans = loans;
          this.loanAmountControls = Object.fromEntries(loans.map(loan => {
            const cents = this.parseLoanCents(loan.current_deduction);
            return [String(loan.id), new FormControl<number | null>(cents === null ? null : cents / 100)];
          }));
          for (const control of Object.values(this.loanAmountControls)) {
            this.loanControlChanges.add(control.valueChanges.subscribe(() => {
              if (this.loanBusy) return;
              this.loanError = '';
              this.loanMessage = '';
            }));
          }
        },
        error: error => {
          this.loanLoadFailed = true;
          console.error('No fue posible consultar los préstamos del borrador:', error);
        },
      });
  }

  private parseLoanCents(value: string): number | null {
    const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(String(value ?? '').trim());
    if (!match) return null;
    const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
    return Number.isSafeInteger(cents) && cents <= 999_999_999_999 ? cents : null;
  }

  private clearLoanControls(): void {
    this.loanControlChanges.unsubscribe();
    this.loanControlChanges = new Subscription();
    this.loanAmountControls = {};
  }

  private loanDraftValue(loanId: string): string {
    return String(this.loanAmountControls[loanId]?.value ?? '');
  }

  private setLoanControlsDisabled(disabled: boolean): void {
    for (const control of Object.values(this.loanAmountControls)) {
      if (disabled) control.disable({ emitEvent: false });
      else control.enable({ emitEvent: false });
    }
  }

  loanAmountError(loan: PayrollLoanForDeduction): string {
    const amount = this.parseLoanCents(this.loanDraftValue(loan.id));
    const max = this.parseLoanCents(loan.max_deduction);
    if (amount === null) return 'Ingresa un importe válido con hasta dos decimales.';
    if (max === null) return 'No se pudo validar el máximo disponible.';
    if (amount > max) return 'El importe supera el máximo permitido para esta nómina.';
    return '';
  }

  hasLoanDeduction(loan: PayrollLoanForDeduction): boolean {
    return (this.parseLoanCents(loan.current_deduction) ?? 0) > 0;
  }

  canSaveLoan(loan: PayrollLoanForDeduction): boolean {
    const amount = this.parseLoanCents(this.loanDraftValue(loan.id));
    return this.canManageDraftLoans && this.loanPanelOpen && !this.loanBusy && !this.loanLoadFailed &&
      !this.loanAmountError(loan) && amount !== this.parseLoanCents(loan.current_deduction);
  }

  saveLoanDeduction(loan: PayrollLoanForDeduction): void {
    if (!this.canSaveLoan(loan)) return;
    const cents = this.parseLoanCents(this.loanDraftValue(loan.id));
    if (cents === null) return;
    this.submitLoanDeduction(String(loan.id), `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`);
  }

  // Una reserva puede seguir existiendo aunque el préstamo ya no figure como elegible.
  // En ese caso se permite solicitar su retiro, nunca aumentar su importe.
  get unavailableLoanConcepts(): PayrollPreviewConcept[] {
    if (!this.loanPanelOpen || this.loanBusy || this.loanLoadFailed) return [];
    return (this.selected?.concepts ?? []).filter(concept =>
      concept.code === 'LOAN_PLANNED_DEDUCTION' && concept.source_module === 'employee_loans' &&
      !!concept.source_record_id && Number(concept.amount) > 0 &&
      !this.loans.some(loan => String(loan.id) === String(concept.source_record_id)));
  }

  removeLoanDeduction(loanId: string): void {
    const exists = this.loans.some(loan => String(loan.id) === loanId && Number(loan.current_deduction) > 0) ||
      this.unavailableLoanConcepts.some(concept => String(concept.source_record_id) === loanId);
    if (!exists) return;
    this.submitLoanDeduction(loanId, '0.00');
  }

  private submitLoanDeduction(loanId: string, amount: string): void {
    const runId = this.preview?.run.id;
    const employee = this.selected;
    if (!runId || !employee || !this.canManageDraftLoans || !this.loanPanelOpen || this.loanBusy || this.loanLoadFailed) return;
    this.loanSaving = true;
    this.setLoanControlsDisabled(true);
    this.loanError = '';
    this.loanMessage = '';
    this.service.setLoanDeduction(String(runId), { employee_id: employee.id, loan_id: loanId, amount })
      .pipe(take(1), takeUntilDestroyed(this.destroyRef), finalize(() => {
        this.loanSaving = false;
        this.setLoanControlsDisabled(false);
      }))
      .subscribe({
        next: response => {
          this.loanMessage = response.message;
          // El backend recalcula el borrador; volver a consultar ambos saldos y conceptos.
          this.load(employee.id, String(runId));
        },
        error: error => {
          const message = error?.error?.message;
          this.loanError = typeof message === 'string' ? message : 'No se pudo confirmar el descuento. Se consultarán nuevamente los importes.';
          // Una respuesta perdida no garantiza que la operación no se haya guardado.
          this.load(employee.id, String(runId));
        },
      });
  }

  // La estructura del detalle permanece visible debajo del modal secundario.
  // Los métodos de acción conservan los bloqueos de concurrencia y permisos.
  get showClosedRunActions(): boolean {
    return !this.loadFailed && this.auth.hasRole('ADMIN_GENERAL') &&
      this.preview?.run.status === 'closed' && this.period?.status === 'closed';
  }

  get canCorrectClosedRun(): boolean {
    return this.showClosedRunActions && !this.loading && !this.correctionOpen && !this.historyOpen;
  }

  isCorrectableConcept(concept: PayrollPreviewConcept): boolean {
    return getPayrollCorrectionScope(concept) !== null;
  }

  canCorrectConcept(concept: PayrollPreviewConcept): boolean {
    return this.canCorrectClosedRun && this.isCorrectableConcept(concept);
  }

  isRemovableConcept(concept: PayrollPreviewConcept): boolean {
    return this.isCorrectableConcept(concept) && concept.code !== 'WEEK_BASE' && !concept.is_removed && Number(concept.amount) > 0;
  }

  canRemoveConcept(concept: PayrollPreviewConcept): boolean {
    return this.canCorrectClosedRun && this.isRemovableConcept(concept);
  }

  private restoreEmployeeContext(employeeId: number, returnScrollTop?: number): void {
    afterNextRender(() => {
      if (this.selected?.id !== employeeId) return;
      const body = this.previewBody?.nativeElement;
      const section = this.employeeConcepts?.nativeElement;
      section?.focus({ preventScroll: true });
      if (body && returnScrollTop !== undefined) {
        body.scrollTo({ top: Math.max(0, returnScrollTop), behavior: 'auto' });
      }
    }, { injector: this.injector });
  }

  private onConceptActionClosed(
    result: PayrollConceptActionDialogResult | undefined,
    employeeId: number,
    runId: string,
    returnScrollTop?: number,
  ): void {
    this.correctionOpen = false;
    if (result && result.refreshRequired === true) {
      // Guardado confirmado o escritura con resultado incierto: leer los importes vigentes.
      this.load(employeeId, runId, returnScrollTop);
      return;
    }
    // Volver/X sin guardar: conservar los datos, empleado y posición sin otra consulta.
    this.restoreEmployeeContext(employeeId, returnScrollTop);
  }

  openAddConcept(): void { this.openConceptChange(); }
  openRemoveConcept(concept: PayrollPreviewConcept): void {
    if (this.canRemoveConcept(concept)) this.openConceptChange(concept);
  }
  private openConceptChange(concept?: PayrollPreviewConcept): void {
    const employee = this.selected;
    const run = this.preview?.run;
    if (!employee || !run || !this.canCorrectClosedRun ||
        (concept && !employee.concepts.some(line => line.line_key === concept.line_key))) return;
    const data: PayrollConceptChangeData = { runId: String(run.id), employee, mode: concept ? 'remove' : 'add', concept };
    const returnScrollTop = this.previewBody?.nativeElement.scrollTop;
    this.correctionOpen = true;
    this.dialogs.open(ModalPayrollConceptChange, data, 'small', {
      width: '720px', maxWidth: '94vw', maxHeight: 'calc(100dvh - 32px)', autoFocus: 'dialog',
    }).afterClosed()
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((result: PayrollConceptActionDialogResult | undefined) =>
        this.onConceptActionClosed(result, employee.id, String(run.id), returnScrollTop));
  }

  openCorrection(concept: PayrollPreviewConcept): void {
    const employee = this.selected;
    const run = this.preview?.run;
    if (!employee || !run || !this.canCorrectConcept(concept) ||
        !employee.concepts.some(line => line.line_key === concept.line_key)) return;

    const data: PayrollCorrectionDialogData = {
      runId: String(run.id), employee, concept,
    };
    const returnScrollTop = this.previewBody?.nativeElement.scrollTop;
    this.correctionOpen = true;
    this.dialogs.open(ModalPayrollCorrection, data, 'small', {
      width: '720px', maxWidth: '94vw', maxHeight: 'calc(100dvh - 32px)', autoFocus: 'dialog',
    }).afterClosed()
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((result: PayrollConceptActionDialogResult | undefined) =>
        this.onConceptActionClosed(result, employee.id, String(run.id), returnScrollTop));
  }

  get showCorrectionHistory(): boolean {
    return !this.loadFailed && this.preview?.run.status === 'closed' &&
      this.period?.status === 'closed' &&
      (this.auth.hasRole('NOMINA_EDITOR') || this.auth.hasRole('ADMIN_GENERAL'));
  }

  get canViewCorrectionHistory(): boolean {
    return this.showCorrectionHistory && !this.loading && !this.correctionOpen && !this.historyOpen;
  }

  openCorrectionHistory(): void {
    const preview = this.preview;
    if (!preview || !this.canViewCorrectionHistory) return;

    const data: PayrollCorrectionHistoryDialogData = {
      runId: String(preview.run.id),
      periodId: String(preview.period.id),
      employees: preview.employees,
    };
    const returnScrollTop = this.previewBody?.nativeElement.scrollTop;
    this.historyOpen = true;
    this.dialogs.open(ModalPayrollCorrectionHistory, data, 'medium', {
      width: '960px', maxWidth: '94vw', maxHeight: 'calc(100dvh - 32px)', autoFocus: 'dialog',
      ariaLabel: 'Historial de correcciones',
    }).afterClosed()
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.historyOpen = false;
        // El historial es de solo lectura: no volver a pedir los importes de nómina.
        // El botón se habilita al renderizar de nuevo, por eso recuperamos el foco después.
        afterNextRender(() => {
          const body = this.previewBody?.nativeElement;
          this.historyButton?.nativeElement.focus({ preventScroll: true });
          if (body && returnScrollTop !== undefined) {
            body.scrollTo({ top: Math.max(0, returnScrollTop), behavior: 'auto' });
          }
        }, { injector: this.injector });
      });
  }

  private warningViews(employee: PayrollPreviewEmployee): PayrollWarningView[] {
    // El contrato nuevo es aditivo. Un servidor antiguo conserva avisos legibles, sin enlaces inventados.
    if (Array.isArray(employee.warning_details) && employee.warning_details.length === employee.warnings.length) {
      return employee.warning_details;
    }
    return (employee.warnings ?? []).map<PayrollWarningView>(value => {
      const text = typeof value === 'string' ? value : 'Advertencia sin detalle disponible.';
      return { code: 'LEGACY', severity: text.startsWith('BLOQUEO:') ? 'blocking' : 'info',
        message: text.replace(/^BLOQUEO:\s*/, '').replace('Sueldo histórico sin asistencia: se tomó employees.weekly_salary actual.', 'No hay historial salarial en las asistencias. Se utilizó el sueldo semanal actual del empleado.') };
    });
  }

  private readonly incidentDestinations: Record<PayrollWarningTarget, { path: string; label: string; roles: string[] }> = {
    attendance: { path: 'asistencia-diaria', label: 'Ir a asistencias', roles: ['ASISTENCIA_EDITOR'] },
    tardiness: { path: 'llegadas-retardos', label: 'Ir a retardos', roles: ['LLEGADAS_RETARDOS_EDITOR'] },
    overtime: { path: 'horas-extras', label: 'Ir a horas extra', roles: ['ASISTENCIA_EDITOR', 'HORAS_EXTRA_AUTORIZADOR'] },
    sunday: { path: 'horas-extras', label: 'Ir a domingos trabajados', roles: ['ASISTENCIA_EDITOR', 'HORAS_EXTRA_AUTORIZADOR'] },
    compensation: { path: 'compensaciones', label: 'Ir a compensaciones', roles: ['COMPENSACIONES_EDITOR'] },
    employee: { path: 'empleados', label: 'Revisar empleado', roles: ['EMPLEADOS_EDITOR'] },
  };

  get canNavigateIncidents(): boolean {
    return this.isProvisional && this.period?.status === 'open' && !this.loadFailed;
  }

  incidentLabel(warning: PayrollWarningView): string | null {
    if (!this.canNavigateIncidents || !warning.action || warning.future || warning.needs_recalculation) return null;
    const destination = this.incidentDestinations[warning.action.target];
    return destination && this.auth.hasAnyRole(destination.roles) ? destination.label : null;
  }

  incidentUrl(worker: PreviewEmployeeRow, warning: PayrollWarningView): string | null {
    if (!this.incidentLabel(warning) || !warning.action || this.loanBusy || this.correctionOpen || this.historyOpen || this.loading) return null;
    const action = warning.action;
    const destination = this.incidentDestinations[action.target];
    const commands = action.target === 'employee'
      ? ['/mano-de-obra', destination.path, 'editar', worker.id]
      : ['/mano-de-obra', destination.path];
    const queryParams = action.target === 'employee' ? {} : {
      from: 'payroll', employeeId: worker.id, employeeName: worker.employee_name,
      ...(action.date ? { date: action.date } : {}),
      ...(action.status ? { status: action.status } : {}),
      ...(action.view ? { view: action.view } : {}),
      ...(action.target === 'overtime' || action.target === 'sunday' ? { tab: action.target } : {}),
    };
    return payrollDestinationUrl(this.router, this.location, commands, queryParams);
  }

  get canViewLoanHistory(): boolean {
    return this.canManageDraftLoans && this.auth.hasRole('PRESTAMOS_EDITOR');
  }

  loanHistoryUrl(worker: PreviewEmployeeRow, loanId: string | null | undefined): string | null {
    if (!this.canViewLoanHistory || this.loanBusy || this.loading || !loanId || !/^[1-9]\d{0,19}$/.test(loanId)) return null;
    return payrollDestinationUrl(this.router, this.location, ['/mano-de-obra', 'prestamos'], {
      from: 'payroll', employeeId: worker.id, employeeName: worker.employee_name, loanId,
    });
  }

  readonly conceptLabels: Readonly<Record<string, string>> = {
    WEEK_BASE: 'Sueldo semanal',
    ABSENCE_DEDUCTION: 'Descuento por falta',
    TARDINESS_DEDUCTION: 'Descuento por retardo',
    OVERTIME: 'Horas extras',
    SUNDAY_WORKED: 'Domingo trabajado',
    COMPENSATION: 'Compensación',
    LOAN_PLANNED_DEDUCTION: 'Descuento de préstamo',
  };

  conceptLabel(concept: PayrollPreviewConcept): string {
    if (concept.code === 'LOAN_PLANNED_DEDUCTION') {
      if (this.isProvisional) return 'Descuento reservado de préstamo';
      if (concept.loan_is_provisional !== false || !concept.loan_repayment_id) {
        return 'Descuento de préstamo por conciliar';
      }
      return Number(concept.amount) === 0 ? 'Descuento de préstamo anulado' : 'Descuento aplicado de préstamo';
    }
    return this.conceptLabels[concept.code] ?? concept.code;
  }

  directionLabel(direction: string): string {
    if (direction === 'earning') return 'Ingreso';
    if (direction === 'deduction') return 'Descuento';
    return direction;
  }

  canLeaveDetail(): boolean {
    // Reimpone en la ruta la protección que antes daba el diálogo.
    return !this.loanSaving && !this.correctionOpen && !this.historyOpen;
  }

  onHeaderAction(action: ModuleHeaderAction | string): void {
    if (action !== 'back') return;
    if (!this.canLeaveDetail()) {
      this.snackBar.open('Espera a que finalice la operación de nómina para volver.', 'Cerrar', { duration: 3500 });
      return;
    }
    void this.router.navigate(['/mano-de-obra', 'nomina']);
  }
}
