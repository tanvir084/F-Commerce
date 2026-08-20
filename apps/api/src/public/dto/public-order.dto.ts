import {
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

/** Buyer-submitted order request from the storefront product page. */
export class PublicOrderDto {
  @IsMongoId()
  productId: string;

  @IsInt()
  @Min(1)
  @Max(20)
  qty: number;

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

  @IsMongoId()
  productId: string;

  @IsInt()
  @Min(1)
  @Max(20)
  qty: number;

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
