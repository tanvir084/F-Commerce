import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { ExpensesController } from './expenses.controller';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [ExpensesController],
})
export class ExpensesModule {}
