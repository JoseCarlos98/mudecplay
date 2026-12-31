import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { MatIconModule } from '@angular/material/icon';
import { EMPTY, Subject, catchError, defer, distinctUntilChanged, finalize, map, switchMap, tap } from 'rxjs';

import { Autocomplete } from '../../../../shared/ui/autocomplete/autocomplete';
import { BtnsSection, ModuleFooterAction } from '../../../../shared/ui/btns-section/btns-section';
import { LoadingOverlay } from '../../../../shared/ui/loading-overlay/loading-overlay';
import { Catalog } from '../../../../shared/interfaces/general-interfaces';
import {
  ProjectAllPreviewPayload,
  ProjectAllReportService,
} from '../../services/project-all-report.service';

interface PdfRequest {
  payload: ProjectAllPreviewPayload;
  download: boolean;
}

@Component({
  selector: 'app-project-all-report',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    Autocomplete,
    BtnsSection,
    LoadingOverlay,
    MatIconModule,
  ],
  templateUrl: './project-all-report.html',
  styleUrl: './project-all-report.scss',
})
export class ProjectAllReport implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly reportService = inject(ProjectAllReportService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroyRef = inject(DestroyRef);

  readonly loadingProjects = signal(false);
  readonly loadingPreview = signal(false);
  readonly errorPreview = signal<string | null>(null);
  readonly pdfUrl = signal<SafeResourceUrl | null>(null);

  projects: Catalog[] = [];

  private readonly requests$ = new Subject<PdfRequest | null>();
  private lastObjectUrl: string | null = null;
  private lastGeneratedProjectId: number | null = null;

  readonly formFilters = this.fb.group({
    projectId: this.fb.control<number | string | null>(null, {
      validators: [Validators.required],
    }),
  });

  ngOnInit(): void {
    // Un único flujo de generación para vista previa y descarga.
    // Al invalidar la selección, switchMap cancela la petición anterior.
    this.requests$.pipe(
      switchMap(request => {
        if (!request) {
          this.loadingPreview.set(false);
          return EMPTY;
        }

        this.loadingPreview.set(true);
        return defer(() => this.reportService.preview(request.payload)).pipe(
          tap(blob => {
            // Defensa adicional: nunca publicar/descargar un proyecto que
            // ya no coincide con la selección actual.
            if (this.buildPayloadOrNull()?.projectId !== request.payload.projectId) return;
            const url = this.setPdfBlob(blob, request.payload.projectId);
            if (request.download) this.forceDownload(url);
          }),
          catchError(error => {
            // Conservar el mensaje de error del reporte financiero, sin dejar
            // visible o descargable un documento anterior.
            console.error('[REPORTES] Error generando Reporte ALL:', error);
            this.revokeObjectUrl();
            this.errorPreview.set(request.download
              ? 'No se pudo generar el PDF.'
              : 'No se pudo generar el reporte.');
            return EMPTY;
          }),
          finalize(() => this.loadingPreview.set(false)),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe();

    this.formFilters.controls.projectId.valueChanges.pipe(
      map(value => this.parseProjectId(value)),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => this.invalidatePreview());

    this.loadProjects();
  }

  ngOnDestroy(): void {
    // Cancela incluso si la destrucción sucede durante una descarga.
    this.invalidatePreview();
  }

  private loadProjects(): void {
    this.loadingProjects.set(true);
    this.reportService.getProjects().pipe(
      finalize(() => this.loadingProjects.set(false)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: response => {
        this.projects = response ?? [];
      },
      error: error => {
        console.error('[REPORTES] Error cargando proyectos:', error);
        this.projects = [];
      },
    });
  }

  get hasActiveFilters(): boolean {
    const control = this.formFilters.controls.projectId;
    return control.value !== null || control.dirty;
  }

  get hasActiveSearch(): boolean {
    return !this.loadingProjects() && this.buildPayloadOrNull() !== null;
  }

  onBtnsSectionAction(action: ModuleFooterAction): void {
    if (action === 'search') {
      this.requestPdf(false);
    } else if (action === 'clean') {
      this.clear();
    }
  }

  downloadPdf(): void {
    this.requestPdf(true);
  }

  private requestPdf(download: boolean): void {
    if (this.loadingPreview() || this.loadingProjects()) return;

    const payload = this.buildPayloadOrNull();
    if (!payload) {
      this.formFilters.markAllAsTouched();
      return;
    }

    // Descargar exactamente el documento que está visible, sin volver a
    // generarlo. Si aún no hay vista previa, generar y descargar a la vez.
    if (
      download &&
      this.lastObjectUrl &&
      this.pdfUrl() &&
      this.lastGeneratedProjectId === payload.projectId
    ) {
      this.forceDownload(this.lastObjectUrl);
      return;
    }

    // Buscar siempre genera información nueva, incluso para el mismo
    // proyecto. Si falla, no queda un documento anterior bajo su filtro.
    this.revokeObjectUrl();
    this.errorPreview.set(null);
    this.requests$.next({ payload, download });
  }

  private parseProjectId(value: number | string | null): number | null {
    if (value === null || value === '') return null;
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }

  private buildPayloadOrNull(): ProjectAllPreviewPayload | null {
    const projectId = this.parseProjectId(this.formFilters.controls.projectId.value);
    // Autocomplete requiere una selección del catálogo; tampoco se aceptan
    // IDs inexistentes ni valores fraccionarios.
    if (projectId === null || !this.projects.some(project => Number(project.id) === projectId)) {
      return null;
    }
    return { projectId };
  }

  private setPdfBlob(blob: Blob, projectId: number): string {
    this.revokeObjectUrl();

    const url = URL.createObjectURL(blob);
    this.lastObjectUrl = url;
    this.lastGeneratedProjectId = projectId;
    this.pdfUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));
    return url;
  }

  private forceDownload(url: string): void {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'reporte-financiero-proyecto.pdf';
    document.body.appendChild(anchor);
    try {
      anchor.click();
    } finally {
      anchor.remove();
    }
  }

  private revokeObjectUrl(): void {
    // Primero retirar el iframe, después liberar la URL del Blob.
    this.pdfUrl.set(null);
    if (this.lastObjectUrl) URL.revokeObjectURL(this.lastObjectUrl);
    this.lastObjectUrl = null;
    this.lastGeneratedProjectId = null;
  }

  private invalidatePreview(): void {
    this.requests$.next(null);
    this.revokeObjectUrl();
    this.errorPreview.set(null);
  }

  private clear(): void {
    this.formFilters.reset({ projectId: null });
    this.invalidatePreview();
  }
}
