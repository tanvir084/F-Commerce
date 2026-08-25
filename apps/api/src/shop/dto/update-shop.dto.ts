import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  RTO_APPLY_TO,
  RtoApplyTo,
  TRUST_BADGE_ICONS,
  TrustBadgeIcon,
} from '../../schemas';
import { ThemeDto } from './theme.dto';

class ShopNameDto {
  @IsString()
  @IsNotEmpty()
  bn: string;

  @IsString()
  @IsNotEmpty()
  en: string;
}

class SteadfastDto {
  @IsString()
  @IsNotEmpty()
  apiKey: string;

  @IsString()
  @IsNotEmpty()
  secretKey: string;
}

class PathaoDto {
  @IsString()
  @IsNotEmpty()
  clientId: string;

  @IsString()
  @IsNotEmpty()
  clientSecret: string;

  @IsString()
  @IsNotEmpty()
  username: string;

  @IsString()
  @IsNotEmpty()
  password: string;

  @IsInt()
  @Min(1)
  storeId: number;
}

class NoticeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  text: string;

  @IsIn(['info', 'success', 'warning'])
  tone: 'info' | 'success' | 'warning';

  @IsBoolean()
  active: boolean;
}

class AdvancePaymentDto {
  @IsOptional()
  @IsString()
  @MaxLength(30)
  bkash?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  nagad?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  instructions?: string;
}

class RtoShieldDto {
  @IsBoolean()
  enabled: boolean;

  @IsIn(RTO_APPLY_TO)
  applyTo: RtoApplyTo;

  @IsBoolean()
  requireOtp: boolean;

  @IsInt()
  @Min(0)
  advancePoisha: number;
}

class FeaturesDto {
  @IsOptional()
  @IsBoolean()
  warranty?: boolean;

  @IsOptional()
  @IsBoolean()
  usedUnits?: boolean;

  @IsOptional()
  @IsBoolean()
  condition?: boolean;
}

/** One weekday. Minutes since local midnight, 0–1439. */
class DayHoursDto {
  @IsBoolean()
  closed: boolean;

  @IsInt()
  @Min(0)
  @Max(1439)
  openMinute: number;

  @IsInt()
  @Min(0)
  @Max(1439)
  closeMinute: number;
}

class HoursDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  /**
   * Exactly seven, Sunday first — a short array would leave the shop with
   * days it has no hours for.
   */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(7)
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => DayHoursDto)
  days?: DayHoursDto[];

  @IsOptional()
  @IsBoolean()
  acceptOrdersWhenClosed?: boolean;
}

class TrustBadgeDto {
  @IsIn(TRUST_BADGE_ICONS)
  icon: TrustBadgeIcon;

  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  text: string;
}

class CourierFeesDto {
  /** Integer poisha — ৳80 is sent as 8000. */
  @IsInt()
  @Min(0)
  insideDhakaPoisha: number;

  @IsInt()
  @Min(0)
  outsideDhakaPoisha: number;
}

export class UpdateShopDto {
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ShopNameDto)
  name?: ShopNameDto;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  contactPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  tagline?: string;

  @IsOptional()
  @IsString()
  pickupPoint?: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => CourierFeesDto)
  courierFees?: CourierFeesDto;

  @IsOptional()
  @IsString()
  pickupDiscountRules?: string;

  /** Flat ৳ discount (in poisha) for any order the buyer picks up. */
  @IsOptional()
  @IsInt()
  @Min(0)
  pickupDiscountPoisha?: number;

  /** Warranty-void conditions shown on verification pages; [] hides the block. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  warrantyExclusions?: string[];

  /** Digits only — a Facebook Pixel id, or empty to remove it. */
  @IsOptional()
  @Matches(/^\d{0,20}$/, { message: 'Pixel id must be digits only' })
  facebookPixelId?: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => FeaturesDto)
  features?: FeaturesDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => HoursDto)
  hours?: HoursDto;

  /** Buyer chat handles; empty hides the button. */
  @IsOptional()
  @IsString()
  @MaxLength(30)
  whatsapp?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  messenger?: string;

  /** RTO shield rule; null switches it off entirely. */
  @IsOptional()
  @ValidateIf((o: UpdateShopDto) => o.rtoShield !== null)
  @IsObject()
  @ValidateNested()
  @Type(() => RtoShieldDto)
  rtoShield?: RtoShieldDto | null;

  /** [] shows no badges at all; null goes back to the feature-based defaults. */
  @IsOptional()
  @ValidateIf((o: UpdateShopDto) => o.trustBadges !== null)
  @IsArray()
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => TrustBadgeDto)
  trustBadges?: TrustBadgeDto[] | null;

  /** null turns advance payment off. */
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AdvancePaymentDto)
  advancePayment?: AdvancePaymentDto | null;

  /** null clears the standing shop notice. */
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => NoticeDto)
  notice?: NoticeDto | null;

  /** null disconnects Steadfast. */
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => SteadfastDto)
  steadfast?: SteadfastDto | null;

  /** null disconnects Pathao. */
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => PathaoDto)
  pathao?: PathaoDto | null;

  @IsOptional()
  @IsString()
  answerStyle?: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ThemeDto)
  theme?: ThemeDto;
}
