import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Shop,
  ShopSchema,
  Product,
  ProductSchema,
  UsedUnit,
  UsedUnitSchema,
  Policy,
  PolicySchema,
  User,
  UserSchema,
} from '../schemas';
import { ShopRepository } from './repositories/shop.repository';
import { ProductRepository } from './repositories/product.repository';
import { UsedUnitRepository } from './repositories/used-unit.repository';
import { PolicyRepository } from './repositories/policy.repository';
import { UserRepository } from './repositories/user.repository';

const repositories = [
  ShopRepository,
  ProductRepository,
  UsedUnitRepository,
  PolicyRepository,
  UserRepository,
];

/**
 * The only module that touches Mongoose models. Everything else goes through
 * the repositories, whose methods require shopId (see CLAUDE.md tenancy rule).
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Shop.name, schema: ShopSchema },
      { name: Product.name, schema: ProductSchema },
      { name: UsedUnit.name, schema: UsedUnitSchema },
      { name: Policy.name, schema: PolicySchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: repositories,
  exports: repositories,
})
export class DatabaseModule {}
