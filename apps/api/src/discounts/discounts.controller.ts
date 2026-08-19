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
import { JwtAuthGuard, AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import {
  DiscountRepository,
} from '../database/repositories/discount.repository';
import { DiscountCampaignDocument } from '../schemas';
import { CreateDiscountDto, UpdateDiscountDto } from './dto/discount.dto';

function checkRules(dto: { type?: string; value?: number; startsAt?: Date; endsAt?: Date }) {
  if (dto.type === 'percent' && dto.value !== undefined && dto.value > 90) {
    throw new BadRequestException('Percent discount cannot exceed 90%');
  }
  if (dto.startsAt && dto.endsAt && dto.endsAt <= dto.startsAt) {
    throw new BadRequestException('endsAt must be after startsAt');
  }
}

@Controller('discounts')
@UseGuards(JwtAuthGuard)
export class DiscountsController {
  constructor(private readonly discounts: DiscountRepository) {}

  @Post()
  async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateDiscountDto) {
    checkRules(dto);
    const campaign = await this.discounts.create(user.shopId, {
      ...dto,
      categories: (dto.categories ?? []).map((c) => c.toLowerCase().trim()),
      productIds: dto.productIds ?? [],
      active: dto.active ?? true,
    });
    return this.view(campaign);
  }

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser) {
    const campaigns = await this.discounts.findAll(user.shopId);
    const now = Date.now();
    return campaigns.map((c) => this.view(c, now));
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateDiscountDto,
  ) {
    checkRules(dto);
    const campaign = await this.discounts.updateById(user.shopId, id, {
      ...dto,
      ...(dto.categories
        ? { categories: dto.categories.map((c) => c.toLowerCase().trim()) }
        : {}),
    });
    if (!campaign) throw new NotFoundException('Campaign not found');
    return this.view(campaign);
  }

  @Delete(':id')
  async remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const campaign = await this.discounts.deleteById(user.shopId, id);
    if (!campaign) throw new NotFoundException('Campaign not found');
    return { deleted: true };
  }

  private view(c: DiscountCampaignDocument, now = Date.now()) {
    return {
      id: c._id.toString(),
      name: c.name,
      type: c.type,
      value: c.value,
      categories: c.categories,
      productIds: c.productIds.map((id) => id.toString()),
      startsAt: c.startsAt,
      endsAt: c.endsAt,
      active: c.active,
      bannerText: c.bannerText ?? null,
      running:
        c.active && c.startsAt.getTime() <= now && c.endsAt.getTime() >= now,
    };
  }
}
