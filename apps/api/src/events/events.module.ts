import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { ShopEventsService } from './shop-events.service';
import { EventsController } from './events.controller';

/**
 * The bus depends on nothing, so any module that emits simply imports this
 * one. (Deliberately not @Global: a test module that forgets it would then
 * fail at runtime instead of at wiring time.)
 */
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
      }),
    }),
  ],
  controllers: [EventsController],
  providers: [ShopEventsService],
  exports: [ShopEventsService],
})
export class EventsModule {}
