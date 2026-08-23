import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { EXPENSE_CATEGORIES, ExpenseCategory, ExpenseDocument } from '../schemas';
import { ExpenseRepository } from '../database/repositories/expense.repository';
import { JwtAuthGuard, AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';

class CreateExpenseDto {
  @IsIn(EXPENSE_CATEGORIES)
  category: ExpenseCategory;

  @IsInt()
  @Min(0)
  amountPoisha: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  note: string;

  /** When the money went out; defaults to now. */
  @IsOptional()
  @IsDateString()
  spentAt?: string;
}

class ListExpensesQuery {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;
}

/**
 * Running costs: courier bills, packaging, Facebook boosting, rent. Buy price
 * already lives on the product, so this is everything else — without it the
 * reports show gross margin and call it profit.
 */
@Controller('expenses')
@UseGuards(JwtAuthGuard)
export class ExpensesController {
  constructor(private readonly expenses: ExpenseRepository) {}

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListExpensesQuery,
  ) {
    const rows = await this.expenses.findAll(user.shopId, {
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
    });
    return rows.map((e) => this.view(e));
  }

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateExpenseDto,
  ) {
    const created = await this.expenses.create(user.shopId, {
      category: dto.category,
      amountPoisha: dto.amountPoisha,
      note: dto.note.trim(),
      spentAt: dto.spentAt ? new Date(dto.spentAt) : undefined,
    });
    return this.view(created);
  }

  @Delete(':id')
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    const deleted = await this.expenses.deleteById(user.shopId, id);
    if (!deleted) throw new NotFoundException('Expense not found');
    return { deleted: true };
  }

  private view(e: ExpenseDocument) {
    return {
      id: e._id.toString(),
      category: e.category,
      amountPoisha: e.amountPoisha,
      note: e.note,
      spentAt: e.spentAt,
    };
  }
}
