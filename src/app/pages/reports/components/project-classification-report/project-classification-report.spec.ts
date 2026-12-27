import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { ProjectClassificationReport } from './project-classification-report';
import {
  ProjectClassificationPreviewPayload,
  ProjectClassificationReportService,
} from '../../services/project-classification-report.service';

describe('ProjectClassificationReport', () => {
  let fixture: ComponentFixture<ProjectClassificationReport>;
  let component: ProjectClassificationReport;
  let requests: { payload: ProjectClassificationPreviewPayload; result: Subject<Blob> }[];
  let destroyed: boolean;

  beforeEach(async () => {
    requests = [];
    destroyed = false;
    await TestBed.configureTestingModule({
      imports: [ProjectClassificationReport],
      providers: [{
        provide: ProjectClassificationReportService,
        useValue: {
          getProjects: () => of([{ id: 1, name: 'Proyecto A' }, { id: 2, name: 'Proyecto B' }]),
          preview: (payload: ProjectClassificationPreviewPayload) => {
            const result = new Subject<Blob>();
            requests.push({ payload, result });
            return result.asObservable();
          },
        },
      }],
    }).overrideComponent(ProjectClassificationReport, { set: { template: '' } }).compileComponents();

    fixture = TestBed.createComponent(ProjectClassificationReport);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    if (!destroyed) fixture.destroy();
  });

  const pdf = () => new Blob(['%PDF-1.4'], { type: 'application/pdf' });
  function select(id: number | string | null): void {
    component.formFilters.controls.projectId.setValue(id);
  }

  function finish(index: number): void {
    requests[index].result.next(pdf());
    requests[index].result.complete();
  }

  it('requires a valid selection from the project catalog', () => {
    expect(component.hasActiveSearch).toBe(false);
    for (const invalid of ['texto', 1.5, 0, 999]) {
      select(invalid);
      component.onBtnsSectionAction('search');
      expect(component.hasActiveSearch).toBe(false);
    }
    expect(requests.length).toBe(0);
    select('1');
    expect(component.hasActiveSearch).toBe(true);
    component.onBtnsSectionAction('search');
    expect(requests[0].payload.projectId).toBe(1);
  });

  it('cancels a pending PDF when the project changes or is cleared', () => {
    select(1);
    component.onBtnsSectionAction('search');
    expect(component.loadingPreview()).toBe(true);

    select(2);
    expect(component.loadingPreview()).toBe(false);
    expect(component.pdfUrl()).toBeNull();
    component.onBtnsSectionAction('search');
    finish(0);
    expect(component.loadingPreview()).toBe(true);
    expect(component.pdfUrl()).toBeNull();
    finish(1);
    expect(component.pdfUrl()).not.toBeNull();

    component.onBtnsSectionAction('clean');
    expect(component.formFilters.controls.projectId.value).toBeNull();
    expect(component.pdfUrl()).toBeNull();

    select(1);
    component.onBtnsSectionAction('search');
    component.onBtnsSectionAction('clean');
    finish(2);
    expect(component.pdfUrl()).toBeNull();
    expect(component.loadingPreview()).toBe(false);
  });

  it('downloads exactly the visible PDF and refreshes only on search', () => {
    select(1);
    component.onBtnsSectionAction('search');
    finish(0);
    const visible = component.pdfUrl();
    // Evitar una descarga física durante la prueba.
    const downloads: string[] = [];
    const original = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      downloads.push(this.href);
    };
    try {
      component.downloadPdf();
      expect(requests.length).toBe(1);
      expect(downloads.length).toBe(1);
      expect(component.pdfUrl()).toBe(visible);

      select(2);
      expect(component.pdfUrl()).toBeNull();
      component.downloadPdf();
      expect(requests[1].payload.projectId).toBe(2);
      finish(1);
      expect(downloads.length).toBe(2);
      expect(downloads[1]).not.toBe(downloads[0]);

      component.onBtnsSectionAction('search');
      expect(requests.length).toBe(3);
      expect(component.pdfUrl()).toBeNull();
      finish(2);
      expect(downloads.length).toBe(2);
    } finally {
      HTMLAnchorElement.prototype.click = original;
    }
  });

  it('allows retry after an error and cancels pending requests on destroy', () => {
    select(1);
    component.onBtnsSectionAction('search');
    finish(0);
    component.onBtnsSectionAction('search');
    requests[1].result.error(new Error('simulated network error'));
    expect(component.pdfUrl()).toBeNull();
    expect(component.loadingPreview()).toBe(false);
    component.onBtnsSectionAction('search');
    expect(requests.length).toBe(3);

    fixture.destroy();
    destroyed = true;
    finish(2);
    expect(component.pdfUrl()).toBeNull();
    expect(component.loadingPreview()).toBe(false);
  });
});
