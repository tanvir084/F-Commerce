import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { BlockedBuyerDocument } from '../schemas';
import { BlockedBuyerRepository } from '../database/repositories/blocked-buyer.repository';
import { OrderRepository } from '../database/repositories/order.repository';
import { isValidBdPhone, normalizeBdPhone } from './screenshot.util';

/** Per-shop buyer blocklist: who this shop refuses new orders from. */
@Injectable()
export class BlocklistService {
  constructor(
    private readonly blocked: BlockedBuyerRepository,
    private readonly orders: OrderRepository,
  ) {}

  async list(shopId: string) {
    const rows = await this.blocked.findAll(shopId);
    return rows.map((r) => this.view(r));
  }

  async block(
    shopId: string,
    dto: { phone: string; reason?: string; buyerName?: string },
  ) {
    const phone = normalizeBdPhone(dto.phone ?? '');
    if (!isValidBdPhone(phone)) {
      throw new BadRequestException('Enter a valid BD mobile number (01XXXXXXXXX)');
    }
    // Fill the name from order history when the caller did not pass one.
    let buyerName = dto.buyerName?.trim();
    if (!buyerName) {
      const history = await this.orders.findByPhone(shopId, phone, 1);
      buyerName = history[0]?.buyerName;
    }
    const row = await this.blocked.create(shopId, {
      phone,
      reason: dto.reason?.trim() || undefined,
      buyerName,
    });
    return this.view(row);
  }

  async unblock(shopId: string, id: string) {
    const removed = await this.blocked.deleteById(shopId, id);
    if (!removed) throw new NotFoundException('Blocked buyer not found');
    return { ok: true };
  }

  isBlocked(shopId: string, phone: string): Promise<boolean> {
    return this.blocked.isBlocked(shopId, normalizeBdPhone(phone));
  }

  /** All blocked phones for this shop — used to tag a list of orders. */
  phones(shopId: string): Promise<Set<string>> {
    return this.blocked.phones(shopId);
  }

  private view(r: BlockedBuyerDocument) {
    return {
      id: r._id.toString(),
      phone: r.phone,
      buyerName: r.buyerName ?? null,
      reason: r.reason ?? null,
      createdAt: (r as unknown as { createdAt: Date }).createdAt,
    };
  }
}
