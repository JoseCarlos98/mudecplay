import { AuthService } from '../../auth/services/auth.service';
import type { DataTableActionPopover } from '../../shared/ui/data-table/interfaces/table-interfaces';
import { EmployeeIntegralReport } from './components/employee-integral-report/employee-integral-report';

import { CommonModule } from '@angular/common';

import {
  Component,
  signal,
  inject,
} from '@angular/core';

import {
  PageTab,
  PageTabsComponent,
} from '../../shared/ui/page-tabs/page-tabs';

import {
  ProjectAllReport,
} from './components/project-all-report/project-all-report';

import {
  ProjectClassificationReport,
} from './components/project-classification-report/project-classification-report';

import {
  ExpenseAnalysis,
} from './components/expense-analysis/expense-analysis';

import {
  AttendanceReport,
} from './components/attendance-report/attendance-report';
import { LaborHoursReport } from './components/labor-hours-report/labor-hours-report';


type ReportsSection =
  | 'project_all'
  | 'project_classification'
  | 'expense_analysis'
  | 'attendance'
  | 'labor_hours'
  | 'employee_integral';

const REPORTS_ACTIVE_SECTION_KEY =
  'mudecplay.reports.active-section.v1';

@Component({
  selector: 'app-reports',
  standalone: true,

  imports: [
    CommonModule,
    PageTabsComponent,
    ProjectAllReport,
    ProjectClassificationReport,
    ExpenseAnalysis,
    AttendanceReport,
    LaborHoursReport,
    EmployeeIntegralReport
  ],

  templateUrl: './reports.html',
  styleUrl: './reports.scss',
})
export class Reports {
  readonly headerHelp: DataTableActionPopover = {
    title: '¿Cómo funciona este módulo?',
    message: 'Elige el reporte según la información que necesitas consultar.',
    items: [
      'El reporte de proyecto consolida información financiera; el reporte por clasificación utiliza los conceptos homologados.',
      'Asistencia muestra días por trabajador; Horas por trabajador y proyecto muestra horas e importes por período.',
      'El reporte integral se muestra únicamente cuando el usuario cuenta con los permisos correspondientes.',
    ],
    kind: 'info',
  };
  private readonly auth = inject(AuthService);
  get canViewIntegral(): boolean {return ['REPORTES_EMISOR','NOMINA_EDITOR','PRESTAMOS_EDITOR'].every(role=>this.auth.hasRole(role));}


  readonly activeSection =
    signal<ReportsSection>(
      this.getInitialSection(),
    );

  readonly expenseAnalysisInitialized =
    signal(
      this.activeSection() === 'expense_analysis',
    );

  get tabs(): PageTab[] { return [
    {
      id: 'project_all',
      icon: 'assessment',
      label: 'Reporte de proyecto',
      description:
        'Resumen financiero consolidado del proyecto',
    },
    {
      id: 'project_classification',
      icon: 'category',
      label: 'Clasificación de gastos',
      description:
        'Gastos agrupados por clasificación homologada',
    },
    {
      id: 'expense_analysis',
      icon: 'query_stats',
      label: 'Análisis de gastos',
      description:
        'Análisis dinámico de gastos, pagos y compromisos',
    },
    {
      id: 'attendance',
      icon: 'event_available',
      label: 'Asistencia de Mano de Obra',
      description:
        'Días trabajados, faltas y vacaciones por trabajador',
    },
    {
      id: 'labor_hours',
      icon: 'schedule',
      label: 'Horas por trabajador y proyecto',
      description: 'Horas, importes y totales por período y trabajadores seleccionados',
    },
    ...(this.canViewIntegral ? [{id:'employee_integral',icon:'person_search',label:'Reporte integral por trabajador',description:'Información laboral y económica mensual y anual'}] : []),
  ]; }


  onActiveTabChange(
    nextId: string,
  ): void {

    if (!this.isReportsSection(nextId)) {
      return;
    }

    if (nextId === 'expense_analysis') {
      this.expenseAnalysisInitialized.set(true);
    }

    this.activeSection.set(nextId);

    this.saveActiveSection(nextId);
  }


  private getInitialSection(): ReportsSection {
    try {
      const saved = localStorage.getItem(
        REPORTS_ACTIVE_SECTION_KEY,
      );

      if (
        saved &&
        this.isReportsSection(saved)
      ) {
        return saved;
      }

    } catch (error) {
      console.warn(
        'No se pudo restaurar la pestaña de reportes:',
        error,
      );
    }

    return 'project_all';
  }


  private saveActiveSection(
    section: ReportsSection,
  ): void {
    try {
      localStorage.setItem(
        REPORTS_ACTIVE_SECTION_KEY,
        section,
      );

    } catch (error) {
      console.warn(
        'No se pudo guardar la pestaña de reportes:',
        error,
      );
    }
  }


  private isReportsSection(
    value: string,
  ): value is ReportsSection {
    return (
      value === 'project_all' ||
      value === 'project_classification' ||
      value === 'expense_analysis' ||
      value === 'attendance' || 
      value === 'labor_hours' ||
      (value === 'employee_integral' && this.canViewIntegral)
    );
  }
}
