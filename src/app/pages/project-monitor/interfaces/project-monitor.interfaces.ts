export type ProjectMonitorStatus =
  | 'green'
  | 'yellow'
  | 'red'
  | 'neutral';


export interface ProjectMonitorMetric {
  amount: number;

  percent:
    number |
    null;
}


export interface ProjectMonitorStatusMetric
  extends ProjectMonitorMetric {

  status:
    ProjectMonitorStatus;
}


export interface ProjectMonitorInvestedMetric
  extends ProjectMonitorMetric {

  overBudget:
    boolean;
}


export interface ProjectMonitorTrafficLightItem {
  count:
    number;

  percent:
    number;
}


export interface ProjectMonitorTrafficLight {
  green:
    ProjectMonitorTrafficLightItem;

  yellow:
    ProjectMonitorTrafficLightItem;

  red:
    ProjectMonitorTrafficLightItem;

  neutral:
    ProjectMonitorTrafficLightItem;
}


export interface ProjectMonitorActiveProjects {
  count:
    number;

  percent:
    number;

  withAmountCount:
    number;

  withoutAmountCount:
    number;
}


export interface ProjectMonitorLegacyCollections {
  invoiceCount: number;
  amount: number;
}


export interface ProjectMonitorProject {
  projectId:
    number;

  projectName:
    string;

  hasProjectAmount:
    boolean;

  // Opcional para despliegue escalonado FE/BE. No incluido en Cobrado.
  pendingLegacyCollections?: ProjectMonitorLegacyCollections;

  totalProject:
    ProjectMonitorMetric;

  invoiced:
    ProjectMonitorMetric;

  collected:
    ProjectMonitorMetric;

  invested:
    ProjectMonitorInvestedMetric;

  availableFlow:
    ProjectMonitorStatusMetric;

  accountsReceivable:
    ProjectMonitorMetric;

  estimatedProfit:
    ProjectMonitorStatusMetric;
}


export interface ProjectMonitorTotals {
  totalProject:
    ProjectMonitorMetric;

  invoiced:
    ProjectMonitorMetric;

  collected:
    ProjectMonitorMetric;

  invested:
    ProjectMonitorMetric;

  availableFlow:
    ProjectMonitorMetric;

  // Incluye déficits; no sustituye el total positivo vigente.
  netAvailableFlow?: ProjectMonitorMetric;

  accountsReceivable:
    ProjectMonitorMetric;

  estimatedProfit:
    ProjectMonitorMetric;
}


export interface ProjectMonitorResponse {
  generatedAt:
    string;

  activeProjects:
    ProjectMonitorActiveProjects;

  // Incluye proyectos abiertos con y sin monto definido.
  pendingLegacyCollections?: ProjectMonitorLegacyCollections;

  availableFlowTrafficLight:
    ProjectMonitorTrafficLight;

  estimatedProfitTrafficLight:
    ProjectMonitorTrafficLight;

  projects:
    ProjectMonitorProject[];

  totals:
    ProjectMonitorTotals;
}