import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDate,
  IsIn,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { UNIT_GRADES, UnitGrade, WARRANTY_UNITS, WarrantyUnit } from '../../schemas';

class WarrantyOverrideDto {
  @IsInt()
  @Min(0)
  @Max(3650)
  value: number;

  @IsIn(WARRANTY_UNITS)
  unit: WarrantyUnit;
}

class UnitSerialDto {
  /** Component name for combos (CPU, Motherboard, RAM…); empty for a single device. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  label?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  value: string;
}

export class CreateUsedUnitDto {
  /** Only meaningful for a second-hand unit; a new one is left ungraded. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  healthPercent?: number;

  @IsOptional()
  @IsIn(UNIT_GRADES)
  grade?: UnitGrade;

  @IsOptional()
  @IsString()
  testNotes?: string;

  /**
   * Which sale this physical unit went out on. Linking it starts the warranty
   * automatically when the parcel is delivered, and gives the QR page a sale
   * date. null unlinks.
   */
  @IsOptional()
  @IsMongoId()
  orderId?: string | null;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  warrantyStart?: Date;

  /** null clears the override (falls back to the product default). */
  @IsOptional()
  @ValidateNested()
  @Type(() => WarrantyOverrideDto)
  warrantyOverride?: WarrantyOverrideDto | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => UnitSerialDto)
  serials?: UnitSerialDto[];
}
