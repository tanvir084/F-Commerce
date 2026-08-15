import { IsIn, IsOptional, IsString } from 'class-validator';
import { PRODUCT_CONDITIONS, ProductCondition } from '../../schemas';

export class ListProductsQuery {
  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsIn(PRODUCT_CONDITIONS)
  condition?: ProductCondition;

  /** Case-insensitive substring match on the name. */
  @IsOptional()
  @IsString()
  search?: string;
}
