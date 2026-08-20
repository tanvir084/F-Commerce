/**
 * Adapter interface for external courier fraud-check APIs (e.g. courier
 * networks reporting nationwide delivery success per phone). Selected via the
 * FRAUD_PROVIDER env var; per-shop API keys plug in later with real adapters.
 */
export const EXTERNAL_FRAUD_PROVIDER = 'EXTERNAL_FRAUD_PROVIDER';

export interface ExternalFraudReport {
  provider: string;
  totalParcels: number;
  delivered: number;
  returned: number;
}

export interface ExternalFraudProvider {
  /** Human-readable adapter name shown in the dashboard. */
  readonly name: string;
  /** null = provider has no data (or none configured). Must not throw. */
  check(phone: string): Promise<ExternalFraudReport | null>;
}
