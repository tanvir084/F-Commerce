import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ReviewDocument } from '../schemas';
import { ReviewRepository } from '../database/repositories/review.repository';
import { OrderRepository } from '../database/repositories/order.repository';
import { isValidBdPhone, normalizeBdPhone } from '../orders/screenshot.util';
import { ShopEventsService } from '../events/shop-events.service';

/** Statuses that prove the buyer actually received (or is receiving) the item. */
const ELIGIBLE_STATUSES = ['pending', 'shipped', 'delivered'];

@Injectable()
export class ReviewsService {
  constructor(
    private readonly reviews: ReviewRepository,
    private readonly orders: OrderRepository,
    private readonly events: ShopEventsService,
  ) {}

  private view(r: ReviewDocument) {
    return {
      id: r._id.toString(),
      rating: r.rating,
      text: r.text ?? null,
      // Buyers are shown by first name + masked number, never in full.
      buyerName: r.buyerName,
      phoneMasked: `${r.phone.slice(0, 5)}***${r.phone.slice(-2)}`,
      createdAt: (r as unknown as { createdAt: Date }).createdAt,
    };
  }

  async listForProduct(shopId: string, productId: string) {
    const rows = await this.reviews.findByProduct(shopId, productId);
    const count = rows.length;
    const average =
      count > 0
        ? Math.round((rows.reduce((s, r) => s + r.rating, 0) / count) * 10) / 10
        : null;
    return { average, count, reviews: rows.map((r) => this.view(r)) };
  }

  /**
   * Only a phone with a real, non-cancelled order for THIS product in THIS
   * shop may review it. Everything else is refused — that is what makes the
   * rating worth reading.
   */
  async create(
    shopId: string,
    productId: string,
    dto: { phone: string; rating: number; text?: string },
  ) {
    const phone = normalizeBdPhone(dto.phone);
    if (!isValidBdPhone(phone)) {
      throw new BadRequestException('Enter a valid BD mobile number (01XXXXXXXXX)');
    }

    const history = await this.orders.findByPhone(shopId, phone, 100);
    const qualifying = history.find(
      (order) =>
        ELIGIBLE_STATUSES.includes(order.status) &&
        order.items.some((item) => item.productId.toString() === productId),
    );
    if (!qualifying) {
      throw new BadRequestException(
        'Only buyers who ordered this product can review it',
      );
    }

    if (await this.reviews.findOneByPhone(shopId, productId, phone)) {
      throw new ConflictException('You have already reviewed this product');
    }

    const review = await this.reviews.create(shopId, {
      productId: qualifying.items.find(
        (i) => i.productId.toString() === productId,
      )!.productId,
      orderId: qualifying._id,
      phone,
      buyerName: qualifying.buyerName,
      rating: dto.rating,
      text: dto.text?.trim() || undefined,
    } as never);
    this.events.emit(shopId, 'review.created', { productId, rating: dto.rating });
    return this.view(review);
  }

  /** Seller moderation: hide or restore, never edit or invent. */
  async setHidden(shopId: string, id: string, hidden: boolean) {
    const review = await this.reviews.setHidden(shopId, id, hidden);
    if (!review) throw new NotFoundException('Review not found');
    return { id, hidden: review.hidden };
  }

  async listForSeller(shopId: string) {
    const rows = await this.reviews.findAll(shopId);
    return rows.map((r) => ({
      ...this.view(r),
      productId: r.productId.toString(),
      hidden: r.hidden,
    }));
  }
}
