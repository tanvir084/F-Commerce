import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { ThemeDto } from './theme.dto';

class ShopNameDto {
  @IsString()
  @IsNotEmpty()
  bn: string;

  @IsString()
  @IsNotEmpty()
  en: string;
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
  pickupPoint?: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => CourierFeesDto)
  courierFees?: CourierFeesDto;

  @IsOptional()
  @IsString()
  pickupDiscountRules?: string;

  @IsOptional()
  @IsString()
  answerStyle?: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ThemeDto)
  theme?: ThemeDto;
}
