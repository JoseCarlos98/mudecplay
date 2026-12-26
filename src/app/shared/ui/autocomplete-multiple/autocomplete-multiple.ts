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
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatButtonModule } from '@angular/material/button';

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
  // ==========================
  // Inputs
  // ==========================

  @Input() label = 'Seleccionar';
  @Input() placeholder = 'Todos';
  @Input() searchPlaceholder = 'Buscar';
  @Input() remote = false;

  @Input() requireSearch = false;

  @Input() catalogType:
    | 'supplier'
    | 'project'
    | 'client'
    | 'responsible'
    | 'employee'
    | 'product'
    | 'product-filter' = 'supplier';

  @Input() data: Catalog[] = [];
  @Input() errorMessage = 'Este campo es obligatorio';

  @Input()
  set extraParams(value: Record<string, any> | undefined) {
    const sanitized = this.sanitizeExtraParams(value);
    const nextKey = this.buildStableKey(sanitized);

    if (nextKey === this.extraParamsKey) return;

    this.extraParamsKey = nextKey;
    this.extraParamsSanitized = sanitized;

    // Invalidar las consultas del contexto anterior.
    this.searchRevision++;
    this.scopeChanged$.next();
    this.searchCache.clear();

    this.resetRemotePoolKeepSelection();
  }

  get extraParams(): Record<string, any> | undefined {
    return this.extraParamsSanitized;
  }

  @Input() valueMode: 'ids' | 'objects' = 'ids';

  // ==========================
  // Estado interno
  // ==========================

  disabled = false;

  filteredOptions: Catalog[] = [];

  selectedIds: Array<number | string> = [];

  private optionsPool: Catalog[] = [];

  // Máximo de elementos históricos no seleccionados.
  private readonly maxPoolHistory = 200;

  // Caché de respuestas por término y parámetros.
  private readonly searchCache = new Map<
    string,
    {
      results: Catalog[];
      expiresAt: number;
    }
  >();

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

  private extraParamsSanitized?: Record<string, any>;
  private extraParamsKey = '';

  constructor(@Optional() @Self() private ngControl: NgControl) {
    if (this.ngControl) {
      this.ngControl.valueAccessor = this;
    }

    this.search$
      .pipe(
        debounceTime(300),

        map((term) => ({
          term,
          revision: this.searchRevision,
        })),

        distinctUntilChanged(
          (previous, current) =>
            previous.term === current.term &&
            previous.revision === current.revision &&
            !this.lastRemoteSearchFailed &&
            !this.isCachedSearchExpired(current.term),
        ),

        switchMap(({ term }) => {
          this.lastRemoteSearchFailed = false;

          const text = (term ?? '').trim();

          // ==========================
          // Modo local
          // ==========================

          if (!this.remote) {
            this.filteredOptions = this.pinSelected(
              this.filterLocal(text),
            );

            this.cdr.markForCheck();
            return of(null);
          }

          // ==========================
          // Modo remoto
          // ==========================

          if (this.requireSearch && text.length < 2) {
            this.filteredOptions = this.pinSelected(
              this.optionsPool.slice(-10).reverse(),
            );

            this.cdr.markForCheck();
            return of(null);
          }

          // Mantener el comportamiento de búsqueda vacía.
          if (!text && this.optionsPool.length) {
            this.filteredOptions = this.pinSelected(
              this.optionsPool,
            );

            this.cdr.markForCheck();
            return of(null);
          }

          const searchKey = this.buildSearchKey(text);
          const cached = this.getCachedSearch(searchKey);

          // Reutilizar únicamente consultas conocidas y vigentes.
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

              // Mostrar todos los resultados de la búsqueda.
              this.filteredOptions = this.pinSelected(results);

              this.cdr.markForCheck();
            }),

            catchError(() => {
              this.lastRemoteSearchFailed = true;

              // Conservar selecciones y permitir reintentar.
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

  // ==========================
  // ControlValueAccessor
  // ==========================

  writeValue(value: any): void {
    if (!value) {
      this.selectedIds = [];

      this.trimOptionsPool();

      this.cdr.markForCheck();
      return;
    }

    // Modo por IDs.
    if (this.valueMode === 'ids') {
      this.selectedIds = Array.isArray(value) ? value : [];

      this.retainSelectedInPool();

      this.cdr.markForCheck();
      return;
    }

    // Modo por objetos.
    const arr = Array.isArray(value)
      ? (value as Catalog[])
      : [];

    this.selectedIds = arr.map((v) => v.id);

    this.addToPool(arr);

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
  // Eventos de UI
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

    // Asegurar que todos los seleccionados permanezcan en memoria.
    this.retainSelectedInPool();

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

  clearAll(evt?: Event) {
    evt?.preventDefault();
    evt?.stopPropagation();

    this.selectedIds = [];

    this.trimOptionsPool();

    this.searchRevision++;

    const emptyValue =
      this.valueMode === 'ids' ? [] : ([] as Catalog[]);

    this.onChange(emptyValue);
    this.onTouched();

    this.filteredOptions = this.remote
      ? this.optionsPool.slice(-10).reverse()
      : this.data;

    this.cdr.markForCheck();
  }

  // ==========================
  // Validaciones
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

  get showRequiredMark(): boolean {
    const control = this.ngControl?.control;

    if (!control || !control.validator) return false;

    const res = control.validator({} as any);

    return !!res?.['required'];
  }

  // ==========================
  // Opciones y catálogos
  // ==========================

  private get allOptions(): Catalog[] {
    const uniq = new Map<string | number, Catalog>();

    const visible = this.remote ? this.filteredOptions : [];

    // Incluir todas las opciones visibles, aunque superen
    // el límite de elementos históricos.
    for (const o of [
      ...this.data,
      ...this.optionsPool,
      ...visible,
    ]) {
      if (!uniq.has(o.id)) {
        uniq.set(o.id, o);
      }
    }

    return Array.from(uniq.values());
  }

  private filterLocal(term: string): Catalog[] {
    if (!term) return this.data;

    const lower = term.toLowerCase();

    return this.data.filter((i) =>
      i.name.toLowerCase().includes(lower),
    );
  }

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

      case 'product':
        return this.catalogsService.productsCatalog(search);

      case 'product-filter':
        return this.catalogsService.productsFilterCatalog(search);

      default:
        return of([] as Catalog[]);
    }
  }

  // ==========================
  // Administración del historial
  // ==========================

  private addToPool(results: Catalog[]): void {
    const knownIds = new Set(
      this.optionsPool.map((item) => String(item.id)),
    );

    for (const item of results) {
      const id = String(item.id);

      if (!knownIds.has(id)) {
        knownIds.add(id);
        this.optionsPool.push(item);
      }
    }

    this.trimOptionsPool();
  }

  private retainSelectedInPool(): void {
    if (!this.remote) return;

    const selected = new Set(this.selectedIds.map(String));

    // Una opción visible puede estar fuera del historial.
    this.addToPool(
      this.allOptions.filter((item) =>
        selected.has(String(item.id)),
      ),
    );
  }

  private trimOptionsPool(): void {
    if (!this.remote) return;

    const selected = new Set(this.selectedIds.map(String));

    const retained: Catalog[] = [];

    let historyCount = 0;

    // Conservar todos los seleccionados y los últimos
    // 200 elementos históricos no seleccionados.
    for (let i = this.optionsPool.length - 1; i >= 0; i--) {
      const item = this.optionsPool[i];

      if (selected.has(String(item.id))) {
        retained.push(item);
      } else if (historyCount < this.maxPoolHistory) {
        retained.push(item);
        historyCount++;
      }
    }

    this.optionsPool = retained.reverse();
  }

  // ==========================
  // Administración de caché
  // ==========================

  private buildSearchKey(term: string): string {
    return JSON.stringify([
      this.catalogType,
      this.extraParamsKey,
      (term ?? '').trim(),
    ]);
  }

  private isCachedSearchExpired(term: string): boolean {
    if (!this.remote) return false;

    const entry = this.searchCache.get(
      this.buildSearchKey(term),
    );

    return entry !== undefined && entry.expiresAt <= Date.now();
  }

  private getCachedSearch(key: string): Catalog[] | undefined {
    const entry = this.searchCache.get(key);

    if (!entry) return undefined;

    // Comprobar vigencia únicamente al buscar.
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

    if (this.searchCache.size > this.maxCachedSearches) {
      const oldest = this.searchCache.keys().next();

      if (!oldest.done) {
        this.searchCache.delete(oldest.value);
      }
    }
  }

  // ==========================
  // Selecciones
  // ==========================

  private pinSelected(list: Catalog[]): Catalog[] {
    const selectedSet = new Set(this.selectedIds.map(String));

    const selectedObjs = this.allOptions.filter((o) =>
      selectedSet.has(String(o.id)),
    );

    const rest = list.filter(
      (o) => !selectedSet.has(String(o.id)),
    );

    return [...selectedObjs, ...rest];
  }

  compareById = (a: any, b: any) => String(a) === String(b);

  private resetRemotePoolKeepSelection(): void {
    if (!this.remote) return;

    const selectedSet = new Set(this.selectedIds.map(String));

    const selectedObjs = this.allOptions.filter((o) =>
      selectedSet.has(String(o.id)),
    );

    this.optionsPool = [];

    if (selectedObjs.length) {
      this.addToPool(selectedObjs);
    }

    this.filteredOptions = this.pinSelected(
      this.optionsPool.slice(-10).reverse(),
    );

    this.cdr.markForCheck();
  }

  // ==========================
  // Parámetros adicionales
  // ==========================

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

  private buildStableKey(params?: Record<string, any>): string {
    if (!params) return '';

    const entries = Object.entries(params).sort(([a], [b]) =>
      a.localeCompare(b),
    );

    return JSON.stringify(entries);
  }
}