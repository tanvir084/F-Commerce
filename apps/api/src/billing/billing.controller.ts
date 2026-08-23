import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
} from '@nestjs/common';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { JwtAuthGuard, AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { PaymentRepository } from '../database/repositories/payment.repository';
import {
  PAYMENT_METHODS,
  PaymentMethod,
  SHOP_PLANS,
  ShopPlan,
  SubscriptionPaymentDocument,
} from '../schemas';
import { PlanService } from './plan.service';

/** Monthly price per plan, in integer poisha (CLAUDE.md money rule). */
export const PLAN_PRICES: Record<ShopPlan, number> = {
  free: 0,
  standard: 79_900, // ৳799
  pro: 199_900, // ৳1,999
};

class SubmitPaymentDto {
  @IsIn(SHOP_PLANS)
  plan: ShopPlan;

  @IsInt()
  @Min(1)
  @Max(24)
  months: number;

  @IsIn(PAYMENT_METHODS)
  method: PaymentMethod;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  trxId: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  senderPhone?: string;
}

@Controller('billing')
@UseGuards(JwtAuthGuard)
export class BillingController {
  constructor(
    private readonly plans: PlanService,
    private readonly payments: PaymentRepository,
  ) {}

  /** Current plan, limits and AI usage — drives the dashboard banner. */
  @Get('plan')
  async plan(@CurrentUser() user: AuthenticatedUser) {
    const shop = await this.plans.requireShop(user.shopId);
    return { ...this.plans.view(shop), prices: PLAN_PRICES };
  }

  @Get('payments')
  async list(@CurrentUser() user: AuthenticatedUser) {
    const rows = await this.payments.findByShop(user.shopId);
    return rows.map((r) => this.view(r));
  }

  /**
   * Manual payment: the seller pays by bKash/Nagad and submits the trxId.
   * The plan only changes once the platform admin approves it.
   */
  @Post('payments')
  async submit(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SubmitPaymentDto,
  ) {
    if (dto.plan === 'free') {
      throw new BadRequestException('The Free plan needs no payment');
    }
    const trxId = dto.trxId.trim();
    // Checked explicitly rather than leaning on the unique index alone: the
    // index is built asynchronously on a fresh database, and a duplicate
    // submitted in that window would otherwise be accepted. The 11000 catch
    // below stays as the backstop for two truly simultaneous submissions.
    if (await this.payments.findByTrxId(trxId)) {
      throw new BadRequestException('This transaction id was already submitted');
    }
    try {
      const payment = await this.payments.create(user.shopId, {
        plan: dto.plan,
        months: dto.months,
        amountPoisha: PLAN_PRICES[dto.plan] * dto.months,
        method: dto.method,
        trxId,
        senderPhone: dto.senderPhone?.trim(),
      } as never);
      return this.view(payment);
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        throw new BadRequestException('This transaction id was already submitted');
      }
      throw err;
    }
  }

  private view(p: SubscriptionPaymentDocument) {
    return {
      id: p._id.toString(),
      plan: p.plan,
      months: p.months,
      amountPoisha: p.amountPoisha,
      method: p.method,
      trxId: p.trxId,
      status: p.status,
      reviewNote: p.reviewNote ?? null,
      createdAt: (p as unknown as { createdAt: Date }).createdAt,
    };
  }
}
