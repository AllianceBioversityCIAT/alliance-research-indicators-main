import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { signal } from '@angular/core';
import { PostApprovalNavigationService } from './post-approval-navigation.service';
import { ApiService } from './api.service';
import { CacheService } from './cache/cache.service';

describe('PostApprovalNavigationService', () => {
  let service: PostApprovalNavigationService;
  let router: { url: string; navigate: jest.Mock };
  let api: { GET_Versions: jest.Mock };
  let cache: Record<string, unknown>;

  beforeEach(() => {
    router = { url: '/result/123/general-information?version=2025', navigate: jest.fn().mockResolvedValue(true) };
    api = { GET_Versions: jest.fn().mockResolvedValue({ data: { versions: [{ report_year_id: 2026 }, { report_year_id: 2025 }] } }) };
    cache = {
      getCurrentNumericResultId: () => 123,
      lastResultId: signal<number | null>(5),
      lastVersionParam: signal<string | null>('2025'),
      liveVersionData: signal<unknown>({ a: 1 }),
      versionsList: signal<unknown[]>([{ report_year_id: 1 }])
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: ApiService, useValue: api },
        { provide: CacheService, useValue: cache }
      ]
    });
    service = TestBed.inject(PostApprovalNavigationService);
  });

  it('resets the caches, strips the query params, then lands on the newest version', async () => {
    await service.run(true);

    expect((cache['lastResultId'] as () => unknown)()).toBeNull();
    expect((cache['lastVersionParam'] as () => unknown)()).toBeNull();
    expect((cache['liveVersionData'] as () => unknown)()).toBeNull();
    expect((cache['versionsList'] as () => unknown)()).toEqual([{ report_year_id: 2026 }, { report_year_id: 2025 }]);
    expect(router.navigate).toHaveBeenNthCalledWith(1, ['/result/123/general-information'], { queryParams: {}, replaceUrl: true });
    expect(router.navigate).toHaveBeenNthCalledWith(2, ['/result/123/general-information'], { queryParams: { version: 2026 }, replaceUrl: true });
  });

  it('only resets and reloads when it is not told to land on a version', async () => {
    await service.run(false);

    expect(api.GET_Versions).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('does not navigate a second time when the result has no versions', async () => {
    api.GET_Versions.mockResolvedValue({ data: { versions: [] } });

    await service.run(true);

    expect(router.navigate).toHaveBeenCalledTimes(1);
  });
});
