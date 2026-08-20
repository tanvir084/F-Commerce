import {
  Body,
  Controller,
  Inject,
  Optional,
  Post,
  Res,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Engine } from '@fcommerce/engine';
import { JwtAuthGuard, AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { PlanService } from '../billing/plan.service';
import { ShopRepository } from '../database/repositories/shop.repository';
import { ProductRepository } from '../database/repositories/product.repository';
import { DiscountRepository } from '../database/repositories/discount.repository';
import { UnansweredRepository } from '../database/repositories/unanswered.repository';
import { computeSale } from '../discounts/pricing.util';
import { ENGINE } from '../engine/engine.constants';

class AskDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  question: string;
}

/**
 * Streams the grounded answer as SSE over a POST response:
 *   data: {"delta":"..."}      (repeated)
 *   data: {"done":true,"sources":[{productId,name,pricePoisha,...}]}
 * The web client reads it with fetch + ReadableStream (EventSource can't POST).
 */
// LLM calls are slow and costly — cap per-minute usage.
@Throttle({ default: { limit: 20, ttl: 60_000 } })
@Controller('assistant')
@UseGuards(JwtAuthGuard)
export class AssistantController {
  constructor(
    @Optional() @Inject(ENGINE) private readonly engine: Engine | null,
    private readonly shops: ShopRepository,
    private readonly products: ProductRepository,
    private readonly discounts: DiscountRepository,
    private readonly unanswered: UnansweredRepository,
    private readonly plans: PlanService,
  ) {}

  /** entityId → sale poisha for every product currently on discount. */
  private async activeSalePrices(shopId: string): Promise<Record<string, number>> {
    const campaigns = await this.discounts.findActive(shopId);
    if (campaigns.length === 0) return {};
    const products = await this.products.findAll(shopId);
    const sales: Record<string, number> = {};
    for (const product of products) {
      const sale = computeSale(product, campaigns);
      if (sale) sales[product._id.toString()] = sale.salePricePoisha;
    }
    return sales;
  }

  @Post('ask')
  async ask(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AskDto,
    @Res() res: Response,
  ) {
    if (!this.engine?.llm) {
      throw new ServiceUnavailableException(
        'Assistant is not configured — set LLM_PROVIDER (and pull the model).',
      );
    }
    // Plan gate before any tokens are spent; metered once the call is made.
    await this.plans.assertAiAllowed(user.shopId);
    await this.plans.recordAiUse(user.shopId);

    const shop = await this.shops.findById(user.shopId);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const send = (payload: unknown) =>
      res.write(`data: ${JSON.stringify(payload)}\n\n`);

    try {
      const { stream, sources } = await this.engine.answer({
        shopId: user.shopId,
        question: dto.question,
        styleRules: shop?.answerStyle || undefined,
        salePrices: await this.activeSalePrices(user.shopId),
      });

      // No grounding source → the shop doesn't stock it. Log it as demand
      // signal for the sales report (fire and forget).
      if (sources.length === 0) {
        void this.unanswered.record(user.shopId, dto.question).catch(() => {});
      }

      for await (const delta of stream) {
        send({ delta });
      }

      send({
        done: true,
        sources: sources.map((s) => ({
          productId: s.entityId,
          name: s.meta.name ?? null,
          category: s.meta.category ?? null,
          condition: s.meta.condition ?? null,
          pricePoisha: s.meta.pricePoisha ?? null,
        })),
      });
    } catch (err) {
      send({ error: (err as Error).message });
    } finally {
      res.end();
    }
  }
}
