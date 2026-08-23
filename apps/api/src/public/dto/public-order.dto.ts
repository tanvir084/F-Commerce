import { BD_DISTRICTS } from '../../common/bd-geo';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsObject,
  ValidateNested,
  IsIn,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** One line of a basket. */
export class CartLineDto {
  @IsMongoId()
  productId: string;

  /** Required when the product has variants. */
  @IsOptional()
  @IsMongoId()
  variantId?: string;

  @IsInt()
  @Min(1)
  @Max(20)
  qty: number;
}

export class PublicOrderDto {
  /**
   * The basket. Optional so a "buy now" straight from a product page — and
   * any older client — can still send a single productId/qty instead.
   */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CartLineDto)
  items?: CartLineDto[];

  @IsOptional()
  @IsMongoId()
  productId?: string;

  @IsOptional()
  @IsMongoId()
  variantId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  qty?: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  buyerName: string;

  // Bangladeshi mobile number: 01XXXXXXXXX (11 digits).
  @Matches(/^01\d{9}$/, { message: 'buyerPhone must be a valid BD mobile number (01XXXXXXXXX)' })
  buyerPhone: string;

  @IsIn(['courier', 'pickup'])
  channel: 'courier' | 'pickup';

  @IsOptional()
  @IsIn(['inside', 'outside'])
  area?: 'inside' | 'outside';

  @IsOptional()
  @IsString()
  @MaxLength(400)
  address?: string;

  /** Structured place; the checkout always sends both for courier orders. */
  @IsOptional()
  @IsIn(BD_DISTRICTS, { message: 'district must be one of the 64 districts' })
  district?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  thana?: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  couponCode?: string;
}

export class CouponPreviewDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(24)
  code: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CartLineDto)
  items?: CartLineDto[];

  @IsOptional()
  @IsMongoId()
  productId?: string;

  /** Required when the product has variants — the coupon is priced on it. */
  @IsOptional()
  @IsMongoId()
  variantId?: string;

  /** Only used with the single-product form; a basket carries its own. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  qty?: number;

  @IsOptional()
  @Matches(/^01\d{9}$/, { message: 'buyerPhone must be a valid BD mobile number' })
  phone?: string;
}

export class CreateReviewDto {
  @Matches(/^01\d{9}$/, {
    message: 'phone must be a valid BD mobile number (01XXXXXXXXX)',
  })
  phone: string;

  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  text?: string;
}

class PushKeysDto {
  @IsString()
  @IsNotEmpty()
  p256dh: string;

  @IsString()
  @IsNotEmpty()
  auth: string;
}

export class PushSubscribeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  endpoint: string;

  @IsObject()
  @ValidateNested()
  @Type(() => PushKeysDto)
  keys: PushKeysDto;

  /** Optional: links the subscription to a buyer for order updates. */
  @IsOptional()
  @Matches(/^01\d{9}$/, { message: 'phone must be a valid BD mobile number' })
  phone?: string;
}

export class AbandonedDto {
  @IsMongoId()
  productId: string;

  @Matches(/^01\d{9}$/, { message: 'phone must be a valid BD mobile number' })
  phone: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  qty?: number;
}

const BD_PHONE = /^01\d{9}$/;

/** Buyer proves ownership of a shielded order: order id from the URL + the phone it was placed with. */
export class VerifyOrderOtpDto {
  @Matches(BD_PHONE, { message: 'phone must be a valid BD mobile number (01XXXXXXXXX)' })
  phone: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'code must be 6 digits' })
  code: string;
}

export class ResendOrderOtpDto {
  @Matches(BD_PHONE, { message: 'phone must be a valid BD mobile number (01XXXXXXXXX)' })
  phone: string;
}

export class ClaimAdvanceDto {
  @Matches(BD_PHONE, { message: 'phone must be a valid BD mobile number (01XXXXXXXXX)' })
  phone: string;

  @IsIn(['bkash', 'nagad'])
  method: 'bkash' | 'nagad';

  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  trxId: string;
}

export class NotifyMeDto {
  @Matches(/^01\d{9}$/, {
    message: 'phone must be a valid BD mobile number (01XXXXXXXXX)',
  })
  phone: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;
}
