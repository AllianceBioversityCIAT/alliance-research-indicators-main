import 'reflect-metadata';
import { ResultPrmsSyncController } from './result-prms-sync.controller';
import { ResultPrmsSyncModule } from './result-prms-sync.module';
import { ResultPrmsSyncService } from './result-prms-sync.service';
import { PrmsAutoSyncTrigger } from './prms-auto-sync.trigger';
import { PrmsSyncHistoryReader } from './prms-sync-history.reader';
import { ResultPrmsSyncStatusReader } from './result-prms-sync-status.reader';
import { PrmsNormalizerModule } from '../../tools/prms-normalizer/prms-normalizer.module';
import { AppConfigModule } from '../app-config/app-config.module';
import { ResultUsersModule } from '../result-users/result-users.module';
import { PrmsWebhookDeliveryRepository } from '../prms-webhook/repositories/prms-webhook-delivery.repository';

describe('ResultPrmsSyncModule', () => {
  it('declares the controller and write/read providers', () => {
    const controllers: unknown[] = Reflect.getMetadata(
      'controllers',
      ResultPrmsSyncModule,
    );
    const providers: unknown[] = Reflect.getMetadata(
      'providers',
      ResultPrmsSyncModule,
    );

    expect(controllers).toContain(ResultPrmsSyncController);
    expect(providers).toContain(ResultPrmsSyncService);
    expect(providers).toContain(ResultPrmsSyncStatusReader);
    expect(providers).toContain(PrmsSyncHistoryReader);
    // T-11: the outbound history write's collaborator must be resolvable
    // from this module — ResultPrmsSyncService's constructor now needs it.
    expect(providers).toContain(PrmsWebhookDeliveryRepository);
    // @akili-spec changes/prms-auto-sync: provided and exported for T-05/T-06.
    expect(providers).toContain(PrmsAutoSyncTrigger);
    const exported: unknown[] = Reflect.getMetadata(
      'exports',
      ResultPrmsSyncModule,
    );
    expect(exported).toContain(PrmsAutoSyncTrigger);
  });

  it('imports the transport, config and ResultOwnerGuard graph', () => {
    const imports: unknown[] = Reflect.getMetadata(
      'imports',
      ResultPrmsSyncModule,
    );

    expect(imports).toContain(PrmsNormalizerModule);
    expect(imports).toContain(AppConfigModule);
    expect(imports).toContain(ResultUsersModule);
  });
});
