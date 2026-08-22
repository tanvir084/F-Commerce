import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as webpush from 'web-push';
import { PushRepository } from '../database/repositories/push.repository';
import { normalizeBdPhone } from '../orders/screenshot.util';

export interface PushMessage {
  title: string;
  body: string;
  /** Where clicking the notification takes the buyer. */
  url?: string;
}

/**
 * Web push: free to send, opt-in, and works on the Android Chrome that most
 * Bangladeshi buyers use — unlike SMS, which costs money per message.
 *
 * Disabled entirely unless VAPID keys are configured, so a shop without them
 * simply never offers the button.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger('Push');
  readonly enabled: boolean;
  readonly publicKey: string | null;

  constructor(
    private readonly subscriptions: PushRepository,
    config: ConfigService,
  ) {
    const publicKey = config.get<string>('VAPID_PUBLIC_KEY');
    const privateKey = config.get<string>('VAPID_PRIVATE_KEY');
    const subject = config.get<string>('VAPID_SUBJECT') ?? 'mailto:admin@example.com';

    this.enabled = !!publicKey && !!privateKey;
    this.publicKey = publicKey ?? null;
    if (this.enabled) {
      webpush.setVapidDetails(subject, publicKey!, privateKey!);
    } else {
      this.logger.warn('VAPID keys not set — web push disabled');
    }
  }

  private assertEnabled() {
    if (!this.enabled) {
      throw new BadRequestException('Push notifications are not configured');
    }
  }

  /**
   * Push endpoints are URLs WE later POST to (web-push delivery). Left
   * unchecked, a "subscription" pointing at an internal address would turn
   * the API into an SSRF proxy. Real browser subscriptions only ever point
   * at the vendors' push services, so allowlist those hosts.
   */
  private static readonly PUSH_HOSTS = [
    /(^|\.)push\.services\.mozilla\.com$/,
    /(^|\.)googleapis\.com$/, // fcm.googleapis.com and regional variants
    /(^|\.)notify\.windows\.com$/, // Edge (WNS)
    /(^|\.)push\.apple\.com$/, // Safari
  ];

  private assertValidEndpoint(endpoint: string): void {
    let url: URL;
    try {
      url = new URL(endpoint);
    } catch {
      throw new BadRequestException('Invalid push endpoint');
    }
    const allowed =
      url.protocol === 'https:' &&
      PushService.PUSH_HOSTS.some((re) => re.test(url.hostname));
    if (!allowed) {
      throw new BadRequestException('Unrecognized push service');
    }
  }

  async subscribe(
    shopId: string,
    dto: {
      endpoint: string;
      keys: { p256dh: string; auth: string };
      phone?: string;
    },
  ) {
    this.assertEnabled();
    this.assertValidEndpoint(dto.endpoint);
    await this.subscriptions.upsert(shopId, {
      endpoint: dto.endpoint,
      keys: dto.keys,
      phone: dto.phone ? normalizeBdPhone(dto.phone) : undefined,
    });
    return { subscribed: true };
  }

  /**
   * Sends to many subscriptions, dropping the ones the browser says are gone.
   * Never throws for a delivery failure — one dead endpoint must not fail a
   * whole campaign.
   */
  private async sendTo(
    subs: Array<{
      _id: unknown;
      endpoint: string;
      keys: { p256dh: string; auth: string };
    }>,
    message: PushMessage,
  ) {
    const payload = JSON.stringify(message);
    let sent = 0;
    let removed = 0;
    const delivered: string[] = [];

    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: sub.keys },
            payload,
          );
          sent += 1;
          delivered.push(String(sub._id));
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          // 404/410 mean the browser dropped it — stop trying forever.
          if (status === 404 || status === 410) {
            await this.subscriptions.deleteByEndpoint(sub.endpoint);
            removed += 1;
            return;
          }
          this.logger.warn(`Push failed (${status ?? 'unknown'})`);
        }
      }),
    );

    if (delivered.length > 0) await this.subscriptions.markSent(delivered);
    return { sent, removed, total: subs.length };
  }

  /** Everyone who opted in at this shop — used for campaign announcements. */
  async broadcast(shopId: string, message: PushMessage) {
    this.assertEnabled();
    const subs = await this.subscriptions.findAll(shopId);
    return this.sendTo(subs, message);
  }

  /** One buyer, by phone — order updates. Silent when they never opted in. */
  async sendToPhone(shopId: string, phone: string, message: PushMessage) {
    if (!this.enabled) return { sent: 0, removed: 0, total: 0 };
    const subs = await this.subscriptions.findByPhone(
      shopId,
      normalizeBdPhone(phone),
    );
    if (subs.length === 0) return { sent: 0, removed: 0, total: 0 };
    return this.sendTo(subs, message);
  }

  countForShop(shopId: string) {
    return this.subscriptions.countForShop(shopId);
  }
}
