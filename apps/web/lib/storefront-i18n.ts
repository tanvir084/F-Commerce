/**
 * Buyer-facing storefront strings in both languages. Which one renders is a
 * BRAND choice (theme.lang, set in the Storefront design editor) — unlike the
 * dashboard's per-user toggle. Technical terms stay English in both.
 */
import { formatTaka, toBengaliDigits } from './format';
import type { ThemeLang } from './theme';

export function nIn(lang: ThemeLang, value: number | string): string {
  return lang === 'bn' ? toBengaliDigits(value) : String(value);
}

export function takaIn(lang: ThemeLang, pricePoisha: number): string {
  if (lang === 'bn') return formatTaka(pricePoisha);
  return `৳${(pricePoisha / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export interface StorefrontStrings {
  allProducts: string;
  searchPlaceholder: string;
  searchGo: string;
  searchClear: string;
  searchResults: (n: string, q: string) => string;
  searchNothing: (q: string) => string;
  searchClearCta: string;
  deliveryInfo: string;
  nationwide: string;
  verifiedUnits: string;
  qrWarranty: string;
  newBadge: string;
  usedBadge: string;
  stockOutBadge: string;
  /** Paused for today — a different promise from "stock out". */
  soldOutTodayBadge: string;
  backTomorrow: string;
  restocking: string;
  warrantyMonths: (n: string) => string;
  warrantyFor: (n: string, unit: 'days' | 'months' | 'years') => string;
  noWarranty: string;
  noProducts: string;
  itemsCount: (n: string) => string;
  courierLine: (inside: string, outside: string) => [string, string, string];
  pickupPoint: string;
  sortNewest: string;
  sortPriceAsc: string;
  sortPriceDesc: string;
  priceList: string;
  call: string;
  usedTag: string;
  stockOutTag: string;
  priceNote: string;
  // Product detail + order form
  specsTitle: string;
  orderTitle: string;
  yourName: string;
  phoneLabel: string;
  addressLabel: string;
  addToCart: string;
  addedToCart: string;
  viewCart: string;
  keepShopping: string;
  cartTitle: string;
  cartEmpty: string;
  cartEmptyHint: string;
  cartCheckout: string;
  cartRemove: string;
  cartItems: (n: string) => string;
  fromPrice: (amount: string) => string;
  chooseOption: (name: string) => string;
  optionSoldOut: string;
  districtLabel: string;
  districtPick: string;
  thanaLabel: string;
  thanaPlaceholder: string;
  streetLabel: string;
  streetPlaceholder: string;
  placeRequired: string;
  courierFeeFor: (district: string, fee: string) => string;
  qtyLabel: string;
  deliveryMethod: string;
  courierOpt: string;
  pickupOpt: string;
  insideDhaka: string;
  outsideDhaka: string;
  subtotal: string;
  courierFee: string;
  pickupDiscountLabel: string;
  /** e.g. "Pickup নিলে ৳৫০ ছাড়" — shown in the delivery section. */
  pickupSaveLine: (amount: string) => string;
  codTotal: string;
  placeOrder: string;
  placing: string;
  orderReceivedTitle: string;
  orderReceivedBody: string;
  orderIdLabel: string;
  callShop: string;
  backToShop: string;
  stockOutNotice: string;
  preOrderTitle: string;
  preOrderBy: (date: string) => string;
  preOrderNoDate: string;
  preOrderAdvance: (amount: string) => string;
  preOrderBadge: string;
  nameRequired: string;
  phoneInvalid: string;
  addressRequired: string;
  orderFailed: string;
  tooManyRequests: string;
  notEnoughStock: string;
  blockedNotice: string;
  orderMaybePlaced: string;
  // Buyer accounts
  logIn: string;
  logOut: string;
  createAccount: string;
  otpLogin: string;
  otpCode: string;
  sendCode: string;
  verifyCode: string;
  passwordLabel: string;
  accountNote: string;
  myOrders: string;
  noOrdersYet: string;
  orderStatus: (status: string) => string;
  trackParcel: string;
  savedForNextTime: string;
  endsIn: string;
  couponLabel: string;
  couponPlaceholder: string;
  applyCoupon: string;
  couponApplied: string;
  couponRecheck: string;
  removeCoupon: string;
  couponDiscount: string;
  notifyTitle: string;
  notifyBody: string;
  notifyButton: string;
  notifySaved: string;
  shareTitle: string;
  copyLink: string;
  linkCopied: string;
  reviewsTitle: string;
  noReviews: string;
  writeReview: string;
  submitReview: string;
  reviewPlaceholder: string;
  reviewOnlyBuyers: string;
  reviewThanks: string;
  verifiedBuyer: string;
  advanceTitle: string;
  advanceBody: string;
  /** RTO shield — the buyer proves intent. Never says why they were asked. */
  verifyTitle: string;
  verifyOtpBody: string;
  verifyCodeLabel: string;
  verifyButton: string;
  verifying: string;
  verifyWrongCode: string;
  verifyExpired: string;
  verifyResend: string;
  verifyResent: string;
  verifyDone: string;
  verifyAdvanceBody: (amount: string) => string;
  verifyTrxLabel: string;
  verifyTrxPlaceholder: string;
  verifyAdvanceButton: string;
  verifyAdvanceDone: string;
  pushCta: string;
  pushOn: string;
  pushBlocked: string;
  trackOrdersTitle: string;
  trackOrdersBody: string;
  notNow: string;
  saveForLater: string;
  savedToWishlist: string;
  wishlistTitle: string;
  wishlistEmpty: string;
  priceDropped: string;
}

const BN: StorefrontStrings = {
  allProducts: 'সব Product',
  searchPlaceholder: 'কী খুঁজছেন? নাম, model বা spec লিখুন',
  searchGo: 'খুঁজুন',
  searchClear: 'খোঁজা বাতিল',
  searchResults: (n: string, q: string) => `"${q}" — ${n}টি পাওয়া গেছে`,
  searchNothing: (q: string) => `"${q}" দিয়ে কিছু পাওয়া যায়নি`,
  searchClearCta: 'সব product দেখুন',
  deliveryInfo: 'ডেলিভারি তথ্য',
  nationwide: 'সারাদেশে delivery',
  verifiedUnits: 'Verified used units',
  qrWarranty: 'QR warranty',
  newBadge: 'নতুন',
  usedBadge: 'USED',
  stockOutBadge: 'STOCK OUT',
  soldOutTodayBadge: 'আজ শেষ',
  backTomorrow: 'কাল আবার পাওয়া যাবে',
  restocking: 'আবার আসছে',
  warrantyMonths: (n) => `Warranty ${n} মাস`,
  warrantyFor: (n, unit) =>
    `Warranty ${n} ${unit === 'days' ? 'দিন' : unit === 'years' ? 'বছর' : 'মাস'}`,
  noWarranty: 'Warranty নেই',
  noProducts: 'কোনো product এখনো যোগ করা হয়নি।',
  itemsCount: (n) => `${n}টি item`,
  courierLine: () => ['ঢাকার ভিতরে ', ' · ঢাকার বাইরে ', ''],
  pickupPoint: 'Pickup point',
  sortNewest: 'নতুন আগে',
  sortPriceAsc: 'দাম: কম → বেশি',
  sortPriceDesc: 'দাম: বেশি → কম',
  priceList: 'Price list',
  call: 'Call/WhatsApp:',
  usedTag: '(used)',
  stockOutTag: '(stock out)',
  priceNote: 'দাম পরিবর্তনশীল — order এর আগে confirm করে নিন',
  specsTitle: 'Specifications',
  orderTitle: 'Order করুন',
  yourName: 'আপনার নাম',
  phoneLabel: 'Mobile নম্বর',
  addressLabel: 'ঠিকানা',
  addToCart: 'ব্যাগে রাখুন',
  addedToCart: 'ব্যাগে যোগ হয়েছে ✓',
  viewCart: 'ব্যাগ দেখুন',
  keepShopping: 'আরো দেখি',
  cartTitle: 'আপনার ব্যাগ',
  cartEmpty: 'ব্যাগ খালি',
  cartEmptyHint: 'পছন্দের জিনিস ব্যাগে রেখে একসাথে order করুন — courier charge একবারই লাগবে।',
  cartCheckout: 'Order করুন',
  cartRemove: 'সরান',
  cartItems: (n: string) => `${n}টি জিনিস`,
  fromPrice: (amount: string) => `${amount} থেকে`,
  chooseOption: (name: string) => `${name} বাছুন`,
  optionSoldOut: 'শেষ',
  districtLabel: 'জেলা',
  districtPick: 'জেলা বাছুন…',
  thanaLabel: 'থানা / উপজেলা',
  thanaPlaceholder: 'যেমন মিরপুর, পাঁচলাইশ',
  streetLabel: 'বাসা / রোড / এলাকা',
  streetPlaceholder: 'বাসা নম্বর, রোড, পরিচিত কোনো জায়গা',
  placeRequired: 'জেলা ও থানা দিন — courier ঠিকানা খুঁজে পাবে',
  courierFeeFor: (district: string, fee: string) => `${district}-এ courier charge ${fee}`,
  qtyLabel: 'পরিমাণ',
  deliveryMethod: 'Delivery',
  courierOpt: 'Courier',
  pickupOpt: 'Pickup',
  insideDhaka: 'ঢাকার ভিতরে',
  outsideDhaka: 'ঢাকার বাইরে',
  subtotal: 'Subtotal',
  courierFee: 'Courier চার্জ',
  pickupDiscountLabel: 'Pickup ছাড়',
  pickupSaveLine: (amount: string) => `নিজে এসে নিলে ${amount} ছাড়`,
  codTotal: 'Cash on delivery',
  placeOrder: 'Order request পাঠান',
  placing: 'পাঠানো হচ্ছে…',
  orderReceivedTitle: 'Order request পৌঁছেছে ✓',
  orderReceivedBody:
    'দোকান থেকে ফোন করে আপনার order confirm করা হবে। প্রয়োজনে নিজেও call করতে পারেন।',
  orderIdLabel: 'Order ID',
  callShop: 'দোকানে call করুন',
  backToShop: '← দোকানে ফিরে যান',
  stockOutNotice: 'এই product এখন stock এ নেই — পরে আবার দেখুন।',
  preOrderTitle: 'এখন pre-order করুন',
  preOrderBy: (date: string) => `এখন stock-এ নেই — ${date} নাগাদ আসবে বলে আশা করছি।`,
  preOrderNoDate: 'এখন stock-এ নেই, তবে order নেওয়া হচ্ছে। কবে আসবে দোকান জানিয়ে দেবে।',
  preOrderAdvance: (amount: string) => `Order confirm করতে ${amount} অগ্রিম লাগবে।`,
  preOrderBadge: 'Pre-order',
  nameRequired: 'নাম লিখুন',
  phoneInvalid: 'সঠিক mobile নম্বর দিন (01XXXXXXXXX)',
  addressRequired: 'Courier delivery-র জন্য ঠিকানা লিখুন',
  orderFailed: 'Order পাঠানো যায়নি — আবার চেষ্টা করুন',
  tooManyRequests: 'অনেকবার চেষ্টা হয়েছে — এক মিনিট পরে আবার চেষ্টা করুন',
  notEnoughStock: 'এতগুলো stock এ নেই — পরিমাণ কমিয়ে দেখুন',
  blockedNotice: 'Online order নেওয়া যায়নি — অনুগ্রহ করে দোকানে call করুন',
  orderMaybePlaced: 'Order পৌঁছেছে কিনা নিশ্চিত নয় — দোকানে call করে দেখে নিন',
  logIn: 'লগ ইন',
  logOut: 'লগ আউট',
  createAccount: 'Account খুলুন',
  otpLogin: 'OTP',
  otpCode: 'SMS-এর code',
  sendCode: 'Code পাঠান',
  verifyCode: 'Code মিলিয়ে দেখুন',
  passwordLabel: 'Password',
  accountNote: 'Account ছাড়াও order করা যায় — এটি শুধু order দেখার সুবিধার জন্য।',
  myOrders: 'আমার order',
  noOrdersYet: 'এখনো কোনো order নেই।',
  orderStatus: (s) =>
    ({
      requested: 'অপেক্ষমাণ',
      pending: 'confirm হয়েছে',
      shipped: 'পাঠানো হয়েছে',
      delivered: 'পৌঁছে গেছে',
      returned: 'ফেরত',
      cancelled: 'বাতিল',
    })[s] ?? s,
  trackParcel: 'Parcel track করুন',
  savedForNextTime: 'পরের বার দ্রুত order করতে চান?',
  endsIn: 'শেষ হবে',
  couponLabel: 'Coupon code',
  couponPlaceholder: 'কোড থাকলে লিখুন',
  applyCoupon: 'প্রয়োগ করুন',
  couponApplied: 'Coupon প্রয়োগ হয়েছে',
  couponRecheck: 'Option বদলেছে — coupon আবার apply করুন',
  removeCoupon: 'সরান',
  couponDiscount: 'Coupon ছাড়',
  notifyTitle: 'Stock এলে জানাব',
  notifyBody: 'নম্বর দিন — product ফিরে এলে দোকান থেকে জানানো হবে।',
  notifyButton: 'জানান আমাকে',
  notifySaved: 'নম্বর রাখা হয়েছে — stock এলে জানানো হবে ✓',
  shareTitle: 'বন্ধুকে পাঠান',
  copyLink: 'Link কপি',
  linkCopied: 'কপি হয়েছে',
  reviewsTitle: 'ক্রেতাদের রিভিউ',
  noReviews: 'এখনো কোনো review নেই',
  writeReview: 'Review লিখুন',
  submitReview: 'Review দিন',
  reviewPlaceholder: 'কেমন লাগল? (ঐচ্ছিক)',
  reviewOnlyBuyers:
    'যে নম্বর থেকে order করেছেন সেটি দিন — শুধু প্রকৃত ক্রেতারাই review দিতে পারেন।',
  reviewThanks: 'ধন্যবাদ! আপনার review যোগ হয়েছে ✓',
  verifiedBuyer: 'যাচাই করা ক্রেতা',
  advanceTitle: 'অগ্রিম দিতে চান?',
  advanceBody: 'নিচের নম্বরে পাঠিয়ে দোকানে জানিয়ে দিন।',
  verifyTitle: 'আর একটি ধাপ — order confirm করুন',
  verifyOtpBody: 'আপনার নম্বরে SMS-এ একটি ৬ সংখ্যার code গেছে। code দিলেই দোকান আপনার order পাঠানোর কাজ শুরু করবে।',
  verifyCodeLabel: 'SMS code',
  verifyButton: 'Confirm করুন',
  verifying: 'যাচাই হচ্ছে…',
  verifyWrongCode: 'Code মেলেনি — আবার দেখুন',
  verifyExpired: 'Code-এর সময় শেষ — নতুন code নিন',
  verifyResend: 'আবার code পাঠান',
  verifyResent: 'নতুন code পাঠানো হয়েছে ✓',
  verifyDone: 'Order confirm হয়েছে ✓ দোকান এখন আপনার সাথে যোগাযোগ করবে।',
  verifyAdvanceBody: (amount: string) =>
    `এই order-এ ${amount} অগ্রিম লাগবে। নিচের নম্বরে Send Money করে transaction ID দিন।`,
  verifyTrxLabel: 'Transaction ID (TrxID)',
  verifyTrxPlaceholder: 'যেমন 9F2K7X1Q',
  verifyAdvanceButton: 'অগ্রিম জানিয়ে দিন',
  verifyAdvanceDone: 'ধন্যবাদ! দোকান payment দেখে order confirm করবে।',
  pushCta: '🔔 ছাড় ও order update জানতে চাই',
  pushOn: 'Notification চালু আছে',
  pushBlocked: 'Browser-এ notification বন্ধ করা আছে',
  trackOrdersTitle: 'Order track করতে চান?',
  trackOrdersBody:
    'একটি account খুললে এই order সহ সব order-এর অবস্থা যেকোনো সময় দেখতে পারবেন।',
  notNow: 'পরে',
  saveForLater: 'পরে কিনব',
  savedToWishlist: 'সেভ করা আছে',
  wishlistTitle: 'সেভ করা product',
  wishlistEmpty: 'এখনো কিছু সেভ করা হয়নি।',
  priceDropped: 'দাম কমেছে',
};

const EN: StorefrontStrings = {
  allProducts: 'All Products',
  searchPlaceholder: 'Search by name, model or spec',
  searchGo: 'Search',
  searchClear: 'Clear search',
  searchResults: (n: string, q: string) => `"${q}" — ${n} found`,
  searchNothing: (q: string) => `Nothing matched "${q}"`,
  searchClearCta: 'See all products',
  deliveryInfo: 'Delivery info',
  nationwide: 'Nationwide delivery',
  verifiedUnits: 'Verified used units',
  qrWarranty: 'QR warranty',
  newBadge: 'NEW',
  usedBadge: 'USED',
  stockOutBadge: 'STOCK OUT',
  soldOutTodayBadge: 'SOLD OUT TODAY',
  backTomorrow: 'Back tomorrow',
  restocking: 'Restocking soon',
  warrantyMonths: (n) => `Warranty ${n} ${n === '1' ? 'month' : 'months'}`,
  warrantyFor: (n, unit) => {
    const word = n === '1' ? unit.slice(0, -1) : unit;
    return `Warranty ${n} ${word}`;
  },
  noWarranty: 'No warranty',
  noProducts: 'No products added yet.',
  itemsCount: (n) => `${n} items`,
  courierLine: () => ['Inside Dhaka ', ` · outside Dhaka `, ''],
  pickupPoint: 'Pickup point',
  sortNewest: 'Newest first',
  sortPriceAsc: 'Price: low → high',
  sortPriceDesc: 'Price: high → low',
  priceList: 'Price list',
  call: 'Call/WhatsApp:',
  usedTag: '(used)',
  stockOutTag: '(stock out)',
  priceNote: 'Prices may change — please confirm before ordering',
  specsTitle: 'Specifications',
  orderTitle: 'Place an order',
  yourName: 'Your name',
  phoneLabel: 'Mobile number',
  addressLabel: 'Address',
  addToCart: 'Add to bag',
  addedToCart: 'Added to your bag ✓',
  viewCart: 'View bag',
  keepShopping: 'Keep shopping',
  cartTitle: 'Your bag',
  cartEmpty: 'Your bag is empty',
  cartEmptyHint: 'Add what you like and order it together — you pay the courier charge once.',
  cartCheckout: 'Place the order',
  cartRemove: 'Remove',
  cartItems: (n: string) => `${n} items`,
  fromPrice: (amount: string) => `from ${amount}`,
  chooseOption: (name: string) => `Choose ${name}`,
  optionSoldOut: 'sold out',
  districtLabel: 'District',
  districtPick: 'Choose a district…',
  thanaLabel: 'Thana / upazila',
  thanaPlaceholder: 'e.g. Mirpur, Panchlaish',
  streetLabel: 'House / road / area',
  streetPlaceholder: 'House number, road, a known landmark',
  placeRequired: 'Add the district and thana — the courier needs them to find you',
  courierFeeFor: (district: string, fee: string) => `Courier charge for ${district}: ${fee}`,
  qtyLabel: 'Quantity',
  deliveryMethod: 'Delivery',
  courierOpt: 'Courier',
  pickupOpt: 'Pickup',
  insideDhaka: 'Inside Dhaka',
  outsideDhaka: 'Outside Dhaka',
  subtotal: 'Subtotal',
  courierFee: 'Courier fee',
  pickupDiscountLabel: 'Pickup discount',
  pickupSaveLine: (amount: string) => `Save ${amount} when you pick up`,
  codTotal: 'Cash on delivery',
  placeOrder: 'Send order request',
  placing: 'Sending…',
  orderReceivedTitle: 'Order request received ✓',
  orderReceivedBody:
    'The shop will call you to confirm your order. You can also call them directly.',
  orderIdLabel: 'Order ID',
  callShop: 'Call the shop',
  backToShop: '← Back to shop',
  stockOutNotice: 'This product is out of stock — check back later.',
  preOrderTitle: 'Pre-order it now',
  preOrderBy: (date: string) => `Out of stock — expected around ${date}.`,
  preOrderNoDate: 'Out of stock, but the shop is taking orders and will confirm a date.',
  preOrderAdvance: (amount: string) => `An advance of ${amount} is needed to confirm.`,
  preOrderBadge: 'Pre-order',
  nameRequired: 'Please enter your name',
  phoneInvalid: 'Enter a valid mobile number (01XXXXXXXXX)',
  addressRequired: 'Address is required for courier delivery',
  orderFailed: 'Could not send the order — please try again',
  tooManyRequests: 'Too many attempts — try again in a minute',
  notEnoughStock: 'Not that many in stock — try a lower quantity',
  blockedNotice: 'This order could not be placed online — please call the shop',
  orderMaybePlaced: 'We could not confirm your order — please call the shop to check',
  logIn: 'Log in',
  logOut: 'Log out',
  createAccount: 'Create account',
  otpLogin: 'OTP',
  otpCode: 'Code from SMS',
  sendCode: 'Send code',
  verifyCode: 'Verify code',
  passwordLabel: 'Password',
  accountNote: 'You can order without an account — this just keeps your orders in one place.',
  myOrders: 'My orders',
  noOrdersYet: 'No orders yet.',
  orderStatus: (s) =>
    ({
      requested: 'Awaiting confirmation',
      pending: 'Confirmed',
      shipped: 'Shipped',
      delivered: 'Delivered',
      returned: 'Returned',
      cancelled: 'Cancelled',
    })[s] ?? s,
  trackParcel: 'Track parcel',
  savedForNextTime: 'Want faster checkout next time?',
  endsIn: 'Ends in',
  couponLabel: 'Coupon code',
  couponPlaceholder: 'Enter a code if you have one',
  applyCoupon: 'Apply',
  couponApplied: 'Coupon applied',
  couponRecheck: 'You changed the option — apply the coupon again',
  removeCoupon: 'Remove',
  couponDiscount: 'Coupon discount',
  notifyTitle: 'Tell me when it is back',
  notifyBody: 'Leave your number and the shop will let you know when it returns.',
  notifyButton: 'Notify me',
  notifySaved: 'Saved — the shop will contact you when it is back ✓',
  shareTitle: 'Share with a friend',
  copyLink: 'Copy link',
  linkCopied: 'Copied',
  reviewsTitle: 'Buyer reviews',
  noReviews: 'No reviews yet',
  writeReview: 'Write a review',
  submitReview: 'Submit review',
  reviewPlaceholder: 'How was it? (optional)',
  reviewOnlyBuyers:
    'Use the number you ordered with — only real buyers can review.',
  reviewThanks: 'Thank you! Your review was added ✓',
  verifiedBuyer: 'Verified buyer',
  advanceTitle: 'Want to pay an advance?',
  advanceBody: 'Send it to the number below and tell the shop.',
  verifyTitle: 'One more step — confirm your order',
  verifyOtpBody: 'We sent a 6-digit code to your number by SMS. Enter it and the shop will start preparing your order.',
  verifyCodeLabel: 'SMS code',
  verifyButton: 'Confirm',
  verifying: 'Checking…',
  verifyWrongCode: 'That code did not match — check and try again',
  verifyExpired: 'That code has expired — request a new one',
  verifyResend: 'Send a new code',
  verifyResent: 'A new code is on its way ✓',
  verifyDone: 'Order confirmed ✓ The shop will be in touch.',
  verifyAdvanceBody: (amount: string) =>
    `This order needs a ${amount} advance. Send it to a number below and enter the transaction ID.`,
  verifyTrxLabel: 'Transaction ID (TrxID)',
  verifyTrxPlaceholder: 'e.g. 9F2K7X1Q',
  verifyAdvanceButton: 'Submit advance',
  verifyAdvanceDone: 'Thanks! The shop will confirm once the payment is seen.',
  pushCta: 'Notify me about offers and my orders',
  pushOn: 'Notifications are on',
  pushBlocked: 'Notifications are blocked in your browser',
  trackOrdersTitle: 'Want to track your orders?',
  trackOrdersBody:
    'Create an account to follow this order — and every future one — any time.',
  notNow: 'Not now',
  saveForLater: 'Save for later',
  savedToWishlist: 'Saved',
  wishlistTitle: 'Saved products',
  wishlistEmpty: 'Nothing saved yet.',
  priceDropped: 'Price dropped',
};

export function storefrontStrings(lang: ThemeLang): StorefrontStrings {
  return lang === 'en' ? EN : BN;
}
