import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  signal,
} from '@angular/core';

import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';

/**
 * Acciones posibles que puede disparar el footer:
 * - cancel: cerrar / volver atrás
 * - save: guardar formulario
 * - search: disparar búsqueda de filtros
 * - clean: limpiar filtros
 * - continue: continuar flujo
 * - close: cerrar modal informativo
 */
export type ModuleFooterAction =
  | 'cancel'
  | 'save'
  | 'search'
  | 'clean'
  | 'continue'
  | 'close';

export type ModuleFooterSaveMode = 'legacy' | 'submit' | 'action';

export type ModuleFooterButtonVariant =
  | 'primary'
  | 'danger'
  | 'warning';

@Component({
  selector: 'app-btns-section',
  standalone: true,
  imports: [
    CommonModule,
    MatIconModule,
    MatButtonModule,
  ],
  templateUrl: './btns-section.html',
  styleUrl: './btns-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BtnsSection implements OnDestroy {
  /**
   * Modos disponibles:
   * - save: Cancelar / Guardar
   * - search: Buscar / Limpiar
   * - continue: Cancelar / Continuar
   * - close: Cerrar
   */
  @Input() type: ModuleFooterAction = 'save';

  /**
   * Id del formulario al que se conecta
   * el botón submit.
   */
  @Input() form: string = 'form';

  /**
   * legacy: conserva el comportamiento de los consumidores existentes.
   * submit: guarda únicamente mediante ngSubmit del formulario asociado.
   * action: guarda únicamente mediante el evento action del footer.
   * Los modos explícitos requieren que el formulario bloquee su petición
   * en curso (saveDisabled y una guarda en el método de guardado).
   */
  @Input() saveMode: ModuleFooterSaveMode = 'legacy';

  /**
   * Textos configurables.
   */
  @Input() cancelLabel: string = 'Cancelar';
  @Input() saveLabel: string = 'Guardar';
  @Input() continueLabel: string = 'Continuar';
  @Input() closeLabel: string = 'Cerrar';

  /**
   * Íconos opcionales.
   */
  @Input() saveIcon: string | null = null;
  @Input() continueIcon: string | null = null;

  /**
   * Variantes visuales.
   */
  @Input() saveVariant:
    ModuleFooterButtonVariant = 'primary';

  @Input() continueVariant:
    ModuleFooterButtonVariant = 'primary';

  /**
   * Estados disabled.
   */
  @Input() saveDisabled: boolean = false;
  @Input() cancelDisabled: boolean = false;
  @Input() continueDisabled: boolean = false;
  @Input() closeDisabled: boolean = false;

  /**
   * Bloqueo contra doble clic.
   */
  @Input() preventDoubleClick: boolean = true;
  @Input() doubleClickLockMs: number = 1200;

  /**
   * Configuración de filtros.
   */
  @Input() searchDisabled: boolean = false;
  @Input() showClearButton: boolean = true;
  @Input() hasActiveFilters: boolean = false;
  @Input() hasActiveSearch: boolean = true;

  /**
   * Evento único para todas las acciones.
   */
  @Output()
  action = new EventEmitter<ModuleFooterAction>();

  readonly actionLocked = signal(false);

  private unlockTimeout:
    ReturnType<typeof setTimeout> | null = null;

  ngOnDestroy(): void {
    this.clearUnlockTimeout();
  }

  onSaveClick(event: MouseEvent): void {
    if (this.isActionDisabled('save')) {
      event.preventDefault();
      return;
    }

    if (this.saveMode === 'submit') {
      // El navegador envía el formulario y Angular procesa ngSubmit.
      return;
    }

    if (this.saveMode === 'action') {
      // Conservamos type=submit para que Enter pueda activar el botón,
      // pero evitamos un segundo guardado por el submit nativo.
      event.preventDefault();
    }

    this.emitAction('save');
  }

  emitAction(action: ModuleFooterAction): void {
    if (this.isActionDisabled(action)) {
      return;
    }

    if (this.shouldLockAction(action)) {
      if (this.actionLocked()) {
        return;
      }

      this.actionLocked.set(true);
      this.clearUnlockTimeout();

      this.unlockTimeout = setTimeout(() => {
        this.actionLocked.set(false);
        this.unlockTimeout = null;
      }, this.doubleClickLockMs);
    }

    this.action.emit(action);
  }

  isActionDisabled(
    action: ModuleFooterAction,
  ): boolean {
    switch (action) {
      case 'cancel':
        return this.cancelDisabled;

      case 'save':
        return (
          this.saveDisabled ||
          this.actionLocked()
        );

      case 'continue':
        return (
          this.continueDisabled ||
          this.actionLocked()
        );

      case 'close':
        return this.closeDisabled;

      case 'search':
        return (
          this.searchDisabled ||
          this.isSearchButtonDisabled() ||
          this.actionLocked()
        );

      case 'clean':
        return !this.hasActiveFilters;

      default:
        return false;
    }
  }

  private shouldLockAction(
    action: ModuleFooterAction,
  ): boolean {
    if (action === 'save' && this.saveMode !== 'legacy') {
      // El estado real de la petición sustituye al bloqueo por tiempo.
      return false;
    }

    return (
      this.preventDoubleClick &&
      ['save', 'continue', 'search'].includes(action)
    );
  }

  private isSearchButtonDisabled(): boolean {
    return !this.hasActiveSearch;
  }

  private clearUnlockTimeout(): void {
    if (!this.unlockTimeout) {
      return;
    }

    clearTimeout(this.unlockTimeout);
    this.unlockTimeout = null;
  }
}