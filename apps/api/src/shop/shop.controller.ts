import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  COURIER_PROVIDERS,
  CourierRegistry,
} from '../courier/courier-provider.interface';
import { JwtAuthGuard, AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { ShopRepository } from '../database/repositories/shop.repository';
import { DEFAULT_WARRANTY_EXCLUSIONS, ShopDocument } from '../schemas';
import { UpdateShopDto } from './dto/update-shop.dto';
import { normalizeTheme } from './theme.util';

/** The seller's own shop settings (slug is immutable — it's the public URL). */
@Controller('shops/me')
@UseGuards(JwtAuthGuard)
export class ShopController {
  constructor(
    private readonly shops: ShopRepository,
    @Inject(COURIER_PROVIDERS) private readonly couriers: CourierRegistry,
  ) {}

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

  /** Settings "Test connection" buttons — checks the saved courier keys. */
  @Post('courier-test')
  async courierTest(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { provider?: 'steadfast' | 'pathao' },
  ) {
    const shop = await this.shops.findById(user.shopId);
    if (!shop) throw new NotFoundException('Shop not found');
    const provider = body?.provider ?? 'steadfast';

    if (provider === 'pathao') {
      if (!shop.pathao) {
        throw new BadRequestException('Pathao is not connected — save credentials first');
      }
      const ok = await this.couriers.pathao.verifyCredentials(shop.pathao);
      if (!ok) {
        throw new BadRequestException('Pathao rejected the credentials — check them');
      }
      return { ok: true, provider };
    }

    if (!shop.steadfast) {
      throw new BadRequestException('Steadfast is not connected — save API keys first');
    }
    const ok = await this.couriers.steadfast.verifyCredentials(shop.steadfast);
    if (!ok) {
      throw new BadRequestException('Steadfast rejected the API keys — check them');
    }
    return { ok: true, provider };
  }

  /** City list for the Pathao booking dialog. */
  @Get('pathao/cities')
  async pathaoCities(@CurrentUser() user: AuthenticatedUser) {
    const shop = await this.shops.findById(user.shopId);
    if (!shop?.pathao) {
      throw new BadRequestException('Pathao is not connected — save credentials first');
    }
    try {
      return await this.couriers.pathao.cities(shop.pathao);
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Pathao city list failed',
      );
    }
  }

  /** Zones of one city for the Pathao booking dialog. */
  @Get('pathao/cities/:cityId/zones')
  async pathaoZones(
    @CurrentUser() user: AuthenticatedUser,
    @Param('cityId') cityId: string,
  ) {
    const shop = await this.shops.findById(user.shopId);
    if (!shop?.pathao) {
      throw new BadRequestException('Pathao is not connected — save credentials first');
    }
    try {
      return await this.couriers.pathao.zones(shop.pathao, Number(cityId));
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Pathao zone list failed',
      );
    }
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
      warrantyExclusions: shop.warrantyExclusions ?? DEFAULT_WARRANTY_EXCLUSIONS,
      steadfastConnected: !!shop.steadfast?.apiKey,
      pathaoConnected: !!shop.pathao?.clientId,
      theme: normalizeTheme(shop.theme),
    };
  }
}
