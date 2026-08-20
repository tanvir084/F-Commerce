import { Injectable } from '@nestjs/common';
import { ExternalFraudProvider } from './fraud-provider.interface';

/** Default adapter: no external fraud API configured. */
@Injectable()
export class NoneFraudProvider implements ExternalFraudProvider {
  readonly name = 'none';

  check(): Promise<null> {
    return Promise.resolve(null);
  }
}
