import { CommonModule } from '@angular/common';

import {

  ChangeDetectorRef,

  Component,

  Input,

  Optional,

  Self,

  inject,

} from '@angular/core';

import { ControlValueAccessor, NgControl } from '@angular/forms';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { MatFormFieldModule } from '@angular/material/form-field';

import { MatSelectModule, MatSelectChange } from '@angular/material/select';

import { MatOptionModule } from '@angular/material/core';

import { MatInputModule } from '@angular/material/input';

import {

  Subject,

  of,

  debounceTime,

  map,

  distinctUntilChanged,

  catchError,

  defer,

  switchMap,

  takeUntil,

  tap,

} from 'rxjs';

import { CatalogsService } from '../../services/catalogs.service';

import { Catalog } from '../../interfaces/general-interfaces';

import { MatIconModule } from '@angular/material/icon';

import { MatTooltipModule } from '@angular/material/tooltip';

import { MatButtonModule } from '@angular/material/button';

@Component({

  selector: 'app-autocomplete-multiple',

  standalone: true,

  imports: [

    CommonModule,

    MatFormFieldModule,

    MatSelectModule,

    MatOptionModule,

    MatInputModule,

    MatIconModule,

    MatButtonModule,

    MatTooltipModule,

  ],

  templateUrl: './autocomplete-multiple.html',

  styleUrls: ['./autocomplete-multiple.scss'],

})

export class SearchMultiSelect implements ControlValueAccessor {

  // ====== API del componente (Inputs personalizables) ======

  @Input() label = 'Seleccionar';

  @Input() placeholder = 'Todos';

  @Input() searchPlaceholder = 'Buscar';

  @Input() remote = false;

  /** Opcional; evita consultar todo el catálogo al buscar con texto vacío. */
  @Input() requireSearch = false;

  @Input() catalogType: 'supplier' | 'project' | 'client' | 'responsible' | 'employee' =

    'supplier';

  @Input() data: Catalog[] = [];

  @Input() errorMessage = 'Este campo es obligatorio';

  /**

   *  NUEVO (Opción A): parámetros extra para el backend (opcional)

   * - Cuando cambian (ej. statusProject open/close), se reinicia el pool local

   *   para evitar mezclar resultados de otro “scope”.

   * - NO rompe nada: si no lo usas, se comporta igual que antes.

   */

  @Input()

  set extraParams(value: Record<string, any> | undefined) {

    const sanitized = this.sanitizeExtraParams(value);

    const nextKey = this.buildStableKey(sanitized);

    // si no cambia, no hacemos nada

    if (nextKey === this.extraParamsKey) return;

    this.extraParamsKey = nextKey;

    this.extraParamsSanitized = sanitized;

    // Invalidar las consultas del contexto anterior, incluidas las pendientes.
    this.searchRevision++;
    this.scopeChanged$.next();
    this.searchCache.clear();

    // 🔥 Opción A: reset del cache/pool cuando cambian parámetros

    this.resetRemotePoolKeepSelection();

  }

  get extraParams(): Record<string, any> | undefined {

    return this.extraParamsSanitized;

  }

  /**

   * Cómo viaja el valor hacia el formulario:

   * - 'ids' (default): number[] | string[]

   * - 'objects': Catalog[]

   */

  @Input() valueMode: 'ids' | 'objects' = 'ids';

  // ====== Estado interno ======

  disabled = false;

  filteredOptions: Catalog[] = [];

  selectedIds: Array<number | string> = [];

  private optionsPool: Catalog[] = [];

  private readonly searchCache = new Map<string, { results: Catalog[]; expiresAt: number }>();
  private readonly maxCachedSearches = 50;
  private readonly searchCacheTtlMs = 10 * 60 * 1000;
  private readonly scopeChanged$ = new Subject<void>();
  private searchRevision = 0;

  private lastRemoteSearchFailed = false;

  private search$ = new Subject<string>();

  private onChange: (val: any) => void = () => {};

  private onTouched: () => void = () => {};

  private readonly catalogsService = inject(CatalogsService);

  private readonly cdr = inject(ChangeDetectorRef);

  //  cache del “scope” actual

  private extraParamsSanitized?: Record<string, any>;

  private extraParamsKey: string = '';

  constructor(@Optional() @Self() private ngControl: NgControl) {

    if (this.ngControl) this.ngControl.valueAccessor = this;

    this.search$

      .pipe(

        debounceTime(300),

        // Permitir repetir el término al cambiar filtros o reabrir el selector.
        map((term) => ({ term, revision: this.searchRevision })),
        distinctUntilChanged((previous, current) =>
          previous.term === current.term &&
          previous.revision === current.revision &&
          !this.lastRemoteSearchFailed &&
          !this.isCachedSearchExpired(current.term),
        ),

        switchMap(({ term }) => {

          this.lastRemoteSearchFailed = false;

          const text = (term ?? '').trim();

          // ----- MODO LOCAL -----

          if (!this.remote) {

            this.filteredOptions = this.pinSelected(this.filterLocal(text));

            this.cdr.markForCheck();

            return of(null);

          }

          // Los filtros remotos grandes pueden exigir mínimo 2 caracteres.
          // Por defecto no cambia el comportamiento de otros módulos.
          if (this.requireSearch && text.length < 2) {
            this.filteredOptions = this.pinSelected(
              this.optionsPool.slice(-10).reverse(),
            );
            this.cdr.markForCheck();
            return of(null);
          }

          // Mantener el comportamiento actual de la búsqueda vacía:
          // mostrar el pool si ya hay opciones, sin recargar todo el catálogo.
          if (!text && this.optionsPool.length) {
            this.filteredOptions = this.pinSelected(this.optionsPool);
            this.cdr.markForCheck();
            return of(null);
          }

          const searchKey = this.buildSearchKey(text);
          const cached = this.getCachedSearch(searchKey);

          // Una coincidencia en el pool no garantiza que la búsqueda esté completa.
          if (cached !== undefined) {
            this.addToPool(cached);
            this.filteredOptions = this.pinSelected(cached);
            this.cdr.markForCheck();
            return of(null);
          }

          return defer(() => this.fetchRemote(text)).pipe(
            takeUntil(this.scopeChanged$),

            tap((results) => {

              this.addToPool(results);
              this.cacheSearch(searchKey, results);

              // Conservar seleccionados y mostrar la respuesta del término consultado.
              this.filteredOptions = this.pinSelected(results);
              this.cdr.markForCheck();

            }),
            catchError(() => {
              this.lastRemoteSearchFailed = true;
              // Conservar las selecciones y el pool; no cachear el error.
              this.filteredOptions = this.pinSelected([]);
              this.cdr.markForCheck();
              return of(null);
            }),

          );

        }),

        takeUntilDestroyed(),

      )

      .subscribe();

  }

  // =====================================================

  //  ControlValueAccessor (Reactive Forms)

  // =====================================================

  writeValue(value: any): void {

    if (!value) {

      this.selectedIds = [];

      this.cdr.markForCheck();

      return;

    }

    // MODO por IDS

    if (this.valueMode === 'ids') {

      this.selectedIds = Array.isArray(value) ? value : [];

      this.cdr.markForCheck();

      return;

    }

    // MODO por OBJETOS (Catalog[])

    const arr = Array.isArray(value) ? (value as Catalog[]) : [];

    this.addToPool(arr);

    this.selectedIds = arr.map((v) => v.id);

    this.filteredOptions = this.pinSelected(this.allOptions);

    this.cdr.markForCheck();

  }

  registerOnChange(fn: any) {

    this.onChange = fn;

  }

  registerOnTouched(fn: any) {

    this.onTouched = fn;

  }

  setDisabledState(isDisabled: boolean) {

    this.disabled = isDisabled;

    this.cdr.markForCheck();

  }

  // ==========================

  //  Eventos de UI

  // ==========================

  onOpenedChange(opened: boolean) {

    if (!opened) return;

    this.searchRevision++;

    if (!this.remote) {

      this.filteredOptions = this.pinSelected(this.data);

    } else {

      this.filteredOptions = this.pinSelected(

        this.optionsPool.slice(-10).reverse(),

      );

    }

    this.cdr.markForCheck();

  }

  onSearch(term: string) {

    this.search$.next(term);

  }

  onSelectionChange(e: MatSelectChange) {

    const value = Array.isArray(e.value) ? e.value : [];

    this.selectedIds = value;

    let emitted: any;

    if (this.valueMode === 'ids') {

      emitted = value;

    } else {

      const map = new Map<string, Catalog>();

      for (const opt of this.allOptions) {

        map.set(String(opt.id), opt);

      }

      emitted = value

        .map((id: any) => map.get(String(id)))

        .filter((x): x is Catalog => !!x);

    }

    this.onChange(emitted);

    this.onTouched();

    this.cdr.markForCheck();

  }

  // ==========================

  //  Errores

  // ==========================

  get hasError(): boolean {

    const ctrl = this.ngControl?.control;

    return !!ctrl && ctrl.invalid && (ctrl.touched || ctrl.dirty);

  }

  get firstErrorMessage(): string {

    const errors = this.ngControl?.control?.errors;

    if (!errors) return '';

    if (errors['required']) return 'Este campo es obligatorio';

    return this.errorMessage;

  }

  // ==========================

  //  Helpers

  // ==========================

  private get allOptions(): Catalog[] {

    const uniq = new Map<string | number, Catalog>();

    for (const o of [...this.data, ...this.optionsPool]) {

      if (!uniq.has(o.id)) uniq.set(o.id, o);

    }

    return Array.from(uniq.values());

  }

  private filterLocal(term: string): Catalog[] {

    if (!term) return this.data;

    const lower = term.toLowerCase();

    return this.data.filter((i) => i.name.toLowerCase().includes(lower));

  }

  /**

   *  Ahora pasa extraParams (sanitizados) al catálogo de proyectos.

   */

  private fetchRemote(search: string) {

    switch (this.catalogType) {

      case 'supplier':

        return this.catalogsService.suppliersCatalog(search);

      case 'project':

        return this.catalogsService.projectsCatalog(

          search,

          this.extraParamsSanitized,

        );

      case 'client':

        return this.catalogsService.clientsCatalog(search);

      case 'responsible':

        return this.catalogsService.responsibleCatalog(search);

      case 'employee':

        return this.catalogsService.employeesCatalog(search);

      default:

        return of([] as Catalog[]);

    }

  }

  clearAll(evt?: Event) {

    evt?.preventDefault();

    evt?.stopPropagation();

    this.selectedIds = [];
    this.searchRevision++;
    const emptyValue = this.valueMode === 'ids' ? [] : ([] as Catalog[]);

    this.onChange(emptyValue);

    this.onTouched();

    this.filteredOptions = this.remote

      ? this.optionsPool.slice(-10).reverse()

      : this.data;

    this.cdr.markForCheck();

  }

   get showRequiredMark(): boolean {

    const control = this.ngControl?.control;

    if (!control || !control.validator) return false;

    const res = control.validator({} as any);

    return !!res?.['required'];

  }

  private addToPool(results: Catalog[]) {

    for (const item of results) {

      if (!this.optionsPool.some((o) => String(o.id) === String(item.id))) {

        this.optionsPool.push(item);

      }

    }

  }

  private buildSearchKey(term: string): string {
    return JSON.stringify([this.catalogType, this.extraParamsKey, (term ?? '').trim()]);
  }

  private isCachedSearchExpired(term: string): boolean {
    if (!this.remote) return false;
    const entry = this.searchCache.get(this.buildSearchKey(term));
    return entry !== undefined && entry.expiresAt <= Date.now();
  }

  private getCachedSearch(key: string): Catalog[] | undefined {
    const entry = this.searchCache.get(key);
    if (!entry) return undefined;

    // La vigencia se verifica al buscar, sin temporizadores ni peticiones automáticas.
    if (entry.expiresAt <= Date.now()) {
      this.searchCache.delete(key);
      return undefined;
    }

    return entry.results;
  }

  private cacheSearch(key: string, results: Catalog[]): void {
    this.searchCache.set(key, {
      results,
      expiresAt: Date.now() + this.searchCacheTtlMs,
    });

    // Limitar la memoria adicional de la caché de consultas.
    if (this.searchCache.size > this.maxCachedSearches) {
      const oldest = this.searchCache.keys().next();
      if (!oldest.done) this.searchCache.delete(oldest.value);
    }
  }

  private pinSelected(list: Catalog[]): Catalog[] {

    const selectedSet = new Set(this.selectedIds.map(String));

    const selectedObjs = this.allOptions.filter((o) =>

      selectedSet.has(String(o.id)),

    );

    const rest = list.filter((o) => !selectedSet.has(String(o.id)));

    return [...selectedObjs, ...rest];

  }

  compareById = (a: any, b: any) => String(a) === String(b);

  /**

   *  reset del pool cuando cambian extraParams,

   * pero sin perder los seleccionados (si existen en allOptions).

   *

   * Evita que se “cuelen” opciones de otro estatus (open/close) por cache.

   */

  private resetRemotePoolKeepSelection(): void {

    if (!this.remote) return;

    // Guardamos los objetos seleccionados que ya tengamos (para no perder labels)

    const selectedSet = new Set(this.selectedIds.map(String));

    const selectedObjs = this.allOptions.filter((o) =>

      selectedSet.has(String(o.id)),

    );

    // Reset pool + opciones visibles

    this.optionsPool = [];

    // Re-cacheamos los seleccionados para que sigan apareciendo arriba

    if (selectedObjs.length) {

      this.addToPool(selectedObjs);

    }

    // Deja el listado “limpio” (seleccionados arriba si hay) hasta que el usuario busque

    this.filteredOptions = this.pinSelected(

      this.optionsPool.slice(-10).reverse(),

    );

    this.cdr.markForCheck();

  }

  /**

   * Limpia extraParams:

   * - elimina null/undefined/''

   * - deja solo keys con valor útil

   */

  private sanitizeExtraParams(

    params?: Record<string, any>,

  ): Record<string, any> | undefined {

    if (!params) return undefined;

    const out: Record<string, any> = {};

    for (const [k, v] of Object.entries(params)) {

      if (v === undefined || v === null) continue;

      if (typeof v === 'string' && v.trim() === '') continue;

      out[k] = v;

    }

    return Object.keys(out).length ? out : undefined;

  }

  /**

   * Genera una key estable para detectar cambios aunque el objeto venga con

   * keys en diferente orden.

   */

  private buildStableKey(params?: Record<string, any>): string {

    if (!params) return '';

    const entries = Object.entries(params).sort(([a], [b]) =>

      a.localeCompare(b),

    );

    return JSON.stringify(entries);

  }

}

