import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard, AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { ShopRepository } from '../database/repositories/shop.repository';
import { ShopDocument } from '../schemas';
import { UpdateShopDto } from './dto/update-shop.dto';
import { normalizeTheme } from './theme.util';

/** The seller's own shop settings (slug is immutable — it's the public URL). */
@Controller('shops/me')
@UseGuards(JwtAuthGuard)
export class ShopController {
  constructor(private readonly shops: ShopRepository) {}

  @Get()
  async get(@CurrentUser() user: AuthenticatedUser) {
    const shop = await this.shops.findById(user.shopId);
    if (!shop) throw new NotFoundException('Shop not found');
    return this.view(shop);
  }

  @Patch()
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateShopDto,
  ) {
    const shop = await this.shops.updateById(user.shopId, dto);
    if (!shop) throw new NotFoundException('Shop not found');
    return this.view(shop);
  }

  private view(shop: ShopDocument) {
    return {
      id: shop._id.toString(),
      name: shop.name,
      slug: shop.slug,
      contactPhone: shop.contactPhone,
      pickupPoint: shop.pickupPoint ?? null,
      courierFees: {
        insideDhakaPoisha: shop.courierFees.insideDhakaPoisha,
        outsideDhakaPoisha: shop.courierFees.outsideDhakaPoisha,
      },
      pickupDiscountRules: shop.pickupDiscountRules ?? null,
      answerStyle: shop.answerStyle ?? null,
      theme: normalizeTheme(shop.theme),
    };
  }
}
