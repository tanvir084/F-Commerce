import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, UpdateQuery } from 'mongoose';
import { EvalRun, EvalRunDocument } from '../../schemas';
import { ShopId } from './shop.repository';

@Injectable()
export class EvalRunRepository {
  constructor(
    @InjectModel(EvalRun.name) private readonly model: Model<EvalRun>,
  ) {}

  create(shopId: ShopId, data: Partial<EvalRun>): Promise<EvalRunDocument> {
    return this.model.create({ ...data, shopId });
  }

  findById(shopId: ShopId, runId: ShopId): Promise<EvalRunDocument | null> {
    return this.model.findOne({ _id: runId, shopId }).exec();
  }

  /** Newest first; case details excluded to keep the list light. */
  findAll(shopId: ShopId, limit = 30): Promise<EvalRunDocument[]> {
    return this.model
      .find({ shopId }, { cases: 0 })
      .sort({ createdAt: -1 })
      .limit(limit)
      .exec();
  }

  updateById(
    shopId: ShopId,
    runId: ShopId,
    update: UpdateQuery<EvalRun>,
  ): Promise<EvalRunDocument | null> {
    return this.model
      .findOneAndUpdate({ _id: runId, shopId }, update, { new: true })
      .exec();
  }
}
