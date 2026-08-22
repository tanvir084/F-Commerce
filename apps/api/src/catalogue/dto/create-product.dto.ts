import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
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
