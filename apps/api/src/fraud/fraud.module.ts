import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EXTERNAL_FRAUD_PROVIDER } from './fraud-provider.interface';
import { NoneFraudProvider } from './none.provider';

/**
 * External fraud-check adapters. Add real courier adapters here as they get
 * API keys (e.g. 'steadfast' → SteadfastFraudProvider) — the rest of the app
 * only sees the ExternalFraudProvider interface.
 */
@Module({
  providers: [
    {
      provide: EXTERNAL_FRAUD_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const provider = config.get<string>('FRAUD_PROVIDER') ?? 'none';
        switch (provider) {
          case 'none':
            return new NoneFraudProvider();
          default:
            throw new Error(`Unknown FRAUD_PROVIDER: ${provider}`);
        }
      },
    },
  ],
  exports: [EXTERNAL_FRAUD_PROVIDER],
})
export class FraudModule {}
