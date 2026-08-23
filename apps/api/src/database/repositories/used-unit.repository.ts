import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { UsedUnit, UsedUnitDocument, UnitGrade, WarrantyUnit } from '../../schemas';
import { ShopId } from './shop.repository';

export interface CreateUsedUnitInput {
  productId: ShopId;
  /** Unset for a unit sold as new — there is nothing to grade. */
  healthPercent?: number;
  grade?: UnitGrade;
  testNotes?: string;
  warrantyStart?: Date;
  warrantyOverride?: { value: number; unit: WarrantyUnit } | null;
  serials?: Array<{ label?: string; value: string }>;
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
    return this.model.findOne({ _id: unitId, shopId, deletedAt: null }).exec();
  }

  findAllByProduct(shopId: ShopId, productId: ShopId): Promise<UsedUnitDocument[]> {
    return this.model
      .find({ shopId, productId, deletedAt: null })
      .sort({ createdAt: -1 })
      .exec();
  }

  updateById(
    shopId: ShopId,
    unitId: ShopId,
    patch: Partial<Omit<CreateUsedUnitInput, 'productId'>> & { images?: string[] },
  ): Promise<UsedUnitDocument | null> {
    return this.model
      .findOneAndUpdate(
        { _id: unitId, shopId, deletedAt: null },
        { $set: patch },
        { new: true, runValidators: true },
      )
      .exec();
  }

  /** Soft delete — the physical unit may be sold/returned; history stays. */
  softDeleteById(shopId: ShopId, unitId: ShopId): Promise<UsedUnitDocument | null> {
    return this.model
      .findOneAndUpdate(
        { _id: unitId, shopId, deletedAt: null },
        { $set: { deletedAt: new Date() } },
        { new: true },
      )
      .exec();
  }

  /**
   * Deliberately NOT shop-scoped: the public verification page (/v/[slug],
   * Week 3) is opened by buyers who only hold the slug. The slug is an
   * unguessable random token, and the result carries shopId for display.
   */
  /** Units handed over on one order — used to start their warranty. */
  findByOrder(shopId: ShopId, orderId: ShopId): Promise<UsedUnitDocument[]> {
    return this.model.find({ shopId, orderId, deletedAt: null }).exec();
  }

  findByPublicSlug(publicSlug: string): Promise<UsedUnitDocument | null> {
    return this.model.findOne({ publicSlug, deletedAt: null }).exec();
  }
}
