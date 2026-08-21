import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard, AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { ComebackService } from './comeback.service';

/** Seller view: buyers who nearly ordered, and are worth one phone call. */
@Controller('abandoned')
@UseGuards(JwtAuthGuard)
export class AbandonedController {
  constructor(private readonly comeback: ComebackService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.comeback.listAbandoned(user.shopId);
  }

  @Post(':id/handled')
  handled(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.comeback.markAbandonedHandled(user.shopId, id);
  }
}
