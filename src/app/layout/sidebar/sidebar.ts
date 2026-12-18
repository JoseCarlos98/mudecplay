import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  Output,
  computed,
  inject,
  signal,
} from '@angular/core';
import { NavigationEnd, PRIMARY_OUTLET, Router, RouterModule, UrlSegmentGroup } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatButtonModule } from '@angular/material/button';
import { MenuItems } from './models/siderbar-models';
import { AuthService } from '../../auth/services/auth.service';

interface MenuRouteMatch {
  path: string;
  section: string | null;
  isLeaf: boolean;
}

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    MatIconModule,
    MatTooltipModule,
    MatButtonModule,
  ],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sidebar {
  @Input() isMobile = false;
  @Input() mobileOpen = false;
  @Output() mobileClose = new EventEmitter<void>();
  private readonly auth = inject(AuthService);
  private readonly hostRef = inject(ElementRef<HTMLElement>);
  private readonly router = inject(Router);
  readonly isExpanded = signal(false);
  private readonly currentPath = signal(this.getRoutePath(this.router.url));

  // undefined: selección automática; null: sección cerrada manualmente.
  private readonly manualSectionName = signal<string | null | undefined>(undefined);
  private readonly menuItemsSource: (MenuItems & { roles?: string[] })[] = [
    {
      name: 'Gastos',
      icon: 'attach_money',
      route: '/gastos',
      roles: ['GASTOS_EDITOR'],
    },
    {
      name: 'Almacén',
      icon: 'inventory_2',
      route: '/almacen',
      roles: ['ALMACEN_EDITOR'],
    },
    {
      name: 'Cuentas por Cobrar',
      icon: 'account_balance',
      route: '/cuentas-por-cobrar',
      roles: ['CUENTAS_POR_COBRAR_EDITOR'],
    },
    {
      name: 'Monitor',
      icon: 'monitoring',
      route: '/monitor',
      roles: ['REPORTES_EMISOR'],
    },
    {
      name: 'Reportes',
      icon: 'bar_chart',
      route: '/reportes',
      roles: ['REPORTES_EMISOR'],
    },
    {
      name: 'Homologación de gastos',
      icon: 'account_tree',
      route: '/homologacion-gastos',
      roles: [
        'HOMOLOGACION_GASTOS_EDITOR',
      ],
    },
    {
      name: 'Tesorería',
      icon: 'account_balance_wallet',
      route: '/tesoreria',
      children: [
        {
          name: 'Cuentas bancarias',
          icon: 'account_balance',
          route: '/tesoreria/cuentas-bancarias',
          roles: ['ADMIN_GENERAL', 'TESORERIA_CUENTAS_BANCARIAS_EDITOR'],
        },
        {
          name: 'Cargar movimientos',
          icon: 'upload_file',
          route: '/tesoreria/cargar-movimientos',
          roles: ['ADMIN_GENERAL', 'TESORERIA_MOVIMIENTOS_BANCARIOS_IMPORTADOR'],
        },
        {
          name: 'Movimientos bancarios',
          icon: 'receipt_long',
          route: '/tesoreria/movimientos-bancarios',
          roles: [
            'ADMIN_GENERAL',
            'TESORERIA_MOVIMIENTOS_BANCARIOS_CONSULTOR',
            'TESORERIA_MOVIMIENTOS_BANCARIOS_IMPORTADOR',
            'TESORERIA_CUENTAS_POR_COBRAR_EDITOR',
          ],
        },
        {
          name: 'Importaciones',
          icon: 'folder_copy',
          route: '/tesoreria/importaciones',
          roles: [
            'ADMIN_GENERAL',
            'TESORERIA_MOVIMIENTOS_BANCARIOS_CONSULTOR',
            'TESORERIA_MOVIMIENTOS_BANCARIOS_IMPORTADOR',
          ],
        },
        // Fases siguientes: las activamos cuando exista backend/frontend.
        {
          name: 'Cuentas por pagar',
          icon: 'payments',
          route: '/tesoreria/cuentas-por-pagar',
          roles: ['ADMIN_GENERAL', 'TESORERIA_CUENTAS_POR_PAGAR_EDITOR'],
        },
        {
          name: 'Cuentas por cobrar',
          icon: 'request_quote',
          route: '/tesoreria/cuentas-por-cobrar',
          roles: ['ADMIN_GENERAL', 'TESORERIA_CUENTAS_POR_COBRAR_EDITOR'],
        },
        // {
        //   name: 'Flujo de efectivo',
        //   icon: 'trending_up',
        //   route: '/tesoreria/flujo-efectivo',
        //   roles: ['ADMIN_GENERAL', 'TESORERIA_FLUJO_EFECTIVO_CONSULTOR'],
        // },
        // {
        //   name: 'Reportes',
        //   icon: 'bar_chart',
        //   route: '/tesoreria/reportes',
        //   roles: ['ADMIN_GENERAL', 'TESORERIA_REPORTES_EMISOR'],
        // },
      ],
    },
    {
      name: 'Mano de obra',
      icon: 'engineering',
      route: '/mano-de-obra',
      children: [
        {
          name: 'Empleados',
          icon: 'badge',
          route: '/mano-de-obra/empleados',
          roles: ['EMPLEADOS_EDITOR'],
        },
        {
          name: 'Asistencia diaria',
          icon: 'fact_check',
          route: '/mano-de-obra/asistencia-diaria',
          roles: ['ASISTENCIA_EDITOR'],
        },
        {
          name: 'Llegadas y retardos',
          icon: 'schedule',
          route: '/mano-de-obra/llegadas-retardos',
          roles: ['LLEGADAS_RETARDOS_EDITOR'],
        },
        {
          name: 'Horas extras',
          icon: 'more_time',
          route: '/mano-de-obra/horas-extras',
          roles: ['ASISTENCIA_EDITOR', 'HORAS_EXTRA_AUTORIZADOR'],
        },
        {
          name: 'Préstamos',
          icon: 'payments',
          route: '/mano-de-obra/prestamos',
          roles: ['PRESTAMOS_EDITOR'],
        },
        {
          name: 'Compensaciones',
          icon: 'price_check',
          route: '/mano-de-obra/compensaciones',
          roles: ['COMPENSACIONES_EDITOR'],
        },
        {
          name: 'Nómina',
          icon: 'receipt_long',
          route: '/mano-de-obra/nomina',
          roles: ['NOMINA_EDITOR'],
        },
      ],
    },
    {
      name: 'Órdenes de compra',
      icon: 'receipt_long',
      route: '/ordenes-compra',
      children: [
        {
          name: 'Órdenes',
          icon: 'list_alt',
          route: '/ordenes-compra',
          roles: ['ORDENES_COMPRA_EDITOR', 'ORDENES_COMPRA_PROYECTO_EDITOR', 'ORDENES_COMPRA_PROYECTO_AUTORIZADOR'],
        },
        {
          name: 'Reportes',
          icon: 'bar_chart',
          route: '/ordenes-compra/reportes',
          roles: ['ORDENES_COMPRA_EDITOR'],
        },
        {
          name: 'Subir Ticket de gasto',
          icon: 'image_search',
          route: '/ordenes-compra/subir-ticket-gasto',
          roles: ['ORDENES_COMPRA_TICKETS_SUBIDOR'],
        },
        {
          name: 'Fotos sin gasto',
          icon: 'image_search',
          route: '/ordenes-compra/fotos-sin-gasto',
          roles: ['ORDENES_COMPRA_FOTOS_SIN_GASTO_EDITOR'],
        },
      ],
    },
    {
      name: 'Catálogos',
      icon: 'folder_open',
      children: [
        {
          name: 'Proveedores',
          icon: 'store',
          route: '/proveedores',
          roles: ['PROVEEDORES_EDITOR'],
        },
        {
          name: 'Proyectos',
          icon: 'work',
          route: '/proyectos',
          roles: ['PROYECTOS_EDITOR'],
        },
        {
          name: 'Áreas',
          icon: 'grid_view',
          route: '/areas',
          roles: ['AREAS_EDITOR'],
        },
        {
          name: 'Áreas de Empleados',
          icon: 'grid_view',
          route: '/areas-empleados',
          roles: ['AREAS_EMPLEADOS_EDITOR'],
        },
        {
          name: 'Clientes',
          icon: 'groups',
          route: '/clientes',
          roles: ['CLIENTES_EDITOR'],
        },
        {
          name: 'Responsables',
          icon: 'person',
          route: '/responsables',
          roles: ['RESPONSABLES_EDITOR'],
        },
        {
          name: 'Productos',
          icon: 'inventory',
          route: '/productos',
          roles: ['PRODUCTOS_EDITOR'],
        },
        {
          name: 'Usuarios',
          icon: 'people',
          route: '/usuarios',
          roles: ['USUARIOS_EDITOR'],
        },
      ],
    },
  ];
  readonly menuItems = computed<MenuItems[]>(() => {
    const roles = this.auth.currentUser()?.roles ?? [];
    if (!roles.length) return [];
    if (roles.includes('ADMIN_GENERAL')) {
      return this.menuItemsSource as MenuItems[];
    }
    const canSee = (item: MenuItems & { roles?: string[] }): boolean => {
      if (!item.roles?.length) return false;
      return item.roles.some((role) => roles.includes(role));
    };
    const filterTree = (
      items: (MenuItems & { roles?: string[] })[],
    ): MenuItems[] => {
      return items
        .map((item) => {
          const children = item.children?.length
            ? filterTree(item.children as (MenuItems & { roles?: string[] })[])
            : undefined;
          const hasVisibleChild = !!children?.length;
          const visibleBySelf = canSee(item);
          if (!visibleBySelf && !hasVisibleChild) return null;
          if (item.children?.length) {
            return {
              ...item,
              children,
            };
          }
          return { ...item };
        })
        .filter(Boolean) as MenuItems[];
    };
    return filterTree(this.menuItemsSource);
  });

  private readonly activeMenu = computed(() => {
    const path = this.currentPath();
    const visibleItems = this.menuItems();
    const candidates: MenuRouteMatch[] = [];

    // Resolver primero contra el menú completo: una ruta más específica
    // no debe activar otra opción solo porque el usuario no puede verla.
    for (const item of this.menuItemsSource) {
      const hasChildren = !!item.children?.length;
      if (item.route) {
        candidates.push({
          path: item.route,
          section: hasChildren ? item.name : null,
          isLeaf: !hasChildren,
        });
      }
      for (const child of item.children ?? []) {
        if (child.route) {
          candidates.push({
            path: child.route,
            section: item.name,
            isLeaf: true,
          });
        }
      }
    }

    const match = candidates
      .filter((item) => path === item.path || path.startsWith(item.path + '/'))
      .sort((a, b) => b.path.length - a.path.length || Number(b.isLeaf) - Number(a.isLeaf))[0];

    if (!match) return { route: null, section: null };

    const section = visibleItems.find((item) =>
      item.name === match.section && !!item.children?.length,
    );

    const visibleLeaf = match.isLeaf && (
      match.section
        ? !!section?.children?.some((item) => item.route === match.path)
        : visibleItems.some((item) => !item.children?.length && item.route === match.path)
    );

    return {
      route: visibleLeaf ? match.path : null,
      section: section?.name ?? null,
    };
  });

  readonly openSectionName = computed(() => {
    const manual = this.manualSectionName();
    if (manual === null) return null;
    if (manual !== undefined && this.menuItems().some((item) =>
      item.name === manual && !!item.children?.length,
    )) {
      return manual;
    }
    return this.activeMenu().section;
  });

  constructor() {
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (!(event instanceof NavigationEnd)) return;
      const path = this.getRoutePath(event.urlAfterRedirects);
      if (path === this.currentPath()) return;

      // Cambiar de página sincroniza el grupo; los filtros de URL
      // y fragmentos no vuelven a abrir una sección cerrada a mano.
      this.manualSectionName.set(undefined);
      this.currentPath.set(path);
    });
  }

  private getRoutePath(url: string): string {
    const segments: string[] = [];
    let group: UrlSegmentGroup | undefined =
      this.router.parseUrl(url).root.children[PRIMARY_OUTLET];
    while (group) {
      segments.push(...group.segments.map((segment) => segment.path));
      group = group.children[PRIMARY_OUTLET];
    }
    return '/' + segments.join('/');
  }

  isRouteActive(route?: string): boolean {
    return !!route && this.activeMenu().route === route;
  }

  isSectionHighlighted(itemName: string): boolean {
    const active = this.activeMenu();
    return active.section === itemName &&
      (!this.isOpen() || !this.isSectionOpen(itemName) || !active.route);
  }

  isOpen(): boolean {
    return this.isMobile ? this.mobileOpen : this.isExpanded();
  }
  expand(): void {
    if (this.isMobile) return;
    this.isExpanded.set(true);
  }
  collapse(): void {
    if (this.isMobile) return;
    this.isExpanded.set(false);
  }
  onFocusOut(event: FocusEvent): void {
    if (this.isMobile) return;
    const next = event.relatedTarget as Node | null;
    if (!next || !this.hostRef.nativeElement.contains(next)) {
      this.collapse();
    }
  }
  hasChildren(item: MenuItems): boolean {
    return !!item.children?.length;
  }
  isSectionOpen(itemName: string): boolean {
    return this.openSectionName() === itemName;
  }
  toggleSection(item: MenuItems, ev?: Event): void {
    ev?.stopPropagation();
    if (!item.children?.length) return;
    if (!this.isOpen()) {
      this.isExpanded.set(true);
      this.manualSectionName.set(item.name);
      return;
    }
    this.manualSectionName.set(
      this.openSectionName() === item.name ? null : item.name,
    );
  }
  onMenuItemClick(): void {
    if (!this.isMobile) return;
    this.mobileClose.emit();
  }
  requestMobileClose(): void {
    this.mobileClose.emit();
  }
  logout(): void {
    this.mobileClose.emit();
    this.auth.logout();
  }
}
