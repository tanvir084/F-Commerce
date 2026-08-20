import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { PartialType } from '@nestjs/mapped-types';
import { DISCOUNT_TYPES, DiscountType } from '../../schemas';

export class CreateDiscountDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IsIn(DISCOUNT_TYPES)
  type: DiscountType;

  /** percent: 1–90 · flat: integer poisha off. */
  @IsInt()
  @Min(1)
  value: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  categories?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsMongoId({ each: true })
  productIds?: string[];

  @Type(() => Date)
  @IsDate()
  startsAt: Date;

  @Type(() => Date)
  @IsDate()
  endsAt: Date;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  bannerText?: string;

  @IsOptional()
  @IsBoolean()
  showCountdown?: boolean;
}

export class UpdateDiscountDto extends PartialType(CreateDiscountDto) {}
