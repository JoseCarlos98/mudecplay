import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnDestroy, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { finalize, Subscription } from 'rxjs';
import { MatIcon } from '@angular/material/icon';

import { InputSelect } from '../../../../shared/ui/input-select/input-select';
import { BtnsSection } from '../../../../shared/ui/btns-section/btns-section';
import { LoadingOverlay } from '../../../../shared/ui/loading-overlay/loading-overlay';
import { Catalog } from '../../../../shared/interfaces/general-interfaces';
import { ReportsApiService } from '../../services/reports-api.service';
type EmployeeIntegralFilters = {employeeId: number; year: number};

@Component({
  selector: 'app-employee-integral-report',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule, InputSelect,
    BtnsSection, LoadingOverlay, MatIcon,
  ],
  templateUrl: './employee-integral-report.html',
  styleUrl: './employee-integral-report.scss',
})
export class EmployeeIntegralReport implements OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(ReportsApiService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroyRef = inject(DestroyRef);

  private readonly currentYear = Number(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric'}).format(new Date()));
  readonly yearsCatalog: Catalog[] = Array.from({length:this.currentYear-1899},(_,i)=>({id:this.currentYear-i,name:String(this.currentYear-i)}));
  readonly formFilters = this.fb.group({
    employeeId: this.fb.control<number | null>(null),
    year: this.fb.control<number | null>(this.currentYear),
  });

  employeesCatalog: Catalog[] = [];
  readonly loadingCatalog = signal(false);
  readonly loadingPreview = signal(false);
  readonly errorPreview = signal<string | null>(null);
  readonly pdfUrl = signal<SafeResourceUrl | null>(null);

  private lastObjectUrl: string | null = null;
  private lastGeneratedFilters: string | null = null;
  private request: Subscription | null = null;

  get hasActiveSearch(): boolean {
    return !this.loadingCatalog() && this.buildPayloadOrNull() !== null;
  }


  constructor() {
    this.loadEmployeesCatalog();

    this.formFilters.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.request?.unsubscribe();
        this.request = null;

        this.loadingPreview.set(false);
        this.errorPreview.set(null);
        this.clearPdf();
      });
  }

  private loadEmployeesCatalog(): void {
    this.loadingCatalog.set(true);
    this.api.getEmployeeIntegralCatalog()
      .pipe(finalize(() => this.loadingCatalog.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (employees) => { this.employeesCatalog = employees ?? []; },
        error: (err) => {
          console.error('[REPORTES] Catálogo trabajadores:', err);
          this.errorPreview.set('No se pudo cargar el catálogo de trabajadores.');
        },
      });
  }

  onBtnsSectionAction(action: string): void {
    if (action === 'search') this.preview();
    if (action === 'clean') {
      this.formFilters.reset({ employeeId: null, year: this.currentYear });
    }
  }

  get hasActiveFilters(): boolean {
    return this.formFilters.controls.employeeId.value != null || Number(this.formFilters.controls.year.value) !== this.currentYear;
  }

  private buildPayloadOrNull(): EmployeeIntegralFilters | null {
    const employeeId = Number(this.formFilters.controls.employeeId.value);
    const year = Number(this.formFilters.controls.year.value);
    return Number.isSafeInteger(employeeId) && employeeId > 0 && Number.isInteger(year) && year >= 1900 && year <= this.currentYear ? {employeeId,year} : null;
  }
  private getFiltersKey(payload: EmployeeIntegralFilters): string {
    return `${payload.employeeId}|${payload.year}`;
  }

  private validatePdf(blob: Blob): boolean {
    if (blob.size <= 0 || !blob.type.toLowerCase().includes('pdf')) {
      this.errorPreview.set('El servidor no devolvió un PDF válido.');
      return false;
    }
    return true;
  }

  preview(): void {
    if (this.loadingPreview() || this.loadingCatalog()) return;
    const payload = this.buildPayloadOrNull();
    if (!payload) {
      this.formFilters.markAllAsTouched();
      this.errorPreview.set('Selecciona un trabajador y un año válido.');
      return;
    }
    // Una nueva generación reemplaza la vista anterior, incluso si falla.
    this.clearPdf();
    this.errorPreview.set(null);
    this.loadingPreview.set(true);
    this.request = this.api.previewEmployeeIntegralReport(payload)
      .pipe(finalize(() => this.loadingPreview.set(false)))
      .subscribe({
        next: (blob) => {
          if (this.validatePdf(blob)) this.setPdfBlob(blob, this.getFiltersKey(payload));
        },
        error: (err) => {
          console.error('[REPORTES] Reporte integral por trabajador:', err);
          this.errorPreview.set('No se pudo generar el reporte integral por trabajador.');
        },
      });
  }

  downloadPdf(): void {
    if (this.loadingPreview() || this.loadingCatalog()) return;
    const payload = this.buildPayloadOrNull();
    if (!payload) {
      this.errorPreview.set('Selecciona un trabajador y un año válido.');
      return;
    }
    const key = this.getFiltersKey(payload);
    if (this.lastObjectUrl && this.lastGeneratedFilters === key) {
      this.forceDownload(this.lastObjectUrl);
      return;
    }
    // Una nueva generación reemplaza la vista anterior, incluso si falla.
    this.clearPdf();
    this.errorPreview.set(null);
    this.loadingPreview.set(true);
    this.request = this.api.previewEmployeeIntegralReport(payload)
      .pipe(finalize(() => this.loadingPreview.set(false)))
      .subscribe({
        next: (blob) => {
          if (!this.validatePdf(blob)) return;
          this.setPdfBlob(blob, key);
          if (this.lastObjectUrl) this.forceDownload(this.lastObjectUrl);
        },
        error: (err) => {
          console.error('[REPORTES] Descarga reporte integral:', err);
          this.errorPreview.set('No se pudo descargar el reporte.');
        },
      });
  }

  downloadCsv(): void {
    const payload=this.buildPayloadOrNull();
    if (!payload || this.loadingPreview() || this.loadingCatalog()) return;
    this.errorPreview.set(null);
    this.loadingPreview.set(true);
    this.request=this.api.exportEmployeeIntegralCsv(payload).pipe(finalize(()=>this.loadingPreview.set(false))).subscribe({
      next: blob=>{
        if(!blob.size || !blob.type.toLowerCase().includes('csv')) {this.errorPreview.set('No se recibió un CSV válido.');return;}
        const url=URL.createObjectURL(blob);
        const anchor=document.createElement('a');anchor.href=url;anchor.download=`reporte-trabajador-${payload.employeeId}-${payload.year}.csv`;
        document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
      },error:()=>this.errorPreview.set('No se pudo descargar el reporte CSV.'),
    });
  }

  private setPdfBlob(blob: Blob, key: string): void {
    this.clearPdf();
    this.lastObjectUrl = URL.createObjectURL(blob);
    this.lastGeneratedFilters = key;
    this.pdfUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.lastObjectUrl));
  }

  private clearPdf(): void {
    this.pdfUrl.set(null);
    if (this.lastObjectUrl) URL.revokeObjectURL(this.lastObjectUrl);
    this.lastObjectUrl = null;
    this.lastGeneratedFilters = null;
  }

  private forceDownload(url: string): void {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'reporte-integral-trabajador.pdf';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
    this.clearPdf();
  }
}
