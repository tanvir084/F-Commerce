import { IsBoolean } from 'class-validator';

export class SoldOutTodayDto {
  /** true pauses the product until the shop's next local midnight. */
  @IsBoolean()
  soldOut: boolean;
}
