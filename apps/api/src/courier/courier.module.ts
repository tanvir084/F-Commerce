import { Module } from '@nestjs/common';
import {
  COURIER_PROVIDER,
  COURIER_PROVIDERS,
  CourierRegistry,
} from './courier-provider.interface';
import { SteadfastProvider } from './steadfast.provider';
import { PathaoProvider } from './pathao.provider';

/**
 * Courier booking adapters, exposed as a name-keyed registry. Adding a new
 * courier = one provider class + one registry entry; order code stays put.
 */
@Module({
  providers: [
    SteadfastProvider,
    PathaoProvider,
    // Legacy single-provider token (kept for the Steadfast default path).
    { provide: COURIER_PROVIDER, useExisting: SteadfastProvider },
    {
      provide: COURIER_PROVIDERS,
      inject: [SteadfastProvider, PathaoProvider],
      useFactory: (
        steadfast: SteadfastProvider,
        pathao: PathaoProvider,
      ): CourierRegistry => ({ steadfast, pathao }),
    },
  ],
  exports: [COURIER_PROVIDER, COURIER_PROVIDERS],
})
export class CourierModule {}
