import { Location } from '@angular/common';
import { ActivatedRoute, NavigationCancel, NavigationEnd, NavigationError, NavigationSkipped, Params, Router } from '@angular/router';
import { filter, take } from 'rxjs';

interface QueryParams { get(name: string): string | null; }

/** Filtros de entrada; no autorizan ni ejecutan modificaciones. */
export function readPayrollIncident(params: QueryParams) {
  if (params.get('from') !== 'payroll') return null;
  const employeeId = Number(params.get('employeeId'));
  const employeeName = params.get('employeeName')?.trim() ?? '';
  if (!Number.isSafeInteger(employeeId) || employeeId <= 0 || !employeeName) return null;
  const date = params.get('date') ?? '';
  const parsed = new Date(`${date}T00:00:00Z`);
  if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date)) return null;
  const rawLoanId = params.get('loanId');
  const loanId = rawLoanId && /^[1-9]\d{0,19}$/.test(rawLoanId) ? rawLoanId : null;
  return { employeeId, employeeName, date, status: params.get('status'), tab: params.get('tab'), view: params.get('view'), loanId };
}

/** Sólo se eliminan los parámetros propios del acceso desde nómina. */
export function payrollIncidentCleanupParams(): Params {
  return Object.fromEntries(['from', 'employeeId', 'employeeName', 'date', 'status', 'tab', 'view', 'loanId'].map(key => [key, null]));
}

/** Consume una vez los filtros, conservando los parámetros ajenos y la historia del navegador. */
export function consumePayrollIncident(route: ActivatedRoute, router: Router) {
  const params = route.snapshot.queryParamMap;
  const incident = readPayrollIncident(params);
  if (params.get('from') !== 'payroll') return incident;
  const cleanup = () => {
    if (route.snapshot.queryParamMap.get('from') !== 'payroll') return;
    void router.navigate([], { relativeTo: route, queryParams: payrollIncidentCleanupParams(),
      queryParamsHandling: 'merge', preserveFragment: true, replaceUrl: true })
      .catch(error => console.error('No fue posible limpiar los filtros iniciales:', error));
  };
  // No interrumpir una navegación inicial que todavía está activando el componente.
  const navigation = router.getCurrentNavigation();
  if (navigation) {
    router.events.pipe(filter(event => (event instanceof NavigationEnd || event instanceof NavigationCancel ||
      event instanceof NavigationError || event instanceof NavigationSkipped) && event.id === navigation.id), take(1))
      .subscribe(event => { if (event instanceof NavigationEnd) queueMicrotask(cleanup); });
  } else {
    cleanup();
  }
  return incident;
}

/** URL interna con baseHref del ERP; no se ejecuta ninguna acción de negocio. */
export function payrollDestinationUrl(router: Router, location: Location, commands: (string | number)[], queryParams: Params = {}): string {
  return location.prepareExternalUrl(router.serializeUrl(router.createUrlTree(commands, { queryParams })));
}
