import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { JwtAuthGuard, AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import {
  ORDER_SOURCES,
  ORDER_STATUSES,
  OrderSource,
  OrderStatus,
} from '../schemas';
import { OrdersService } from './orders.service';
import { BlocklistService } from './blocklist.service';
import { CustomerRepository } from '../database/repositories/customer.repository';
import { StockAlertRepository } from '../database/repositories/stock-alert.repository';
import { ProductRepository } from '../database/repositories/product.repository';
import { CreateOrderDto, UpdateOrderDto } from './dto/order.dto';

class RecordCodPayoutDto {
  /** What actually landed — normally codDue minus the courier's fee. */
  @IsInt()
  @Min(0)
  amountPoisha: number;

  @IsOptional()
  @IsDateString()
  receivedAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

class ListOrdersQuery {
  @IsOptional()
  @IsIn(ORDER_STATUSES)
  status?: OrderStatus;

  /** dashboard = orders the seller typed in (Facebook/phone sales). */
  @IsOptional()
  @IsIn(ORDER_SOURCES)
  source?: OrderSource;
}

class BlockBuyerDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  phone: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  buyerName?: string;
}

class BookCourierDto {
  @IsOptional()
  @IsIn(['steadfast', 'pathao'])
  provider?: 'steadfast' | 'pathao';

  @IsOptional()
  @IsInt()
  cityId?: number;

  @IsOptional()
  @IsInt()
  zoneId?: number;
}

@Controller('orders')
@UseGuards(JwtAuthGuard)
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateOrderDto) {
    return this.orders.create(user.shopId, dto);
  }

  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListOrdersQuery) {
    return this.orders.list(user.shopId, query.status, query.source);
  }

  @Post('parse-screenshot')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  parseScreenshot(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.orders.parseScreenshot(user.shopId, file);
  }

  /** What couriers still owe this shop, grouped the way settlement arrives. */
  @Get('cod/receivables')
  codReceivables(@CurrentUser() user: AuthenticatedUser) {
    return this.orders.codReceivables(user.shopId);
  }

  @Post(':id/cod-payout')
  recordCodPayout(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: RecordCodPayoutDto,
  ) {
    return this.orders.recordCodPayout(user.shopId, id, dto);
  }

  @Delete(':id/cod-payout')
  clearCodPayout(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.orders.clearCodPayout(user.shopId, id);
  }

  /** Morning checklist: advances a buyer claims but the seller has not checked. */
  @Get('advances/unverified')
  unverifiedAdvances(@CurrentUser() user: AuthenticatedUser) {
    return this.orders.unverifiedAdvances(user.shopId);
  }

  @Post(':id/advance/verify')
  verifyAdvance(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.orders.verifyAdvance(user.shopId, id);
  }

  @Get('fraud-check/:phone')
  fraudCheck(
    @CurrentUser() user: AuthenticatedUser,
    @Param('phone') phone: string,
  ) {
    return this.orders.fraudCheck(user.shopId, phone);
  }

  @Post(':id/book-courier')
  bookCourier(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: BookCourierDto,
  ) {
    return this.orders.bookCourier(user.shopId, id, {
      provider: body?.provider,
      cityId: body?.cityId,
      zoneId: body?.zoneId,
    });
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateOrderDto,
  ) {
    return this.orders.update(user.shopId, id, dto);
  }
}

/** The shop's own customer list — never leaves this shop. */
@Controller('customers')
@UseGuards(JwtAuthGuard)
export class ShopCustomersController {
  constructor(private readonly customers: CustomerRepository) {}

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser) {
    const rows = await this.customers.findAll(user.shopId);
    return rows.map((c) => ({
      id: c._id.toString(),
      name: c.name,
      phone: c.phone,
      email: c.email ?? null,
      address: c.address ?? null,
      hasAccount: !!c.passwordHash,
      lastLoginAt: c.lastLoginAt ?? null,
      createdAt: (c as unknown as { createdAt: Date }).createdAt,
    }));
  }
}

/** Restock requests — what buyers wanted while it was out of stock. */
@Controller('stock-alerts')
@UseGuards(JwtAuthGuard)
export class StockAlertsController {
  constructor(
    private readonly alerts: StockAlertRepository,
    private readonly products: ProductRepository,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser) {
    const [rows, products] = await Promise.all([
      this.alerts.findPending(user.shopId),
      this.products.findAll(user.shopId, {}),
    ]);
    const byId = new Map(products.map((p) => [p._id.toString(), p]));

    return rows.map((a) => {
      const product = byId.get(a.productId.toString());
      return {
        id: a._id.toString(),
        productId: a.productId.toString(),
        productName: product?.name ?? 'Deleted product',
        // "Ready" = it is back in stock, so this buyer is worth calling now.
        ready: (product?.stock ?? 0) > 0,
        phone: a.phone,
        name: a.name ?? null,
        createdAt: (a as unknown as { createdAt: Date }).createdAt,
      };
    });
  }

  @Post(':id/notified')
  async markNotified(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    const updated = await this.alerts.markNotified(user.shopId, id);
    if (!updated) throw new NotFoundException('Request not found');
    return { ok: true };
  }
}

/** Per-shop buyer blocklist. */
@Controller('blocklist')
@UseGuards(JwtAuthGuard)
export class BlocklistController {
  constructor(private readonly blocklist: BlocklistService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.blocklist.list(user.shopId);
  }

  @Post()
  block(@CurrentUser() user: AuthenticatedUser, @Body() dto: BlockBuyerDto) {
    return this.blocklist.block(user.shopId, dto);
  }

  @Delete(':id')
  unblock(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.blocklist.unblock(user.shopId, id);
  }
}
