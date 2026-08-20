import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Customer, CustomerDocument } from '../../schemas';
import { ShopId } from './shop.repository';

@Injectable()
export class CustomerRepository {
  constructor(
    @InjectModel(Customer.name) private readonly model: Model<Customer>,
  ) {}

  create(
    shopId: ShopId,
    input: Omit<Customer, 'shopId'>,
  ): Promise<CustomerDocument> {
    return this.model.create({ ...input, shopId });
  }

  /** Identity lookup is ALWAYS scoped by shop — never by phone alone. */
  findByPhone(shopId: ShopId, phone: string): Promise<CustomerDocument | null> {
    return this.model.findOne({ shopId, phone }).exec();
  }

  findById(shopId: ShopId, id: ShopId): Promise<CustomerDocument | null> {
    return this.model.findOne({ _id: id, shopId }).exec();
  }

  updateById(
    shopId: ShopId,
    id: ShopId,
    patch: Partial<Omit<Customer, 'shopId'>>,
  ): Promise<CustomerDocument | null> {
    return this.model
      .findOneAndUpdate({ _id: id, shopId }, { $set: patch }, { new: true })
      .exec();
  }

  /** Seller-facing customer list for one shop. */
  findAll(shopId: ShopId, limit = 500): Promise<CustomerDocument[]> {
    return this.model.find({ shopId }).sort({ createdAt: -1 }).limit(limit).exec();
  }
}
