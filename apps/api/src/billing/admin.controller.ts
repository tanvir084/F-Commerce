import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { ShopRepository } from '../database/repositories/shop.repository';
import { PaymentRepository } from '../database/repositories/payment.repository';
import {
  PAYMENT_STATUSES,
  PaymentStatus,
  SHOP_PLANS,
  ShopPlan,
} from '../schemas';
import { PlanService } from './plan.service';

class ReviewDto {
  @IsIn(['approved', 'rejected'])
  status: 'approved' | 'rejected';

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

class AdminShopPatchDto {
  @IsOptional()
  @IsIn(SHOP_PLANS)
  plan?: ShopPlan;

  /** Extra paid months granted directly (comps, support cases). */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(24)
  addMonths?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  aiQuotaOverride?: number;

  @IsOptional()
  @IsBoolean()
  otpLoginEnabled?: boolean;
}

/**
 * Platform operator area. Deliberately NOT shop-scoped — this is the one
 * place that reads across tenants, and it is locked to the superadmin role.
 */
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('superadmin')
export class AdminController {
  constructor(
    private readonly shops: ShopRepository,
    private readonly payments: PaymentRepository,
    private readonly plans: PlanService,
  ) {}

  @Get('shops')
  async shops_(@Query('q') q?: string) {
    const all = await this.shops.findAllForAdmin(q);
    return all.map((shop) => {
      const view = this.plans.view(shop);
      return {
        id: shop._id.toString(),
        name: shop.name,
        slug: shop.slug,
        contactPhone: shop.contactPhone,
        plan: view.plan,
        status: view.status,
        expiresAt: view.expiresAt,
        daysLeft: view.daysLeft,
        ai: view.ai,
        otpLoginEnabled: shop.otpLoginEnabled ?? false,
        createdAt: (shop as unknown as { createdAt: Date }).createdAt,
      };
    });
  }

  @Patch('shops/:id')
  async patchShop(@Param('id') id: string, @Body() dto: AdminShopPatchDto) {
    const shop = await this.shops.findById(id);
    if (!shop) throw new NotFoundException('Shop not found');

    if (dto.addMonths) {
      await this.plans.applyPaidMonths(id, dto.plan ?? shop.plan, dto.addMonths);
    } else if (dto.plan) {
      await this.shops.updateById(id, { plan: dto.plan });
    }
    const rest: Record<string, unknown> = {};
    if (dto.aiQuotaOverride !== undefined) rest.aiQuotaOverride = dto.aiQuotaOverride;
    if (dto.otpLoginEnabled !== undefined) rest.otpLoginEnabled = dto.otpLoginEnabled;
    if (Object.keys(rest).length > 0) await this.shops.updateById(id, rest);

    const updated = await this.shops.findById(id);
    if (!updated) throw new NotFoundException('Shop not found');
    return { id, ...this.plans.view(updated), otpLoginEnabled: updated.otpLoginEnabled };
  }

  @Get('payments')
  async paymentQueue(@Query('status') status?: PaymentStatus) {
    if (status && !PAYMENT_STATUSES.includes(status)) {
      throw new BadRequestException('Unknown status');
    }
    const rows = await this.payments.findAllForAdmin(status);
    const shops = await this.shops.findAllForAdmin();
    const byId = new Map(shops.map((s) => [s._id.toString(), s]));
    return rows.map((p) => {
      const shop = byId.get(p.shopId.toString());
      return {
        id: p._id.toString(),
        shopId: p.shopId.toString(),
        shopName: shop?.name.en ?? '—',
        shopSlug: shop?.slug ?? '—',
        plan: p.plan,
        months: p.months,
        amountPoisha: p.amountPoisha,
        method: p.method,
        trxId: p.trxId,
        senderPhone: p.senderPhone ?? null,
        status: p.status,
        reviewNote: p.reviewNote ?? null,
        createdAt: (p as unknown as { createdAt: Date }).createdAt,
      };
    });
  }

  /** Approving a payment is what actually extends the subscription. */
  @Post('payments/:id/review')
  async review(@Param('id') id: string, @Body() dto: ReviewDto) {
    const payment = await this.payments.findById(id);
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.status !== 'pending') {
      throw new BadRequestException('This payment was already reviewed');
    }

    const reviewed = await this.payments.review(id, dto.status, dto.note);
    if (!reviewed) throw new BadRequestException('This payment was already reviewed');

    if (dto.status === 'approved') {
      await this.plans.applyPaidMonths(
        payment.shopId.toString(),
        payment.plan,
        payment.months,
      );
    }
    return { id, status: reviewed.status };
  }
}
