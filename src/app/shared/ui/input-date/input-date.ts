import { CommonModule } from '@angular/common';
import {
  Component,
  Input,
  Injector,
  OnChanges,
  SimpleChanges,
  forwardRef,
  inject,
} from '@angular/core';
import {
  AbstractControl,
  ControlValueAccessor,
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  NgControl,
  ValidationErrors,
  Validator,
  Validators,
} from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatDatepickerModule, MatDateRangePicker } from '@angular/material/datepicker';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { toApiDate } from '../../helpers/general-helpers';

export type DateInputMode = 'single' | 'range';

export interface DateRangeValue {
  startDate: string | null;
  endDate: string | null;
}

@Component({
  selector: 'app-input-date',
  standalone: true,
  imports: [
    CommonModule,
    MatFormFieldModule,
    MatInputModule,
    MatDatepickerModule,
    MatIconModule,
    MatButtonModule,
  ],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => InputDate),
      multi: true,
    },
    {
      provide: NG_VALIDATORS,
      useExisting: forwardRef(() => InputDate),
      multi: true,
    },
  ],
  templateUrl: './input-date.html',
  styleUrls: ['./input-date.scss'],
})
export class InputDate implements ControlValueAccessor, Validator, OnChanges {
  @Input() label: string = '';
  @Input() mode: DateInputMode = 'single';

  @Input() placeholder: string = 'Seleccionar fecha';
  @Input() startPlaceholder: string = 'Inicio';
  @Input() endPlaceholder: string = 'Fin';

  @Input() showClear: boolean = true;
  @Input() showError: boolean = false;

  @Input() requiredMessage: string = 'Este campo es obligatorio';
  @Input() errorMessage: string = 'Fecha inválida';

  @Input() maxDate: Date | string | null = null;
  @Input() allowFutureDates: boolean = false;

  disabled: boolean = false;

  singleDate: Date | null = null;

  startDate: Date | null = null;
  endDate: Date | null = null;

  private touched = false;
  private onChange: (value: any) => void = () => {};
  private onTouched: () => void = () => {};
  private onValidatorChange: () => void = () => {};
  private readonly injector = inject(Injector);

  private invalidSingleInput = false;
  private invalidStartInput = false;
  private invalidEndInput = false;

  // Resolver NgControl de forma diferida evita una dependencia circular
  // con los providers de ControlValueAccessor y Validator.
  private get ngControl(): NgControl | null {
    return this.injector.get(NgControl, null, { self: true });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['maxDate'] || changes['allowFutureDates'] || changes['mode']) {
      this.onValidatorChange();
    }
  }

  registerOnValidatorChange(fn: () => void): void {
    this.onValidatorChange = fn;
  }

  private hasValue(value: unknown): boolean {
    return value !== null && value !== undefined && value !== '';
  }

  private createCalendarDate(year: number, month: number, day: number): Date | null {
    if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return null;

    // setFullYear evita la interpretación especial de los años 1–99.
    const parsed = new Date(0);
    parsed.setHours(0, 0, 0, 0);
    parsed.setFullYear(year, month - 1, day);
    return parsed.getFullYear() === year &&
      parsed.getMonth() === month - 1 &&
      parsed.getDate() === day ? parsed : null;
  }

  private parseDate(value: unknown): Date | null {
    if (!this.hasValue(value)) return null;

    if (value instanceof Date) {
      return isNaN(value.getTime()) ? null : value;
    }

    if (typeof value !== 'string') return null;
    const text = value.trim();

    // Fechas de negocio: interpretar el día en hora local, sin desplazamiento
    // por UTC y sin aceptar fechas que Date normalizaría al mes siguiente.
    const isoDate = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
    if (isoDate) {
      return this.createCalendarDate(Number(isoDate[1]), Number(isoDate[2]), Number(isoDate[3]));
    }

    const displayDate = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
    if (displayDate) {
      return this.createCalendarDate(Number(displayDate[3]), Number(displayDate[2]), Number(displayDate[1]));
    }

    // Conservar la compatibilidad con fechas ISO que incluyen hora.
    const isoPrefix = /^(\d{4})-(\d{2})-(\d{2})[T ]/.exec(text);
    if (isoPrefix && !this.createCalendarDate(Number(isoPrefix[1]), Number(isoPrefix[2]), Number(isoPrefix[3]))) {
      return null;
    }

    const parsed = new Date(text);
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  private validateDate(value: unknown): ValidationErrors | null {
    if (!this.hasValue(value)) return null;
    const date = this.normalizeDate(this.parseDate(value));
    if (!date) return { matDatepickerParse: true };

    const max = this.normalizeDate(this.effectiveMaxDate);
    if (max && date.getTime() > max.getTime()) {
      return { matDatepickerMax: true };
    }

    return null;
  }

  validate(control: AbstractControl): ValidationErrors | null {
    if (this.mode === 'single') {
      if (this.invalidSingleInput) return { matDatepickerParse: true };
      return this.validateDate(control.value);
    }

    if (this.invalidStartInput || this.invalidEndInput) {
      return { matDatepickerParse: true };
    }

    const value = control.value as DateRangeValue | null | undefined;
    if (!this.hasValue(value)) return null;
    if (typeof value !== 'object' || value instanceof Date || Array.isArray(value)) {
      return { matDatepickerParse: true };
    }

    // No exigir ambos extremos: los filtros actuales admiten rangos parciales.
    return this.validateDate(value?.startDate) ?? this.validateDate(value?.endDate);
  }

  get effectiveMaxDate(): Date | null {
    if (this.maxDate) {
      return this.parseDate(this.maxDate);
    }

    if (!this.allowFutureDates) {
      const today = new Date();
      today.setHours(23, 59, 59, 999);
      return today;
    }

    return null;
  }

  private normalizeDate(date: Date | null): Date | null {
    if (!date || isNaN(date.getTime())) return null;

    const normalized = new Date(date);
    normalized.setHours(0, 0, 0, 0);
    return normalized;
  }

  private applyMaxDate(date: Date | null): Date | null {
    if (!date) return null;

    const normalizedDate = this.normalizeDate(date);
    const normalizedMax = this.normalizeDate(this.effectiveMaxDate);

    if (!normalizedDate) return null;
    if (!normalizedMax) return normalizedDate;

    return normalizedDate.getTime() > normalizedMax.getTime() ? normalizedMax : normalizedDate;
  }

  writeValue(value: any): void {
    if (this.mode === 'single') {
      this.writeSingle(value);
    } else {
      this.writeRange(value);
    }
  }

  private writeSingle(value: any): void {
    const date = this.parseDate(value);
    this.invalidSingleInput = this.hasValue(value) && !date;

    // Mostrar el valor real del modelo. writeValue nunca debe recortarlo
    // ni notificar un cambio al formulario.
    this.singleDate = this.normalizeDate(date);
  }

  private writeRange(value: any): void {
    const v = value as { startDate?: Date | string | null; endDate?: Date | string | null } | null | undefined;

    if (!v) {
      this.startDate = null;
      this.endDate = null;
      this.invalidStartInput = false;
      this.invalidEndInput = false;
      return;
    }

    this.startDate = this.normalizeDate(this.parseDate(v.startDate));
    this.endDate = this.normalizeDate(this.parseDate(v.endDate));
    this.invalidStartInput = this.hasValue(v.startDate) && !this.startDate;
    this.invalidEndInput = this.hasValue(v.endDate) && !this.endDate;
  }

  registerOnChange(fn: any): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: any): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }

  markAsTouched(): void {
    if (!this.touched) {
      this.onTouched();
      this.touched = true;
    }
  }

  get hasError(): boolean {
    if (!this.ngControl) return this.showError;
    const c = this.ngControl.control;
    return !!c && c.invalid && (
      c.touched || c.dirty ||
      !!c.errors?.['matDatepickerParse'] ||
      !!c.errors?.['matDatepickerMax']
    );
  }

  get firstErrorMessage(): string {
    const control = this.ngControl?.control;
    const errors = control?.errors;

    if (!errors) return '';

    if (errors['matDatepickerParse']) return 'Formato de fecha inválido';
    if (errors['required']) return this.requiredMessage;
    if (errors['matDatepickerMin']) return 'La fecha es demasiado pequeña';
    if (errors['matDatepickerMax']) {
      return this.maxDate
        ? 'La fecha supera el límite permitido'
        : 'No puedes seleccionar una fecha futura';
    }

    return this.errorMessage;
  }

  get showRequiredMark(): boolean {
    const control = this.ngControl?.control;
    if (!control) return false;

    return control.hasValidator?.(Validators.required) ?? false;
  }

  get hasSingleValue(): boolean {
    return !!this.singleDate || this.invalidSingleInput;
  }

  get hasRangeValue(): boolean {
    return !!this.startDate || !!this.endDate || this.invalidStartInput || this.invalidEndInput;
  }

  private readInputDate(date: Date | null, rawText?: string): { date: Date | null; invalid: boolean } {
    const text = rawText?.trim() ?? '';
    const parsedByAdapter = this.parseDate(date);

    if (text) {
      // El adaptador nativo puede normalizar una fecha escrita a mano.
      // Validar el texto de los formatos usados en el ERP antes de emitir.
      const isCalendarText =
        /^\d{4}-\d{1,2}-\d{1,2}$/.test(text) ||
        /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(text);

      const parsed = isCalendarText ? this.parseDate(text) : parsedByAdapter;
      return { date: parsed, invalid: !parsed };
    }

    return { date: parsedByAdapter, invalid: this.hasValue(date) && !parsedByAdapter };
  }

  onSingleDateChange(date: Date | null, rawText?: string): void {
    const value = this.readInputDate(date, rawText);
    this.invalidSingleInput = value.invalid;

    // Conservar el comportamiento actual del límite al seleccionar
    // una fecha nueva desde el calendario.
    this.singleDate = this.applyMaxDate(value.date);
    this.onChange(toApiDate(this.singleDate));
  }

  clearSingle(input?: HTMLInputElement): void {
    this.singleDate = null;
    this.invalidSingleInput = false;
    if (input) input.value = '';
    this.onChange(null);
  }

  onRangeDateChange(kind: 'start' | 'end', date: Date | null, rawText?: string): void {
    const input = this.readInputDate(date, rawText);
    const safeDate = this.applyMaxDate(input.date);
    if (kind === 'start') {
      this.startDate = safeDate;
      this.invalidStartInput = input.invalid;
    } else {
      this.endDate = safeDate;
      this.invalidEndInput = input.invalid;
    }

    const value: DateRangeValue = {
      startDate: toApiDate(this.startDate),
      endDate: toApiDate(this.endDate),
    };

    this.onChange(value);
  }

  clearRange(picker: MatDateRangePicker<Date>, startInput?: HTMLInputElement, endInput?: HTMLInputElement): void {
    this.startDate = null;
    this.endDate = null;
    this.invalidStartInput = false;
    this.invalidEndInput = false;
    if (startInput) startInput.value = '';
    if (endInput) endInput.value = '';

    const empty: DateRangeValue = {
      startDate: null,
      endDate: null,
    };
    this.onChange(empty);
  }
}
