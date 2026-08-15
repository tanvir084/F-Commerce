import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { UsedUnit, UsedUnitDocument, UnitGrade } from '../../schemas';
import { ShopId } from './shop.repository';

export interface CreateUsedUnitInput {
  productId: ShopId;
  healthPercent: number;
  grade: UnitGrade;
  testNotes?: string;
  warrantyStart?: Date;
}

@Injectable()
export class UsedUnitRepository {
  constructor(
    @InjectModel(UsedUnit.name) private readonly model: Model<UsedUnit>,
  ) {}

  create(shopId: ShopId, input: CreateUsedUnitInput): Promise<UsedUnitDocument> {
    return this.model.create({ ...input, shopId });
  }

  findById(shopId: ShopId, unitId: ShopId): Promise<UsedUnitDocument | null> {
    return this.model.findOne({ _id: unitId, shopId }).exec();
  }

  findAllByProduct(shopId: ShopId, productId: ShopId): Promise<UsedUnitDocument[]> {
    return this.model.find({ shopId, productId }).sort({ createdAt: -1 }).exec();
  }

  updateById(
    shopId: ShopId,
    unitId: ShopId,
    patch: Partial<Omit<CreateUsedUnitInput, 'productId'>>,
  ): Promise<UsedUnitDocument | null> {
    return this.model
      .findOneAndUpdate({ _id: unitId, shopId }, { $set: patch }, {
        new: true,
        runValidators: true,
      })
      .exec();
  }

  deleteById(shopId: ShopId, unitId: ShopId): Promise<UsedUnitDocument | null> {
    return this.model.findOneAndDelete({ _id: unitId, shopId }).exec();
  }

  /**
   * Deliberately NOT shop-scoped: the public verification page (/v/[slug],
   * Week 3) is opened by buyers who only hold the slug. The slug is an
   * unguessable random token, and the result carries shopId for display.
   */
  findByPublicSlug(publicSlug: string): Promise<UsedUnitDocument | null> {
    return this.model.findOne({ publicSlug }).exec();
  }
}
