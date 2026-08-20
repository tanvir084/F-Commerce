import { Injectable } from '@nestjs/common';
import {
  CourierProvider,
  ParcelInput,
  ParcelResult,
  PathaoCredentials,
} from './courier-provider.interface';

const BASE_URL = process.env.PATHAO_BASE_URL ?? 'https://api-hermes.pathao.com';

interface TokenCacheEntry {
  token: string;
  expiresAt: number;
}

/**
 * Pathao Courier merchant API (merchant.pathao.com → Developer API).
 * OAuth password grant per merchant; tokens cached until near expiry.
 * Unlike Steadfast, Pathao needs recipient city + zone IDS per parcel —
 * the booking dialog picks them via cities()/zones().
 */
@Injectable()
export class PathaoProvider implements CourierProvider<PathaoCredentials> {
  readonly name = 'pathao' as const;

  private readonly tokens = new Map<string, TokenCacheEntry>();

  private async accessToken(creds: PathaoCredentials): Promise<string> {
    const cached = this.tokens.get(creds.clientId);
    if (cached && cached.expiresAt > Date.now()) return cached.token;

    const res = await fetch(`${BASE_URL}/aladdin/api/v1/issue-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        username: creds.username,
        password: creds.password,
        grant_type: 'password',
      }),
    });
    const body = (await res.json().catch(() => null)) as {
      access_token?: string;
      expires_in?: number;
      message?: string;
    } | null;
    if (!res.ok || !body?.access_token) {
      throw new Error(`Pathao login failed: ${body?.message ?? `HTTP ${res.status}`}`);
    }
    this.tokens.set(creds.clientId, {
      token: body.access_token,
      // refresh 5 minutes early
      expiresAt: Date.now() + Math.max(0, (body.expires_in ?? 3600) - 300) * 1000,
    });
    return body.access_token;
  }

  private async apiGet<T>(creds: PathaoCredentials, path: string): Promise<T> {
    const token = await this.accessToken(creds);
    const res = await fetch(`${BASE_URL}${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`Pathao API failed (${res.status})`);
    return (await res.json()) as T;
  }

  async createParcel(
    creds: PathaoCredentials,
    parcel: ParcelInput,
  ): Promise<ParcelResult> {
    if (!parcel.recipientCityId || !parcel.recipientZoneId) {
      throw new Error('Pathao needs the recipient city and zone');
    }
    const token = await this.accessToken(creds);
    const res = await fetch(`${BASE_URL}/aladdin/api/v1/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      body: JSON.stringify({
        store_id: creds.storeId,
        merchant_order_id: parcel.invoice,
        recipient_name: parcel.recipientName,
        recipient_phone: parcel.recipientPhone,
        recipient_address: parcel.recipientAddress,
        recipient_city: parcel.recipientCityId,
        recipient_zone: parcel.recipientZoneId,
        delivery_type: 48, // normal delivery
        item_type: 2, // parcel
        item_quantity: 1,
        item_weight: 0.5,
        amount_to_collect: parcel.codAmountTaka,
        special_instruction: parcel.note ?? '',
      }),
    });
    const body = (await res.json().catch(() => null)) as {
      code?: number;
      message?: string;
      data?: { consignment_id?: string | number };
    } | null;

    const consignment = body?.data?.consignment_id;
    if (!res.ok || !consignment) {
      throw new Error(`Pathao booking failed: ${body?.message ?? `HTTP ${res.status}`}`);
    }
    const id = String(consignment);
    return {
      consignmentId: id,
      trackingCode: id,
      trackingUrl: `https://merchant.pathao.com/tracking?consignment_id=${id}`,
    };
  }

  async verifyCredentials(creds: PathaoCredentials): Promise<boolean> {
    try {
      this.tokens.delete(creds.clientId); // force a fresh login
      await this.accessToken(creds);
      return true;
    } catch {
      return false;
    }
  }

  async cities(creds: PathaoCredentials) {
    const body = await this.apiGet<{
      data?: { data?: Array<{ city_id: number; city_name: string }> };
    }>(creds, '/aladdin/api/v1/city-list');
    return (body.data?.data ?? []).map((c) => ({ id: c.city_id, name: c.city_name }));
  }

  async zones(creds: PathaoCredentials, cityId: number) {
    const body = await this.apiGet<{
      data?: { data?: Array<{ zone_id: number; zone_name: string }> };
    }>(creds, `/aladdin/api/v1/cities/${cityId}/zone-list`);
    return (body.data?.data ?? []).map((z) => ({ id: z.zone_id, name: z.zone_name }));
  }
}
