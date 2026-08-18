import { IsNotEmpty, IsString } from 'class-validator';

export class CreatePolicyDto {
  /** e.g. "Delivery", "Advance payment", "Service warranty scope" */
  @IsString()
  @IsNotEmpty()
  title: string;

  @IsString()
  @IsNotEmpty()
  body: string;
}
