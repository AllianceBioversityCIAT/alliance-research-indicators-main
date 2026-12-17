import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from './api.service';
import { CacheService } from './cache/cache.service';

/**
 * The post-approval sequence shared by the review modal and the sidebar
 * Approve action (prms-auto-sync T-07, DD-8): reset the version caches, reload
 * the route without query params, then (for an approval) fetch the versions and
 * land on the newest one, so a later section save resolves the version row.
 */
@Injectable({ providedIn: 'root' })
export class PostApprovalNavigationService {
  private readonly api = inject(ApiService);
  private readonly cache = inject(CacheService);
  private readonly router = inject(Router);

  async run(landOnLatestVersion: boolean): Promise<void> {
    this.cache.lastResultId.set(null);
    this.cache.lastVersionParam.set(null);
    this.cache.liveVersionData.set(null);
    this.cache.versionsList.set([]);
    const currentPath = this.router.url.split('?')[0];
    await this.router.navigate([currentPath], { queryParams: {}, replaceUrl: true });

    await new Promise(resolve => setTimeout(resolve, 100));

    if (landOnLatestVersion) {
      const versionsResponse = await this.api.GET_Versions(this.cache.getCurrentNumericResultId());
      const versions = Array.isArray(versionsResponse.data.versions) ? versionsResponse.data.versions : [];
      this.cache.versionsList.set(versions);
      if (versions.length > 0) {
        await this.router.navigate([currentPath], {
          queryParams: { version: versions[0].report_year_id },
          replaceUrl: true
        });
      }
    }
  }
}
