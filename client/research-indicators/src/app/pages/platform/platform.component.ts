import { ChangeDetectionStrategy, Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { ActivatedRouteSnapshot, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { AllianceNavbarComponent } from '@components/alliance-navbar/alliance-navbar.component';
import { AllianceSidebarComponent } from '@components/alliance-sidebar/alliance-sidebar.component';
import { SectionHeaderComponent } from '@components/section-header/section-header.component';
import { AllModalsComponent } from '../../shared/components/all-modals/all-modals.component';
import { ScrollToTopService } from '@shared/services/scroll-top.service';
import { filter, Subscription } from 'rxjs';
import { CacheService } from '@shared/services/cache/cache.service';
import { NgStyle } from '@angular/common';

@Component({
  selector: 'app-platform',
  imports: [RouterOutlet, NgStyle, AllianceNavbarComponent, AllianceSidebarComponent, SectionHeaderComponent, AllModalsComponent],
  templateUrl: './platform.component.html',
  styleUrl: './platform.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export default class PlatformComponent implements OnInit, OnDestroy {
  private routerSubscription!: Subscription;
  private readonly router = inject(Router);
  private readonly scrollService = inject(ScrollToTopService);
  cache = inject(CacheService);
  public readonly errorState = signal<Error | null>(null);
  /**
   * @akili-spec institutional-performance/kpi-reporting T-13a — opt-in per route (`data.hideSectionHeader`), for
   * sections that draw their own sub-navigation (Institutional Indicators tab bar). Every other route keeps the header.
   */
  readonly hideSectionHeader = signal(false);

  ngOnInit(): void {
    // On a reload or a direct URL, the first NavigationEnd fires before this subscription exists: read the
    // already-active route now, or the header stays visible until the next navigation.
    this.syncSectionHeader();
    this.routerSubscription = this.router.events.pipe(filter(event => event instanceof NavigationEnd)).subscribe({
      next: () => {
        this.scrollService.scrollContentToTop('content');
        this.syncSectionHeader();
        this.errorState.set(null); // Reset the error state on successful navigation
      },
      error: (err: Error) => {
        this.errorState.set(err);
        console.error('Error in the router subscription:', err);
      }
    });
  }

  private syncSectionHeader(): void {
    this.hideSectionHeader.set(PlatformComponent.routeHidesSectionHeader(this.router.routerState?.snapshot?.root));
  }

  /** True when any route on the active branch sets `data.hideSectionHeader` (a parent flag covers its children). */
  static routeHidesSectionHeader(root: ActivatedRouteSnapshot | null | undefined): boolean {
    for (let route = root ?? null; route; route = route.firstChild) {
      if (route.data?.['hideSectionHeader'] === true) return true;
    }
    return false;
  }

  ngOnDestroy(): void {
    if (this.routerSubscription && !this.routerSubscription.closed) {
      this.routerSubscription.unsubscribe();
    }
  }
}
