import { finalize } from 'rxjs';
import { Component, inject, OnInit, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ModuleHeaderConfig } from '../../../../shared/ui/module-header/interfaces/module-header-interface';
import { CommonModule } from '@angular/common';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { ModuleHeader } from '../../../../shared/ui/module-header/module-header';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatFormFieldModule } from '@angular/material/form-field';
import { InputField } from '../../../../shared/ui/input-field/input-field';
import { BtnsSection } from '../../../../shared/ui/btns-section/btns-section';
import { CatalogsService } from '../../../../shared/services/catalogs.service';
import { ResponsibleService } from '../../services/responsible.service';

const HEADER_CONFIG: ModuleHeaderConfig = {
  modal: true
};

@Component({
  selector: 'app-responsible-modal',
  imports: [CommonModule, MatDatepickerModule, ModuleHeader, MatIconModule, MatFormFieldModule, MatInputModule, ReactiveFormsModule, InputField, BtnsSection, BtnsSection],
  templateUrl: './responsible-modal.html',
  styleUrl: './responsible-modal.scss',
})
export class ResponsibleModal implements OnInit {
  readonly saving = signal(false);

  private readonly supplierService = inject(ResponsibleService);
  readonly data = inject<any>(MAT_DIALOG_DATA);
  private readonly catalogsService = inject(CatalogsService);
  private readonly dialogRef = inject(MatDialogRef<ResponsibleModal>);
  private readonly fb = inject(FormBuilder);
  readonly headerConfig = HEADER_CONFIG;

  form: FormGroup = this.fb.group({
    name: this.fb.control<string | null>(null, { validators: Validators.required }),
    last_name: this.fb.control<string | null>(null),
    phone: this.fb.control<string | null>(null, { validators: Validators.required }),
  });

  ngOnInit() {
    if (this.data?.id) this.form.patchValue(this.data);
  }

  saveData() {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const formData = this.form.value;

    this.saving.set(true);
    this.supplierService.create(formData).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (response) => {
        if (response.success) this.closeModal(true);
      },
      error: (err) => console.error('Error al guardar gastos:', err),
    });
  }

  updateData() {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const formData = this.form.value;

    this.saving.set(true);
    this.supplierService.update(this.data.id, formData).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (response) => {
        if (response.success) this.closeModal(true);
      },
      error: (err) => console.error('Error al editar gastos:', err),
    });
  }

  // ==========================
  //  ACCIONES FOOTER-FILTROS
  // ==========================
  onBtnsSectionAction(action: string) {
    switch (action) {
      case 'cancel':
        this.closeModal();
        break;
    }
  }

  closeModal(saved?: boolean) {
    this.dialogRef.close(!!saved);
  }
}  