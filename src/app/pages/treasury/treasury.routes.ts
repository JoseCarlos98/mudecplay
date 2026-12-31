import { Routes } from '@angular/router';
import { rolesGuard } from '../../auth/guards/roles.guard';
import { treasuryHomeRedirect } from '../../auth/guards/home-redirect';
import {
  TREASURY_BANK_IMPORTS_ROLES,
  TREASURY_BANK_MOVEMENTS_ROLES,
  TREASURY_BANK_UPLOAD_ROLES,
} from './config/treasury-bank-navigation';

export const TREASURY_ROUTES: Routes = [
  {
    path: '',
    redirectTo: treasuryHomeRedirect,
    pathMatch: 'full',
  },

  {
    path: 'cuentas-bancarias',
    loadComponent: () =>
      import('./components/treasury-bank-accounts/treasury-bank-accounts').then(
        (m) => m.TreasuryBankAccounts,
      ),
    canActivate: [rolesGuard],
    data: {
      roles: ['TESORERIA_CUENTAS_BANCARIAS_EDITOR'],
    },
  },

  {
    path: 'cargar-movimientos',
    loadComponent: () =>
      import(
        './components/treasury-bank-movement-upload/treasury-bank-movement-upload'
      ).then((m) => m.TreasuryBankMovementUpload),
    canActivate: [rolesGuard],
    data: {
      roles: TREASURY_BANK_UPLOAD_ROLES,
    },
  },

  {
    path: 'movimientos-bancarios',
    loadComponent: () =>
      import('./components/treasury-bank-movements/treasury-bank-movements').then(
        (m) => m.TreasuryBankMovements,
      ),
    canActivate: [rolesGuard],
    data: {
      roles: TREASURY_BANK_MOVEMENTS_ROLES,
    },
  },

  {
    path: 'importaciones',
    loadComponent: () =>
      import('./components/treasury-import-files/treasury-import-files').then(
        (m) => m.TreasuryImportFiles,
      ),
    canActivate: [rolesGuard],
    data: {
      roles: TREASURY_BANK_IMPORTS_ROLES,
    },
  },

  {
    path: 'cuentas-por-pagar',

    loadComponent: () =>
      import(
        './components/treasury-accounts-payable/treasury-accounts-payable'
      ).then(
        (m) =>
          m.TreasuryAccountsPayable,
      ),

    canActivate: [
      rolesGuard,
    ],

    data: {
      roles: [
        'TESORERIA_CUENTAS_POR_PAGAR_EDITOR',
      ],
    },
  },

  {
    path: 'cuentas-por-cobrar',

    loadComponent: () =>
      import(
        './components/treasury-accounts-receivable/treasury-accounts-receivable'
      ).then(
        (m) =>
          m.TreasuryAccountsReceivable,
      ),

    canActivate: [
      rolesGuard,
    ],

    data: {
      roles: [
        'TESORERIA_CUENTAS_POR_COBRAR_EDITOR',
      ],
    },
  },

  {
    path: '**',
    redirectTo: treasuryHomeRedirect,
  },
];