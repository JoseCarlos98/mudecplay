import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { AuthService } from '../services/auth.service';
import { resolveHomeRoute } from '../helpers/home-route';

@Component({
  standalone: true,
  imports: [CommonModule, RouterModule, MatIconModule, MatButtonModule],
  templateUrl: './unauthorized.html',
  styleUrl: './unauthorized.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Unauthorized {
  private readonly auth = inject(AuthService);

  readonly homeRoute = computed(() => resolveHomeRoute(this.auth.currentUser()?.roles));

  logout(): void {
    this.auth.logout();
  }
}
