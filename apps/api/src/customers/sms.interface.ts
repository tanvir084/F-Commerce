/**
 * SMS delivery for OTP login. Selected by SMS_PROVIDER; the default logs the
 * code instead of sending it, so OTP can be developed and tested before any
 * SMS contract exists. Real BD gateways (bulk SMS providers) implement this
 * same interface later.
 */
export const SMS_PROVIDER = 'SMS_PROVIDER';

export interface SmsProvider {
  readonly name: string;
  /** Must not throw for a delivery failure — return false instead. */
  send(phone: string, message: string): Promise<boolean>;
}
