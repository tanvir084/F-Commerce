import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CustomersService } from './customers.service';
import { CustomerAuthGuard, AuthenticatedCustomer } from './customer-auth.guard';
import { CurrentCustomer } from './current-customer.decorator';
import { ComebackService } from '../comeback/comeback.service';

class RegisterDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  phone: string;

  @IsString()
  @MinLength(6)
  @MaxLength(72)
  password: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  address?: string;
}

class LoginDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  phone: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(72)
  password: string;
}

class OtpRequestDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  phone: string;
}

class OtpVerifyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  phone: string;

  @IsString()
  @Length(6, 6)
  code: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;
}

class UpdateMeDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  address?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  email?: string;
}

/**
 * Buyer accounts, always under a shop slug: identity is per shop, so the
 * same phone can hold separate accounts at different shops.
 */
@Controller('public/shops/:slug/account')
export class CustomersController {
  constructor(
    private readonly customers: CustomersService,
    private readonly comeback: ComebackService,
  ) {}

  // Credential endpoints get their own tight limit.
  @Post('register')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  register(@Param('slug') slug: string, @Body() dto: RegisterDto) {
    return this.customers.register(slug, dto);
  }

  @Post('login')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  login(@Param('slug') slug: string, @Body() dto: LoginDto) {
    return this.customers.login(slug, dto);
  }

  @Post('otp/request')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  requestOtp(@Param('slug') slug: string, @Body() dto: OtpRequestDto) {
    return this.customers.requestOtp(slug, dto.phone);
  }

  @Post('otp/verify')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  verifyOtp(@Param('slug') slug: string, @Body() dto: OtpVerifyDto) {
    return this.customers.verifyOtp(slug, dto);
  }

  @Get('me')
  @UseGuards(CustomerAuthGuard)
  me(@CurrentCustomer() customer: AuthenticatedCustomer) {
    return this.customers.me(customer.shopId, customer.customerId);
  }

  @Patch('me')
  @UseGuards(CustomerAuthGuard)
  updateMe(
    @CurrentCustomer() customer: AuthenticatedCustomer,
    @Body() dto: UpdateMeDto,
  ) {
    return this.customers.updateMe(customer.shopId, customer.customerId, dto);
  }

  @Get('wishlist')
  @UseGuards(CustomerAuthGuard)
  wishlist(@CurrentCustomer() customer: AuthenticatedCustomer) {
    return this.comeback.listWishlist(customer.shopId, customer.customerId);
  }

  @Post('wishlist/:productId')
  @UseGuards(CustomerAuthGuard)
  addWishlist(
    @CurrentCustomer() customer: AuthenticatedCustomer,
    @Param('productId') productId: string,
  ) {
    return this.comeback.addToWishlist(
      customer.shopId,
      customer.customerId,
      productId,
    );
  }

  @Delete('wishlist/:productId')
  @UseGuards(CustomerAuthGuard)
  removeWishlist(
    @CurrentCustomer() customer: AuthenticatedCustomer,
    @Param('productId') productId: string,
  ) {
    return this.comeback.removeFromWishlist(
      customer.shopId,
      customer.customerId,
      productId,
    );
  }

  @Get('orders')
  @UseGuards(CustomerAuthGuard)
  orders(@CurrentCustomer() customer: AuthenticatedCustomer) {
    return this.customers.myOrders(customer.shopId, customer.customerId);
  }
}
