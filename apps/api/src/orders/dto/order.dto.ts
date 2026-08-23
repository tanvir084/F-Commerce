import { BD_DISTRICTS } from '../../common/bd-geo';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  ORDER_CHANNELS,
  ORDER_STATUSES,
  OrderChannel,
  OrderStatus,
} from '../../schemas';

class OrderItemDto {
  @IsMongoId()
  productId: string;

  /** Required when the product has variants. */
  @IsOptional()
  @IsMongoId()
  variantId?: string;

  @IsInt()
  @Min(1)
  qty: number;
}

export class CreateOrderDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  buyerName: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  buyerPhone: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  address?: string;

  @IsOptional()
  @IsIn(BD_DISTRICTS, { message: 'district must be one of the 64 districts' })
  district?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  thana?: string;

  @IsOptional()
  @IsIn(ORDER_CHANNELS)
  channel?: OrderChannel;

  /** Courier the seller hands the parcel to (Steadfast, Pathao, RedX, …). */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  courier?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];

  @IsOptional()
  @IsInt()
  @Min(0)
  courierPoisha?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  advancePoisha?: number;

  /**
   * When the sale happened (ISO date). Defaults to now; a seller catching up
   * on yesterday's chat orders can backdate, but never into the future.
   */
  @IsOptional()
  @IsDateString()
  placedAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class UpdateOrderDto {
  @IsOptional()
  @IsIn(ORDER_STATUSES)
  status?: OrderStatus;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  trackingNote?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;

  /** Recorded when the seller hands over a parcel outside the API booking. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  courier?: string;
}
