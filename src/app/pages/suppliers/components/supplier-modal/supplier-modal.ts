import { finalize } from 'rxjs';
import { Component, inject, OnInit, signal } from '@angular/core';
import { SupplierService } from '../../services/supplier.service';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { SupplierResponseDto } from '../../interfaces/supplier-interfaces';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ModuleHeaderConfig } from '../../../../shared/ui/module-header/interfaces/module-header-interface';
import { CommonModule } from '@angular/common';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { ModuleHeader } from '../../../../shared/ui/module-header/module-header';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatFormFieldModule } from '@angular/material/form-field';
import { Autocomplete } from '../../../../shared/ui/autocomplete/autocomplete';
import { InputField } from '../../../../shared/ui/input-field/input-field';
import { BtnsSection } from '../../../../shared/ui/btns-section/btns-section';
import { Catalog } from '../../../../shared/interfaces/general-interfaces';
import { InputSelect } from '../../../../shared/ui/input-select/input-select';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { CatalogsService } from '../../../../shared/services/catalogs.service';

const HEADER_CONFIG: ModuleHeaderConfig = {
  modal: true
};

@Component({
  selector: 'app-supplier-modal',
  imports: [CommonModule, MatDatepickerModule, ModuleHeader, MatIconModule, MatFormFieldModule, MatInputModule, ReactiveFormsModule,
    Autocomplete, InputField, BtnsSection, BtnsSection, InputSelect, MatSlideToggle],
  templateUrl: './supplier-modal.html',
  styleUrl: './supplier-modal.scss',
})
export class SupplierModal implements OnInit {
  readonly saving = signal(false);

  readonly data = inject<SupplierResponseDto>(MAT_DIALOG_DATA);
  private readonly supplierService = inject(SupplierService);
  private readonly catalogsService = inject(CatalogsService);
  private readonly dialogRef = inject(MatDialogRef<SupplierModal>);
  private readonly fb = inject(FormBuilder);
  readonly headerConfig = HEADER_CONFIG;

  form: FormGroup = this.fb.group({
    rfc: this.fb.control<string | null>(null, {
      validators: [
        Validators.required,
        Validators.pattern(/^([A-ZÑ&]{3})(\d{6})([A-Z\d]{3})$|^([A-ZÑ&]{4})(\d{6})([A-Z\d]{3})$/i)
      ],
    }),
    name: this.fb.control<string | null>(null, { validators: Validators.required }),
    area_id: this.fb.control<number | null>(null),
    phone: this.fb.control<string | null>(null),
    email: this.fb.control<string | null>(null),
    will_invoice: this.fb.control<boolean>(false),
    company_name: this.fb.control<string | null>(null),
    address: this.fb.control<string | null>(null),
    days_credit: this.fb.control<number | null>(null),
    contact_name: this.fb.control<string | null>(null),
  });

  catalogArea: Catalog[] = [];

  ngOnInit() {
    console.log(this.data);
    this.loadCatalogs()

    if (this.data?.id) this.form.patchValue({
      ...this.data,
      area_id: this.data?.area?.id
    });
  }

  // ==========================
  //  CARGA DE CATÁLOGOS
  // ==========================
  loadCatalogs() {
    this.catalogsService.areasSuppliersCatalog().subscribe({
      next: (response: Catalog[]) => {
        this.catalogArea = response;
      },
      error: (err) => console.error('Error al cargar estados de gasto:', err),
    });
  }

  saveData() {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const formData = this.form.value;

    console.log(formData);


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
    console.log(formData);
    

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
