import { RoleCode } from '../../../../auth/interfaces/auth.interface';
import type { DataTableActionPopover } from '../../data-table/interfaces/table-interfaces';

export type ModuleHeaderAction =
  | 'new'
  | 'upload'
  | 'download'
  | 'back'
  | 'close';

export interface ExtraButton {
  label: string;
  icon: string;
  action: string;
  roles?: RoleCode[];
  /** Compatibilidad con botones extras previamente configurados. */
  variant?: 'blue' | 'default';
}

/** Acción de carga personalizada con el mismo estilo que Cargar XML. */
export interface ModuleHeaderUploadButton {
  label: string;
  action: string;
  icon?: string;
  roles?: RoleCode[];
}

export interface ModuleHeaderConfig {
  modal?: boolean;
  formFull?: boolean;

  /** Regreso contextual opcional, sin cambiar la tipografía normal del módulo. */
  showBack?: boolean;
  backLabel?: string;

  showNew?: boolean;
  /** Etiqueta opcional para precisar qué se crea; por defecto "Nuevo". */
  newLabel?: string;
  showUploadXml?: boolean;
  showDownload?: boolean;

  newRoles?: RoleCode[];
  uploadXmlRoles?: RoleCode[];
  downloadRoles?: RoleCode[];

  /** Ayuda contextual opcional: se muestra junto al título sin agregar acciones. */
  help?: DataTableActionPopover;

  /** Botón de carga genérico, sin alterar showUploadXml. */
  uploadButton?: ModuleHeaderUploadButton;
}
