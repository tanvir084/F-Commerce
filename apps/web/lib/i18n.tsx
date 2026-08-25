'use client';

/**
 * Lightweight i18n (Phase 2): English UI strings ARE the keys; the dictionary
 * carries their Bengali renderings. Unknown strings fall back to the English
 * key, so nothing ever breaks when a translation is missing. Technical terms
 * (product, stock, warranty, COD…) stay in English inside Bengali strings —
 * the CLAUDE.md no-broken-conjuncts convention.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';

export type Lang = 'en' | 'bn';

const LANG_KEY = 'fc_lang';

const BN: Record<string, string> = {
  // ---- sidebar / chrome ----------------------------------------------------
  'Seller dashboard': 'বিক্রেতার dashboard',
  Catalogue: 'ক্যাটালগ',
  Selling: 'বিক্রি',
  Storefront: 'দোকান',
  'AI tools': 'AI টুল',
  Shop: 'দোকান সেটিংস',
  new: 'নতুন',
  Products: 'পণ্য',
  Orders: 'অর্ডার',
  'Sales report': 'বিক্রির রিপোর্ট',
  Discounts: 'ডিসকাউন্ট',
  Policies: 'নীতিমালা',
  'Inbox assistant': 'ইনবক্স assistant',
  'Listing generator': 'পোস্ট generator',
  'Post style': 'পোস্ট স্টাইল',
  'Storefront design': 'দোকানের ডিজাইন',
  Evals: 'Evals',
  'Shop settings': 'দোকান সেটিংস',
  'Log out': 'লগ আউট',
  'Open storefront': 'Storefront খুলুন',
  'View storefront': 'Storefront দেখুন',

  // ---- common --------------------------------------------------------------
  'Loading…': 'লোড হচ্ছে…',
  'Saving…': 'সেভ হচ্ছে…',
  Save: 'সেভ করুন',
  'Opening hours': 'খোলার সময়',
  'Buyers see whether you are open, and when you open next.':
    'ক্রেতা দেখবে দোকান খোলা আছে কি না, আর কখন খুলবে।',
  Closed: 'বন্ধ',
  overnight: 'রাত পেরিয়ে',
  'Use the same times every open day': 'সব খোলা দিনে একই সময় বসান',
  'Keep taking orders while closed': 'বন্ধ থাকলেও অর্ডার নিতে থাকুন',
  'Leave this on if you ship the next morning. Turn it off only if a late order is one you cannot fulfil.':
    'পরদিন সকালে পাঠালে চালু রাখুন। রাতের অর্ডার নিতে না পারলেই কেবল বন্ধ করুন।',
  'Sold out today': 'আজকের জন্য শেষ',
  'Sold out for today': 'আজকের জন্য শেষ',
  Available: 'পাওয়া যাচ্ছে',
  'Available again': 'আবার চালু করুন',
  'Buyers are told it is back tomorrow. Stock is untouched.':
    'ক্রেতা দেখবে কাল আবার পাওয়া যাবে। Stock ঠিক আগের মতোই থাকবে।',
  'Pause it for the rest of the day without changing stock.':
    'Stock না বদলে আজকের মতো বন্ধ রাখুন।',
  'Saved ✓': 'সেভ হয়েছে ✓',
  'Copied ✓': 'কপি হয়েছে ✓',
  Copied: 'কপি হয়েছে',
  Edit: 'এডিট',
  Delete: 'মুছুন',
  Close: 'বন্ধ',
  Cancel: 'বাতিল',
  Active: 'চালু',
  'Save settings': 'সেটিংস সেভ করুন',
  'Save changes': 'পরিবর্তন সেভ করুন',
  'Save style': 'স্টাইল সেভ করুন',

  // ---- products ------------------------------------------------------------
  '+ Add product': '+ নতুন product',
  'Add product': 'নতুন product',
  'Search by name…': 'নাম দিয়ে খুঁজুন…',
  'All conditions': 'সব condition',
  New: 'নতুন',
  'Pre-owned': 'Used',
  Category: 'ক্যাটাগরি',
  Condition: 'Condition',
  Price: 'দাম',
  Stock: 'স্টক',
  'No products yet': 'এখনো কোনো product নেই',
  'All categories': 'সব category',
  'Newest first': 'নতুন আগে',
  'Oldest first': 'পুরনো আগে',
  'Price: low to high': 'দাম: কম → বেশি',
  'Price: high to low': 'দাম: বেশি → কম',
  'Name (A–Z)': 'নাম (A–Z)',
  'Low stock first': 'কম stock আগে',
  'Highest COD first': 'বেশি COD আগে',
  requested: 'অনুরোধ',
  shipped: 'পাঠানো',
  delivered: 'পৌঁছেছে',
  returned: 'ফেরত',
  cancelled: 'বাতিল',
  courier: 'Courier',
  pickup: 'Pickup',
  'Search buyer name or phone…': 'ক্রেতার নাম বা ফোন খুঁজুন…',
  Running: 'চলছে',
  Scheduled: 'আসছে',
  Off: 'বন্ধ',
  'No products match': 'কোনো product মিলল না',
  'Try a different search or clear the filter.':
    'অন্যভাবে খুঁজুন অথবা filter মুছে দিন।',
  'Create product': 'Product তৈরি করুন',
  'Delete product': 'Product মুছুন',
  'Product saved': 'Product সেভ হয়েছে',

  // ---- auth ----------------------------------------------------------------
  'Log in': 'লগ ইন',
  'Sign up': 'সাইন আপ',
  'Create your shop': 'আপনার দোকান খুলুন',
  Email: 'Email',
  Password: 'Password',
  'Password (8+ characters)': 'Password (৮+ অক্ষর)',
  'Shop name (Bengali)': 'দোকানের নাম (বাংলা)',
  'Shop name (English)': 'দোকানের নাম (English)',
  'Contact phone': 'ফোন নম্বর',
  'Logging in…': 'লগ ইন হচ্ছে…',
  'Creating…': 'তৈরি হচ্ছে…',
  'New here?': 'নতুন?',
  'Already have a shop?': 'আগে থেকে দোকান আছে?',

  // ---- orders --------------------------------------------------------------
  '+ New order': '+ নতুন order',
  'Buyer name': 'ক্রেতার নাম',
  'Take pre-orders when out of stock': 'Stock শেষ হলেও pre-order নিন',
  'Buyers can still order it and you promise a date — for anything you import or restock on demand.':
    'ক্রেতা তখনো order করতে পারবে, আপনি একটি তারিখ দেবেন — চাহিদা অনুযায়ী আনা বা restock করা জিনিসের জন্য।',
  'Expected date': 'আসার সম্ভাব্য তারিখ',
  'Shown to the buyer before they order. Leave empty if you cannot promise one yet.':
    'Order করার আগেই ক্রেতা দেখবে। এখনো নিশ্চিত না হলে ফাঁকা রাখুন।',
  'Advance to collect (৳)': 'অগ্রিম নেবেন (৳)',
  'A commitment filters out buyers who change their mind. 0 = none.':
    'অগ্রিম নিলে মন বদলানো ক্রেতা বাদ পড়ে। ০ = লাগবে না।',
  'Contains a pre-order — do not ship until the stock arrives.':
    'এতে pre-order আছে — মাল না আসা পর্যন্ত পাঠাবেন না।',
  Promised: 'কথা দেওয়া',
  District: 'জেলা',
  'Thana / upazila': 'থানা / উপজেলা',
  Courier: 'Courier',
  'e.g. Steadfast': 'যেমন Steadfast',
  'House / road / area': 'বাসা / রোড / এলাকা',
  'who carried it?': 'কে নিয়েছে?',
  Phone: 'ফোন',
  Address: 'ঠিকানা',
  Items: 'Items',
  'Pick a product…': 'Product বাছাই করুন…',
  'Choose…': 'বাছুন…',
  'sold out': 'শেষ',
  from: 'থেকে',
  'Options & variants': 'Option ও variant',
  'For products sold in more than one version — RAM 4 GB / 8 GB, or a size and colour. Leave empty for a single product.':
    'একাধিক version-এ বিক্রি হয় এমন product-এর জন্য — RAM 4 GB / 8 GB, বা size ও রঙ। একটাই version হলে ফাঁকা রাখুন।',
  'Add option': 'Option যোগ করুন',
  'Option name': 'Option-এর নাম',
  'e.g. RAM': 'যেমন RAM',
  'Values, separated by commas': 'মানগুলো, কমা দিয়ে আলাদা',
  'e.g. 4 GB, 8 GB': 'যেমন 4 GB, 8 GB',
  'Remove option': 'Option মুছুন',
  Variant: 'Variant',
  'The product shows the cheapest variant as its "from" price, and its stock is the total.':
    'সবচেয়ে সস্তা variant-টি product-এর "থেকে" দাম হিসেবে দেখাবে, আর stock হবে সবগুলোর যোগফল।',
  '+ Add item': '+ আরো item',
  'Courier charge (৳)': 'Courier charge (৳)',
  'Advance paid (৳)': 'Advance (৳)',
  Subtotal: 'মোট',
  'COD due': 'COD বাকি',
  'Create order': 'Order তৈরি করুন',
  'Sale date': 'বিক্রির তারিখ',
  'Backdate a sale you are entering later': 'পরে তুলছেন এমন বিক্রির আগের তারিখ দিন',
  'Note (optional)': 'নোট (ঐচ্ছিক)',
  'e.g. bKash advance 500, trxID 9F2K...': 'যেমন bKash advance ৫০০, trxID 9F2K...',
  'All sources': 'সব উৎস',
  'Typed in': 'নিজে তোলা',
  'From storefront': 'Storefront থেকে',
  manual: 'নিজে তোলা',
  All: 'সব',
  'From screenshot': 'Screenshot থেকে',
  'Paste the chat screenshot here (Ctrl+V) — or upload it':
    'Chat-এর screenshot এখানে paste করুন (Ctrl+V) — অথবা upload করুন',
  'Upload image': 'ছবি upload করুন',
  'Reading screenshot…': 'Screenshot পড়া হচ্ছে…',
  'Could not read the screenshot': 'Screenshot পড়া যায়নি',
  'Not matched to any product:': 'কোনো product-এর সাথে মেলেনি:',
  'add them manually below': 'নিচে নিজে যোগ করুন',
  'Could not read an order from that screenshot — try a clearer crop.':
    'Screenshot থেকে order পড়া যায়নি — পরিষ্কার crop দিয়ে চেষ্টা করুন।',
  'Screenshot parsing is not configured — set LLM_PROVIDER (and pull the model).':
    'Screenshot পড়ার feature চালু নেই — LLM_PROVIDER সেট করুন (এবং model pull করুন)।',
  'Attach a screenshot image': 'Screenshot-এর ছবি দিন',
  Connected: 'Connected',
  'Not connected': 'Connect করা নেই',
  'Get your API keys from the Steadfast merchant portal (Settings → API), then book parcels straight from the Orders page.':
    'Steadfast merchant portal (Settings → API) থেকে API key নিন — তারপর Orders পেজ থেকেই parcel book করুন।',
  'Save keys': 'Key সেভ করুন',
  'Test connection': 'Connection পরীক্ষা করুন',
  'Keys saved ✓ — now test the connection': 'Key সেভ হয়েছে ✓ — এবার connection পরীক্ষা করুন',
  'Connection OK ✓': 'Connection ঠিক আছে ✓',
  'Connection failed': 'Connection হয়নি',
  'Book courier': 'Courier book করুন',
  'Book this parcel with Steadfast?': 'Steadfast দিয়ে parcel book করবেন?',
  'Courier booking failed': 'Courier booking হয়নি',
  'Copy link': 'Link কপি',
  Track: 'Track',
  'Steadfast is not connected — add API keys in Shop settings':
    'Steadfast connect করা নেই — Shop settings-এ API key দিন',
  'A parcel is already booked for this order': 'এই order-এর parcel আগেই book হয়েছে',
  'The order has no delivery address': 'Order-এ delivery ঠিকানা নেই',
  'Confirm the request before booking a courier': 'আগে request confirm করুন, তারপর courier book করুন',
  'Pickup orders do not need a courier': 'Pickup order-এ courier লাগে না',
  'Steadfast rejected the API keys — check them': 'Steadfast key গুলো নেয়নি — আবার দেখুন',
  'Steadfast is not connected — save API keys first': 'Steadfast connect করা নেই — আগে key সেভ করুন',
  'Get API credentials from merchant.pathao.com → Developer API. Booking asks for the recipient city & zone.':
    'merchant.pathao.com → Developer API থেকে credential নিন। Booking-এর সময় ক্রেতার city ও zone বাছতে হবে।',
  'Merchant email (username)': 'Merchant email (username)',
  'Merchant password': 'Merchant password',
  'Book with Pathao': 'Pathao দিয়ে book করুন',
  'Recipient city': 'ক্রেতার city',
  'Recipient zone': 'ক্রেতার zone',
  'Pick a city…': 'City বাছুন…',
  'Pick a zone…': 'Zone বাছুন…',
  'Book parcel': 'Parcel book করুন',
  'Booking…': 'Book হচ্ছে…',
  'Pathao is not connected — add credentials in Shop settings':
    'Pathao connect করা নেই — Shop settings-এ credential দিন',
  'Pathao is not connected — save credentials first': 'Pathao connect করা নেই — আগে credential সেভ করুন',
  'Pathao rejected the credentials — check them': 'Pathao credential গুলো নেয়নি — আবার দেখুন',
  'Pick the recipient city and zone for Pathao': 'Pathao-র জন্য ক্রেতার city ও zone বাছুন',
  'Warranty void conditions': 'যেসব ক্ষেত্রে warranty প্রযোজ্য নয়',
  'Pickup point': 'Pickup point',
  'Courier fee — inside Dhaka (৳)': 'Courier fee — ঢাকার ভিতরে (৳)',
  'Courier fee — outside Dhaka (৳)': 'Courier fee — ঢাকার বাইরে (৳)',
  'Pickup discount rules': 'Pickup ছাড়ের নিয়ম',
  'Assistant tone rules': 'Assistant-এর ভাষার নিয়ম',
  'What this shop sells': 'আপনার দোকান কী বিক্রি করে',
  'RTO shield': 'RTO shield',
  'Make risky buyers confirm before you book a courier. A failed delivery costs ৳100–200 in two-way fees; ordinary buyers never see this step.':
    'ঝুঁকিপূর্ণ ক্রেতাকে courier book করার আগে confirm করান। একটি ফেরত parcel-এ দুই দিকের fee-তে ৳১০০–২০০ যায়; সাধারণ ক্রেতা এই ধাপ দেখেই না।',
  'Who has to confirm': 'কাকে confirm করতে হবে',
  'High-risk phones only (returned more than they received)':
    'শুধু high-risk নম্বর (যত নিয়েছে তার চেয়ে বেশি ফেরত দিয়েছে)',
  'Any phone with a past return or cancel': 'আগে ফেরত বা cancel করা যেকোনো নম্বর',
  'Every storefront order': 'Storefront-এর প্রতিটি order',
  'Risk combines this shop’s own order history with a cross-courier lookup of the phone number.':
    'ঝুঁকি হিসাব হয় এই দোকানের নিজের order history আর নম্বরটির courier-ভিত্তিক lookup মিলিয়ে।',
  'Risk is judged from this shop’s own order history with that phone number.':
    'ঝুঁকি হিসাব হয় ওই নম্বরের সাথে এই দোকানের নিজের order history থেকে।',
  'Require an SMS code': 'SMS code লাগবে',
  'A 6-digit code goes to the number on the order; proves the phone is real and in their hand.':
    'Order-এর নম্বরে ৬ সংখ্যার code যায়; প্রমাণ হয় নম্বরটি আসল এবং তার হাতেই আছে।',
  'Require an advance (৳)': 'অগ্রিম লাগবে (৳)',
  'The buyer sends it by bKash/Nagad and submits the transaction ID. 0 = off.':
    'ক্রেতা bKash/Nagad-এ পাঠিয়ে transaction ID দেবে। ০ = বন্ধ।',
  'Set your bKash/Nagad numbers above first — buyers need somewhere to send it.':
    'আগে উপরে bKash/Nagad নম্বর দিন — ক্রেতা কোথায় পাঠাবে?',
  'Turn on the SMS code, an advance, or both — otherwise there is nothing for the buyer to confirm.':
    'SMS code, অগ্রিম বা দুটোই চালু করুন — নইলে ক্রেতার confirm করার কিছু নেই।',
  'Verified ✓': 'যাচাই হয়েছে ✓',
  'Awaiting confirmation': 'Confirm-এর অপেক্ষায়',
  'SMS code not entered yet.': 'SMS code এখনো দেয়নি।',
  'Advance not submitted yet.': 'অগ্রিম এখনো জমা দেয়নি।',
  'Call before booking.': 'Book করার আগে ফোন করুন।',
  'Advance claimed': 'অগ্রিম দাবি করেছে',
  'money received ✓': 'টাকা পেয়েছি ✓',
  'I received it': 'টাকা পেয়েছি',
  'This transaction ID was used on another order — check before shipping.':
    'এই transaction ID আরেকটি order-এও দেওয়া হয়েছে — পাঠানোর আগে মিলিয়ে নিন।',
  'Send summary': 'Summary পাঠান',
  'Copy tracking link': 'Tracking link কপি',
  'check your statement before confirming': 'confirm করার আগে statement মিলিয়ে নিন',
  'Turn off anything that does not apply to your products.':
    'যেটা আপনার পণ্যের সাথে যায় না সেটা বন্ধ করে দিন।',
  'New / Pre-owned': 'নতুন / ব্যবহৃত',
  'Per-unit verification (QR)': 'প্রতি unit verification (QR)',
  'Warranty fields on products and the warranty line buyers see. Turn off if you sell clothes, food or anything without a warranty.':
    'Product-এ warranty ঘর ও ক্রেতার দেখা warranty লাইন। কাপড়, খাবার বা warranty ছাড়া কিছু বিক্রি করলে বন্ধ রাখুন।',
  'Condition badges and the condition filter. Turn off if everything you sell is new.':
    'নতুন/ব্যবহৃত badge ও filter। সব পণ্য নতুন হলে বন্ধ রাখুন।',
  'Grading, serials and the QR verification page for individual second-hand units.':
    'প্রতিটি second-hand unit-এর grading, serial ও QR verification পেজ।',
  'Storefront badges': 'Storefront badge',
  'The chips under your shop name — write your own promise, up to 4.':
    'দোকানের নামের নিচের chip — নিজের প্রতিশ্রুতি লিখুন, সর্বোচ্চ ৪টি।',
  'e.g. 7 day exchange': 'যেমন ৭ দিনে exchange',
  'Add badge': 'Badge যোগ করুন',
  'Reset badges to defaults': 'Badge গুলো ডিফল্টে ফেরান',
  Blocked: 'Blocked',
  Block: 'Block',
  Unblock: 'Unblock',
  'Block this buyer from placing new online orders?':
    'এই ক্রেতাকে নতুন online order দেওয়া থেকে block করবেন?',
  'Could not update the blocklist': 'Blocklist আপডেট করা যায়নি',
  'Blocked buyers': 'Blocked ক্রেতা',
  'No blocked buyers': 'কেউ block করা নেই',
  'Blocked buyers cannot place new orders from your storefront. Their old orders stay untouched.':
    'Block করা ক্রেতা storefront থেকে নতুন order দিতে পারবে না। পুরনো order ঠিক থাকবে।',
  'Enter a valid BD mobile number (01XXXXXXXXX)': 'সঠিক mobile নম্বর দিন (01XXXXXXXXX)',
  'Could not place this order online — please call the shop':
    'Online order নেওয়া যায়নি — দোকানে call করুন',
  'Too many order requests — try again in a minute':
    'অনেকবার চেষ্টা হয়েছে — এক মিনিট পরে আবার চেষ্টা করুন',
  'Reason (optional)': 'কারণ (ঐচ্ছিক)',
  'Selling price (৳)': 'বিক্রির দাম (৳)',
  'Buy price (৳)': 'কেনা দাম (৳)',
  optional: 'ঐচ্ছিক',
  'Never shown to buyers — it is what turns the report into profit, not just sales.':
    'ক্রেতারা কখনো দেখবে না — এটিই রিপোর্টে বিক্রির বদলে লাভ দেখায়।',
  'Profit this month': 'এ মাসের লাভ',
  'Sales counted': 'যে বিক্রি হিসাবে এসেছে',
  Cost: 'খরচ',
  Profit: 'লাভ',
  Margin: 'মার্জিন',
  'Based on': 'হিসাব করা হয়েছে',
  'of sales — add buy prices for the rest': 'বিক্রির উপর — বাকিগুলোর কেনা দাম দিন',
  'No buy prices recorded yet — add them on a product to see real profit.':
    'এখনো কোনো কেনা দাম নেই — product-এ যোগ করলে আসল লাভ দেখা যাবে।',
  'Most profitable (90 days)': 'সবচেয়ে লাভজনক (৯০ দিন)',
  'Add buy prices to see which products actually make money.':
    'কেনা দাম দিলে বোঝা যাবে কোন product আসলে লাভ দেয়।',
  Reviews: 'রিভিউ',
  'Verified buyer': 'যাচাই করা ক্রেতা',
  'Only buyers who ordered this product can review it':
    'যাঁরা এই product order করেছেন শুধু তাঁরাই review দিতে পারবেন',
  'You have already reviewed this product': 'আপনি আগেই এই product-এ review দিয়েছেন',
  Hide: 'লুকান',
  Show: 'দেখান',
  Hidden: 'লুকানো',
  'No reviews yet': 'এখনো কোনো review নেই',
  'Reviews can only be written by phones that actually ordered — you can hide one, never write one.':
    'শুধু যাঁরা সত্যিই order করেছেন তাঁরাই review দিতে পারেন — আপনি লুকাতে পারেন, লিখতে পারেন না।',
  'Advance payment': 'অগ্রিম পেমেন্ট',
  'Announce to subscribers': 'Subscriber-দের জানান',
  'buyers subscribed': 'জন ক্রেতা subscribe করেছেন',
  'A free notification straight to the phones of buyers who opted in.':
    'যাঁরা অনুমতি দিয়েছেন তাঁদের ফোনে সরাসরি — সম্পূর্ণ ফ্রি।',
  'Title — e.g. ঈদ অফার শুরু': 'শিরোনাম — যেমন: ঈদ অফার শুরু',
  'Message — e.g. সব SSD-তে ১০% ছাড়': 'বার্তা — যেমন: সব SSD-তে ১০% ছাড়',
  'Send notification': 'Notification পাঠান',
  'Sent to': 'পাঠানো হয়েছে',
  'Push notifications are not configured': 'Push notification চালু করা নেই',
  'Facebook Pixel ID': 'Facebook Pixel ID',
  'digits only — leave empty to turn it off': 'শুধু সংখ্যা — খালি রাখলে বন্ধ থাকবে',
  'Tracks storefront visits and orders for your Facebook ads. Nothing loads for buyers if this is empty.':
    'Facebook ad-এর জন্য storefront-এর visit ও order track করে। খালি থাকলে ক্রেতাদের কিছুই load হয় না।',
  'Pixel id must be digits only': 'Pixel id-তে শুধু সংখ্যা হবে',
  'From Facebook Events Manager. Leave empty and no tracking script loads at all.':
    'Facebook Events Manager থেকে নিন। খালি রাখলে কোনো tracking script-ই লোড হবে না।',
  'e.g. Send Money করে trxID আমাদের inbox করুন':
    'যেমন: Send Money করে trxID আমাদের inbox করুন',
  'bKash number': 'bKash নম্বর',
  'Nagad number': 'Nagad নম্বর',
  'Payment instructions': 'পেমেন্টের নির্দেশনা',
  'Shown on the order confirmation so a buyer can pay an advance. Leave both empty to turn it off.':
    'Order confirm-এর পর ক্রেতাকে দেখানো হয় যাতে অগ্রিম দিতে পারেন। দুটোই খালি রাখলে বন্ধ থাকবে।',
  'Shop QR poster': 'দোকানের QR পোস্টার',
  'Print it for the counter, or stick it on every parcel — a scan opens your live catalogue.':
    'কাউন্টারে রাখুন বা প্রতিটি parcel-এ লাগান — scan করলেই আপনার live catalogue খুলবে।',
  Print: 'প্রিন্ট করুন',
  'Scan to see live prices': 'Scan করে আজকের দাম দেখুন',
  'Order or ask anything': 'Order বা যেকোনো প্রশ্নে',
  'Could not generate the QR code': 'QR কোড তৈরি করা যায়নি',
  Coupons: 'কুপন',
  '+ New coupon': '+ নতুন কুপন',
  'Create coupon': 'কুপন তৈরি করুন',
  'Delete this coupon?': 'এই কুপন মুছে ফেলবেন?',
  'No coupons yet — create a code to share on Facebook.':
    'এখনো কোনো কুপন নেই — Facebook-এ শেয়ার করার জন্য একটি কোড বানান।',
  'Codes buyers type at checkout — unlike discounts, which apply to everyone.':
    'ক্রেতা checkout-এ যে কোড লেখে — discount সবার জন্য, কুপন নির্দিষ্ট জনের জন্য।',
  Code: 'কোড',
  'Percent off': 'কত % ছাড়',
  'Taka off': 'কত ৳ ছাড়',
  'Minimum order (৳)': 'সর্বনিম্ন order (৳)',
  'Max discount (৳)': 'সর্বোচ্চ ছাড় (৳)',
  'no cap': 'সীমা নেই',
  Starts: 'শুরু',
  Ends: 'শেষ',
  'Total uses': 'মোট কতবার',
  'Uses per buyer': 'প্রতি ক্রেতা কতবার',
  unlimited: 'সীমাহীন',
  'Applies to — leave empty for all products':
    'কোন product-এ — খালি রাখলে সব product',
  off: 'ছাড়',
  min: 'সর্বনিম্ন',
  Used: 'ব্যবহার',
  'Turn off': 'বন্ধ করুন',
  'Turn on': 'চালু করুন',
  'Show a countdown on the storefront (flash sale)':
    'Storefront-এ countdown দেখান (flash sale)',
  'Follow-ups': 'ফলো-আপ',
  'Buyers worth a phone call today — one call closes more of these than any message.':
    'আজ যাঁদের call করা দরকার — message-এর চেয়ে একটি ফোন কলেই বেশি order হয়।',
  'Looking for buyers to call?': 'কাকে call করবেন খুঁজছেন?',
  ready: 'তৈরি',
  'Almost ordered': 'প্রায় order করেছিলেন',
  'Buyers who filled the order form but did not finish — one phone call often closes these.':
    'যাঁরা order form পূরণ করেও শেষ করেননি — একটি ফোন কলেই অনেক সময় order হয়ে যায়।',
  'Nobody left mid-order': 'কেউ order অসম্পূর্ণ রেখে যাননি',
  'Mark as called': 'Call করা হয়েছে',
  'Out of stock': 'Stock এ নেই',
  'Restock requests': 'Stock-এর অনুরোধ',
  'Buyers who asked to be told when a sold-out product returns — call them when it is back.':
    'যে ক্রেতারা stock এলে জানতে চেয়েছেন — ফিরে এলে তাঁদের call করুন।',
  'No restock requests': 'কোনো অনুরোধ নেই',
  'Back in stock': 'Stock এ এসেছে',
  'Mark as told': 'জানানো হয়েছে',
  'This coupon code is not valid': 'এই কুপন কোডটি সঠিক নয়',
  'This coupon has expired': 'কুপনের মেয়াদ শেষ',
  'This coupon has been fully used': 'কুপনটি সম্পূর্ণ ব্যবহৃত হয়ে গেছে',
  'You have already used this coupon': 'আপনি কুপনটি আগেই ব্যবহার করেছেন',
  'You already have a coupon with this code': 'এই কোডে আপনার একটি কুপন আছে',
  'Percent coupon cannot exceed 90%': 'Percent কুপন ৯০%-এর বেশি হবে না',
  Warranty: 'Warranty',
  days: 'দিন',
  years: 'বছর',
  Subscription: 'সাবস্ক্রিপশন',
  'Platform admin': 'প্ল্যাটফর্ম admin',
  Platform: 'প্ল্যাটফর্ম',
  trial: 'ট্রায়াল',
  active: 'চালু',
  expired: 'মেয়াদ শেষ',
  pending: 'অপেক্ষমাণ',
  approved: 'অনুমোদিত',
  rejected: 'বাতিল',
  'days left': 'দিন বাকি',
  month: 'মাস',
  months: 'মাস',
  Expired: 'মেয়াদ শেষ',
  Free: 'ফ্রি',
  'Trial ends in': 'ট্রায়াল শেষ হবে',
  'Renew now': 'এখনই renew করুন',
  'Your subscription has expired — the shop is read-only until you renew.':
    'সাবস্ক্রিপশনের মেয়াদ শেষ — renew না করা পর্যন্ত দোকান read-only থাকবে।',
  'Your shop is read-only until the subscription is renewed. Your data is safe.':
    'Renew না করা পর্যন্ত দোকান read-only। আপনার data নিরাপদ আছে।',
  'AI usage this period': 'এই মাসে AI ব্যবহার',
  'Pay with bKash or Nagad, then submit the transaction id — we activate it after checking.':
    'bKash বা Nagad-এ payment করে transaction id দিন — যাচাই করে আমরা চালু করে দেব।',
  'Submit a payment': 'Payment জমা দিন',
  'Submit payment': 'Payment জমা দিন',
  'Transaction ID': 'Transaction ID',
  'Paid with': 'যেভাবে দিয়েছেন',
  Months: 'মাস',
  Plan: 'প্ল্যান',
  Total: 'মোট',
  'Payment history': 'Payment-এর তালিকা',
  'Received — we will activate your plan after checking the transaction.':
    'পেয়েছি — transaction যাচাই করে plan চালু করে দেওয়া হবে।',
  'Could not load the plan': 'Plan লোড করা যায়নি',
  'Could not load': 'লোড করা যায়নি',
  'This area is for the platform administrator only.':
    'এই অংশ শুধু প্ল্যাটফর্ম administrator-এর জন্য।',
  'Every shop, subscription and payment across the platform.':
    'প্ল্যাটফর্মের সব দোকান, subscription ও payment।',
  'Payments awaiting review': 'যাচাইয়ের অপেক্ষায় থাকা payment',
  'Nothing to review': 'যাচাই করার কিছু নেই',
  Approve: 'অনুমোদন',
  Reject: 'বাতিল',
  Shops: 'দোকান',
  Expires: 'মেয়াদ',
  'AI usage': 'AI ব্যবহার',
  On: 'চালু',
  'Search shop name or slug…': 'দোকানের নাম বা slug খুঁজুন…',
  'Why is this payment rejected?': 'কেন বাতিল করছেন?',
  'This transaction id was already submitted': 'এই transaction id আগেই জমা হয়েছে',
  'The Free plan needs no payment': 'Free plan-এ payment লাগে না',
  'This payment was already reviewed': 'এই payment আগেই যাচাই হয়েছে',
  'Not allowed': 'অনুমতি নেই',
  'Delete this campaign?': 'এই campaign মুছে ফেলবেন?',
  'All products': 'সব product',
  'Shop banner': 'দোকানের banner',
  'Shop tagline': 'দোকানের পরিচিতি',
  'e.g. Router · Mini PC · SSD — or whatever you sell':
    'যেমন: Router · Mini PC · SSD — আপনি যা বিক্রি করেন',
  'Shown under your shop name on the storefront.':
    'Storefront-এ দোকানের নামের নিচে দেখাবে।',
  'Show shop name on the banner': 'Banner-এর উপর দোকানের নাম দেখান',
  'A cover image is far more eye-catching than a plain header.':
    'সাধারণ header-এর চেয়ে banner ছবি অনেক বেশি চোখে পড়ে।',
  'Upload banner — 1200×400 works best': 'Banner upload করুন — ১২০০×৪০০ হলে সবচেয়ে ভালো',
  'Uploading…': 'Upload হচ্ছে…',
  Remove: 'সরান',
  'Storefront notice': 'দোকানের নোটিশ',
  Showing: 'দেখাচ্ছে',
  Info: 'তথ্য',
  'Good news': 'সুখবর',
  Attention: 'জরুরি',
  'e.g. ঈদের ছুটিতে delivery ২ দিন দেরি হতে পারে':
    'যেমন: ঈদের ছুটিতে delivery ২ দিন দেরি হতে পারে',
  'Promo image': 'Promo ছবি',
  'Add a promo image': 'Promo ছবি যোগ করুন',
  'Could not load policies — is the API running?':
    'Policy লোড করা যায়নি — API চালু আছে তো?',
  'Delete this policy?': 'এই policy মুছে ফেলবেন?',
  'Delivery terms, advance payment rules, service scope — the inbox assistant answers buyer questions from these entries.':
    'Delivery-র নিয়ম, advance payment, service-এর সীমা — inbox assistant এই তথ্য থেকেই ক্রেতার প্রশ্নের উত্তর দেয়।',
  'Based on orders from the last 90 days': 'শেষ ৯০ দিনের order থেকে হিসাব',
  'Sales today': 'আজকের বিক্রি',
  'This month': 'এ মাসে',
  'more than last month': 'গত মাস থেকে বেশি',
  'less than last month': 'গত মাস থেকে কম',
  'Orders (this month)': 'Order (এ মাসে)',
  'COD pending': 'COD বাকি',
  'COD to collect': 'COD আদায়',
  Expenses: 'খরচ',
  'Courier bills, packaging, boosting — what it costs to run the shop. Buy prices live on the products.':
    'Courier bill, packaging, boosting — দোকান চালানোর খরচ। কেনা দাম product-এ থাকে।',
  'Amount (৳)': 'পরিমাণ (৳)',
  Date: 'তারিখ',
  'What for': 'কী বাবদ',
  'e.g. Steadfast October bill': 'যেমন Steadfast অক্টোবরের bill',
  'Add expense': 'খরচ যোগ করুন',
  'No expenses recorded yet.': 'এখনো কোনো খরচ যোগ করা হয়নি।',
  'Delete this expense?': 'এই খরচ মুছবেন?',
  Recent: 'সাম্প্রতিক',
  'After running costs': 'খরচ বাদে',
  'Add buy prices to see profit after costs.': 'খরচ বাদে লাভ দেখতে কেনা দাম দিন।',
  packaging: 'Packaging',
  advertising: 'বিজ্ঞাপন',
  rent: 'ভাড়া',
  salary: 'বেতন',
  utilities: 'বিদ্যুৎ/বিল',
  other: 'অন্যান্য',
  'Courier owes you': 'Courier আপনাকে দেবে',
  'Parcels the buyer paid for and the courier still owes you. Tick them off when a settlement lands.':
    'ক্রেতা টাকা দিয়েছে, courier এখনো আপনাকে দেয়নি — এমন parcel। Settlement এলে টিক দিন।',
  'Total owed': 'মোট পাওনা',
  parcels: 'parcel',
  'Nothing outstanding ✓': 'কোনো পাওনা নেই ✓',
  'Every delivered parcel has been settled.': 'পৌঁছে যাওয়া সব parcel-এর হিসাব মিলেছে।',
  Delivered: 'পৌঁছেছে',
  'days waiting': 'দিন ধরে বাকি',
  Received: 'পেয়েছি',
  'Amount actually received, if the courier deducted a fee':
    'হাতে আসা টাকা — courier fee কেটে থাকলে সেটিই লিখুন',
  'all settled': 'সব মিলেছে',
  oldest: 'সবচেয়ে পুরনো',
  d: 'দিন',
  'on the way': 'পথে',
  'Weekly sales': 'সাপ্তাহিক বিক্রি',
  'No orders yet — the chart appears once you add your first order.':
    'এখনো কোনো order নেই — প্রথম order যোগ করলে chart এখানে আসবে।',
  'Delivery success (90 days)': 'Delivery সাফল্য (৯০ দিন)',
  'Counted from your own delivered / returned marks on courier orders.':
    'Courier order-এ আপনার নিজের delivered / returned mark থেকে হিসাব।',
  'lost to return fees': 'ফেরত fee-তে গেছে',
  'Mark courier orders delivered or returned and this fills in by courier and by district.':
    'Courier order delivered বা returned mark করুন — courier ও জেলা অনুযায়ী এখানে দেখাবে।',
  'By courier': 'Courier অনুযায়ী',
  'By district': 'জেলা অনুযায়ী',
  'Nothing recorded yet.': 'এখনো কিছু নেই।',
  'Best sellers (90 days)': 'Best sellers (৯০ দিন)',
  'No sales yet.': 'এখনো বিক্রি নেই।',
  'What buyers asked for — but you did not stock':
    'ক্রেতারা যা খুঁজেছে — কিন্তু ছিল না',
  'Unanswered assistant questions (30 days) — a sourcing signal':
    'Assistant-এ উত্তরহীন প্রশ্ন (৩০ দিন) — sourcing-এর signal',
  'Every question was answered': 'সব প্রশ্নের উত্তর দেওয়া গেছে',
  storefront: 'storefront',
  'No orders yet': 'এখনো কোনো order নেই',
  'No orders match this filter': 'এই filter-এ কোনো order নেই',
  'No campaigns yet — create your first offer.':
    'এখনো কোনো campaign নেই — প্রথম offer বানান।',
  'Could not load the run': 'Run লোড করা যায়নি',
  'Too many requests — please wait a moment': 'অনেকগুলো request — একটু পরে চেষ্টা করুন',
  'Something went wrong — please try again': 'কিছু একটা সমস্যা হয়েছে — আবার চেষ্টা করুন',
  custom: 'custom',
  'blank = product default': 'ফাঁকা রাখলে product-এর default',
  'blank = shop default': 'ফাঁকা রাখলে দোকানের default',
  'Pickup discount (৳)': 'Pickup ছাড় (৳)',
  'WhatsApp number': 'WhatsApp নম্বর',
  'Adds a chat button to your storefront and lets you send order summaries in one tap. Leave empty to hide it.':
    'Storefront-এ chat button আসবে, আর এক tap-এ order summary পাঠাতে পারবেন। ফাঁকা রাখলে দেখাবে না।',
  'Messenger page': 'Messenger পেজ',
  'page username, or the full link': 'পেজের username, বা পুরো link',
  'Taken off any order the buyer collects instead of couriers. A product can set its own amount.':
    'ক্রেতা নিজে এসে নিলে যেকোনো order থেকে বাদ যাবে। কোনো product চাইলে নিজের অঙ্ক দিতে পারে।',
  'pickup discount': 'pickup ছাড়',
  'Warranty QR units': 'Warranty QR unit',
  'Verification QR units': 'Verification QR unit',
  'One entry per physical unit — each gets its own QR sticker and /v/ verification page.':
    'প্রতিটি physical unit-এর জন্য একটি entry — প্রত্যেকটি আলাদা QR sticker ও /v/ verification পেজ পায়।',
  'Not graded': 'Grade দেওয়া নেই',
  'Test notes': 'Test-এর নোট',
  Notes: 'নোট',
  'e.g. sealed box, invoice #1042': 'যেমন sealed box, invoice #1042',
  'No units recorded for this product.': 'এই product-এ কোনো unit যোগ করা হয়নি।',
  '+ Add unit': '+ নতুন unit',
  'Add unit': 'Unit যোগ করুন',
  'Update unit': 'Unit আপডেট করুন',
  'Warranty start': 'Warranty শুরু',
  'Sold on order': 'যে অর্ডারে বিক্রি',
  'Not sold yet': 'এখনো বিক্রি হয়নি',
  'warranty starts itself on delivery': 'ডেলিভারিতে warranty নিজেই শুরু হবে',
  'blank = starts on delivery': 'ফাঁকা = ডেলিভারিতে শুরু',
  Sold: 'বিক্রীত',
  'Serial / identification numbers': 'Serial / সনাক্তকরণ নম্বর',
  'one row per component for combos': 'combo হলে প্রতিটি component-এর আলাদা লাইন',
  'Add serial': 'Serial যোগ করুন',
  'Unit photos': 'Unit-এর ছবি',
  'the exact physical unit, shown on the verification page (max 4)':
    'ঠিক এই unit-টির ছবি, verification পেজে দেখাবে (সর্বোচ্চ ৪টি)',
  'Save the unit first, then add photos.': 'আগে unit সেভ করুন, তারপর ছবি দিন।',
  Health: 'Health',
  Grade: 'Grade',
  Serials: 'Serial',
  Photos: 'ছবি',
  'Verification slug': 'Verification slug',
  Name: 'নাম',
  'Delete this product? It will disappear from the catalogue.':
    'এই product মুছবেন? Catalogue থেকে চলে যাবে।',
  'Delete this unit?': 'এই unit মুছবেন?',
  'Reject this order request?': 'এই order request বাতিল করবেন?',
  'Confirm this order? Stock will drop from the shelf.':
    'Order confirm করবেন? Shelf থেকে stock কমে যাবে।',
  'Change the order status? Stock returns to the shelf.':
    'Order status বদলাবেন? Stock shelf-এ ফেরত যাবে।',
  'Attach an image file': 'একটি ছবি দিন',
  'Invalid _id': 'ভুল id',
  'That record already exists': 'এই record আগে থেকেই আছে',
  'One rule per line — shown on every QR verification page. Clear all lines to hide the block.':
    'প্রতি লাইনে একটি নিয়ম — প্রতিটি QR verification পেজে দেখাবে। সব লাইন মুছলে block-টি দেখাবে না।',

  // ---- discounts -----------------------------------------------------------
  '+ New campaign': '+ নতুন campaign',
  'Campaign name': 'Campaign-এর নাম',
  'Discount type': 'ছাড়ের ধরন',
  'Update campaign': 'Campaign আপডেট করুন',
  'Create campaign': 'Campaign তৈরি করুন',
  'Storefront banner (optional)': 'Storefront banner (ঐচ্ছিক)',

  // ---- assistant / generator ----------------------------------------------
  'Get answer': 'উত্তর নিন',
  Stop: 'থামুন',
  Copy: 'কপি',
  'Copy post': 'পোস্ট কপি',
  'Copy comment': 'কমেন্ট কপি',
  Generate: 'তৈরি করুন',
  'Generate post': 'পোস্ট তৈরি করুন',
  Regenerate: 'আবার লিখুন',
  Sources: 'Sources',
  Answer: 'উত্তর',

  // ---- design / theme ------------------------------------------------------
  'Publish design': 'ডিজাইন publish করুন',
  'Publishing…': 'Publish হচ্ছে…',

  // ---- success / error messages (client + known API messages) --------------
  'Could not reach the API': 'Server-এর সাথে যোগাযোগ করা যাচ্ছে না',
  'Could not save': 'সেভ করা যায়নি',
  'Could not load products — is the API running?':
    'Product লোড করা যায়নি — API চালু আছে তো?',
  'Could not load your shop': 'আপনার দোকান লোড করা যায়নি',
  'Could not load shop settings': 'দোকান সেটিংস লোড করা যায়নি',
  'Could not load campaigns': 'Campaign লোড করা যায়নি',
  'Could not load orders': 'Order লোড করা যায়নি',
  'Could not load the report': 'রিপোর্ট লোড করা যায়নি',
  'Could not load the product': 'Product লোড করা যায়নি',
  'Could not load the style profile': 'Style profile লোড করা যায়নি',
  'Could not save the campaign': 'Campaign সেভ করা যায়নি',
  'Could not save the unit': 'Unit সেভ করা যায়নি',
  'Could not delete the unit': 'Unit মোছা যায়নি',
  'Could not create the order': 'Order তৈরি করা যায়নি',
  'Could not update the order': 'Order আপডেট করা যায়নি',
  Confirm: 'Confirm করুন',
  'New customer': 'নতুন customer',
  'delivered before': 'বার delivered',
  'returned/cancelled': 'বার return/cancel',
  'High risk': 'High risk',
  'Confirm or reject the request first': 'আগে request-টি confirm বা reject করুন',
  'Stock out': 'Stock এ নেই',
  'Not enough stock': 'পর্যাপ্ত stock নেই',
  'Could not start the run': 'Run শুরু করা যায়নি',
  'Upload failed': 'Upload হয়নি',
  'Delete failed': 'মোছা যায়নি',
  // Known API messages:
  'Email already registered': 'এই email দিয়ে আগেই account খোলা হয়েছে',
  'Invalid email or password': 'Email অথবা password ভুল',
  'Product not found': 'Product পাওয়া যায়নি',
  'Used unit not found': 'Unit পাওয়া যায়নি',
  'Campaign not found': 'Campaign পাওয়া যায়নি',
  'Order not found': 'Order পাওয়া যায়নি',
  'Only JPEG, PNG or WebP images are allowed':
    'শুধু JPEG, PNG বা WebP ছবি দেওয়া যাবে',
  'Image exceeds the 5 MB limit': 'ছবিটি ৫ MB-এর বেশি',
  'Advance cannot exceed the order total':
    'Advance মোট দামের চেয়ে বেশি হতে পারবে না',
  'Percent discount cannot exceed 90%': 'Percent ছাড় ৯০%-এর বেশি হবে না',
  'endsAt must be after startsAt': 'শেষের তারিখ শুরুর পরে হতে হবে',
  'An eval run is already in progress': 'একটি eval run আগে থেকেই চলছে',
  'Assistant is not configured — set LLM_PROVIDER (and pull the model).':
    'Assistant চালু নেই — LLM_PROVIDER সেট করুন (এবং model pull করুন)।',
  'Generator is not configured — set LLM_PROVIDER (and pull the model).':
    'Generator চালু নেই — LLM_PROVIDER সেট করুন (এবং model pull করুন)।',
};

interface I18nContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (english: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  setLang: () => {},
  t: (s) => s,
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>('en');

  useEffect(() => {
    const stored = localStorage.getItem(LANG_KEY);
    if (stored === 'bn' || stored === 'en') setLangState(stored);
  }, []);

  const setLang = useCallback((next: Lang) => {
    localStorage.setItem(LANG_KEY, next);
    setLangState(next);
  }, []);

  const t = useCallback(
    (english: string) => (lang === 'bn' ? (BN[english] ?? english) : english),
    [lang],
  );

  return (
    <I18nContext.Provider value={{ lang, setLang, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useT() {
  return useContext(I18nContext);
}
