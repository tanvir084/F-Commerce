import { Type } from 'class-transformer';
import {
  IsDate,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { UNIT_GRADES, UnitGrade } from '../../schemas';

export class CreateUsedUnitDto {
  @IsInt()
  @Min(0)
  @Max(100)
  healthPercent: number;

  @IsIn(UNIT_GRADES)
  grade: UnitGrade;

  @IsOptional()
  @IsString()
  testNotes?: string;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  warrantyStart?: Date;
}
