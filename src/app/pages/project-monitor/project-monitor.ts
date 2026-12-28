import {
  CommonModule,
  DOCUMENT,
  formatNumber,
  registerLocaleData,
} from '@angular/common';
import localeEsMx from '@angular/common/locales/es-MX';

import {
  Component,
  OnDestroy,
  OnInit,
  inject,
  signal,
} from '@angular/core';

import {
  MatIconModule,
} from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSnackBar } from '@angular/material/snack-bar';

import {
  defer,
  finalize,
  Subscription,
  take,
  timeout,
  TimeoutError,
} from 'rxjs';


// ======================================================
// UI COMPARTIDOS
// ======================================================

import {
  ModuleHeader,
} from '../../shared/ui/module-header/module-header';
import { LoadingOverlay } from '../../shared/ui/loading-overlay/loading-overlay';

import {
  ModuleHeaderConfig,
} from '../../shared/ui/module-header/interfaces/module-header-interface';


// ======================================================
// SERVICIOS
// ======================================================

import {
  ProjectMonitorService,
} from './services/project-monitor.service';


// ======================================================
// INTERFACES
// ======================================================

import {
  ProjectMonitorResponse,
  ProjectMonitorMetric,
  ProjectMonitorStatus,
} from './interfaces/project-monitor.interfaces';


// ======================================================
// CONSTANTES
// ======================================================

const REFRESH_INTERVAL_MS =
  60_000;
const REQUEST_TIMEOUT_MS = 90_000;

// Locale explícito solo para este módulo, igual que en DataTable.
registerLocaleData(localeEsMx, 'es-MX');

type MonitorSize = 'normal' | 'large';
type MonitorStatusKind = 'flow' | 'profit';

const MONITOR_SIZE_KEY = 'mudecplay_project_monitor_size';

function readMonitorSize(): MonitorSize {
  try {
    return localStorage.getItem(MONITOR_SIZE_KEY) === 'normal' ? 'normal' : 'large';
  } catch {
    return 'large';
  }
}

interface MonitorStatusLabel {
  label: string;
  threshold: string;
  icon: string;
}

const MONITOR_STATUSES: readonly ProjectMonitorStatus[] = ['green', 'yellow', 'red', 'neutral'];

const FLOW_STATUS: Record<ProjectMonitorStatus, MonitorStatusLabel> = {
  green: { label: 'Suficiente', threshold: '> 20%', icon: 'check' },
  yellow: { label: 'Limitado', threshold: '0% a 20%', icon: 'priority_high' },
  red: { label: 'Déficit', threshold: '< 0%', icon: 'close' },
  neutral: { label: 'Sin monto', threshold: 'Sin base', icon: 'remove' },
};

const PROFIT_STATUS: Record<ProjectMonitorStatus, MonitorStatusLabel> = {
  green: { label: 'Alta', threshold: '> 20%', icon: 'check' },
  yellow: { label: 'Media', threshold: '9% a 20%', icon: 'priority_high' },
  red: { label: 'Baja', threshold: '< 9%', icon: 'close' },
  neutral: { label: 'Sin monto', threshold: 'Sin base', icon: 'remove' },
};

const MONITOR_COLUMNS = [
  { label: 'Proyecto', help: '' },
  { label: 'Total del proyecto', help: 'Monto registrado del proyecto. Los porcentajes de cada fila se calculan sobre este monto; sin un monto positivo no se calculan.' },
  { label: 'Facturado', help: 'Importe total de las facturas vigentes asociadas al proyecto.' },
  { label: 'Cobrado', help: 'Cobros activos aplicados en Tesorería más efectivo del proyecto. No incluye cobros históricos pendientes de migrar.' },
  { label: 'Invertido', help: 'Gastos directos, salidas de almacén activas y compromisos pendientes de órdenes de compra en revisión o autorizadas. Incluye gastos aún no pagados.' },
  { label: 'Flujo disponible', help: 'Cobrado menos invertido, incluyendo costos comprometidos; no equivale al saldo bancario. El total positivo solo suma flujos positivos; el neto incluye déficits.' },
  { label: 'CxC proyectada', help: 'Monto del proyecto menos lo cobrado, con mínimo cero. No representa el saldo pendiente de facturas en Tesorería.' },
  { label: 'Utilidad estimada', help: 'Monto del proyecto menos gastos y compromisos registrados. No es utilidad final ni incluye costos futuros todavía no registrados.' },
] as const;


const HEADER_CONFIG:
  ModuleHeaderConfig = {
  help: {
    title: '¿Cómo funciona este módulo?',
    message: 'Consulta la situación financiera de los proyectos abiertos.',
    items: [
      'Los proyectos sin monto definido aparecen en el monitor, pero no calculan porcentajes, CxC proyectada ni utilidad estimada.',
      'El flujo disponible es cobrado menos invertido, incluyendo compromisos pendientes; no es saldo bancario.',
      'La CxC proyectada no equivale al saldo pendiente de facturas.',
      'Los totales consideran proyectos con monto definido. El pie muestra el flujo positivo; el resumen muestra el flujo neto, incluyendo déficits.',
      'Los cobros históricos pendientes de migrar se muestran por separado y no forman parte de Cobrado.',
      'Usa Normal o Grande según tu preferencia. Los encabezados y nombres de proyecto permanecen visibles al desplazar la tabla.',
      'El monitor se actualiza cada minuto mientras la pestaña está visible. Conserva los últimos datos válidos si falla una actualización.',
    ],
    kind: 'info',
  },

  showNew:
    false,

};


@Component({
  selector:
    'app-project-monitor',

  standalone:
    true,

  imports: [
    CommonModule,

    ModuleHeader,

    MatIconModule,
    MatTooltipModule,
    LoadingOverlay,
  ],

  templateUrl:
    './project-monitor.html',

  styleUrl:
    './project-monitor.scss',
})
export class ProjectMonitor
  implements OnInit, OnDestroy {

  // ======================================================
  // INYECCIONES
  // ======================================================

  private readonly monitorService =
    inject(ProjectMonitorService);
  private readonly document = inject(DOCUMENT);
  private readonly snackBar = inject(MatSnackBar);


  // ======================================================
  // CONFIG UI
  // ======================================================

  readonly headerConfig =
    HEADER_CONFIG;


  readonly size = signal<MonitorSize>(readMonitorSize());
  readonly columns = MONITOR_COLUMNS;
  readonly flowLegend = MONITOR_STATUSES.map(status => ({ status, ...FLOW_STATUS[status] }));
  readonly profitLegend = MONITOR_STATUSES.map(status => ({ status, ...PROFIT_STATUS[status] }));

  setSize(size: MonitorSize): void {
    this.size.set(size);
    try {
      localStorage.setItem(MONITOR_SIZE_KEY, size);
    } catch {
      // La preferencia sigue funcionando durante la sesión.
    }
  }

  statusLabel(kind: MonitorStatusKind, status: ProjectMonitorStatus): MonitorStatusLabel {
    return (kind === 'flow' ? FLOW_STATUS : PROFIT_STATUS)[status];
  }

  metricPercent(metric: ProjectMonitorMetric, hasBase = true): string {
    if (!hasBase || metric.percent === null || !Number.isFinite(metric.percent)) {
      return '—';
    }

    // MON-01 ya calcula el semáforo antes de redondear. No ocultar un
    // importe pequeño distinto de cero cuando el porcentaje llega como 0.
    if (metric.percent === 0 && metric.amount !== 0) {
      return metric.amount < 0 ? '−<0.01%' : '<0.01%';
    }

    return formatNumber(metric.percent, 'es-MX', '1.0-2') + '%';
  }


  // ======================================================
  // ESTADO
  // ======================================================

  readonly monitor =
    signal<ProjectMonitorResponse | null>(
      null,
    );


  readonly loading =
    signal<boolean>(
      false,
    );


  readonly error =
    signal<string | null>(
      null,
    );


  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private activeRequest: Subscription | null = null;
  private nextRefreshAt = 0;
  private destroyed = false;

  // ======================================================
  // CICLO DE VIDA
  // ======================================================

  ngOnInit(): void {
    this.document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.resumeRefresh();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.clearRefreshTimer();
    this.cancelActiveRequest();
  }

  private get isVisible(): boolean {
    return this.document.visibilityState !== 'hidden';
  }

  private readonly onVisibilityChange = (): void => {
    if (this.destroyed) return;

    if (!this.isVisible) {
      this.clearRefreshTimer();

      // Si se interrumpe una consulta, retomarla al volver.
      // Si solo se pausa el temporizador, conservar su vencimiento.
      if (this.activeRequest !== null) {
        this.nextRefreshAt = 0;
        this.cancelActiveRequest();
      }
      return;
    }

    this.resumeRefresh();
  };

  // ======================================================
  // CARGAR MONITOR
  // ======================================================

  loadMonitor(): void {
    if (this.destroyed || !this.isVisible || this.activeRequest !== null) {
      return;
    }

    this.clearRefreshTimer();

    // Registrar ANTES de suscribir: también cubre respuestas síncronas.
    const request = new Subscription();
    this.activeRequest = request;
    this.loading.set(true);

    request.add(
      defer(() => this.monitorService.getMonitor())
        .pipe(
          timeout({ first: REQUEST_TIMEOUT_MS }),
          take(1),
          finalize(() => {
            // Un unsubscribe por navegación/visibilidad no debe crear otro timer.
            if (this.destroyed || this.activeRequest !== request) return;

            this.activeRequest = null;
            this.loading.set(false);
            this.nextRefreshAt = Date.now() + REFRESH_INTERVAL_MS;
            this.resumeRefresh();
          }),
        )
        .subscribe({
          next: response => {
            if (this.destroyed || this.activeRequest !== request) return;

            this.monitor.set(response);
            this.error.set(null);
          },
          error: err => {
            if (this.destroyed || this.activeRequest !== request) return;

            // Conservar el último resultado y el aviso hasta una respuesta válida.
            console.error('[PROJECT MONITOR] Error al actualizar monitor:', err);
            this.error.set('No se pudo actualizar la información del monitor.');

            // Los errores HTTP ya los notifica el interceptor. Solo notificar
            // aquí el timeout local del observable (no pasa por el interceptor).
            if (err instanceof TimeoutError) {
              this.snackBar.open('El monitor tardó demasiado en responder.', '', {
                horizontalPosition: 'end',
                verticalPosition: 'top',
                duration: 6000,
                panelClass: ['snackbar-error'],
              });
            }
          },
        }),
    );
  }

  refreshNow(): void {
    this.loadMonitor();
  }

  private resumeRefresh(): void {
    if (this.destroyed || !this.isVisible || this.activeRequest !== null) return;

    this.clearRefreshTimer();
    const delay = this.nextRefreshAt - Date.now();

    if (delay <= 0) {
      this.loadMonitor();
      return;
    }

    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      this.resumeRefresh();
    }, delay);
  }

  private cancelActiveRequest(): void {
    const request = this.activeRequest;
    // Invalidar primero: finalize también se ejecuta durante unsubscribe.
    this.activeRequest = null;
    request?.unsubscribe();
    this.loading.set(false);
  }

  private clearRefreshTimer(): void {
    if (this.refreshTimer !== null) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }
}
