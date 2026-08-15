import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Policy, PolicyDocument } from '../../schemas';
import { ShopId } from './shop.repository';

export interface CreatePolicyInput {
  title: string;
  body: string;
}

@Injectable()
export class PolicyRepository {
  constructor(
    @InjectModel(Policy.name) private readonly model: Model<Policy>,
  ) {}

  create(shopId: ShopId, input: CreatePolicyInput): Promise<PolicyDocument> {
    return this.model.create({ ...input, shopId });
  }

  findById(shopId: ShopId, policyId: ShopId): Promise<PolicyDocument | null> {
    return this.model.findOne({ _id: policyId, shopId }).exec();
  }

  findAll(shopId: ShopId): Promise<PolicyDocument[]> {
    return this.model.find({ shopId }).sort({ createdAt: 1 }).exec();
  }

  updateById(
    shopId: ShopId,
    policyId: ShopId,
    patch: Partial<CreatePolicyInput>,
  ): Promise<PolicyDocument | null> {
    return this.model
      .findOneAndUpdate({ _id: policyId, shopId }, { $set: patch }, {
        new: true,
        runValidators: true,
      })
      .exec();
  }

  deleteById(shopId: ShopId, policyId: ShopId): Promise<PolicyDocument | null> {
    return this.model.findOneAndDelete({ _id: policyId, shopId }).exec();
  }
}
