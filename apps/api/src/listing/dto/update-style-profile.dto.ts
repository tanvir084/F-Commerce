import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

class HookStyleDto {
  @IsString()
  @IsNotEmpty()
  category: string;

  @IsString()
  @IsNotEmpty()
  style: string;
}

export class UpdateStyleProfileDto {
  @IsOptional()
  @IsString()
  voice?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  forbiddenWords?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  englishTerms?: string[];

  @IsOptional()
  @IsString()
  footerTemplate?: string;

  @IsOptional()
  @IsString()
  hashtagRules?: string;

  @IsOptional()
  @IsString()
  usedDisclosure?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => HookStyleDto)
  hookStyles?: HookStyleDto[];
}
