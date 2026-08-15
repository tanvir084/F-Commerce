import { IsEmail, IsNotEmpty, IsString, MinLength } from 'class-validator';

export class SignupDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  password: string;

  @IsString()
  @IsNotEmpty()
  shopNameBn: string;

  @IsString()
  @IsNotEmpty()
  shopNameEn: string;

  @IsString()
  @IsNotEmpty()
  contactPhone: string;
}
