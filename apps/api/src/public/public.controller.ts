import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { PublicService } from './public.service';
import {
  AbandonedDto,
  CouponPreviewDto,
  CreateReviewDto,
  NotifyMeDto,
  PublicOrderDto,
  PushSubscribeDto,
} from './dto/public-order.dto';
import {
  CouponRateLimitGuard,
  NotifyRateLimitGuard,
  OrderRateLimitGuard,
  ReviewRateLimitGuard,
} from './order-rate-limit.guard';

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

  /** Checkout coupon preview — validates without consuming a use. */
  @Post('shops/:slug/coupons/preview')
  @UseGuards(CouponRateLimitGuard)
  previewCoupon(@Param('slug') slug: string, @Body() dto: CouponPreviewDto) {
    return this.publicService.previewCoupon(slug, dto);
  }

  @Post('shops/:slug/products/:productId/notify-me')
  @UseGuards(NotifyRateLimitGuard)
  notifyMe(
    @Param('slug') slug: string,
    @Param('productId') productId: string,
    @Body() dto: NotifyMeDto,
  ) {
    return this.publicService.notifyMe(slug, productId, dto);
  }

  @Post('shops/:slug/abandoned')
  @UseGuards(NotifyRateLimitGuard)
  recordAbandoned(@Param('slug') slug: string, @Body() dto: AbandonedDto) {
    return this.publicService.recordAbandoned(slug, dto);
  }

  @Post('shops/:slug/push/subscribe')
  @UseGuards(NotifyRateLimitGuard)
  subscribePush(@Param('slug') slug: string, @Body() dto: PushSubscribeDto) {
    return this.publicService.subscribePush(slug, dto);
  }

  @Get('shops/:slug/products/:productId/reviews')
  reviews(@Param('slug') slug: string, @Param('productId') productId: string) {
    return this.publicService.productReviews(slug, productId);
  }

  @Post('shops/:slug/products/:productId/reviews')
  @UseGuards(ReviewRateLimitGuard)
  createReview(
    @Param('slug') slug: string,
    @Param('productId') productId: string,
    @Body() dto: CreateReviewDto,
  ) {
    return this.publicService.createReview(slug, productId, dto);
  }

  @Get('verify/:publicSlug')
  verify(@Param('publicSlug') publicSlug: string) {
    return this.publicService.verifyUnit(publicSlug);
  }
}
