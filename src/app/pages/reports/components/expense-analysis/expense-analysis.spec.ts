import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { ExpenseAnalysis } from './expense-analysis';
import { ExpenseAnalysisService } from '../../services/expense-analysis.service';
import { ExpenseClassificationsService } from '../../../expense-classifications/services/expense-classifications.service';
import { ExpenseAnalysisFilters, ExpenseAnalysisResponse } from '../../interfaces/reports-interfaces';

const STATE_KEY = 'mudecplay.reports.expense-analysis.state.v1';

function report(amount: number): ExpenseAnalysisResponse {
  return {
    summary: { expenseAmount: amount, paidAmount: 0, cxpBalance: 0, purchaseOrderCommitment: 0 },
    breakdown: [],
    rows: [],
    pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
  };
}

describe('ExpenseAnalysis', () => {
  let component: ExpenseAnalysis;
  let fixture: ComponentFixture<ExpenseAnalysis>;
  let requests: { filters: ExpenseAnalysisFilters; response: Subject<ExpenseAnalysisResponse> }[];
  let exports: { filters: ExpenseAnalysisFilters; response: Subject<Blob> }[];
  let previousState: string | null;

  beforeEach(async () => {
    previousState = localStorage.getItem(STATE_KEY);
    localStorage.removeItem(STATE_KEY);
    requests = [];
    exports = [];
    await TestBed.configureTestingModule({
      imports: [ExpenseAnalysis],
      providers: [
        { provide: ExpenseAnalysisService, useValue: {
          getExpenseAnalysisData: (filters: ExpenseAnalysisFilters) => {
            const response = new Subject<ExpenseAnalysisResponse>();
            requests.push({ filters, response });
            return response.asObservable();
          },
          exportExpenseAnalysisExcel: (filters: ExpenseAnalysisFilters) => {
            const response = new Subject<Blob>();
            exports.push({ filters, response });
            return response.asObservable();
          },
        } },
        { provide: ExpenseClassificationsService, useValue: {
          getClassifications: () => of([{ id: 1, name: 'Combustibles' }, { id: 2, name: 'Herraje' }]),
          getGroups: () => of([
            { id: 10, name: 'Gasolina', classification: { id: 1 } },
            { id: 20, name: 'Clavos', classification: { id: 2 } },
          ]),
        } },
      ],
    }).overrideComponent(ExpenseAnalysis, { set: { template: '' } }).compileComponents();
    fixture = TestBed.createComponent(ExpenseAnalysis);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    fixture.destroy();
    if (previousState === null) localStorage.removeItem(STATE_KEY);
    else localStorage.setItem(STATE_KEY, previousState);
  });

  function finish(index: number, amount: number): void {
    requests[index].response.next(report(amount));
    requests[index].response.complete();
  }

  it('cancels outdated requests immediately and only accepts the latest response', fakeAsync(() => {
    fixture.detectChanges();
    tick(0);
    component.filtersForm.controls.search.setValue('nuevo');
    requests[0].response.next(report(999));
    requests[0].response.complete();
    expect(component.response()).toBeNull();
    expect(component.canExport).toBe(false);
    expect(component.loading()).toBe(true);
    tick(499);
    expect(requests.length).toBe(1);
    tick(1);
    expect(requests[1].filters.search).toBe('nuevo');
    finish(1, 20);
    expect(component.summary().expenseAmount).toBe(20);
    expect(component.canExport).toBe(true);
  }));

  it('updates dependent groups synchronously and resolves incompatible filters', fakeAsync(() => {
    fixture.detectChanges();
    tick(0);
    finish(0, 10);
    const controls = component.filtersForm.controls;
    controls.classificationId.setValue(1);
    expect(component.groupOptions().map(option => option.id)).toEqual([10]);
    controls.groupId.setValue(10);
    controls.classificationId.setValue(2);
    expect(controls.groupId.value).toBeNull();
    expect(component.groupOptions().map(option => option.id)).toEqual([20]);
    controls.classificationState.setValue('unclassified');
    expect(controls.classificationId.value).toBeNull();
    expect(controls.groupState.value).toBe('');
    tick(500);
    expect(requests.length).toBe(2);
    expect(requests[1].filters.classificationState).toBe('unclassified');
    expect(requests[1].filters.groupId).toBeUndefined();
    finish(1, 5);
  }));

  it('blocks export during drafts/errors and retries with the shared search action', fakeAsync(() => {
    fixture.detectChanges();
    tick(0);
    finish(0, 10);
    component.exportExcel();
    expect(exports.length).toBe(1);
    expect(exports[0].filters.page).toBeUndefined();
    component.filtersForm.controls.projectId.setValue('12');
    expect(component.awaitingFilters()).toBe(true);
    expect(component.exporting()).toBe(false);
    expect(component.canExport).toBe(false);
    tick(500);
    expect(requests.length).toBe(1);
    component.onAutocompleteSelected('projectId', { id: 12, name: 'Proyecto' });
    tick(0);
    expect(requests[1].filters.projectId).toBe(12);
    requests[1].response.error(new Error('network'));
    expect(component.response()).toBeNull();
    expect(component.canExport).toBe(false);
    component.onFilterAction('search');
    tick(0);
    finish(2, 40);
    expect(component.canExport).toBe(true);
    component.exportExcel();
    expect(exports[1].filters.projectId).toBe(12);
    expect(exports[1].filters.page).toBeUndefined();
    exports[1].response.complete();
  }));
});
