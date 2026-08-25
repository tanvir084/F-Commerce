import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Engine } from '@fcommerce/engine';
import { ENGINE } from '../engine/engine.constants';
import { Types } from 'mongoose';
import {
  OrderDocument,
  OrderSource,
  OrderStatus,
  TERMINAL_STATUSES,
} from '../schemas';
import { OrderRepository } from '../database/repositories/order.repository';
import { ShopRepository } from '../database/repositories/shop.repository';
import { ProductRepository } from '../database/repositories/product.repository';
import { UsedUnitRepository } from '../database/repositories/used-unit.repository';
import { soldOutToday } from '../catalogue/availability.util';
import { shopOpenState } from '../shop/shop-hours.util';
import { DiscountRepository } from '../database/repositories/discount.repository';
import { ReembedService } from '../engine/reembed.service';
import { computeSale } from '../discounts/pricing.util';
import { sniffImageType } from '../common/image-sniff.util';
import { pickupDiscountFor } from '../discounts/pickup.util';
import { areaForDistrict, fullAddress } from '../common/bd-geo';
import { resolveUnit } from '../catalogue/variants.util';
import {
  EXTERNAL_FRAUD_PROVIDER,
  ExternalFraudProvider,
} from '../fraud/fraud-provider.interface';
import {
  COURIER_PROVIDERS,
  CourierName,
  CourierRegistry,
} from '../courier/courier-provider.interface';
import { PhoneStats, riskLevel } from './fraud.util';
import { BlocklistService } from './blocklist.service';
import { PlanService } from '../billing/plan.service';
import { ShopEventsService } from '../events/shop-events.service';
import { PushService } from '../push/push.service';
import {
  isValidBdPhone,
  matchProduct,
  normalizeBdPhone,
  parseModelJson,
} from './screenshot.util';
import { CreateOrderDto, UpdateOrderDto } from './dto/order.dto';
import { isVerified, ShieldDecision } from './verification.service';

/** Buyer-facing wording for the statuses worth interrupting someone about. */
const BUYER_STATUS_MESSAGES: Partial<
  Record<OrderStatus, { title: string; body: string }>
> = {
  pending: {
    title: 'Order confirm হয়েছে ✓',
    body: 'আপনার order দোকান confirm করেছে।',
  },
  shipped: {
    title: 'Parcel পাঠানো হয়েছে 🚚',
    body: 'আপনার order courier-এ দেওয়া হয়েছে।',
  },
  delivered: {
    title: 'Order পৌঁছে গেছে ✓',
    body: 'ধন্যবাদ! Review দিলে আমরা খুশি হব।',
  },
  cancelled: {
    title: 'Order বাতিল হয়েছে',
    body: 'প্রয়োজনে দোকানে যোগাযোগ করুন।',
  },
};

/** How far back a seller may date an order they are catching up on. */
const MAX_BACKDATE_DAYS = 365;

/**
 * A backdated order still has to be a real one: no future sales, and nothing
 * so old that it would silently rewrite a closed month.
 */
function resolvePlacedAt(input?: string): Date {
  if (!input) return new Date();
  const placed = new Date(input);
  if (Number.isNaN(placed.getTime())) {
    throw new BadRequestException('Invalid order date');
  }
  const now = new Date();
  // "Today" from a client clock or timezone ahead of the server arrives as a
  // slightly-future timestamp. That is still today's sale — clamp it to now.
  // Only a date genuinely beyond any timezone skew is a real future order.
  const skewMs = 14 * 60 * 60 * 1000;
  if (placed.getTime() > now.getTime() + skewMs) {
    throw new BadRequestException('An order cannot be dated in the future');
  }
  if (placed.getTime() > now.getTime()) return now;
  const floor = now.getTime() - MAX_BACKDATE_DAYS * 24 * 60 * 60 * 1000;
  if (placed.getTime() < floor) {
    throw new BadRequestException(
      `An order cannot be dated more than ${MAX_BACKDATE_DAYS} days back`,
    );
  }
  return placed;
}

/**
 * What the buyer must do before this order is real. Two independent reasons
 * can ask for an advance — the RTO shield (this phone is risky) and a
 * pre-order (the shop must buy these goods in) — and either alone is enough
 * to need a verification record.
 *
 * The amounts are NOT added together: both are "prove you mean it" deposits
 * rather than fees, so the larger one satisfies both.
 */
function buildVerification(
  shield: ShieldDecision | null | undefined,
  preOrderAdvancePoisha: number,
) {
  if (!shield && preOrderAdvancePoisha <= 0) return null;
  const reasons = shield ? [...shield.reasons] : [];
  if (preOrderAdvancePoisha > 0) {
    reasons.push('Pre-order — the shop orders these goods in');
  }
  return {
    risk: shield?.risk ?? 'good',
    reasons,
    otpRequired: shield?.otpRequired ?? false,
    otpVerifiedAt: null,
    advanceRequiredPoisha: Math.max(
      shield?.advanceRequiredPoisha ?? 0,
      preOrderAdvancePoisha,
    ),
    advanceClaim: null,
  };
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly products: ProductRepository,
    private readonly usedUnits: UsedUnitRepository,
    private readonly discounts: DiscountRepository,
    private readonly reembed: ReembedService,
    @Inject(EXTERNAL_FRAUD_PROVIDER)
    private readonly externalFraud: ExternalFraudProvider,
    @Optional() @Inject(ENGINE) private readonly engine: Engine | null,
    private readonly shops: ShopRepository,
    @Inject(COURIER_PROVIDERS) private readonly couriers: CourierRegistry,
    private readonly blocklist: BlocklistService,
    private readonly plans: PlanService,
    private readonly events: ShopEventsService,
    private readonly push: PushService,
  ) {}

  async create(shopId: string, dto: CreateOrderDto) {
    const campaigns = await this.discounts.findActive(shopId);
    const shop = await this.shops.findById(shopId);
    const channel = dto.channel ?? 'courier';

    // Snapshot each line with today's effective (possibly discounted) price.
    const items = [];
    let pickupDiscountPoisha = 0;
    for (const line of dto.items) {
      const product = await this.products.findById(shopId, line.productId);
      if (!product) {
        throw new NotFoundException(`Product not found: ${line.productId}`);
      }
      // A variant's own price is what the discount applies to.
      const unit = resolveUnit(product, line.variantId);
      const preOrder = unit.stock < line.qty && product.preOrderEnabled;
      const sale = computeSale(
        { _id: product._id, category: product.category, pricePoisha: unit.pricePoisha },
        campaigns,
      );
      items.push({
        productId: product._id,
        name: product.name,
        variantId: unit.variantId,
        variantLabel: unit.label,
        condition: product.condition,
        unitPricePoisha: sale?.salePricePoisha ?? unit.pricePoisha,
        buyPricePoisha: unit.buyPricePoisha,
        qty: line.qty,
        preOrder,
        preOrderExpectedAt: preOrder ? product.preOrderExpectedAt : null,
      });
      // A buyer collecting from the shop gets the same discount whether they
      // ordered on the storefront or over chat.
      pickupDiscountPoisha += pickupDiscountFor(
        product,
        shop ?? {},
        line.qty,
        channel,
      );
    }

    const subtotalPoisha = Math.max(
      0,
      items.reduce((sum, i) => sum + i.unitPricePoisha * i.qty, 0) -
        pickupDiscountPoisha,
    );
    const courierPoisha = dto.courierPoisha ?? 0;
    const advancePoisha = dto.advancePoisha ?? 0;
    if (advancePoisha > subtotalPoisha + courierPoisha) {
      throw new BadRequestException('Advance cannot exceed the order total');
    }

    const order = await this.orders.create(shopId, {
      buyerName: dto.buyerName,
      buyerPhone: dto.buyerPhone,
      address: dto.address,
      district: dto.district,
      thana: dto.thana?.trim() || undefined,
      channel,
      courier: channel === 'courier' ? dto.courier?.trim() || undefined : undefined,
      placedAt: resolvePlacedAt(dto.placedAt),
      note: dto.note?.trim() || undefined,
      items,
      subtotalPoisha,
      courierPoisha,
      advancePoisha,
      codDuePoisha: subtotalPoisha + courierPoisha - advancePoisha,
      status: 'pending',
      source: 'dashboard',
      stockApplied: true,
    } as never);

    // Sold units leave the shelf: decrement stock (floor 0) and re-embed so
    // the assistant/storefront see the new availability.
    for (const item of items) {
      if (item.preOrder) continue; // promised, not yet on the shelf
      await this.products.adjustStock(
        shopId,
        item.productId.toString(),
        item.variantId?.toString() ?? null,
        -item.qty,
      );
      this.reembed.entityChanged(shopId, item.productId.toString());
    }

    return this.view(order);
  }

  async list(shopId: string, status?: OrderStatus, source?: OrderSource) {
    // One pass over the shop's full order history gives every card its
    // per-phone fraud signals without a query per order.
    const [orders, history, blockedPhones] = await Promise.all([
      this.orders.findAll(shopId, status, source),
      this.orders.phoneHistory(shopId),
      this.blocklist.phones(shopId),
    ]);
    const byPhone = new Map<
      string,
      { orders: number; delivered: number; returned: number; cancelled: number }
    >();
    for (const h of history) {
      const s =
        byPhone.get(h.buyerPhone) ??
        { orders: 0, delivered: 0, returned: 0, cancelled: 0 };
      s.orders += 1;
      if (h.status === 'delivered') s.delivered += 1;
      if (h.status === 'returned') s.returned += 1;
      if (h.status === 'cancelled') s.cancelled += 1;
      byPhone.set(h.buyerPhone, s);
    }
    return orders.map((o) => {
      const all =
        byPhone.get(o.buyerPhone) ??
        { orders: 1, delivered: 0, returned: 0, cancelled: 0 };
      const prior: PhoneStats = {
        priorOrders: Math.max(0, all.orders - 1),
        delivered: all.delivered - (o.status === 'delivered' ? 1 : 0),
        returned: all.returned - (o.status === 'returned' ? 1 : 0),
        cancelled: all.cancelled - (o.status === 'cancelled' ? 1 : 0),
      };
      return {
        ...this.view(o),
        fraud: { ...prior, risk: riskLevel(prior) },
        blocked: blockedPhones.has(o.buyerPhone),
        /**
         * Recorded when the claim was made, so a clash with an order outside
         * this page or filter is still shown.
         */
        duplicateAdvance: o.verification?.advanceClaim?.duplicate ?? false,
      };
    });
  }

  /**
   * Screenshot-to-order: a chat screenshot goes through the vision LLM, the
   * result is normalized and fuzzy-matched against the catalogue, and comes
   * back as a DRAFT the seller reviews — never a silently created order.
   */
  async parseScreenshot(
    shopId: string,
    file: { buffer: Buffer; mimetype: string; size: number },
  ) {
    if (!file) {
      throw new BadRequestException('Attach a screenshot image');
    }
    await this.plans.assertAiAllowed(shopId);
    if (!this.engine) {
      throw new BadRequestException(
        'Screenshot parsing is not configured — set LLM_PROVIDER (and pull the model).',
      );
    }
    if (!sniffImageType(file.buffer)) {
      throw new BadRequestException('Only JPEG, PNG or WebP images are allowed');
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new BadRequestException('Image exceeds the 5 MB limit');
    }

    const raw = await this.engine.vision(
      {
        system:
          'You extract order details from chat screenshots (Facebook Messenger, ' +
          'WhatsApp) between a Bangladeshi electronics shop and a buyer. The text ' +
          'may be Bengali, English or Banglish. Reply with STRICT JSON only — no ' +
          'markdown, no explanations — exactly matching this shape:\n' +
          '{"buyerName": string|null, "buyerPhone": string|null, "address": ' +
          'string|null, "channel": "courier"|"pickup"|null, "items": ' +
          '[{"name": string, "qty": number}]}\n' +
          'buyerPhone is the BUYER\'s Bangladeshi mobile number if visible. ' +
          'address is the delivery address if given. channel is "pickup" only if ' +
          'the buyer clearly wants to collect in person. Keep product names as ' +
          'written. qty defaults to 1. Use null for anything not present.',
        user: 'Extract the order from this screenshot.',
      },
      {
        base64: file.buffer.toString('base64'),
        mimeType: sniffImageType(file.buffer) ?? file.mimetype,
      },
    );

    await this.plans.recordAiUse(shopId);
    const extracted = parseModelJson(raw);
    if (!extracted) {
      throw new BadRequestException(
        'Could not read an order from that screenshot — try a clearer crop.',
      );
    }

    const phone = extracted.buyerPhone ? normalizeBdPhone(extracted.buyerPhone) : null;
    const products = await this.products.findAll(shopId);
    const catalogue = products.map((p) => ({ id: p._id.toString(), name: p.name }));

    return {
      buyerName: extracted.buyerName,
      buyerPhone: phone,
      phoneValid: phone ? isValidBdPhone(phone) : false,
      address: extracted.address,
      channel: extracted.channel,
      items: extracted.items.map((item) => {
        const match = matchProduct(item.name, catalogue);
        return {
          name: item.name,
          qty: item.qty,
          productId: match?.id ?? null,
          productName: match?.name ?? null,
        };
      }),
    };
  }

  /** Full check for one phone: this shop's history + the external adapter. */
  async fraudCheck(shopId: string, phone: string) {
    const history = await this.orders.phoneHistory(shopId, phone);
    const stats: PhoneStats = {
      priorOrders: history.length,
      delivered: history.filter((h) => h.status === 'delivered').length,
      returned: history.filter((h) => h.status === 'returned').length,
      cancelled: history.filter((h) => h.status === 'cancelled').length,
    };
    let external = null;
    try {
      external = await this.externalFraud.check(phone);
    } catch {
      external = null; // an adapter outage must never block order handling
    }
    return {
      phone,
      local: { ...stats, risk: riskLevel(stats) },
      external,
      externalProvider: this.externalFraud.name,
    };
  }

  /**
   * Storefront order request: prices snapshotted now (what the buyer saw),
   * stock untouched until the seller confirms.
   */
  async createRequest(
    shopId: string,
    dto: {
      /** A basket; a single-product checkout sends one line. */
      items: Array<{ productId: string; variantId?: string; qty: number }>;
      buyerName: string;
      buyerPhone: string;
      channel: 'courier' | 'pickup';
      area?: 'inside' | 'outside';
      address?: string;
      district?: string;
      thana?: string;
      courierFees: { insideDhakaPoisha: number; outsideDhakaPoisha: number };
      /** Already validated and claimed by CouponsService. */
      coupon?: { code: string; discountPoisha: number };
      /** RTO-shield decision for this phone, or null when it does not apply. */
      shield?: ShieldDecision | null;
    },
  ) {
    const campaigns = await this.discounts.findActive(shopId);
    const shop = await this.shops.findById(shopId);

    // A shop that cooks to order cannot honour an order placed at 3am. One
    // that ships the next morning can, so this is the seller's choice and
    // defaults to accepting — hours must never silently cost a shop a sale.
    if (shop) {
      const state = shopOpenState(shop);
      if (!state.acceptingOrders) {
        throw new BadRequestException(
          state.opensAt
            ? `এখন দোকান বন্ধ — ${state.opensAt}-টায় খুলবে`
            : 'এখন দোকান বন্ধ',
        );
      }
    }

    // Price every line. Stock is checked per variant — 8 GB being sold out
    // must block even when 4 GB is on the shelf — and one bad line fails the
    // whole basket rather than silently dropping out of it.
    const items = [];
    let pickupDiscount = 0;
    let preOrderAdvancePoisha = 0;
    for (const line of dto.items) {
      const product = await this.products.findById(shopId, line.productId);
      if (!product) throw new NotFoundException('Product not found');
      const unit = resolveUnit(product, line.variantId);
      // Paused for today beats every other rule: a seller who tapped "sold
      // out" wants no orders on it, not a pre-order instead.
      if (soldOutToday(product)) {
        throw new BadRequestException('আজকের জন্য শেষ — কাল আবার পাওয়া যাবে');
      }
      // Short stock is only an error for a product that is not on pre-order.
      // A pre-order line is a promise, not a shipment, so it does not consume
      // stock the shop does not have.
      const preOrder = unit.stock < line.qty && product.preOrderEnabled;
      if (!preOrder) {
        if (unit.stock <= 0) throw new BadRequestException('Stock out');
        if (line.qty > unit.stock) {
          throw new BadRequestException('Not enough stock');
        }
      }
      const sale = computeSale(
        { _id: product._id, category: product.category, pricePoisha: unit.pricePoisha },
        campaigns,
      );
      items.push({
        productId: product._id,
        name: product.name,
        variantId: unit.variantId,
        variantLabel: unit.label,
        condition: product.condition,
        unitPricePoisha: sale?.salePricePoisha ?? unit.pricePoisha,
        buyPricePoisha: unit.buyPricePoisha,
        qty: line.qty,
        preOrder,
        preOrderExpectedAt: preOrder ? product.preOrderExpectedAt : null,
      });
      pickupDiscount += pickupDiscountFor(product, shop ?? {}, line.qty, dto.channel);
      // Committing to goods the shop has to order in: per unit, because two
      // pre-ordered units are twice the commitment.
      if (preOrder) {
        preOrderAdvancePoisha += (product.preOrderAdvancePoisha ?? 0) * line.qty;
      }
    }

    const couponDiscount = dto.coupon?.discountPoisha ?? 0;
    const gross = items.reduce((sum, i) => sum + i.unitPricePoisha * i.qty, 0);
    const subtotalPoisha = Math.max(0, gross - pickupDiscount - couponDiscount);
    // The district decides the fee tier; the legacy inside/outside toggle
    // is only consulted when no district was sent (older clients).
    const area = dto.district ? areaForDistrict(dto.district) : dto.area;
    const courierPoisha =
      dto.channel === 'pickup'
        ? 0
        : area === 'outside'
          ? dto.courierFees.outsideDhakaPoisha
          : dto.courierFees.insideDhakaPoisha;

    const order = await this.orders.create(shopId, {
      buyerName: dto.buyerName,
      buyerPhone: dto.buyerPhone,
      address: dto.address,
      district: dto.district,
      thana: dto.thana?.trim() || undefined,
      channel: dto.channel,
      items,
      subtotalPoisha,
      courierPoisha,
      advancePoisha: 0,
      codDuePoisha: subtotalPoisha + courierPoisha,
      couponCode: dto.coupon?.code,
      couponDiscountPoisha: couponDiscount,
      status: 'requested',
      source: 'storefront',
      stockApplied: false,
      verification: buildVerification(dto.shield, preOrderAdvancePoisha),
    } as never);

    // Nudge any open dashboard: a buyer is waiting for confirmation.
    this.events.emit(shopId, 'order.created', {
      orderId: order._id.toString(),
      buyerName: order.buyerName,
    });

    return this.view(order);
  }

  async update(shopId: string, orderId: string, dto: UpdateOrderDto) {
    const order = await this.orders.findById(shopId, orderId);
    if (!order) throw new NotFoundException('Order not found');

    if (dto.status && dto.status !== order.status) {
      if (TERMINAL_STATUSES.includes(order.status)) {
        throw new BadRequestException(
          `Order is already ${order.status} — no further changes`,
        );
      }
      // A storefront request must be confirmed (or rejected) first.
      if (order.status === 'requested' && !['pending', 'cancelled'].includes(dto.status)) {
        throw new BadRequestException('Confirm or reject the request first');
      }
      // Confirming a request takes the items off the shelf.
      if (order.status === 'requested' && dto.status === 'pending') {
        for (const item of order.items) {
          // A pre-ordered line has no stock to take off the shelf; the goods
          // are counted when they arrive and the seller restocks.
          if (item.preOrder) continue;
          await this.products.adjustStock(
            shopId,
            item.productId.toString(),
            item.variantId?.toString() ?? null,
            -item.qty,
          );
          this.reembed.entityChanged(shopId, item.productId.toString());
        }
        await this.orders.updateById(shopId, orderId, {
          $set: { stockApplied: true },
        });
      }
      // Cancelled/returned stock goes back on the shelf — only if it left it.
      if (TERMINAL_STATUSES.includes(dto.status) && order.stockApplied) {
        for (const item of order.items) {
          if (item.preOrder) continue; // nothing left the shelf to return
          await this.products.adjustStock(
            shopId,
            item.productId.toString(),
            item.variantId?.toString() ?? null,
            item.qty,
          );
          this.reembed.entityChanged(shopId, item.productId.toString());
        }
      }
    }

    const deliveredNow = new Date();
    const updated = await this.orders.updateById(shopId, orderId, {
      $set: {
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.trackingNote !== undefined ? { trackingNote: dto.trackingNote } : {}),
        ...(dto.note !== undefined ? { note: dto.note } : {}),
        ...(dto.courier !== undefined ? { courier: dto.courier.trim() || null } : {}),
        ...(dto.status === 'delivered' ? { deliveredAt: deliveredNow } : {}),
      },
    });
    if (!updated) throw new NotFoundException('Order not found');

    // A QR-verified unit's warranty starts when the buyer actually has it.
    // Stamping it on delivery means a seller who never filled in a start date
    // still hands over a unit whose warranty page reads correctly — an unset
    // date is what makes a scanned QR say "no warranty information" at the
    // exact moment the buyer is checking whether to trust the shop.
    if (dto.status === 'delivered') {
      await this.startUnitWarranties(shopId, orderId, deliveredNow);
    }

    this.events.emit(shopId, 'order.updated', { orderId, status: updated.status });

    // Tell the buyer, if they opted into push. Best-effort: a notification
    // failure must never fail the status change the seller just made.
    if (dto.status && dto.status !== order.status) {
      const message = BUYER_STATUS_MESSAGES[dto.status as OrderStatus];
      if (message) {
        void this.push
          .sendToPhone(shopId, updated.buyerPhone, {
            title: message.title,
            body: message.body,
          })
          .catch(() => undefined);
      }
    }
    return this.view(updated);
  }

  /**
   * Book the parcel with the shop's courier account (Steadfast or Pathao).
   * Stores the consignment ids on the order and moves it to `shipped`.
   * Pathao additionally needs the recipient city/zone picked at booking time.
   */
  async bookCourier(
    shopId: string,
    orderId: string,
    opts: { provider?: CourierName; cityId?: number; zoneId?: number } = {},
  ) {
    const providerName: CourierName = opts.provider ?? 'steadfast';
    const order = await this.orders.findById(shopId, orderId);
    if (!order) throw new NotFoundException('Order not found');
    if (order.courierBooking) {
      throw new BadRequestException('A parcel is already booked for this order');
    }
    if (order.channel !== 'courier') {
      throw new BadRequestException('Pickup orders do not need a courier');
    }
    if (order.status === 'requested') {
      throw new BadRequestException('Confirm the request before booking a courier');
    }
    if (!['pending', 'shipped'].includes(order.status)) {
      throw new BadRequestException(`Cannot book a courier for a ${order.status} order`);
    }
    if (!order.address?.trim()) {
      throw new BadRequestException('The order has no delivery address');
    }
    await this.plans.assertFeature(shopId, 'courierBooking');

    const shop = await this.shops.findById(shopId);
    if (!shop) throw new NotFoundException('Shop not found');

    const parcelInput = {
      invoice: order._id.toString().slice(-8).toUpperCase(),
      recipientName: order.buyerName,
      recipientPhone: order.buyerPhone,
      recipientAddress: fullAddress(order),
      codAmountTaka: Math.round(order.codDuePoisha / 100),
      note: order.items.map((i) => `${i.name} x${i.qty}`).join(', '),
    };

    let parcel;
    try {
      if (providerName === 'pathao') {
        if (!shop.pathao) {
          throw new BadRequestException(
            'Pathao is not connected — add credentials in Shop settings',
          );
        }
        if (!opts.cityId || !opts.zoneId) {
          throw new BadRequestException('Pick the recipient city and zone for Pathao');
        }
        parcel = await this.couriers.pathao.createParcel(shop.pathao, {
          ...parcelInput,
          recipientCityId: opts.cityId,
          recipientZoneId: opts.zoneId,
        });
      } else {
        if (!shop.steadfast) {
          throw new BadRequestException(
            'Steadfast is not connected — add API keys in Shop settings',
          );
        }
        parcel = await this.couriers.steadfast.createParcel(shop.steadfast, parcelInput);
      }
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Courier booking failed',
      );
    }

    const updated = await this.orders.updateById(shopId, orderId, {
      $set: {
        courierBooking: {
          provider: providerName,
          consignmentId: parcel.consignmentId,
          trackingCode: parcel.trackingCode,
          trackingUrl: parcel.trackingUrl,
          bookedAt: new Date(),
        },
        status: 'shipped',
        trackingNote: parcel.trackingCode,
        // API bookings record the carrier themselves; manual hand-overs
        // rely on the seller picking one on the order card.
        courier: providerName,
      },
    });
    if (!updated) throw new NotFoundException('Order not found');
    this.events.emit(shopId, 'order.updated', { orderId, status: 'shipped' });

    // Booking a parcel IS a shipment — tell the buyer, with the tracking code.
    void this.push
      .sendToPhone(shopId, updated.buyerPhone, {
        title: BUYER_STATUS_MESSAGES.shipped!.title,
        body: `${BUYER_STATUS_MESSAGES.shipped!.body} Tracking: ${parcel.trackingCode}`,
      })
      .catch(() => undefined);

    return this.view(updated);
  }

  /**
   * Stamp the sale date on every unit handed over on this order, and start
   * any warranty the seller left unset. Best-effort: a bookkeeping detail
   * must never fail the status change the seller just made.
   */
  private async startUnitWarranties(
    shopId: string,
    orderId: string,
    deliveredAt: Date,
  ): Promise<void> {
    try {
      const units = await this.usedUnits.findByOrder(shopId, orderId);
      for (const unit of units) {
        await this.usedUnits.updateById(shopId, unit._id.toString(), {
          soldAt: deliveredAt,
          ...(unit.warrantyStart ? {} : { warrantyStart: deliveredAt }),
        } as never);
      }
    } catch {
      /* the seller can still set the date by hand */
    }
  }

  /**
   * What couriers still owe this shop. Grouped by courier because that is
   * how settlement actually arrives — one payout covering many parcels.
   */
  async codReceivables(shopId: string) {
    const orders = await this.orders.findUnsettledCod(shopId);
    const now = Date.now();
    const DAY = 24 * 60 * 60_000;

    const byCourier = new Map<
      string,
      { courier: string; parcels: number; owedPoisha: number; oldestDays: number }
    >();
    for (const o of orders) {
      const courier = (o.courier ?? o.courierBooking?.provider ?? 'unknown').toLowerCase();
      const days = o.deliveredAt
        ? Math.floor((now - new Date(o.deliveredAt).getTime()) / DAY)
        : 0;
      const row =
        byCourier.get(courier) ??
        { courier, parcels: 0, owedPoisha: 0, oldestDays: 0 };
      row.parcels += 1;
      row.owedPoisha += o.codDuePoisha;
      row.oldestDays = Math.max(row.oldestDays, days);
      byCourier.set(courier, row);
    }

    return {
      totalOwedPoisha: orders.reduce((sum, o) => sum + o.codDuePoisha, 0),
      parcels: orders.length,
      byCourier: [...byCourier.values()].sort((a, b) => b.owedPoisha - a.owedPoisha),
      orders: orders.map((o) => ({
        ...this.view(o),
        /**
         * Days since delivery. A courier settling weekly makes anything past
         * ~10 days worth a phone call.
         */
        waitingDays: o.deliveredAt
          ? Math.floor((now - new Date(o.deliveredAt).getTime()) / DAY)
          : 0,
      })),
    };
  }

  /**
   * Record what actually landed. The amount is entered by the seller rather
   * than assumed from codDue, because couriers deduct their fee from the
   * settlement — booking it as the full amount would overstate income.
   */
  async recordCodPayout(
    shopId: string,
    orderId: string,
    dto: { amountPoisha: number; receivedAt?: string; note?: string },
  ) {
    const order = await this.orders.findById(shopId, orderId);
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== 'delivered') {
      throw new BadRequestException(
        'Only a delivered order has cash for the courier to settle',
      );
    }
    if (order.codPayout) {
      throw new BadRequestException('This payout was already recorded');
    }
    const receivedAt = dto.receivedAt ? new Date(dto.receivedAt) : new Date();
    if (Number.isNaN(receivedAt.getTime())) {
      throw new BadRequestException('Invalid payout date');
    }
    const updated = await this.orders.updateById(shopId, orderId, {
      $set: {
        codPayout: {
          receivedAt,
          amountPoisha: dto.amountPoisha,
          note: dto.note?.trim() ?? '',
        },
      },
    });
    if (!updated) throw new NotFoundException('Order not found');
    this.events.emit(shopId, 'order.updated', { orderId, status: updated.status });
    return this.view(updated);
  }

  /** Undo a mis-entered settlement. */
  async clearCodPayout(shopId: string, orderId: string) {
    const updated = await this.orders.updateById(shopId, orderId, {
      $set: { codPayout: null },
    });
    if (!updated) throw new NotFoundException('Order not found');
    this.events.emit(shopId, 'order.updated', { orderId, status: updated.status });
    return this.view(updated);
  }

  /** The morning checklist: advances claimed but not yet checked off. */
  async unverifiedAdvances(shopId: string) {
    const orders = await this.orders.findUnverifiedAdvances(shopId);
    return orders.map((o) => ({
      ...this.view(o),
      duplicateAdvance: o.verification?.advanceClaim?.duplicate ?? false,
    }));
  }

  /** Seller confirms the money actually landed in their bKash/Nagad. */
  async verifyAdvance(shopId: string, orderId: string) {
    const order = await this.orders.findById(shopId, orderId);
    if (!order?.verification?.advanceClaim) {
      throw new NotFoundException('No advance was claimed on this order');
    }
    const updated = await this.orders.updateById(shopId, orderId, {
      $set: { 'verification.advanceClaim.verifiedAt': new Date() },
    });
    if (!updated) throw new NotFoundException('Order not found');
    this.events.emit(shopId, 'order.updated', { orderId, status: updated.status });
    return this.view(updated);
  }

  /**
   * Public tracking by token. Deliberately thin: status, items and courier
   * tracking — never the buyer's address, the fraud signals, or buy prices.
   */
  async trackByToken(token: string) {
    const order = await this.orders.findByTrackToken(token);
    if (!order) throw new NotFoundException('Tracking link not found');
    const shop = await this.shops.findById(order.shopId.toString());
    if (!shop) throw new NotFoundException('Tracking link not found');

    return {
      status: order.status,
      placedAt: order.placedAt ?? (order as unknown as { createdAt: Date }).createdAt,
      items: order.items.map((i) => ({
        name: i.name,
        variantLabel: i.variantLabel ?? '',
        preOrder: i.preOrder ?? false,
        preOrderExpectedAt: i.preOrderExpectedAt ?? null,
        qty: i.qty,
      })),
      subtotalPoisha: order.subtotalPoisha,
      courierPoisha: order.courierPoisha,
      codDuePoisha: order.codDuePoisha,
      channel: order.channel,
      deliveredAt: order.deliveredAt ?? null,
      courierBooking: order.courierBooking
        ? {
            provider: order.courierBooking.provider,
            trackingCode: order.courierBooking.trackingCode,
            trackingUrl: order.courierBooking.trackingUrl,
          }
        : null,
      shop: {
        name: shop.name,
        slug: shop.slug,
        contactPhone: shop.contactPhone,
        whatsapp: shop.whatsapp ?? null,
      },
    };
  }

  private view(o: OrderDocument) {
    return {
      id: o._id.toString(),
      buyerName: o.buyerName,
      buyerPhone: o.buyerPhone,
      address: o.address ?? null,
      district: o.district ?? null,
      thana: o.thana ?? null,
      /** Contains at least one line that cannot ship yet. */
      hasPreOrder: o.items.some((i) => i.preOrder),
      channel: o.channel,
      courier: o.courier ?? o.courierBooking?.provider ?? null,
      items: o.items.map((i) => ({
        productId: (i.productId as Types.ObjectId).toString(),
        name: i.name,
        variantLabel: i.variantLabel ?? '',
        preOrder: i.preOrder ?? false,
        preOrderExpectedAt: i.preOrderExpectedAt ?? null,
        condition: i.condition,
        unitPricePoisha: i.unitPricePoisha,
        buyPricePoisha: i.buyPricePoisha ?? 0,
        qty: i.qty,
      })),
      subtotalPoisha: o.subtotalPoisha,
      courierPoisha: o.courierPoisha,
      advancePoisha: o.advancePoisha,
      codDuePoisha: o.codDuePoisha,
      status: o.status,
      couponCode: o.couponCode ?? null,
      couponDiscountPoisha: o.couponDiscountPoisha ?? 0,
      source: o.source ?? 'dashboard',
      verification: o.verification
        ? {
            risk: o.verification.risk,
            reasons: o.verification.reasons ?? [],
            otpRequired: o.verification.otpRequired,
            otpVerifiedAt: o.verification.otpVerifiedAt ?? null,
            advanceRequiredPoisha: o.verification.advanceRequiredPoisha ?? 0,
            advanceClaim: o.verification.advanceClaim ?? null,
            verified: isVerified(o.verification),
          }
        : null,
      note: o.note ?? null,
      trackingNote: o.trackingNote ?? null,
      courierBooking: o.courierBooking
        ? {
            provider: o.courierBooking.provider,
            consignmentId: o.courierBooking.consignmentId,
            trackingCode: o.courierBooking.trackingCode,
            trackingUrl: o.courierBooking.trackingUrl,
            bookedAt: o.courierBooking.bookedAt,
          }
        : null,
      deliveredAt: o.deliveredAt ?? null,
      codPayout: o.codPayout
        ? {
            receivedAt: o.codPayout.receivedAt,
            amountPoisha: o.codPayout.amountPoisha,
            note: o.codPayout.note ?? '',
          }
        : null,
      trackToken: o.trackToken ?? null,
      createdAt: (o as unknown as { createdAt: Date }).createdAt,
      // Orders written before backdating existed carry no placedAt.
      placedAt: o.placedAt ?? (o as unknown as { createdAt: Date }).createdAt,
    };
  }
}
