import { Type } from 'class-transformer';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { JwtAuthGuard, AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { COUPON_TYPES, CouponType } from '../schemas';
import { CouponRepository } from '../database/repositories/coupon.repository';
import { CouponsService } from './coupons.service';

class CreateCouponDto {
  /** Letters, digits, dash — easy to read out over the phone. */
  @Matches(/^[A-Za-z0-9-]{3,24}$/, {
    message: 'Code must be 3-24 letters, digits or dashes',
  })
  code: string;

  @IsIn(COUPON_TYPES)
  type: CouponType;

  @IsInt()
  @Min(1)
  value: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  minOrderPoisha?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  maxDiscountPoisha?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  categories?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsMongoId({ each: true })
  productIds?: string[];

  @Type(() => Date)
  @IsDate()
  startsAt: Date;

  @Type(() => Date)
  @IsDate()
  endsAt: Date;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  usageLimit?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000)
  usageLimitPerPhone?: number;
}

class UpdateCouponDto {
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  usageLimit?: number;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  endsAt?: Date;
}

function checkRules(dto: { type?: CouponType; value?: number; startsAt?: Date; endsAt?: Date }) {
  if (dto.type === 'percent' && dto.value !== undefined && dto.value > 90) {
    throw new BadRequestException('Percent coupon cannot exceed 90%');
  }
  if (dto.startsAt && dto.endsAt && dto.endsAt <= dto.startsAt) {
    throw new BadRequestException('endsAt must be after startsAt');
  }
}

@Controller('coupons')
@UseGuards(JwtAuthGuard)
export class CouponsController {
  constructor(
    private readonly coupons: CouponRepository,
    private readonly service: CouponsService,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser) {
    const rows = await this.coupons.findAll(user.shopId);
    return rows.map((c) => this.service.view(c));
  }

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCouponDto,
  ) {
    checkRules(dto);
    const code = dto.code.trim().toUpperCase();
    // Checked explicitly rather than leaning on the unique index alone: on a
    // fresh database that index is still building, and a duplicate created in
    // that window would be accepted. The 11000 catch stays as the backstop.
    if (await this.coupons.findByCode(user.shopId, code)) {
      throw new BadRequestException('You already have a coupon with this code');
    }
    try {
      const coupon = await this.coupons.create(user.shopId, {
        ...dto,
        code,
        categories: (dto.categories ?? []).map((c) => c.toLowerCase().trim()),
        productIds: dto.productIds ?? [],
        minOrderPoisha: dto.minOrderPoisha ?? 0,
        maxDiscountPoisha: dto.maxDiscountPoisha ?? 0,
        active: dto.active ?? true,
        usageLimit: dto.usageLimit ?? 0,
        usageLimitPerPhone: dto.usageLimitPerPhone ?? 1,
      } as never);
      return this.service.view(coupon);
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        throw new BadRequestException('You already have a coupon with this code');
      }
      throw err;
    }
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateCouponDto,
  ) {
    const coupon = await this.coupons.updateById(user.shopId, id, dto);
    if (!coupon) throw new NotFoundException('Coupon not found');
    return this.service.view(coupon);
  }

  @Delete(':id')
  async remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const removed = await this.coupons.deleteById(user.shopId, id);
    if (!removed) throw new NotFoundException('Coupon not found');
    return { ok: true };
  }
}
