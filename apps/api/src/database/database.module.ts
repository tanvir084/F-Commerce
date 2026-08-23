import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Expense,
  ExpenseSchema,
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
  EvalRun,
  EvalRunSchema,
  StyleProfile,
  StyleProfileSchema,
  DiscountCampaign,
  DiscountCampaignSchema,
  Order,
  OrderSchema,
  UnansweredQuestion,
  UnansweredQuestionSchema,
  BlockedBuyer,
  BlockedBuyerSchema,
  SubscriptionPayment,
  SubscriptionPaymentSchema,
  Customer,
  CustomerSchema,
  Coupon,
  CouponSchema,
  CouponRedemption,
  CouponRedemptionSchema,
  StockAlert,
  StockAlertSchema,
  Review,
  ReviewSchema,
  PushSubscriptionRecord,
  PushSubscriptionSchema,
  AbandonedCheckout,
  AbandonedCheckoutSchema,
  WishlistItem,
  WishlistSchema,
} from '../schemas';
import { ShopRepository } from './repositories/shop.repository';
import { ProductRepository } from './repositories/product.repository';
import { UsedUnitRepository } from './repositories/used-unit.repository';
import { PolicyRepository } from './repositories/policy.repository';
import { UserRepository } from './repositories/user.repository';
import { EvalRunRepository } from './repositories/eval-run.repository';
import { StyleProfileRepository } from './repositories/style-profile.repository';
import { DiscountRepository } from './repositories/discount.repository';
import { OrderRepository } from './repositories/order.repository';
import { ExpenseRepository } from './repositories/expense.repository';
import { UnansweredRepository } from './repositories/unanswered.repository';
import { BlockedBuyerRepository } from './repositories/blocked-buyer.repository';
import { PaymentRepository } from './repositories/payment.repository';
import { CustomerRepository } from './repositories/customer.repository';
import { CouponRepository } from './repositories/coupon.repository';
import { StockAlertRepository } from './repositories/stock-alert.repository';
import { ReviewRepository } from './repositories/review.repository';
import { PushRepository } from './repositories/push.repository';
import {
  AbandonedCheckoutRepository,
  WishlistRepository,
} from './repositories/comeback.repository';

const repositories = [
  ShopRepository,
  ProductRepository,
  UsedUnitRepository,
  PolicyRepository,
  UserRepository,
  EvalRunRepository,
  StyleProfileRepository,
  DiscountRepository,
  OrderRepository,
  ExpenseRepository,
  UnansweredRepository,
  BlockedBuyerRepository,
  PaymentRepository,
  CustomerRepository,
  CouponRepository,
  StockAlertRepository,
  ReviewRepository,
  PushRepository,
  AbandonedCheckoutRepository,
  WishlistRepository,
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
      { name: EvalRun.name, schema: EvalRunSchema },
      { name: StyleProfile.name, schema: StyleProfileSchema },
      { name: DiscountCampaign.name, schema: DiscountCampaignSchema },
      { name: Order.name, schema: OrderSchema },
      { name: Expense.name, schema: ExpenseSchema },
      { name: UnansweredQuestion.name, schema: UnansweredQuestionSchema },
      { name: BlockedBuyer.name, schema: BlockedBuyerSchema },
      { name: SubscriptionPayment.name, schema: SubscriptionPaymentSchema },
      { name: Customer.name, schema: CustomerSchema },
      { name: Coupon.name, schema: CouponSchema },
      { name: CouponRedemption.name, schema: CouponRedemptionSchema },
      { name: StockAlert.name, schema: StockAlertSchema },
      { name: Review.name, schema: ReviewSchema },
      {
        name: PushSubscriptionRecord.name,
        schema: PushSubscriptionSchema,
      },
      { name: AbandonedCheckout.name, schema: AbandonedCheckoutSchema },
      { name: WishlistItem.name, schema: WishlistSchema },
    ]),
  ],
  providers: repositories,
  exports: repositories,
})
export class DatabaseModule {}
