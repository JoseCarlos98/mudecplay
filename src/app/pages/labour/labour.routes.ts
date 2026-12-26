import { CanDeactivateFn, Routes } from '@angular/router';
import { Labour } from './labour';
import { rolesGuard } from '../../auth/guards/roles.guard';

// Mantener la salida bloqueada si hay una escritura o un diálogo de nómina activo.
const canLeavePayrollDetail: CanDeactivateFn<{ canLeaveDetail(): boolean }> =
  component => component.canLeaveDetail();

export const LABOUR_ROUTES: Routes = [
  {
    path: '',
    component: Labour,
    canActivate: [rolesGuard],
    data: {
roles: [
  'EMPLEADOS_EDITOR',
  'ASISTENCIA_EDITOR',
  'LLEGADAS_RETARDOS_EDITOR',
  'HORAS_EXTRA_AUTORIZADOR',
  'PRESTAMOS_EDITOR',
  'COMPENSACIONES_EDITOR',
  'NOMINA_EDITOR',
],
    },
  },
  {
    path: 'empleados',
    loadComponent: () =>
      import('./employees/employees').then(m => m.Employees),
    canActivate: [rolesGuard],
    data: { roles: ['EMPLEADOS_EDITOR'] },
  },
  {
    path: 'empleados/nuevo',
    loadComponent: () =>
      import('./employees/components/employees-form/employees-form').then(m => m.EmployeesForm),
    canActivate: [rolesGuard],
    data: { roles: ['EMPLEADOS_EDITOR'] },
  },
  {
    path: 'empleados/editar/:id',
    loadComponent: () =>
      import('./employees/components/employees-form/employees-form').then(m => m.EmployeesForm),
    canActivate: [rolesGuard],
    data: { roles: ['EMPLEADOS_EDITOR'] },
  },
  {
    path: 'asistencia-diaria',
    loadComponent: () =>
      import('./daily-assistance/daily-assistance').then(m => m.DailyAssistance),
    canActivate: [rolesGuard],
    data: { roles: ['ASISTENCIA_EDITOR'] },
  },
  {
    path: 'llegadas-retardos/importar-reloj',
    loadComponent: () =>
      import('./attendance-tardiness/components/attendance-clock-import/attendance-clock-import').then(m => m.AttendanceClockImport),
    canActivate: [rolesGuard],
    data: { roles: ['LLEGADAS_RETARDOS_EDITOR'] },
  },
  {
    path: 'llegadas-retardos',
    loadComponent: () =>
      import('./attendance-tardiness/attendance-tardiness').then(m => m.AttendanceTardiness),
    canActivate: [rolesGuard],
    data: { roles: ['LLEGADAS_RETARDOS_EDITOR'] },
  },
  {
    path: 'horas-extras',
    loadComponent: () =>
      import('./overtime/overtime').then(m => m.Overtime),
    canActivate: [rolesGuard],
    data: { roles: ['ASISTENCIA_EDITOR', 'HORAS_EXTRA_AUTORIZADOR'] },
  },
  {
    path: 'prestamos',
    loadComponent: () =>
      import('./loans/loans').then(m => m.Loans),
    canActivate: [rolesGuard],
    data: { roles: ['PRESTAMOS_EDITOR'] },
  },
  {
    path: 'compensaciones',
    loadComponent: () =>
      import('./compensations/compensations')
        .then(m => m.Compensations),
    canActivate: [rolesGuard],
    data: {
      roles: ['COMPENSACIONES_EDITOR'],
    },
  },

  {
    path: 'nomina',
    loadComponent: () =>
      import('./payroll/payroll').then(m => m.Payroll),
    canActivate: [rolesGuard],
    data: {
      roles: ['NOMINA_EDITOR'],
    },
  },
  {
    path: 'nomina/detalle/:id/calculo/:runId',
    loadComponent: () =>
      import('./payroll/components/modal-payroll-preview/modal-payroll-preview').then(m => m.PayrollDetail),
    canActivate: [rolesGuard],
    canDeactivate: [canLeavePayrollDetail],
    data: { roles: ['NOMINA_EDITOR'] },
  },
  {
    path: 'nomina/detalle/:id',
    loadComponent: () =>
      import('./payroll/components/modal-payroll-preview/modal-payroll-preview').then(m => m.PayrollDetail),
    canActivate: [rolesGuard],
    canDeactivate: [canLeavePayrollDetail],
    data: { roles: ['NOMINA_EDITOR'] },
  },
];
