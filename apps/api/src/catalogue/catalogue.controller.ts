import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard, AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { CatalogueService, MAX_IMAGE_BYTES } from './catalogue.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ListProductsQuery } from './dto/list-products.query';
import { CreateUsedUnitDto } from './dto/create-used-unit.dto';
import { SoldOutTodayDto } from './dto/sold-out-today.dto';
import { UpdateUsedUnitDto } from './dto/update-used-unit.dto';

@Controller('products')
@UseGuards(JwtAuthGuard)
export class CatalogueController {
  constructor(private readonly catalogue: CatalogueService) {}

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateProductDto) {
    return this.catalogue.createProduct(user.shopId, dto);
  }

  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListProductsQuery) {
    return this.catalogue.listProducts(user.shopId, query);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.catalogue.getProduct(user.shopId, id);
  }

  /**
   * Pause or resume a product for the rest of the shop's day. A body flag
   * rather than two verbs, so the button has one endpoint in both states.
   */
  @Patch(':id/sold-out-today')
  setSoldOutToday(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: SoldOutTodayDto,
  ) {
    return this.catalogue.setSoldOutToday(user.shopId, id, dto.soldOut);
  }

  /** Candidate sales for linking a QR-tagged unit to the order it went out on. */
  @Get(':id/orders')
  ordersForProduct(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.catalogue.ordersForProduct(user.shopId, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.catalogue.updateProduct(user.shopId, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.catalogue.deleteProduct(user.shopId, id);
  }

  // ---- images -------------------------------------------------------------

  @Post(':id/images')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES } }),
  )
  addImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.catalogue.addImage(user.shopId, id, file);
  }

  @Delete(':id/images')
  removeImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Query('key') key: string,
  ) {
    return this.catalogue.removeImage(user.shopId, id, key);
  }

  // ---- used units (nested create/list; unit-scoped update/delete) ---------

  @Post(':id/units')
  addUnit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CreateUsedUnitDto,
  ) {
    return this.catalogue.addUnit(user.shopId, id, dto);
  }
}

@Controller('units')
@UseGuards(JwtAuthGuard)
export class UnitsController {
  constructor(private readonly catalogue: CatalogueService) {}

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateUsedUnitDto,
  ) {
    return this.catalogue.updateUnit(user.shopId, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.catalogue.deleteUnit(user.shopId, id);
  }

  @Post(':id/images')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES } }),
  )
  addImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.catalogue.addUnitImage(user.shopId, id, file);
  }

  @Delete(':id/images')
  removeImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Query('key') key: string,
  ) {
    return this.catalogue.removeUnitImage(user.shopId, id, key);
  }
}
