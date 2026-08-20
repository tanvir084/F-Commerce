import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { PublicService } from './public.service';
import { PublicOrderDto } from './dto/public-order.dto';
import { OrderRateLimitGuard } from './order-rate-limit.guard';

@Controller('public')
export class PublicController {
  constructor(private readonly publicService: PublicService) {}

  @Get('shops')
  shops() {
    return this.publicService.allShopSlugs();
  }

  @Get('shops/:slug')
  shop(@Param('slug') slug: string) {
    return this.publicService.shopPage(slug);
  }

  @Post('shops/:slug/orders')
  @UseGuards(OrderRateLimitGuard)
  createOrder(@Param('slug') slug: string, @Body() dto: PublicOrderDto) {
    return this.publicService.createOrderRequest(slug, dto);
  }

  @Get('verify/:publicSlug')
  verify(@Param('publicSlug') publicSlug: string) {
    return this.publicService.verifyUnit(publicSlug);
  }
}
