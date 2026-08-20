import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { OrderDocument, OrderStatus, TERMINAL_STATUSES } from '../schemas';
import { OrderRepository } from '../database/repositories/order.repository';
import { ProductRepository } from '../database/repositories/product.repository';
import { DiscountRepository } from '../database/repositories/discount.repository';
import { ReembedService } from '../engine/reembed.service';
import { computeSale } from '../discounts/pricing.util';
import { CreateOrderDto, UpdateOrderDto } from './dto/order.dto';

@Injectable()
export class OrdersService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly products: ProductRepository,
    private readonly discounts: DiscountRepository,
    private readonly reembed: ReembedService,
  ) {}

  async create(shopId: string, dto: CreateOrderDto) {
    const campaigns = await this.discounts.findActive(shopId);

    // Snapshot each line with today's effective (possibly discounted) price.
    const items = [];
    for (const line of dto.items) {
      const product = await this.products.findById(shopId, line.productId);
      if (!product) {
        throw new NotFoundException(`Product not found: ${line.productId}`);
      }
      const sale = computeSale(product, campaigns);
      items.push({
        productId: product._id,
        name: product.name,
        condition: product.condition,
        unitPricePoisha: sale?.salePricePoisha ?? product.pricePoisha,
        qty: line.qty,
      });
    }

    const subtotalPoisha = items.reduce(
      (sum, i) => sum + i.unitPricePoisha * i.qty,
      0,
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
      channel: dto.channel ?? 'courier',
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
      const product = await this.products.findById(shopId, item.productId);
      if (!product) continue;
      await this.products.updateById(shopId, item.productId, {
        stock: Math.max(0, product.stock - item.qty),
      });
      this.reembed.entityChanged(shopId, item.productId.toString());
    }

    return this.view(order);
  }

  async list(shopId: string, status?: OrderStatus) {
    const orders = await this.orders.findAll(shopId, status);
    return orders.map((o) => this.view(o));
  }

  /**
   * Storefront order request: prices snapshotted now (what the buyer saw),
   * stock untouched until the seller confirms.
   */
  async createRequest(
    shopId: string,
    dto: {
      productId: string;
      qty: number;
      buyerName: string;
      buyerPhone: string;
      channel: 'courier' | 'pickup';
      area?: 'inside' | 'outside';
      address?: string;
      courierFees: { insideDhakaPoisha: number; outsideDhakaPoisha: number };
    },
  ) {
    const product = await this.products.findById(shopId, dto.productId);
    if (!product) throw new NotFoundException('Product not found');
    if (product.stock <= 0) throw new BadRequestException('Stock out');
    if (dto.qty > product.stock) {
      throw new BadRequestException('Not enough stock');
    }

    const campaigns = await this.discounts.findActive(shopId);
    const sale = computeSale(product, campaigns);
    const unitPricePoisha = sale?.salePricePoisha ?? product.pricePoisha;

    const pickupDiscount =
      dto.channel === 'pickup' ? product.pickupDiscountPoisha * dto.qty : 0;
    const subtotalPoisha = Math.max(0, unitPricePoisha * dto.qty - pickupDiscount);
    const courierPoisha =
      dto.channel === 'pickup'
        ? 0
        : dto.area === 'outside'
          ? dto.courierFees.outsideDhakaPoisha
          : dto.courierFees.insideDhakaPoisha;

    const order = await this.orders.create(shopId, {
      buyerName: dto.buyerName,
      buyerPhone: dto.buyerPhone,
      address: dto.address,
      channel: dto.channel,
      items: [
        {
          productId: product._id,
          name: product.name,
          condition: product.condition,
          unitPricePoisha,
          qty: dto.qty,
        },
      ],
      subtotalPoisha,
      courierPoisha,
      advancePoisha: 0,
      codDuePoisha: subtotalPoisha + courierPoisha,
      status: 'requested',
      source: 'storefront',
      stockApplied: false,
    } as never);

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
          const product = await this.products.findById(shopId, item.productId);
          if (!product) continue;
          await this.products.updateById(shopId, item.productId.toString(), {
            stock: Math.max(0, product.stock - item.qty),
          });
          this.reembed.entityChanged(shopId, item.productId.toString());
        }
        await this.orders.updateById(shopId, orderId, {
          $set: { stockApplied: true },
        });
      }
      // Cancelled/returned stock goes back on the shelf — only if it left it.
      if (TERMINAL_STATUSES.includes(dto.status) && order.stockApplied) {
        for (const item of order.items) {
          const product = await this.products.findById(shopId, item.productId);
          if (!product) continue;
          await this.products.updateById(shopId, item.productId.toString(), {
            stock: product.stock + item.qty,
          });
          this.reembed.entityChanged(shopId, item.productId.toString());
        }
      }
    }

    const updated = await this.orders.updateById(shopId, orderId, {
      $set: {
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.trackingNote !== undefined ? { trackingNote: dto.trackingNote } : {}),
        ...(dto.status === 'delivered' ? { deliveredAt: new Date() } : {}),
      },
    });
    return this.view(updated!);
  }

  private view(o: OrderDocument) {
    return {
      id: o._id.toString(),
      buyerName: o.buyerName,
      buyerPhone: o.buyerPhone,
      address: o.address ?? null,
      channel: o.channel,
      items: o.items.map((i) => ({
        productId: (i.productId as Types.ObjectId).toString(),
        name: i.name,
        condition: i.condition,
        unitPricePoisha: i.unitPricePoisha,
        qty: i.qty,
      })),
      subtotalPoisha: o.subtotalPoisha,
      courierPoisha: o.courierPoisha,
      advancePoisha: o.advancePoisha,
      codDuePoisha: o.codDuePoisha,
      status: o.status,
      source: o.source ?? 'dashboard',
      trackingNote: o.trackingNote ?? null,
      deliveredAt: o.deliveredAt ?? null,
      createdAt: (o as unknown as { createdAt: Date }).createdAt,
    };
  }
}
