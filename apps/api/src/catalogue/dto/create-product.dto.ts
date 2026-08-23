import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  PRODUCT_CONDITIONS,
  ProductCondition,
  WARRANTY_UNITS,
  WarrantyUnit,
} from '../../schemas';

export class SpecDto {
  @IsString()
  @IsNotEmpty()
  label: string;

  @IsString()
  @IsNotEmpty()
  value: string;
}

class ProductOptionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  name: string;

  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  values: string[];
}

class ProductVariantDto {
  /** Positionally matches the options array. */
  @IsArray()
  @ArrayMaxSize(2)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  values: string[];

  @IsInt()
  @Min(0)
  pricePoisha: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  stock?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  buyPricePoisha?: number;
}

export class CreateProductDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  category: string;

  @IsIn(PRODUCT_CONDITIONS)
  condition: ProductCondition;

  /** Integer poisha — ৳2,899 is sent as 289900. */
  @IsInt()
  @Min(0)
  pricePoisha: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  stock?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  buyPricePoisha?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3650)
  warrantyMonths?: number;

  @IsOptional()
  @IsIn(WARRANTY_UNITS)
  warrantyUnit?: WarrantyUnit;

  @IsOptional()
  @IsString()
  warrantyNotes?: string;

  /** Sell while out of stock, against a promised date. */
  @IsOptional()
  @IsBoolean()
  preOrderEnabled?: boolean;

  @IsOptional()
  @ValidateIf((o: CreateProductDto) => o.preOrderExpectedAt !== null)
  @IsDateString()
  preOrderExpectedAt?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  preOrderAdvancePoisha?: number;

  /** Option axes, e.g. RAM → 4 GB / 8 GB. At most two. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2)
  @ValidateNested({ each: true })
  @Type(() => ProductOptionDto)
  options?: ProductOptionDto[];

  /** One row per sellable combination; [] removes variants. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => ProductVariantDto)
  variants?: ProductVariantDto[];

  /** null clears the override so the product follows the shop default. */
  @IsOptional()
  @ValidateIf((o: CreateProductDto) => o.pickupDiscountPoisha !== null)
  @IsInt()
  @Min(0)
  pickupDiscountPoisha?: number | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => SpecDto)
  specs?: SpecDto[];
}
