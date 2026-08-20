import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard, AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { PushService } from './push.service';

class BroadcastDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  title: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  body: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  url?: string;
}

/** Seller-side: how many buyers opted in, and sending them an announcement. */
@Controller('push')
@UseGuards(JwtAuthGuard)
export class PushController {
  constructor(private readonly push: PushService) {}

  @Get('status')
  async status(@CurrentUser() user: AuthenticatedUser) {
    return {
      enabled: this.push.enabled,
      subscribers: await this.push.countForShop(user.shopId),
    };
  }

  @Post('broadcast')
  broadcast(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: BroadcastDto,
  ) {
    return this.push.broadcast(user.shopId, dto);
  }
}
