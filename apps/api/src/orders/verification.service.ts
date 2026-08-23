import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomInt } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { OrderDocument, ShopDocument, TERMINAL_STATUSES } from '../schemas';
import { OrderRepository } from '../database/repositories/order.repository';
import { ShopEventsService } from '../events/shop-events.service';
import { SMS_PROVIDER, SmsProvider } from '../customers/sms.interface';
import {
  EXTERNAL_FRAUD_PROVIDER,
  ExternalFraudProvider,
} from '../fraud/fraud-provider.interface';
import { normalizeBdPhone } from './screenshot.util';
import {
  combineRisk,
  externalRiskLevel,
  PhoneStats,
  RiskLevel,
  riskLevel,
  shieldApplies,
} from './fraud.util';

const OTP_TTL_MS = 10 * 60_000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_MS = 60_000;

interface PendingOtp {
  codeHash: string;
  expiresAt: number;
  attempts: number;
  sentAt: number;
}

/** What the shield decided for one incoming request. */
export interface ShieldDecision {
  risk: RiskLevel;
  reasons: string[];
  otpRequired: boolean;
  advanceRequiredPoisha: number;
}

/**
 * RTO shield: decides which storefront requests need the buyer to prove
 * intent, sends and checks the OTP, and records advance claims.
 *
 * Two rules that matter more than the mechanics:
 * - the buyer never learns WHY they were asked (reasons are seller-only), so
 *   an abuser cannot tune their behaviour against the signal;
 * - nothing here ever blocks the seller — they can confirm an unverified
 *   request after a phone call. The shield informs, it does not decide.
 */
@Injectable()
export class VerificationService {
  /** Keyed by order id. In-memory, like the login OTPs — single instance. */
  private readonly otps = new Map<string, PendingOtp>();

  constructor(
    private readonly orders: OrderRepository,
    private readonly events: ShopEventsService,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    @Inject(EXTERNAL_FRAUD_PROVIDER)
    private readonly externalFraud: ExternalFraudProvider,
  ) {}

  /**
   * Evaluate a request before the order exists. Returns null when the shield
   * is off or does not apply — the common case, which must stay cheap: the
   * external lookup only happens when a rule is actually enabled.
   */
  async decide(
    shop: ShopDocument,
    phone: string,
  ): Promise<ShieldDecision | null> {
    const rule = shop.rtoShield;
    if (!rule?.enabled) return null;
    if (!rule.requireOtp && rule.advancePoisha <= 0) return null;

    const shopId = shop._id.toString();
    const history = await this.orders.phoneHistory(shopId, phone);
    const local: PhoneStats = {
      priorOrders: history.length,
      delivered: history.filter((h) => h.status === 'delivered').length,
      returned: history.filter((h) => h.status === 'returned').length,
      cancelled: history.filter((h) => h.status === 'cancelled').length,
    };
    const reasons: string[] = [];
    let risk = riskLevel(local);
    if (risk === 'watch' || risk === 'high') {
      reasons.push(
        `${local.returned} returned, ${local.cancelled} cancelled of ${local.priorOrders} orders here`,
      );
    }

    let external = null;
    try {
      external = await this.externalFraud.check(phone);
    } catch {
      external = null; // a third-party outage never blocks a buyer
    }
    if (external && external.totalParcels > 0) {
      const extRisk = externalRiskLevel(external);
      if (extRisk === 'watch' || extRisk === 'high') {
        reasons.push(
          `${external.returned} of ${external.totalParcels} parcels returned across couriers (${external.provider})`,
        );
      }
      risk = combineRisk(risk, extRisk);
    }

    if (!shieldApplies(rule.applyTo, risk)) return null;
    if (rule.applyTo === 'all' && reasons.length === 0) {
      reasons.push('Shop verifies every storefront order');
    }
    return {
      risk,
      reasons,
      otpRequired: rule.requireOtp,
      advanceRequiredPoisha: rule.advancePoisha,
    };
  }

  // ---- OTP ----------------------------------------------------------------

  /** Called right after a shielded order is created. Best-effort send. */
  async sendOtp(order: OrderDocument, shopNameBn: string): Promise<boolean> {
    const code = String(randomInt(100_000, 999_999));
    this.otps.set(order._id.toString(), {
      codeHash: await bcrypt.hash(code, 8),
      expiresAt: Date.now() + OTP_TTL_MS,
      attempts: 0,
      sentAt: Date.now(),
    });
    return this.sms.send(
      normalizeBdPhone(order.buyerPhone),
      `${shopNameBn}: order confirm করতে code ${code} দিন (১০ মিনিট)`,
    );
  }

  async resendOtp(shop: ShopDocument, orderId: string, phone: string) {
    const order = await this.requireShielded(shop, orderId, phone);
    if (!order.verification?.otpRequired) {
      throw new BadRequestException('This order does not need a code');
    }
    if (order.verification.otpVerifiedAt) {
      throw new BadRequestException('Already confirmed');
    }
    const pending = this.otps.get(orderId);
    if (pending && Date.now() - pending.sentAt < OTP_RESEND_COOLDOWN_MS) {
      throw new BadRequestException('Wait a minute before requesting another code');
    }
    const sent = await this.sendOtp(order, shop.name.bn);
    return { sent, via: this.sms.name };
  }

  async verifyOtp(
    shop: ShopDocument,
    orderId: string,
    phone: string,
    code: string,
  ) {
    const order = await this.requireShielded(shop, orderId, phone);
    if (!order.verification?.otpRequired) {
      throw new BadRequestException('This order does not need a code');
    }
    if (order.verification.otpVerifiedAt) return this.view(order);

    const pending = this.otps.get(orderId);
    if (!pending || pending.expiresAt < Date.now()) {
      this.otps.delete(orderId);
      throw new UnauthorizedException('This code has expired — request a new one');
    }
    if (pending.attempts >= OTP_MAX_ATTEMPTS) {
      this.otps.delete(orderId);
      throw new UnauthorizedException('Too many wrong codes — request a new one');
    }
    if (!(await bcrypt.compare(code, pending.codeHash))) {
      pending.attempts += 1;
      this.otps.set(orderId, pending);
      throw new UnauthorizedException('Wrong code');
    }
    this.otps.delete(orderId);

    const updated = await this.orders.updateById(shop._id.toString(), orderId, {
      $set: { 'verification.otpVerifiedAt': new Date() },
    });
    if (!updated) throw new NotFoundException('Order not found');
    this.events.emit(shop._id.toString(), 'order.updated', {
      orderId,
      status: updated.status,
    });
    return this.view(updated);
  }

  // ---- advance claim --------------------------------------------------------

  async claimAdvance(
    shop: ShopDocument,
    orderId: string,
    phone: string,
    dto: { method: 'bkash' | 'nagad'; trxId: string },
  ) {
    const order = await this.requireShielded(shop, orderId, phone);
    if (!order.verification || order.verification.advanceRequiredPoisha <= 0) {
      throw new BadRequestException('This order does not need an advance');
    }
    const trxId = dto.trxId.trim().toUpperCase();
    if (trxId.length < 6) {
      throw new BadRequestException('Enter the transaction ID from the payment SMS');
    }
    // The same trxId on two orders means one payment is being claimed twice —
    // the reused-screenshot scam. It is recorded either way; the seller sees
    // the clash on both order cards and decides.
    const clashes = await this.orders.findByAdvanceTrxId(
      shop._id.toString(),
      trxId,
      orderId,
    );
    const isDuplicate = clashes.length > 0;
    const updated = await this.orders.updateById(shop._id.toString(), orderId, {
      $set: {
        'verification.advanceClaim': {
          method: dto.method,
          trxId,
          claimedAt: new Date(),
          verifiedAt: null,
          duplicate: isDuplicate,
        },
      },
    });
    // Flag the earlier claims too — the seller may only ever look at one of
    // the two orders, and either one is enough to stop a parcel going out.
    for (const other of clashes) {
      await this.orders.updateById(shop._id.toString(), other._id.toString(), {
        $set: { 'verification.advanceClaim.duplicate': true },
      });
    }
    if (isDuplicate) {
      this.events.emit(shop._id.toString(), 'order.updated', {
        orderId,
        status: updated?.status ?? 'requested',
      });
    }
    if (!updated) throw new NotFoundException('Order not found');
    this.events.emit(shop._id.toString(), 'order.updated', {
      orderId,
      status: updated.status,
    });
    return this.view(updated);
  }

  // ---- helpers ---------------------------------------------------------------

  /**
   * The buyer proves they own the order by knowing both its id and the phone
   * it was placed with — an id alone is not a secret.
   */
  private async requireShielded(
    shop: ShopDocument,
    orderId: string,
    phone: string,
  ): Promise<OrderDocument> {
    const order = await this.orders.findById(shop._id.toString(), orderId);
    if (!order || !order.verification) {
      throw new NotFoundException('Order not found');
    }
    if (normalizeBdPhone(phone) !== normalizeBdPhone(order.buyerPhone)) {
      throw new NotFoundException('Order not found');
    }
    // A dead order takes no more confirmations. Without this a buyer could
    // still send an advance against a cancelled order and claim it here.
    if (TERMINAL_STATUSES.includes(order.status)) {
      throw new BadRequestException(
        `This order is already ${order.status} — please call the shop`,
      );
    }
    return order;
  }

  /** Buyer-facing view: what is still needed, never why. */
  view(order: OrderDocument) {
    const v = order.verification;
    if (!v) return { verified: true, otpRequired: false, advanceRequiredPoisha: 0 };
    return {
      verified: isVerified(v),
      otpRequired: v.otpRequired,
      otpVerified: v.otpVerifiedAt !== null,
      advanceRequiredPoisha: v.advanceRequiredPoisha,
      advanceClaimed: v.advanceClaim !== null,
    };
  }
}

/** Every requirement the rule set has been met by the buyer. */
export function isVerified(v: {
  otpRequired: boolean;
  otpVerifiedAt: Date | null;
  advanceRequiredPoisha: number;
  advanceClaim: unknown | null;
}): boolean {
  if (v.otpRequired && !v.otpVerifiedAt) return false;
  if (v.advanceRequiredPoisha > 0 && !v.advanceClaim) return false;
  return true;
}

