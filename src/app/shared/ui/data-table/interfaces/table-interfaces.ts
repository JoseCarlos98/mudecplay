import { RoleCode } from '../../../../auth/interfaces/auth.interface';

export type DataTableActionType = 'edit' | 'delete' | 'showItems' | string;
export type ActionPopoverKind = 'warning' | 'info' | 'success' | 'error';
export type DataTableRowKey = string | number;
export type DataTableRowHighlight = 'primary' | 'secondary';
export type DataTableSortDirection =
  | 'asc'
  | 'desc';

export interface DataTableSortItem {
  key: string;
  direction: DataTableSortDirection;
}

export interface DataTableSortEvent {
  sorts: DataTableSortItem[];
}

export interface DataTableActionEvent<T> {
  type: DataTableActionType;
  row: T;
}

export interface DataTableRowExpansionEvent<T> {
  row: T;
  expanded: boolean;
}

export interface DataTableExpandedRowContext<T> {
  $implicit: T;
  row: T;
}

export interface DataTableActionPopover {
  title: string;
  message?: string | null;
  items?: string[];
  kind?: ActionPopoverKind;
}

export type ColumnType =
  | 'text'
  | 'relation'
  | 'money'
  | 'date'
  | 'showItems'
  | 'chip'
  | 'phone'
  | 'booleanConfirm'
  | 'select';

export type ColumnVariant =
  | 'chip-success'
  | 'chip-warning'
  | 'chip-neutral'
  | 'chip-danger'
  | 'chip-closed';

export interface ColumnsConfig {
  key: string;
  label: string;
  align?: 'left' | 'center' | 'right';

  type?: ColumnType;

  path?: string;
  typeVariant?: ColumnVariant;
  fallbackVariant?: ColumnVariant;
  fallback?: string;

  sortable?: boolean;
  sortKey?: string;

  variantResolver?: (row: any) => ColumnVariant | null;
  popoverContent?: (row: any) => DataTableActionPopover | null;

  // Para type: 'select'
  selectActionType?: string;
  /** Checkbox para selecciones múltiples; por defecto conserva el icono circular. */
  selectStyle?: 'checkbox';
  /** Encabezado compacto con icono y tooltip; solo para columnas de selección. */
  compactSelectHeader?: boolean;
  /** Etiqueta breve opcional; si no se indica se conserva el icono checklist. */
  compactSelectText?: string;
  selectedResolver?: (row: any) => boolean;
  selectDisabledResolver?: (row: any) => boolean;
  selectTooltip?: string | ((row: any) => string | null);
}

export interface TableActionPermissions {
  /** Mostrar u ocultar botón editar */
  showEdit?: boolean;

  /** Mostrar u ocultar botón eliminar */
  showDelete?: boolean;

  /** Roles requeridos para mostrar el botón de editar */
  editRoles?: RoleCode[];

  /** Roles requeridos para mostrar el botón de eliminar */
  deleteRoles?: RoleCode[];
}

export interface DataTableExtraAction<T> {
  /** Nombre interno del evento que emitirá la tabla */
  type: string;

  /** Icono de Angular Material */
  icon: string;

  /** Tooltip fijo o dinámico por fila */
  tooltip?: string | ((row: T) => string | null);

  /** Popover enriquecido para acciones bloqueadas o informativas */
  popoverContent?: (row: T) => DataTableActionPopover | null;

  /** Define si el botón se muestra o no para esa fila */
  visible?: (row: T) => boolean;

  /** Define si el botón se muestra deshabilitado */
  disabled?: (row: T) => boolean;

  /** Roles requeridos para ver este botón */
  roles?: RoleCode[];

  /** Clase opcional para el botón */
  buttonClass?: string;

  /**
   * Clase opcional para el ícono.
   *
   * Puede ser:
   * - Una clase fija para todas las filas.
   * - Una función para resolver la clase según cada fila.
   */
  iconClass?: string | ((row: T) => string | null);
}


