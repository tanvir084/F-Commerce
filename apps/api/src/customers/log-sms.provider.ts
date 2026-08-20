import { Injectable, Logger } from '@nestjs/common';
import { SmsProvider } from './sms.interface';

/** Dev adapter: writes the message to the server log, sends nothing. */
@Injectable()
export class LogSmsProvider implements SmsProvider {
  readonly name = 'log';
  private readonly logger = new Logger('Sms');

  send(phone: string, message: string): Promise<boolean> {
    this.logger.log(`SMS to ${phone}: ${message}`);
    return Promise.resolve(true);
  }
}
