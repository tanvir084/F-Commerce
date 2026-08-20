import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { IsBoolean } from 'class-validator';
import { JwtAuthGuard, AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { ReviewsService } from './reviews.service';

class HideReviewDto {
  @IsBoolean()
  hidden: boolean;
}

/** Seller-side moderation of their own product reviews. */
@Controller('reviews')
@UseGuards(JwtAuthGuard)
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.reviews.listForSeller(user.shopId);
  }

  @Patch(':id')
  hide(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: HideReviewDto,
  ) {
    return this.reviews.setHidden(user.shopId, id, dto.hidden);
  }
}
