import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomBytes } from 'node:crypto';
import { FILE_STORAGE, FileStorage } from '../storage/storage.interface';
import {
  EXTERNAL_FRAUD_PROVIDER,
  ExternalFraudProvider,
} from '../fraud/fraud-provider.interface';
import {
  COURIER_PROVIDERS,
  CourierRegistry,
} from '../courier/courier-provider.interface';
import { JwtAuthGuard, AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { ShopRepository } from '../database/repositories/shop.repository';
import {
  DEFAULT_RTO_SHIELD,
  DEFAULT_WARRANTY_EXCLUSIONS,
  ShopDocument,
} from '../schemas';
import { mergeFeatures, resolveFeatures, resolveTrustBadges } from './features.util';
import { mergeHours, resolveHours, shopOpenState } from './shop-hours.util';
import { UpdateShopDto } from './dto/update-shop.dto';
import { normalizeTheme } from './theme.util';
import {
  SNIFFED_IMAGE_EXT,
  sniffImageType,
} from '../common/image-sniff.util';

/** The seller's own shop settings (slug is immutable — it's the public URL). */
@Controller('shops/me')
@UseGuards(JwtAuthGuard)
export class ShopController {
  constructor(
    private readonly shops: ShopRepository,
    @Inject(COURIER_PROVIDERS) private readonly couriers: CourierRegistry,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(EXTERNAL_FRAUD_PROVIDER)
    private readonly externalFraud: ExternalFraudProvider,
  ) {}

  /** Storefront cover image — the shop's own banner artwork. */
  @Post('banner')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  async uploadBanner(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Attach an image file');
    // Content check by magic bytes — the client's mimetype header is forgeable.
    const sniffed = sniffImageType(file.buffer);
    if (!sniffed) {
      throw new BadRequestException('Only JPEG, PNG or WebP images are allowed');
    }
    const ext = SNIFFED_IMAGE_EXT[sniffed];
    if (file.size > 5 * 1024 * 1024) {
      throw new BadRequestException('Image exceeds the 5 MB limit');
    }

    const shop = await this.shops.findById(user.shopId);
    if (!shop) throw new NotFoundException('Shop not found');

    const key = `banners/${user.shopId}/${randomBytes(8).toString('base64url')}.${ext}`;
    await this.storage.put(key, file.buffer, sniffed);
    // Replacing an existing banner should not leave the old file behind.
    if (shop.bannerImage) {
      await this.storage.delete(shop.bannerImage).catch(() => undefined);
    }
    const updated = await this.shops.updateById(user.shopId, { bannerImage: key });
    if (!updated) throw new NotFoundException('Shop not found');
    return this.view(updated);
  }

  @Delete('banner')
  async removeBanner(@CurrentUser() user: AuthenticatedUser) {
    const shop = await this.shops.findById(user.shopId);
    if (!shop) throw new NotFoundException('Shop not found');
    if (shop.bannerImage) {
      await this.storage.delete(shop.bannerImage).catch(() => undefined);
    }
    const updated = await this.shops.updateById(user.shopId, { bannerImage: '' });
    if (!updated) throw new NotFoundException('Shop not found');
    return this.view(updated);
  }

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
    // Advance-payment fields are individually optional in the DTO; store a
    // complete object so the schema shape stays predictable.
    const { advancePayment, features, hours, rtoShield, ...rest } = dto;
    // An enabled shield that asks for nothing would silently flag orders the
    // buyer can never clear — reject that rather than store it.
    if (rtoShield?.enabled && !rtoShield.requireOtp && rtoShield.advancePoisha <= 0) {
      throw new BadRequestException(
        'Turn on the SMS code, an advance, or both — or disable the shield',
      );
    }
    const shop = await this.shops.updateById(user.shopId, {
      ...rest,
      // Feature flags are individually optional in the DTO; merge over the
      // stored set so toggling one never resets the others.
      ...(features !== undefined
        ? {
            features: mergeFeatures(
              resolveFeatures(await this.requireShop(user.shopId)),
              features,
            ),
          }
        : {}),
      // Same reasoning as the feature flags: a partial edit merges over what
      // is stored rather than replacing it.
      ...(hours !== undefined
        ? { hours: mergeHours(resolveHours(await this.requireShop(user.shopId)), hours) }
        : {}),
      ...(rtoShield !== undefined ? { rtoShield } : {}),
      ...(advancePayment !== undefined
        ? {
            advancePayment: advancePayment
              ? {
                  bkash: advancePayment.bkash ?? '',
                  nagad: advancePayment.nagad ?? '',
                  instructions: advancePayment.instructions ?? '',
                }
              : null,
          }
        : {}),
    });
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
    const id = Number(cityId);
    if (!Number.isInteger(id) || id <= 0) {
      throw new BadRequestException('Invalid city id');
    }
    try {
      return await this.couriers.pathao.zones(shop.pathao, id);
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Pathao zone list failed',
      );
    }
  }

  private async requireShop(shopId: string): Promise<ShopDocument> {
    const shop = await this.shops.findById(shopId);
    if (!shop) throw new NotFoundException('Shop not found');
    return shop;
  }

  private view(shop: ShopDocument) {
    return {
      id: shop._id.toString(),
      name: shop.name,
      slug: shop.slug,
      contactPhone: shop.contactPhone,
      tagline: shop.tagline ?? null,
      pickupPoint: shop.pickupPoint ?? null,
      courierFees: {
        insideDhakaPoisha: shop.courierFees.insideDhakaPoisha,
        outsideDhakaPoisha: shop.courierFees.outsideDhakaPoisha,
      },
      pickupDiscountPoisha: shop.pickupDiscountPoisha ?? 0,
      pickupDiscountRules: shop.pickupDiscountRules ?? null,
      answerStyle: shop.answerStyle ?? null,
      warrantyExclusions: shop.warrantyExclusions ?? DEFAULT_WARRANTY_EXCLUSIONS,
      bannerImage: shop.bannerImage
        ? this.storage.publicUrl(shop.bannerImage)
        : null,
      notice: shop.notice ?? null,
      advancePayment: shop.advancePayment ?? null,
      facebookPixelId: shop.facebookPixelId ?? null,
      features: resolveFeatures(shop),
      hours: resolveHours(shop),
      openState: shopOpenState(shop),
      trustBadges: resolveTrustBadges(shop),
      whatsapp: shop.whatsapp ?? null,
      messenger: shop.messenger ?? null,
      rtoShield: shop.rtoShield ?? DEFAULT_RTO_SHIELD,
      // Platform-level; sellers cannot switch it on themselves. Lets the
      // settings page say honestly which signals the shield is using.
      crossCourierCheck: this.externalFraud.name !== 'none',
      steadfastConnected: !!shop.steadfast?.apiKey,
      pathaoConnected: !!shop.pathao?.clientId,
      theme: normalizeTheme(shop.theme),
    };
  }
}
