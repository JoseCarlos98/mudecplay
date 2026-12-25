import { CommonModule } from '@angular/common';
import {
  Component,
  Input,
  Optional,
  Self,
} from '@angular/core';
import { ControlValueAccessor, NgControl, ValidatorFn } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { ActionPopover } from '../data-table/components/action-popover/action-popover';
import { normalizeTextOnBlur } from '../../helpers/general-helpers';

type InputKind = 'text' | 'number' | 'money' | 'phone' | 'email';

@Component({
  selector: 'app-input-field',
  standalone: true,
  imports: [CommonModule, MatFormFieldModule, MatInputModule, MatIconModule, MatButtonModule, ActionPopover],
  templateUrl: './input-field.html',
  styleUrls: ['./input-field.scss'],
})
export class InputField implements ControlValueAccessor {
  /** Config pública */
  @Input() label: string = '';
  @Input() placeholder: string = '';
  @Input() type: InputKind = 'text';
  @Input() maxLength: number | null = 255;

  /** Ayuda contextual opcional, con la misma API de Autocomplete. */
  @Input() showInfo = false;
  @Input() infoTooltip = '';

  /** MODO FILTRO
   * Si es true:
   *  - NO muestra errores (hasError = false)
   *  - NO aplica errores de phone/email en el control
   */
  @Input() isFilter: boolean = false;

  /** MONEY */
  @Input() prefix: string = '$';
  @Input() decimals: number = 2;
  // Opt-in: un importe opcional mal capturado no equivale a un campo vacío.
  @Input() validateMoneyFormat = false;
  @Input() numberDecimals?: number;
  @Input() strictNumber = false;

  /** PHONE */
  @Input() phonePrefix: string = '+52';   // se usará para emitir: +52 + digits
  @Input() phoneLength: number = 10;      // dígitos sin contar el prefijo

  /** Opcionales útiles */
  @Input() allowNegative: boolean = false;
  @Input() errorMessage: string = 'Este campo es obligatorio';
  @Input() showError: boolean = false;

  /** Estado interno */
  private _value: string | number | null = null; // money/number/text/email o string completo phone (+52xxxxx)
  private _phoneDigits: string = '';             // SOLO dígitos del teléfono sin prefijo
  private isFocused: boolean = false;
  private invalidMoneyFormat = false;
  private readonly moneyFormatValidator: ValidatorFn = () =>
    this.validateMoneyFormat && this.invalidMoneyFormat ? { moneyFormat: true } : null;
  disabled: boolean = false;
  displayValue: string = '';

  /** CVA */
  private onChange: (value: any) => void = () => { };
  private onTouched: () => void = () => { };

  constructor(@Optional() @Self() private ngControl: NgControl) {
    if (this.ngControl) this.ngControl.valueAccessor = this;
  }

  // ======= Derivados/UI =======
  private get maxNumDecimals(): number {
    const d = this.numberDecimals;
    return Number.isFinite(d) && (d as number) > 0 ? Math.floor(d as number) : 0;
  }

  get inputMode(): 'decimal' | 'numeric' | undefined {
    if (this.type === 'money') return 'decimal';
    if (this.type === 'number') return this.maxNumDecimals ? 'decimal' : 'numeric';
    if (this.type === 'phone') return 'numeric';
    return undefined;
  }

  get autoCapitalize(): 'off' { return 'off'; }

  get autoComplete(): 'off' { return 'off'; }

  get pattern(): string | null {
    if (this.type === 'money') return null; // El parser monetario valida el formato es-MX.
    if (this.type === 'number') {
      const core = this.maxNumDecimals ? '[0-9]*[.,]?[0-9]*' : '\\d*';
      return this.allowNegative ? `^-?${core}$` : `^${core}$`;
    }
    if (this.type === 'phone') {
      // solo dígitos; el límite real lo controla maxlength
      return '\\d*';
    }
    // email: lo validamos con lógica propia, no con pattern html
    return null;
  }

  get resolvedPlaceholder(): string {
    if (this.placeholder) return this.placeholder;
    switch (this.type) {
      case 'money': return `${this.prefix} 0.00`;
      case 'number': {
        if (!this.maxNumDecimals || this.maxNumDecimals <= 0) return '0';
        const zeros = '0'.repeat(this.maxNumDecimals);
        return `0.${zeros}`;
      }
      case 'phone': return '000 000 0000';
      case 'email': return 'correo@ejemplo.com';
      default: return 'Ingrese texto';
    }
  }

  // ======= CVA =======
  writeValue(value: any) {
    this.invalidMoneyFormat = false;
    // PHONE
    if (this.type === 'phone') {
      const raw = value != null ? String(value) : '';
      const digits = raw.replace(/\D/g, ''); // "+52 668..." => "52668..."

      const countryDigits = this.phonePrefix.replace(/\D/g, ''); // "52"
      let phoneDigits = digits;

      if (countryDigits && digits.startsWith(countryDigits)) {
        phoneDigits = digits.slice(countryDigits.length);
      }

      phoneDigits = phoneDigits.slice(-this.phoneLength);

      this._phoneDigits = phoneDigits;
      this._value = raw;
      this.displayValue = this.formatPhone(phoneDigits);
      return;
    }

    // resto de tipos
    this._value = value;

    if (this.type === 'money') {
      this.displayValue = this.isFocused ? (value ?? '') : this.formatMoney(value);
      return;
    }

    if (this.type === 'email') {
      const norm = (value != null ? String(value) : '').trim().toLowerCase();
      this.displayValue = norm;
      this._value = norm;
      return;
    }

    this.displayValue = value !== null && value !== undefined ? String(value) : '';
  }

  registerOnChange(fn: any) { this.onChange = fn; }
  registerOnTouched(fn: any) { this.onTouched = fn; }
  setDisabledState(isDisabled: boolean) { this.disabled = isDisabled; }

  // ======= Eventos =======
  onInput(event: Event) {
    const input = event.target as HTMLInputElement;
    const raw = input.value ?? '';

    if (this.type === 'money') {
      this.handleInputMoney(raw);
    } else if (this.type === 'number') {
      this.handleInputNumber(raw);
    } else if (this.type === 'phone') {
      this.handleInputPhone(raw);
    } else if (this.type === 'email') {
      this.handleInputEmail(raw);
    } else {
      this.handleInputText(raw);
    }
  }

  onFocus() {
    this.isFocused = true;

    if (this.type === 'money') {
      if (this._value !== null) {
        this.displayValue = this._value !== null ? String(this._value) : '';
      }
      return;
    }

    if (this.type === 'phone') {
      this.displayValue = this.formatPhone(this._phoneDigits);
      return;
    }

    if (this.type === 'number' && this.strictNumber && this._value === null) return;
    this.displayValue = this._value !== null ? String(this._value) : '';
  }

  onBlur() {
    this.isFocused = false;
    this.onTouched();

    if (this.type === 'money') {
      // Conserva la captura inválida visible para que el usuario pueda corregirla.
      if (this._value !== null) this.displayValue = this.formatMoney(this._value);
      return;
    }

    if (this.type === 'number') {
      if (this.strictNumber) {
        if (this._value !== null) this.displayValue = String(this._value);
        return;
      }
      const normalized = this.normalizeNumber(String(this._value ?? ''));
      this._value = normalized;
      this.onChange(normalized);
      this.displayValue = normalized === null ? '' : String(normalized);
      return;
    }

    if (this.type === 'phone') {
      this.displayValue = this.formatPhone(this._phoneDigits);
      return;
    }

    if (this.type === 'email') {
      const norm = (String(this._value ?? '')).trim().toLowerCase();
      this._value = norm;
      this.onChange(norm);
      this.displayValue = norm;
      this.applyEmailError(norm);
      return;
    }

    if (this.type === 'text') {
      const norm = normalizeTextOnBlur(String(this._value ?? ''));
      this._value = norm;
      this.onChange(norm);
      this.displayValue = norm;
    }
  }

  onKeyDown(event: KeyboardEvent) {
    if (this.allowShortcut(event)) return;
    if (this.isControlKey(event)) return;

    if (this.type === 'number') {
      this.keyguardNumber(event);
      return;
    }
    if (this.type === 'money') {
      this.keyguardMoney(event);
      return;
    }
    if (this.type === 'phone') {
      this.keyguardPhone(event);
      return;
    }
    // email/text: dejamos pasar (necesitan letras, @, etc.)
  }

  clear() {
    if (this.type === 'money' || this.type === 'number') {
      this.invalidMoneyFormat = false;
      this._value = null;
      this.onChange(null);
      this.displayValue = '';
      return;
    }

    if (this.type === 'phone') {
      this._phoneDigits = '';
      this._value = '';
      this.onChange('');
      this.displayValue = '';
      this.applyPhoneError('');
      return;
    }

    if (this.type === 'email') {
      this._value = '';
      this.onChange('');
      this.displayValue = '';
      this.applyEmailError('');
      return;
    }

    this._value = '';
    this.onChange('');
    this.displayValue = '';
  }

  // ======= Errores / UI =======
  get hasError(): boolean {
    if (this.isFilter) return false;

    if (!this.ngControl) return this.showError;
    const c = this.ngControl.control;
    return !!c && c.invalid && (c.touched || c.dirty);
  }

  get firstErrorMessage(): string {
    const control = this.ngControl?.control;
    const errors = control?.errors;
    if (!errors) return '';
    if (errors['moneyFormat']) return `Introduce un importe válido con hasta ${this.decimals} decimales`;
    if (errors['required']) {
      if (this.type === 'money' && this.displayValue.trim()) {
        return this.errorMessage;
      }
      return 'Este campo es obligatorio';
    }
    if (errors['blank']) return 'No se permiten solo espacios';
    if (errors['min']) return 'El valor es muy pequeño';
    if (errors['max']) return 'El valor es muy grande';
    if (errors['phoneLength']) return `Debe contener ${this.phoneLength} dígitos`;
    if (errors['email']) return 'Correo inválido';
    return this.errorMessage;
  }

  get showRequiredMark(): boolean {
    if (this.isFilter) return false;

    const control = this.ngControl?.control;
    if (!control || !control.validator) return false;
    const res = control.validator({} as any);
    return !!res?.['required'];
  }

  // ======= Handlers por tipo =======
  private handleInputText(v: string) {
    const clean = v.replace(/\s+/g, ' ').replace(/^\s+/, '');
    this._value = clean;
    this.displayValue = clean;
    this.onChange(clean);
  }

  private handleInputNumber(v: string) {
    if (this.strictNumber) {
      this.displayValue = v;
      const raw = v.trim().replace(',', '.');
      const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(raw);
      const valid = !!match && (this.allowNegative || match[1] !== '-') &&
        (match[3]?.length ?? 0) <= this.maxNumDecimals &&
        Number.isSafeInteger(Number(match[2] + (match[3] ?? '').padEnd(this.maxNumDecimals, '0')));
      this._value = valid ? Number(raw) : null;
      this.onChange(this._value);
      return;
    }
    let s = (v ?? '').replace(/\s+/g, '').replace(/,/g, '.');

    if (this.allowNegative) {
      s = s.replace(/-/g, '');
      if (v.trim().startsWith('-')) s = '-' + s;
    } else {
      s = s.replace(/-/g, '');
    }

    s = s.replace(/[^0-9.\-]/g, '');

    if (!this.maxNumDecimals) {
      s = s.replace(/\./g, '');
    } else {
      const firstDot = s.indexOf('.');
      if (firstDot !== -1) {
        const before = s.slice(0, firstDot + 1);
        let after = s.slice(firstDot + 1).replace(/\./g, '');
        after = after.slice(0, this.maxNumDecimals);
        s = before + after;
      }
    }

    this._value = this.normalizeNumber(s);
    this.displayValue = s;
    this.onChange(this._value);
  }

  private handleInputMoney(v: string) {
    this.displayValue = v;
    this._value = this.parseMoney(v);
    if (this.validateMoneyFormat) {
      this.invalidMoneyFormat = v.trim() !== '' && this._value === null;
      // El CVA emite null en una captura inválida; el validador distingue ese caso
      // de un campo vacío y se conserva durante las revalidaciones del formulario.
      this.ngControl?.control?.addValidators(this.moneyFormatValidator);
    }
    this.onChange(this._value);
  }

  private parseMoney(value: string): number | null {
    // es-MX: coma para miles y punto para decimales.
    let raw = value.trim();
    // Aceptar el prefijo configurado (por ejemplo MX$) y el signo $.
    const prefix = this.prefix.trim();
    if (prefix && raw.startsWith(prefix)) raw = raw.slice(prefix.length).trimStart();
    else if (raw.startsWith('$')) raw = raw.slice(1).trimStart();
    if (!Number.isInteger(this.decimals) || this.decimals < 0 || this.decimals > 6) return null;
    // Aceptar 12. y .50 durante la edición; no truncar decimales excedentes.
    const match = /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d*))?$|^\.(\d+)$/.exec(raw);
    if (!match) return null;
    const fraction = match[2] ?? match[3] ?? '';
    if (fraction.length > this.decimals || (this.decimals === 0 && raw.includes('.'))) return null;
    const whole = (match[1] ?? '0').replace(/,/g, '');
    const minorUnits = Number(whole + fraction.padEnd(this.decimals, '0'));
    if (!Number.isSafeInteger(minorUnits)) return null;
    const amount = minorUnits / (10 ** this.decimals);
    // No emitir valores que no puedan conservar su precisión monetaria.
    return Math.round(amount * (10 ** this.decimals)) === minorUnits ? amount : null;
  }

  private handleInputPhone(v: string) {
    const digits = (v ?? '').replace(/\D/g, '').slice(0, this.phoneLength);

    this._phoneDigits = digits;
    this.displayValue = this.formatPhone(digits);

    const full = digits ? `${this.phonePrefix}${digits}` : '';
    this._value = full;
    this.onChange(full);

    this.applyPhoneError(digits);
  }

  private handleInputEmail(v: string) {
    const clean = (v ?? '').trim().toLowerCase();
    this._value = clean;
    this.displayValue = clean;
    this.onChange(clean);
    this.applyEmailError(clean);
  }

  // ======= Keyguards =======
  private keyguardNumber(event: KeyboardEvent) {
    const key = event.key;
    const input = event.target as HTMLInputElement;

    const isDigit = key >= '0' && key <= '9';
    if (isDigit) {
      if (this.maxNumDecimals) {
        const v = input.value.replace(',', '.');
        const dot = v.indexOf('.');
        if (dot !== -1) {
          const selStart = input.selectionStart ?? v.length;
          const selEnd = input.selectionEnd ?? v.length;
          const selectionLen = selEnd - selStart;
          const inDecimals = selStart > dot;
          if (inDecimals && selectionLen === 0) {
            const decCount = v.slice(dot + 1).length;
            if (decCount >= this.maxNumDecimals) {
              event.preventDefault();
              return;
            }
          }
        }
      }
      return;
    }

    if (this.maxNumDecimals && (key === '.' || key === ',')) {
      const v = input.value;
      if (!/[.,]/.test(v)) return;
      event.preventDefault();
      return;
    }

    if (this.allowNegative && key === '-') {
      const v = input.value;
      const caret = input.selectionStart ?? 0;
      const alreadyHas = v.includes('-');
      if (!alreadyHas && caret === 0) return;
      event.preventDefault();
      return;
    }

    event.preventDefault();
  }

  private keyguardMoney(event: KeyboardEvent) {
    const key = event.key;
    if (key >= '0' && key <= '9') return;
    if (key === '.' || key === ',') return;
    if (this.isControlKey(event)) return;
    if (this.allowShortcut(event)) return;
    event.preventDefault();
  }

  private keyguardPhone(event: KeyboardEvent) {
    const key = event.key;
    const input = event.target as HTMLInputElement;

    // Permitir teclas de control (borrar, mover cursor, etc.) y atajos
    if (this.isControlKey(event) || this.allowShortcut(event)) return;

    const isDigit = key >= '0' && key <= '9';
    if (isDigit) {
      const raw = input.value ?? '';
      const digits = raw.replace(/\D/g, ''); // solo dígitos actuales

      const selStart = input.selectionStart ?? raw.length;
      const selEnd = input.selectionEnd ?? raw.length;
      const selectionLen = selEnd - selStart;

      const currentLen = digits.length;

      // Si NO hay selección y ya tengo phoneLength dígitos → bloqueo
      if (selectionLen === 0 && currentLen >= this.phoneLength) {
        event.preventDefault();
        return;
      }

      // Si hay selección, dejamos pasar (va a reemplazar)
      return;
    }

    // Cualquier otra tecla (letras, símbolos) se bloquea
    event.preventDefault();
  }

  private isControlKey(e: KeyboardEvent) {
    return ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab', 'Home', 'End'].includes(e.key);
  }

  private allowShortcut(e: KeyboardEvent) {
    return (e.ctrlKey || e.metaKey) && ['a', 'c', 'v', 'x'].includes(e.key.toLowerCase());
  }

  // ======= Normalizadores / Formateadores =======
  private normalizeNumber(s: string): number | null {
    if (s === '' || s === '.' || s === '-' || s === '-.') return null;
    const normalized = s.replace(',', '.');
    const n = Number(normalized);
    if (Number.isNaN(n)) return null;

    if (this.maxNumDecimals) {
      const factor = Math.pow(10, this.maxNumDecimals);
      return Math.round(n * factor) / factor;
    }
    return Math.trunc(n);
  }

  private formatMoney(value: any): string {
    if (value === null || value === '' || value === undefined) return '';
    const num = Number(value);
    if (isNaN(num)) return '';
    return `${this.prefix} ${num.toLocaleString('es-MX', {
      minimumFractionDigits: this.decimals,
      maximumFractionDigits: this.decimals,
    })}`;
  }

  // ======= Helpers phone/email =======
  private applyPhoneError(cleanDigits: string) {
    const control = this.ngControl?.control;
    if (!control) return;

    const current = { ...(control.errors || {}) };

    // En filtros, limpiamos nuestro error y salimos
    if (this.isFilter) {
      if ('phoneLength' in current) {
        delete current['phoneLength'];
        control.setErrors(Object.keys(current).length ? current : null);
      }
      return;
    }

    // Si está vacío, no aplicamos phoneLength (que lo maneje required si existe)
    if (!cleanDigits) {
      delete current['phoneLength'];
    } else if (cleanDigits.length !== this.phoneLength) {
      current['phoneLength'] = true;
    } else {
      delete current['phoneLength'];
    }

    control.setErrors(Object.keys(current).length ? current : null);
  }

  private formatPhone(digits: string): string {
    const clean = (digits || '').replace(/\D/g, '').slice(0, this.phoneLength);

    if (!clean) return '';

    if (clean.length <= 3) {
      return clean;
    }

    if (clean.length <= 6) {
      return `${clean.slice(0, 3)} ${clean.slice(3)}`;
    }

    return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6)}`;
  }

  private applyEmailError(value: string) {
    const control = this.ngControl?.control;
    if (!control) return;

    const current = { ...(control.errors || {}) };

    // En filtros nunca ponemos error de email
    if (this.isFilter) {
      if ('email' in current) {
        delete current['email'];
        control.setErrors(Object.keys(current).length ? current : null);
      }
      return;
    }

    const trimmed = value.trim();
    if (trimmed && !this.isValidEmail(trimmed)) {
      current['email'] = true;
    } else {
      delete current['email'];
    }

    control.setErrors(Object.keys(current).length ? current : null);
  }

  private isValidEmail(value: string): boolean {
    const email = value.trim();
    if (!email) return true; // vacío: que lo maneje 'required'
    const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return regex.test(email);
  }
}
