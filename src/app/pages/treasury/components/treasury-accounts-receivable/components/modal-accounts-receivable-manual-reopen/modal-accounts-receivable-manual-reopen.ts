import { MatSnackBar } from '@angular/material/snack-bar';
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
  AbstractControl,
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


// =========================================================
// UI
// =========================================================

import {
  ModuleHeader,
} from '../../../../../../shared/ui/module-header/module-header';

import {
  ModuleHeaderConfig,
} from '../../../../../../shared/ui/module-header/interfaces/module-header-interface';

import {
  BtnsSection,
  ModuleFooterAction,
} from '../../../../../../shared/ui/btns-section/btns-section';

import {
  InputField,
} from '../../../../../../shared/ui/input-field/input-field';

import {
  LoadingOverlay,
} from '../../../../../../shared/ui/loading-overlay/loading-overlay';

// =========================================================
// CxC
// =========================================================

import * as entity
  from '../../interfaces/treasury-accounts-receivable.interfaces';

import {
  TreasuryAccountsReceivableService,
} from '../../services/treasury-accounts-receivable.service';


// =========================================================
// CONFIG
// =========================================================

const HEADER_CONFIG:
  ModuleHeaderConfig = {
  modal: true,
};


@Component({
  selector:
    'app-modal-accounts-receivable-manual-reopen',

  standalone:
    true,

  imports: [
    CommonModule,
    ReactiveFormsModule,

    MatIconModule,

    ModuleHeader,
    BtnsSection,
    InputField,
    LoadingOverlay,
  ],

  templateUrl:
    './modal-accounts-receivable-manual-reopen.html',

  styleUrl:
    './modal-accounts-receivable-manual-reopen.scss',
})
export class ModalAccountsReceivableManualReopen {

  // =========================================================
  // INYECCIONES
  // =========================================================

  private readonly snackBar = inject(MatSnackBar);

  readonly data =
    inject<
      entity.TreasuryReceivableManualReopenModalData
    >(
      MAT_DIALOG_DATA,
    );


  private readonly dialogRef =
    inject(
      MatDialogRef<
        ModalAccountsReceivableManualReopen
      >,
    );


  private readonly accountsReceivableService =
    inject(
      TreasuryAccountsReceivableService,
    );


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
  // FORM
  // =========================================================

  readonly form =
    this.fb.group({

      reason:
        this.fb.control<string>(
          '',
          {
            nonNullable: true,

            validators: [
              Validators.required,

              (control: AbstractControl) => {
                const length = String(control.value ?? '').trim().length;
                return length >= 5 ? null : {
                  minlength: { requiredLength: 5, actualLength: length },
                };
              },

              Validators.maxLength(
                500,
              ),
            ],
          },
        ),
    });


  // =========================================================
  // MOVIMIENTO
  // =========================================================

  get movement():
    entity.TreasuryReceivableBankMovementHistoryMovement {

    return this.data.movement;
  }


  get originalAmount():
    number {

    return Number(
      this.movement.amount ??
      0,
    );
  }


  get appliedAmount():
    number {

    return Number(
      this.movement.applied_amount ??
      0,
    );
  }


  get availableAmount():
    number {

    return Number(
      this.movement.available_amount ??
      0,
    );
  }


  get manualClosedAmount():
    number {

    return Number(
      this.movement.manual_closed_amount ??
      0,
    );
  }


  get availableAfterReopen():
    number {

    return Number(
      (
        this.availableAmount +
        this.manualClosedAmount
      ).toFixed(
        2,
      ),
    );
  }


  get referenceDisplay():
    string {

    return (
      this.movement.bank_reference
        ?.trim() ||

      this.movement.receipt_number
        ?.trim() ||

      this.movement.tracking_key
        ?.trim() ||

      `Movimiento ${this.movement.id}`
    );
  }


  get accountDisplay():
    string {

    const alias =
      this.movement
        .bank_account
        ?.alias
        ?.trim();


    const identifier =
      this.movement
        .bank_account
        ?.account_identifier
        ?.trim();


    if (
      alias &&
      identifier
    ) {

      return (
        `${alias} · ${identifier}`
      );
    }


    return (
      alias ||
      identifier ||
      'Sin cuenta'
    );
  }


  get canSave():
    boolean {

    return (
      !this.saving() &&

      this.form.valid &&

      Boolean(
        this.movement?.id,
      ) &&

      this.movement.movement_type === 'inflow' &&
      this.manualClosedAmount > 0 &&

      this.movement.status ===
        'manually_closed'
    );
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


    const reason =
      this.form
        .getRawValue()
        .reason
        .trim();


    if (
      reason.length < 5 ||
      reason.length > 500
    ) {

      this.form
        .markAllAsTouched();

      return;
    }


    const payload:
      entity.TreasuryReceivableManualReopenPayload = {

      reason,
    };


    this.saving.set(
      true,
    );


    this.accountsReceivableService
      .manualReopenBankMovement(
        this.movement.id,
        payload,
      )
      .pipe(

        takeUntilDestroyed(
          this.destroyRef,
        ),

        finalize(
          () => {

            this.saving.set(
              false,
            );
          },
        ),
      )
      .subscribe({

        next: (
          response:
            entity.TreasuryReceivableMovementMutationResponse,
        ) => {

          if (!response?.success) {
            this.snackBar.open(response?.message || 'No se pudo reabrir el movimiento.', '', {
              horizontalPosition: 'end',
              verticalPosition: 'top',
              duration: 5000,
              panelClass: ['snackbar-error'],
            });
            return;
          }


          this.dialogRef.close(
            response,
          );
        },


        error: (
          error:
            unknown,
        ) => {

          console.error(
            'Error al reabrir el movimiento bancario:',
            error,
          );
        },

      });
  }


  // =========================================================
  // FOOTER
  // =========================================================

  onBtnsSectionAction(
    action:
      ModuleFooterAction,
  ): void {

    if (action === 'save') {
      this.saveData();
    } else if (action === 'cancel') {
      this.closeModal();
    }
  }


  closeModal():
    void {

    if (
      this.saving()
    ) {

      return;
    }


    this.dialogRef.close(
      null,
    );
  }


  // =========================================================
  // HELPERS
  // =========================================================

  formatDate(
    value:
      | string
      | null
      | undefined,
  ): string {

    if (
      !value
    ) {

      return '-';
    }


    const date =
      String(
        value,
      ).slice(
        0,
        10,
      );


    const parts =
      date.split(
        '-',
      );


    if (
      parts.length !== 3
    ) {

      return date;
    }


    const [
      year,
      month,
      day,
    ] = parts;


    return (
      `${day}/${month}/${year}`
    );
  }

}
