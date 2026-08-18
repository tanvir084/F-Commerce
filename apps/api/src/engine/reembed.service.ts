import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { Engine } from '@fcommerce/engine';
import { ENGINE } from './engine.constants';

/**
 * Auto re-ingestion hook: catalogue/policy mutations call this fire-and-forget
 * so a price edit is searchable within seconds, without blocking the response.
 */
@Injectable()
export class ReembedService {
  private readonly logger = new Logger(ReembedService.name);

  constructor(@Optional() @Inject(ENGINE) private readonly engine: Engine | null) {}

  entityChanged(shopId: string, entityId: string): void {
    if (!this.engine) return;
    this.engine
      .ingest({ shopId, onlyEntityIds: [entityId] })
      .then((r) =>
        this.logger.debug(
          `Re-embedded ${r.chunksUpserted} chunk(s), removed ${r.chunksDeleted} for shop ${shopId}`,
        ),
      )
      .catch((err) => this.logger.warn(`Re-embed failed: ${err.message}`));
  }
}
