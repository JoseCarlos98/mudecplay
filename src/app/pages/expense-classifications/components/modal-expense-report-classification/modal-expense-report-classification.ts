import {
  CommonModule,
} from '@angular/common';

import {
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';

import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';

import {
  MAT_DIALOG_DATA,
  MatDialogRef,
} from '@angular/material/dialog';

import {
  MatIconModule,
} from '@angular/material/icon';

import {
  takeUntilDestroyed,
} from '@angular/core/rxjs-interop';

import {
  finalize,
} from 'rxjs';

// UI compartida
import {
  ModuleHeader,
} from '../../../../shared/ui/module-header/module-header';

import {
  ModuleHeaderConfig,
} from '../../../../shared/ui/module-header/interfaces/module-header-interface';

import {
  BtnsSection,
  ModuleFooterAction,
} from '../../../../shared/ui/btns-section/btns-section';

import {
  InputField,
} from '../../../../shared/ui/input-field/input-field';

import { MatSnackBar } from '@angular/material/snack-bar';

// Helpers
import {
  normalizeTextOnBlur,
} from '../../../../shared/helpers/general-helpers';

// Módulo
import * as entity
  from '../../interfaces/expense-classifications.interfaces';

import {
  ExpenseClassificationsService,
} from '../../services/expense-classifications.service';


// =========================================================
// CONFIGURACIÓN
// =========================================================

const HEADER_CONFIG:
  ModuleHeaderConfig = {
    modal: true,
    help: {
      title: 'Clasificación para reportes',
      message: 'Agrupa conceptos equivalentes de gastos y órdenes de compra bajo una misma categoría.',
      items: [
        'Crear una clasificación no homologa conceptos automáticamente.',
        'Cambiar el nombre conserva las homologaciones existentes y sus importes.',
      ],
      kind: 'info',
    },
  };


// =========================================================
// COMPONENTE
// =========================================================

@Component({
  selector:
    'app-modal-expense-report-classification',

  standalone: true,

  imports: [
    CommonModule,
    ReactiveFormsModule,

    MatIconModule,

    ModuleHeader,
    BtnsSection,
    InputField,
  ],

  templateUrl:
    './modal-expense-report-classification.html',

  styleUrl:
    './modal-expense-report-classification.scss',
})
export class ModalExpenseReportClassification {

  // =========================================================
  // INYECCIONES
  // =========================================================

  readonly data =
    inject<
      entity.ExpenseReportClassificationModalData
    >(
      MAT_DIALOG_DATA,
    );


  private readonly dialogRef =
    inject(
      MatDialogRef<
        ModalExpenseReportClassification
      >,
    );


  private readonly service =
    inject(
      ExpenseClassificationsService,
    );


  private readonly snackBar = inject(MatSnackBar);


  private readonly fb =
    inject(
      FormBuilder,
    );


  private readonly destroyRef =
    inject(
      DestroyRef,
    );


  // =========================================================
  // UI
  // =========================================================

  readonly headerConfig =
    HEADER_CONFIG;


  readonly saving =
    signal(
      false,
    );


  // =========================================================
  // MODO
  // =========================================================

  get isCreateMode():
    boolean {

    return (
      this.data.mode ===
      'create'
    );
  }


  get modalTitle():
    string {

    return this.isCreateMode
      ? 'Nueva clasificación'
      : 'Editar clasificación';
  }


  get saveLabel():
    string {

    return this.isCreateMode
      ? 'Crear clasificación'
      : 'Guardar cambios';
  }


  get loadingText(): string {
    return this.isCreateMode ? 'Creando…' : 'Guardando…';
  }


  // =========================================================
  // FORMULARIO
  // =========================================================

  readonly form =
    this.fb.group({
      name:
        this.fb.control<string>(
          this.getInitialName(),
          {
            nonNullable: true,

            validators: [
              Validators.required,

              Validators.maxLength(
                120,
              ),
            ],
          },
        ),
    });


  // =========================================================
  // VALIDACIÓN
  // =========================================================

  get canSave():
    boolean {

    if (
      this.saving() ||
      this.form.invalid
    ) {
      return false;
    }


    const name =
      this.getNormalizedName();

    if (!name) {
      return false;
    }


    /*
     * Si estamos editando y el nombre
     * quedó exactamente igual,
     * no hacemos una llamada innecesaria.
     */
    if (
      !this.isCreateMode &&
      name ===
        this.getOriginalNormalizedName()
    ) {
      return false;
    }


    return true;
  }


  // =========================================================
  // GUARDAR
  // =========================================================

  saveData():
    void {

    if (
      this.saving() ||
      !this.canSave
    ) {

      this.form
        .markAllAsTouched();

      return;
    }


    const name =
      this.getNormalizedName();


    /*
     * Dejamos también normalizado
     * el valor visible del formulario.
     */
    this.form.controls.name
      .setValue(
        name,
        {
          emitEvent: false,
        },
      );


    if (
      this.isCreateMode
    ) {

      this.createClassification(
        name,
      );

      return;
    }


    this.updateClassification(
      name,
    );
  }


  // =========================================================
  // CREAR
  // =========================================================

  private createClassification(
    name:
      string,
  ): void {

    const payload:
      entity.CreateExpenseReportClassificationPayload = {
        name,
      };


    this.saving
      .set(
        true,
      );


    this.service
      .createClassification(
        payload,
      )
      .pipe(
        takeUntilDestroyed(
          this.destroyRef,
        ),

        finalize(
          () =>
            this.saving
              .set(
                false,
              ),
        ),
      )
      .subscribe({
        next: (
          response,
        ) => {

          /*
           * Regresamos la clasificación creada
           * al componente principal.
           */
          this.dialogRef
            .close(
              response,
            );
        },

        error: (error: unknown) => {
          // El interceptor HTTP muestra el error en el toast.
          // No abrir un segundo modal encima del formulario.
          console.error('Error creando clasificación de gasto:', error);
        },
      });
  }


  // =========================================================
  // EDITAR
  // =========================================================

  private updateClassification(
    name:
      string,
  ): void {

    const classificationId =
      this.data
        .classification
        ?.id;


    if (
      !classificationId
    ) {

      this.showError(
        'No se encontró la clasificación que se desea editar.',
      );

      return;
    }


    const payload:
      entity.UpdateExpenseReportClassificationPayload = {
        name,
      };


    this.saving
      .set(
        true,
      );


    this.service
      .updateClassification(
        classificationId,
        payload,
      )
      .pipe(
        takeUntilDestroyed(
          this.destroyRef,
        ),

        finalize(
          () =>
            this.saving
              .set(
                false,
              ),
        ),
      )
      .subscribe({
        next: (
          response,
        ) => {

          this.dialogRef
            .close(
              response,
            );
        },

        error: (error: unknown) => {
          // El interceptor HTTP muestra el error en el toast.
          console.error('Error actualizando clasificación de gasto:', error);
        },
      });
  }


  // =========================================================
  // BTN SECTION
  // =========================================================

  onBtnsSectionAction(
    action:
      ModuleFooterAction,
  ): void {

    switch (
      action
    ) {

      case 'cancel':
        this.closeModal();
        break;

      default:
        break;
    }
  }


  // =========================================================
  // MODAL
  // =========================================================

  closeModal():
    void {

    if (
      this.saving()
    ) {
      return;
    }


    this.dialogRef
      .close(
        null,
      );
  }


  // =========================================================
  // HELPERS
  // =========================================================

  private getInitialName():
    string {

    return (
      this.data
        .classification
        ?.name ??
      ''
    );
  }


  private getNormalizedName():
    string {

    return normalizeTextOnBlur(
      this.form.controls
        .name
        .value,
    );
  }


  private getOriginalNormalizedName():
    string {

    return normalizeTextOnBlur(
      this.data
        .classification
        ?.name ??
      '',
    );
  }


  private showError(message: string): void {
    // Validación local: no hay petición HTTP que dispare el interceptor.
    this.snackBar.open(message, '', {
      horizontalPosition: 'end',
      verticalPosition: 'top',
      duration: 6000,
      panelClass: ['snackbar-error'],
    });
  }
}
