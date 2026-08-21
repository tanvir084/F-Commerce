import {
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Optional,
  Post,
  Put,
  Res,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { IsMongoId, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Engine, ProductLike, StyleProfileInput } from '@fcommerce/engine';
import { JwtAuthGuard, AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { PlanService } from '../billing/plan.service';
import { ProductRepository } from '../database/repositories/product.repository';
import { ShopRepository } from '../database/repositories/shop.repository';
import { resolveFeatures } from '../shop/features.util';
import { StyleProfileRepository } from '../database/repositories/style-profile.repository';
import { DiscountRepository } from '../database/repositories/discount.repository';
import { computeSale } from '../discounts/pricing.util';
import { ENGINE } from '../engine/engine.constants';
import { UpdateStyleProfileDto } from './dto/update-style-profile.dto';

class GenerateDto {
  @IsMongoId()
  productId: string;

  /** Regeneration feedback, e.g. "shorter hook". */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  feedback?: string;

  /** The previous post being revised. */
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  previous?: string;
}

// LLM generation is slow and costly — cap per-minute usage.
@Throttle({ default: { limit: 20, ttl: 60_000 } })
@Controller()
@UseGuards(JwtAuthGuard)
export class ListingController {
  constructor(
    @Optional() @Inject(ENGINE) private readonly engine: Engine | null,
    private readonly products: ProductRepository,
    private readonly styleProfiles: StyleProfileRepository,
    private readonly discounts: DiscountRepository,
    private readonly shops: ShopRepository,
    private readonly plans: PlanService,
  ) {}

  // ---- style profile ------------------------------------------------------

  @Get('style-profile')
  async getProfile(@CurrentUser() user: AuthenticatedUser) {
    const profile = await this.styleProfiles.findByShop(user.shopId);
    return this.profileView(profile);
  }

  @Put('style-profile')
  async putProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateStyleProfileDto,
  ) {
    const profile = await this.styleProfiles.upsert(user.shopId, dto);
    return this.profileView(profile);
  }

  private profileView(profile: Awaited<ReturnType<StyleProfileRepository['findByShop']>>) {
    return {
      voice: profile?.voice ?? null,
      forbiddenWords: profile?.forbiddenWords ?? [],
      englishTerms: profile?.englishTerms ?? [],
      footerTemplate: profile?.footerTemplate ?? null,
      hashtagRules: profile?.hashtagRules ?? null,
      usedDisclosure: profile?.usedDisclosure ?? null,
      hookStyles: (profile?.hookStyles ?? []).map((h) => ({
        category: h.category,
        style: h.style,
      })),
    };
  }

  // ---- generation (SSE, same wire format as the assistant) ----------------

  @Post('listings/generate')
  async generate(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: GenerateDto,
    @Res() res: Response,
  ) {
    if (!this.engine?.llm) {
      throw new ServiceUnavailableException(
        'Generator is not configured — set LLM_PROVIDER (and pull the model).',
      );
    }
    await this.plans.assertAiAllowed(user.shopId);
    await this.plans.recordAiUse(user.shopId);

    const product = await this.products.findById(user.shopId, dto.productId);
    if (!product) throw new NotFoundException('Product not found');

    const profile = await this.styleProfiles.findByShop(user.shopId);
    const style: StyleProfileInput = {
      voice: profile?.voice,
      forbiddenWords: profile?.forbiddenWords,
      englishTerms: profile?.englishTerms,
      footerTemplate: profile?.footerTemplate,
      hashtagRules: profile?.hashtagRules,
      usedDisclosure: profile?.usedDisclosure,
      hookStyles: profile?.hookStyles,
    };

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const send = (payload: unknown) =>
      res.write(`data: ${JSON.stringify(payload)}\n\n`);

    try {
      const campaigns = await this.discounts.findActive(user.shopId);
      const shop = await this.shops.findById(user.shopId);
      const sale = computeSale(product, campaigns);
      const stream = this.engine.generateListing(
        product.toObject() as unknown as ProductLike,
        style,
        {
          feedback: dto.feedback,
          previous: dto.previous,
          salePricePoisha: sale?.salePricePoisha,
          // Never write about warranty or condition for a shop without them.
          features: shop ? resolveFeatures(shop) : undefined,
        },
      );
      for await (const delta of stream) send({ delta });
      send({ done: true });
    } catch (err) {
      send({ error: (err as Error).message });
    } finally {
      res.end();
    }
  }
}
