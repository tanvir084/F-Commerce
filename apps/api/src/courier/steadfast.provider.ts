import { Injectable } from '@nestjs/common';
import {
  CourierCredentials,
  CourierProvider,
  ParcelInput,
  ParcelResult,
} from './courier-provider.interface';

const BASE_URL = 'https://portal.packzy.com/api/v1';

/** Steadfast Courier (steadfast.com.bd) — REST API v1. */
@Injectable()
export class SteadfastProvider implements CourierProvider {
  readonly name = 'steadfast';

  private headers(creds: CourierCredentials) {
    return {
      'Content-Type': 'application/json',
      'Api-Key': creds.apiKey,
      'Secret-Key': creds.secretKey,
    };
  }

  async createParcel(
    creds: CourierCredentials,
    parcel: ParcelInput,
  ): Promise<ParcelResult> {
    const res = await fetch(`${BASE_URL}/create_order`, {
      method: 'POST',
      headers: this.headers(creds),
      body: JSON.stringify({
        invoice: parcel.invoice,
        recipient_name: parcel.recipientName,
        recipient_phone: parcel.recipientPhone,
        recipient_address: parcel.recipientAddress,
        cod_amount: parcel.codAmountTaka,
        note: parcel.note ?? '',
      }),
    });
    const body = (await res.json().catch(() => null)) as {
      status?: number;
      message?: string;
      consignment?: { consignment_id?: number | string; tracking_code?: string };
    } | null;

    if (!res.ok || body?.status !== 200 || !body.consignment?.tracking_code) {
      throw new Error(
        `Steadfast booking failed: ${body?.message ?? `HTTP ${res.status}`}`,
      );
    }
    const trackingCode = body.consignment.tracking_code;
    return {
      consignmentId: String(body.consignment.consignment_id ?? trackingCode),
      trackingCode,
      trackingUrl: `https://steadfast.com.bd/t/${trackingCode}`,
    };
  }

  async verifyCredentials(creds: CourierCredentials): Promise<boolean> {
    try {
      const res = await fetch(`${BASE_URL}/get_balance`, {
        headers: this.headers(creds),
      });
      if (!res.ok) return false;
      const body = (await res.json()) as { status?: number };
      return body.status === 200;
    } catch {
      return false;
    }
  }
}
