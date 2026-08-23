import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Expense, ExpenseCategory, ExpenseDocument } from '../../schemas';
import { ShopId } from './shop.repository';

export interface CreateExpenseInput {
  category: ExpenseCategory;
  amountPoisha: number;
  note: string;
  spentAt?: Date;
}

@Injectable()
export class ExpenseRepository {
  constructor(
    @InjectModel(Expense.name) private readonly model: Model<Expense>,
  ) {}

  create(shopId: ShopId, input: CreateExpenseInput): Promise<ExpenseDocument> {
    return this.model.create({ ...input, shopId });
  }

  findAll(
    shopId: ShopId,
    range?: { from?: Date; to?: Date },
    limit = 200,
  ): Promise<ExpenseDocument[]> {
    const spentAt: Record<string, Date> = {};
    if (range?.from) spentAt.$gte = range.from;
    if (range?.to) spentAt.$lte = range.to;
    return this.model
      .find({
        shopId,
        ...(Object.keys(spentAt).length > 0 ? { spentAt } : {}),
      })
      .sort({ spentAt: -1 })
      .limit(limit)
      .exec();
  }

  /** Everything spent since a date — the reporting window. */
  findSince(shopId: ShopId, since: Date, limit = 2000): Promise<ExpenseDocument[]> {
    return this.model
      .find({ shopId, spentAt: { $gte: since } })
      .sort({ spentAt: 1 })
      .limit(limit)
      .exec();
  }

  deleteById(shopId: ShopId, id: ShopId): Promise<ExpenseDocument | null> {
    return this.model.findOneAndDelete({ _id: id, shopId }).exec();
  }
}
