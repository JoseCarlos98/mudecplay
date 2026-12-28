import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { PermissionsService } from '../../../../auth/services/permissions.service';
import { ModuleHeader } from '../../../../shared/ui/module-header/module-header';
import { ModuleHeaderConfig } from '../../../../shared/ui/module-header/interfaces/module-header-interface';
import { PageTabsComponent } from '../../../../shared/ui/page-tabs/page-tabs';
import {
  TREASURY_BANK_TABS,
  TREASURY_BANK_UPLOAD_ROLES,
  TREASURY_BANK_UPLOAD_ROUTE,
  TreasuryBankTabId,
} from '../../config/treasury-bank-navigation';

const UPLOAD_ACTION = 'uploadBankMovements';

// Encabezado común a las dos rutas de listados. Los componentes de tabla,
// sus filtros y sus peticiones siguen siendo independientes y lazy-loaded.
@Component({
  selector: 'app-treasury-bank-header',
  standalone: true,
  imports: [ModuleHeader, PageTabsComponent],
  templateUrl: './treasury-bank-header.html',
  styleUrl: './treasury-bank-header.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TreasuryBankHeader {
  private readonly router = inject(Router);
  private readonly permissions = inject(PermissionsService);

  readonly activeTab = input.required<TreasuryBankTabId>();
  readonly config = input.required<ModuleHeaderConfig>();

  readonly headerConfig = computed<ModuleHeaderConfig>(() => ({
    ...this.config(),
    uploadButton: {
      label: 'Cargar movimientos',
      icon: 'file_upload',
      action: UPLOAD_ACTION,
      roles: TREASURY_BANK_UPLOAD_ROLES,
    },
  }));

  readonly visibleTabs = computed(() =>
    TREASURY_BANK_TABS.filter(tab => this.permissions.hasAnyRole(tab.roles)),
  );

  onTabChange(id: string): void {
    const tab = this.visibleTabs().find(item => item.id === id);
    if (!tab || id === this.activeTab()) return;

    // El router conserva los guards, historial y carga diferida actuales.
    void this.router.navigateByUrl(tab.route);
  }

  onHeaderAction(action: string): void {
    if (action !== UPLOAD_ACTION ||
        !this.permissions.hasAnyRole(TREASURY_BANK_UPLOAD_ROLES)) return;

    void this.router.navigate([TREASURY_BANK_UPLOAD_ROUTE], {
      queryParams: { origen: this.activeTab() },
    });
  }
}
