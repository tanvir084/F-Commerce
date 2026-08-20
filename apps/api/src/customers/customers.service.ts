import { randomInt } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { CustomerDocument, ShopDocument } from '../schemas';
import { CustomerRepository } from '../database/repositories/customer.repository';
import { ShopRepository } from '../database/repositories/shop.repository';
import { OrderRepository } from '../database/repositories/order.repository';
import { isValidBdPhone, normalizeBdPhone } from '../orders/screenshot.util';
import { CustomerTokenPayload } from './customer-auth.guard';
import { SMS_PROVIDER, SmsProvider } from './sms.interface';

const BCRYPT_ROUNDS = 10;
const OTP_TTL_MS = 5 * 60_000;
const OTP_MAX_ATTEMPTS = 5;

interface PendingOtp {
  codeHash: string;
  expiresAt: number;
  attempts: number;
}

@Injectable()
export class CustomersService {
  /** key = `${shopId}:${phone}` — in-memory, single instance (see README). */
  private readonly otps = new Map<string, PendingOtp>();

  constructor(
    private readonly customers: CustomerRepository,
    private readonly shops: ShopRepository,
    private readonly orders: OrderRepository,
    private readonly jwt: JwtService,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
  ) {}

  private async shopBySlug(slug: string): Promise<ShopDocument> {
    const shop = await this.shops.findBySlug(slug);
    if (!shop) throw new NotFoundException('Shop not found');
    return shop;
  }

  private normalizePhone(raw: string): string {
    const phone = normalizeBdPhone(raw ?? '');
    if (!isValidBdPhone(phone)) {
      throw new BadRequestException('Enter a valid BD mobile number (01XXXXXXXXX)');
    }
    return phone;
  }

  private token(customer: CustomerDocument): string {
    const payload: CustomerTokenPayload = {
      sub: customer._id.toString(),
      shopId: customer.shopId.toString(),
      typ: 'customer',
    };
    return this.jwt.sign(payload, { expiresIn: '30d' });
  }

  private view(customer: CustomerDocument) {
    return {
      id: customer._id.toString(),
      name: customer.name,
      phone: customer.phone,
      email: customer.email ?? null,
      address: customer.address ?? null,
    };
  }

  /** Register on ONE shop. The same phone may register on other shops too. */
  async register(
    slug: string,
    dto: { name: string; phone: string; password: string; address?: string },
  ) {
    const shop = await this.shopBySlug(slug);
    const phone = this.normalizePhone(dto.phone);
    const shopId = shop._id.toString();

    const existing = await this.customers.findByPhone(shopId, phone);
    if (existing?.passwordHash) {
      throw new ConflictException('An account with this number already exists — log in instead');
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    // A guest who ordered before already has a record: claim it rather than
    // creating a second one (the unique index would reject it anyway).
    const customer = existing
      ? await this.customers.updateById(shopId, existing._id, {
          name: dto.name.trim(),
          passwordHash,
          address: dto.address?.trim() || existing.address,
        })
      : await this.customers.create(shopId, {
          name: dto.name.trim(),
          phone,
          passwordHash,
          address: dto.address?.trim(),
        } as never);

    if (!customer) throw new NotFoundException('Customer not found');
    return { token: this.token(customer), customer: this.view(customer) };
  }

  async login(slug: string, dto: { phone: string; password: string }) {
    const shop = await this.shopBySlug(slug);
    const phone = this.normalizePhone(dto.phone);
    const customer = await this.customers.findByPhone(shop._id.toString(), phone);

    if (
      !customer?.passwordHash ||
      !(await bcrypt.compare(dto.password, customer.passwordHash))
    ) {
      throw new UnauthorizedException('Wrong number or password');
    }
    await this.customers.updateById(shop._id.toString(), customer._id, {
      lastLoginAt: new Date(),
    });
    return { token: this.token(customer), customer: this.view(customer) };
  }

  // ---- OTP login (enabled per shop by the platform admin) -----------------

  async requestOtp(slug: string, rawPhone: string) {
    const shop = await this.shopBySlug(slug);
    if (!shop.otpLoginEnabled) {
      throw new BadRequestException('OTP login is not enabled for this shop');
    }
    const phone = this.normalizePhone(rawPhone);
    const code = String(randomInt(100_000, 999_999));

    this.otps.set(`${shop._id.toString()}:${phone}`, {
      codeHash: await bcrypt.hash(code, 8),
      expiresAt: Date.now() + OTP_TTL_MS,
      attempts: 0,
    });
    await this.sms.send(
      phone,
      `${shop.name.bn}: আপনার login code ${code} (৫ মিনিট)`,
    );
    // The code itself is never returned — only how it was delivered.
    return { sent: true, via: this.sms.name };
  }

  async verifyOtp(
    slug: string,
    dto: { phone: string; code: string; name?: string },
  ) {
    const shop = await this.shopBySlug(slug);
    const shopId = shop._id.toString();
    const phone = this.normalizePhone(dto.phone);
    const key = `${shopId}:${phone}`;
    const pending = this.otps.get(key);

    if (!pending || pending.expiresAt < Date.now()) {
      this.otps.delete(key);
      throw new UnauthorizedException('This code has expired — request a new one');
    }
    if (pending.attempts >= OTP_MAX_ATTEMPTS) {
      this.otps.delete(key);
      throw new UnauthorizedException('Too many wrong codes — request a new one');
    }
    if (!(await bcrypt.compare(dto.code, pending.codeHash))) {
      pending.attempts += 1;
      this.otps.set(key, pending);
      throw new UnauthorizedException('Wrong code');
    }
    this.otps.delete(key);

    const existing = await this.customers.findByPhone(shopId, phone);
    const customer =
      existing ??
      (await this.customers.create(shopId, {
        name: dto.name?.trim() || 'Customer',
        phone,
      } as never));

    await this.customers.updateById(shopId, customer._id, {
      lastLoginAt: new Date(),
    });
    return { token: this.token(customer), customer: this.view(customer) };
  }

  // ---- account -----------------------------------------------------------

  async me(shopId: string, customerId: string) {
    const customer = await this.customers.findById(shopId, customerId);
    if (!customer) throw new NotFoundException('Customer not found');
    return this.view(customer);
  }

  async updateMe(
    shopId: string,
    customerId: string,
    dto: { name?: string; address?: string; email?: string },
  ) {
    const customer = await this.customers.updateById(shopId, customerId, {
      ...(dto.name ? { name: dto.name.trim() } : {}),
      ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
      ...(dto.email !== undefined ? { email: dto.email.trim() } : {}),
    });
    if (!customer) throw new NotFoundException('Customer not found');
    return this.view(customer);
  }

  /**
   * A buyer's orders in THIS shop. Matched by phone so orders placed as a
   * guest before signing up still appear.
   */
  async myOrders(shopId: string, customerId: string) {
    const customer = await this.customers.findById(shopId, customerId);
    if (!customer) throw new NotFoundException('Customer not found');

    const orders = await this.orders.findByPhone(shopId, customer.phone, 50);
    return orders.map((o) => ({
      id: o._id.toString(),
      reference: o._id.toString().slice(-6).toUpperCase(),
      status: o.status,
      channel: o.channel,
      items: o.items.map((i) => ({
        name: i.name,
        qty: i.qty,
        unitPricePoisha: i.unitPricePoisha,
      })),
      subtotalPoisha: o.subtotalPoisha,
      courierPoisha: o.courierPoisha,
      codDuePoisha: o.codDuePoisha,
      // Buyer-facing tracking only — never the courier's internal ids.
      tracking: o.courierBooking
        ? { code: o.courierBooking.trackingCode, url: o.courierBooking.trackingUrl }
        : null,
      createdAt: (o as unknown as { createdAt: Date }).createdAt,
    }));
  }

  /** Called after a guest order so the buyer can claim the account later. */
  async rememberGuest(
    shopId: string,
    dto: { name: string; phone: string; address?: string },
  ) {
    const phone = normalizeBdPhone(dto.phone);
    if (!isValidBdPhone(phone)) return;
    const existing = await this.customers.findByPhone(shopId, phone);
    if (existing) {
      await this.customers.updateById(shopId, existing._id, {
        name: dto.name.trim() || existing.name,
        address: dto.address?.trim() || existing.address,
      });
      return;
    }
    await this.customers
      .create(shopId, {
        name: dto.name.trim() || 'Customer',
        phone,
        address: dto.address?.trim(),
      } as never)
      .catch(() => undefined); // a race on the unique index is harmless
  }
}
