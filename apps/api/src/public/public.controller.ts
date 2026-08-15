import { Controller, Get, Param } from '@nestjs/common';
import { PublicService } from './public.service';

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

  @Get('verify/:publicSlug')
  verify(@Param('publicSlug') publicSlug: string) {
    return this.publicService.verifyUnit(publicSlug);
  }
}
