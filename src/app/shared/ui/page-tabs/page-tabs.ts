import { Component, EventEmitter, Input, OnChanges, SimpleChanges, Output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { ActionPopover } from '../data-table/components/action-popover/action-popover';
import type { DataTableActionPopover } from '../data-table/interfaces/table-interfaces';

export interface PageTab {
  id: string;
  icon: string;
  label: string;
  description?: string;
  /** Contador opcional; undefined/null lo ocultan y 0 sigue visible. */
  count?: number | null;
}

@Component({
  selector: 'app-page-tabs',
  standalone: true,
  imports: [CommonModule, MatIconModule, ActionPopover],
  templateUrl: './page-tabs.html',
  styleUrl: './page-tabs.scss',
})
export class PageTabsComponent implements OnChanges {
  @Input() title = '';
  /** Ayuda contextual opcional para el encabezado de la variante cards. */
  @Input() help: DataTableActionPopover | null = null;
  @Input() description = '';
  @Input() tabs: PageTab[] = [];

  /** El padre controla este valor. El hijo NO lo muta. */
  @Input() activeTab: string | null = null;

  /** Flags UI (por default mantienen el comportamiento anterior) */
  @Input() compact = false;
  /** Por defecto conserva las tarjetas y contenido proyectado de Reportes. */
  @Input() variant: 'cards' | 'inline' = 'cards';
  @Input() ariaLabel = 'Secciones';
  @Input() showHeaderDescription = true;
  @Input() showTabDescriptions = true;

  /** El hijo solo emite la intención de cambiar. */
  @Output() activeTabChange = new EventEmitter<string>();

  // estado de animación del contenido
  contentState = signal<'visible' | 'hidden'>('visible');

  onTabClick(tabId: string) {
    if (tabId === this.activeTab) return;
    this.activeTabChange.emit(tabId);
  }

  ngOnChanges(changes: SimpleChanges) {
    if (this.variant === 'inline') return;
    if (changes['activeTab'] && !changes['activeTab'].firstChange) {
      this.contentState.set('hidden');
      setTimeout(() => this.contentState.set('visible'), 50);
    }
  }
}
