import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EXTERNAL_FRAUD_PROVIDER,
  ExternalFraudProvider,
} from './fraud-provider.interface';
import { NoneFraudProvider } from './none.provider';
import { FraudBdProvider } from './fraudbd.provider';
import { CachingFraudProvider } from './caching.provider';

/**
 * Pick the external fraud-check adapter from config. This is strictly an
 * add-on to the shop's own order history, so it must never be the reason the
 * API fails to start: a missing key or an unknown name logs a warning and
 * falls back to 'none'. Exported so the fallback is unit-testable.
 */
export function createFraudProvider(
  get: (key: string) => string | undefined,
  logger: Pick<Logger, 'warn'> = new Logger('FraudProvider'),
): ExternalFraudProvider {
  const provider = (get('FRAUD_PROVIDER') ?? 'none').trim().toLowerCase();
  switch (provider) {
    case '':
    case 'none':
      return new NoneFraudProvider();
    case 'fraudbd': {
      const key = get('FRAUD_BD_API_KEY')?.trim();
      if (!key) {
        logger.warn(
          'FRAUD_PROVIDER=fraudbd but FRAUD_BD_API_KEY is empty — cross-courier check disabled, using shop history only',
        );
        return new NoneFraudProvider();
      }
      // Every real adapter is a paid network round trip on the checkout
      // path, so it is always wrapped. 'none' answers instantly and is not.
      return new CachingFraudProvider(new FraudBdProvider(key));
    }
    default:
      logger.warn(
        `Unknown FRAUD_PROVIDER "${provider}" — cross-courier check disabled, using shop history only`,
      );
      return new NoneFraudProvider();
  }
}

/**
 * External fraud-check adapters. 'fraudbd' queries the cross-courier history
 * of a phone number; 'none' is the default. The rest of the app only sees
 * the ExternalFraudProvider interface.
 */
@Module({
  providers: [
    {
      provide: EXTERNAL_FRAUD_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        createFraudProvider((key) => config.get<string>(key)),
    },
  ],
  exports: [EXTERNAL_FRAUD_PROVIDER],
})
export class FraudModule {}
