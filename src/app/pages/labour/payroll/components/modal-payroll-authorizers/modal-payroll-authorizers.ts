import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { finalize, take } from 'rxjs';

import { ModuleHeader } from '../../../../../shared/ui/module-header/module-header';
import { ModuleHeaderConfig } from '../../../../../shared/ui/module-header/interfaces/module-header-interface';
import { Autocomplete } from '../../../../../shared/ui/autocomplete/autocomplete';
import { BtnsSection } from '../../../../../shared/ui/btns-section/btns-section';
import { DialogService } from '../../../../../shared/services/dialog.service';
import { Catalog } from '../../../../../shared/interfaces/general-interfaces';
import { CatalogsService } from '../../../../../shared/services/catalogs.service';
import { AuthService } from '../../../../../auth/services/auth.service';
import { PayrollService } from '../../services/payroll.service';
import { PayrollAuthorizerDto } from '../../interfaces/payroll-interfaces';

@Component({
  selector: 'app-modal-payroll-authorizers',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatButtonModule, MatIconModule, MatTooltipModule,
    ModuleHeader, Autocomplete, BtnsSection],
  templateUrl: './modal-payroll-authorizers.html',
  styleUrl: './modal-payroll-authorizers.scss',
})
export class ModalPayrollAuthorizers implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly dialogRef = inject(MatDialogRef<ModalPayrollAuthorizers>);
  private readonly service = inject(PayrollService);
  private readonly dialogs = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly catalogs = inject(CatalogsService);
  // Consultar el mismo catálogo sin caché local: sus candidatos cambian
  // al agregar o quitar empleados en este mismo modal.
  readonly searchAuthorizerCandidates = (term: string) =>
    this.catalogs.payrollAuthorizerCandidatesCatalog(term);
  readonly headerConfig: ModuleHeaderConfig = {
    modal: true,
    help: {
      title: 'Catálogo de autorizadores',
      message: 'Solo Administración general puede agregar o quitar autorizadores.',
      items: [
        'Selecciona empleados que todavía no estén en el catálogo.',
        'El usuario que registra la autorización se identifica por separado del empleado autorizador.',
        'Quitar un empleado lo retira de las próximas selecciones del catálogo.',
      ],
      kind: 'info',
    },
  };
  readonly form = this.fb.group({
    employee_id: this.fb.control<Catalog | number | string | null>(null, Validators.required),
  });
  authorizers: PayrollAuthorizerDto[] = [];
  loading = false;
  saving = false;
  saved = false;
  loadFailed = false;

  ngOnInit(): void {
    if (!this.auth.hasRole('ADMIN_GENERAL')) { this.dialogRef.close(false); return; }
    this.loadAuthorizers();
  }

  loadAuthorizers(): void {
    if (this.loading || this.saving) return;
    this.loading = true;
    this.loadFailed = false;
    this.service.getPayrollAuthorizers().pipe(
      take(1), takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.loading = false; }),
    ).subscribe({
      next: rows => { this.authorizers = rows; },
      error: error => {
        this.loadFailed = true;
        console.error('Error al consultar autorizadores de nómina:', error);
      },
    });
  }

  onBtnsSectionAction(action: string): void {
    if (action === 'save') this.saveData();
    if (action === 'cancel') this.closeModal();
  }

  saveData(): void {
    if (this.loading || this.saving || this.loadFailed || !this.auth.hasRole('ADMIN_GENERAL')) return;
    const employeeId = this.getCatalogId(this.form.getRawValue().employee_id);
    if (this.form.invalid || employeeId === null) {
      if (employeeId === null) this.form.controls.employee_id.setErrors({ required: true });
      this.form.markAllAsTouched();
      return;
    }
    this.saving = true;
    this.service.createPayrollAuthorizer({ employee_id: employeeId }).pipe(
      take(1), takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.saving = false; }),
    ).subscribe({
      next: response => {
        this.saved = true;
        this.authorizers = [
          ...this.authorizers.filter(row => row.id !== response.data.id), response.data,
        ].sort((a, b) => a.employee_name.localeCompare(b.employee_name));
        this.form.reset({ employee_id: null });
      },
      error: error => console.error('Error al guardar autorizador de nómina:', error),
    });
  }

  deactivateAuthorizer(row: PayrollAuthorizerDto): void {
    if (this.loading || this.saving || this.loadFailed || !row?.id || !this.auth.hasRole('ADMIN_GENERAL')) return;
    this.dialogs.confirm({
      title: 'Quitar autorizador',
      message: `¿Quieres quitar a ${row.employee_name} del catálogo de autorizadores de nómina?`,
      confirmText: 'Sí, quitar', cancelText: 'Cancelar',
    }).pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (!confirmed || this.saving || this.loading) return;
      this.saving = true;
      this.service.deactivatePayrollAuthorizer(row.id).pipe(
        take(1), takeUntilDestroyed(this.destroyRef),
        finalize(() => { this.saving = false; }),
      ).subscribe({
        next: () => {
          this.saved = true;
          this.authorizers = this.authorizers.filter(item => item.id !== row.id);
          this.form.reset({ employee_id: null });
        },
        error: error => console.error('Error al desactivar autorizador de nómina:', error),
      });
    });
  }

  closeModal(): void { if (!this.saving) this.dialogRef.close(this.saved); }

  private getCatalogId(value: Catalog | number | string | null): number | null {
    const id = Number(typeof value === 'object' && value !== null ? value.id : value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }
}
