import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { DatabaseModule } from '../database/database.module';
import { ComebackModule } from '../comeback/comeback.module';
import { CustomersService } from './customers.service';
import { CustomersController } from './customers.controller';
import { CustomerAuthGuard } from './customer-auth.guard';
import { SMS_PROVIDER } from './sms.interface';
import { LogSmsProvider } from './log-sms.provider';

@Module({
  imports: [
    DatabaseModule,
    ComebackModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
      }),
    }),
  ],
  controllers: [CustomersController],
  providers: [
    CustomersService,
    CustomerAuthGuard,
    {
      // Swappable like every other provider: a real BD SMS gateway drops in
      // here without touching the OTP logic.
      provide: SMS_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const provider = config.get<string>('SMS_PROVIDER') ?? 'log';
        switch (provider) {
          case 'log':
            return new LogSmsProvider();
          default:
            throw new Error(`Unknown SMS_PROVIDER: ${provider}`);
        }
      },
    },
  ],
  exports: [CustomersService, SMS_PROVIDER],
})
export class CustomersModule {}
