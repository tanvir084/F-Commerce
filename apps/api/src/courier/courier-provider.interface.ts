/**
 * Adapter interface for courier booking APIs. Credentials are PER SHOP (each
 * seller connects their own merchant account), so they are passed per call
 * rather than baked into the provider instance. Steadfast ships first;
 * Pathao implements the same interface later.
 */
export const COURIER_PROVIDER = 'COURIER_PROVIDER';
export const COURIER_PROVIDERS = 'COURIER_PROVIDERS';

export type CourierName = 'steadfast' | 'pathao';

/** Steadfast merchant keys. */
export interface CourierCredentials {
  apiKey: string;
  secretKey: string;
}

/** Pathao merchant API credentials + default store. */
export interface PathaoCredentials {
  clientId: string;
  clientSecret: string;
  username: string;
  password: string;
  storeId: number;
}

export interface ParcelInput {
  /** Merchant-side reference, e.g. the order id. */
  invoice: string;
  recipientName: string;
  recipientPhone: string;
  recipientAddress: string;
  /** Cash to collect on delivery, integer taka. */
  codAmountTaka: number;
  note?: string;
  /** Pathao only: recipient city/zone ids (picked at booking time). */
  recipientCityId?: number;
  recipientZoneId?: number;
}

export interface ParcelResult {
  consignmentId: string;
  trackingCode: string;
  /** Public tracking page the seller can send to the buyer. */
  trackingUrl: string;
}

export interface CourierProvider<C = unknown> {
  readonly name: CourierName;
  /** Throws with a human-readable message on API/credential failure. */
  createParcel(creds: C, parcel: ParcelInput): Promise<ParcelResult>;
  /** true = keys work (used by the settings "Test connection" button). */
  verifyCredentials(creds: C): Promise<boolean>;
}

/** Name-keyed adapter registry — bookCourier picks by the shop's choice. */
export type CourierRegistry = {
  steadfast: CourierProvider<CourierCredentials>;
  pathao: CourierProvider<PathaoCredentials> & {
    /** City/zone lookups for the booking dialog. */
    cities(creds: PathaoCredentials): Promise<Array<{ id: number; name: string }>>;
    zones(creds: PathaoCredentials, cityId: number): Promise<Array<{ id: number; name: string }>>;
  };
};
