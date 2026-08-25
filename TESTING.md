# Manual test plan

The automated suite (343 API + 36 engine + 52 web) covers logic. This file
covers what it cannot: that the thing is usable by a person, on a phone, in
Bengali, with a real thumb.

Run the whole thing before a release or after touching anything shared
(orders, pricing, tenancy, theme). For a small change, run **§0**, the section
you touched, and **§14**.

Every step says what you should see. If it does not say it, do not assume it.

---

## 0. Setup — do this once per run

```bash
nvm use
docker compose up -d                 # Mongo on 27018
pnpm install
pnpm --filter api seed -- --email qa@example.com --create
pnpm dev                             # api :4000, web :3000
```

The seed password is `SEED_PASSWORD`, default `seed-password-1`.

**Use a second, empty shop for tenancy checks.** Sign up as
`qa2@example.com` through the UI and leave it empty. Several sections below
need it.

Keep two browser windows open: one logged in as the seller, one in a
**private window** for the buyer. The buyer must never be logged in — half
the bugs in a storefront only appear to a logged-out visitor.

> **Reset between runs:** `docker compose down -v && docker compose up -d`,
> then seed again. A half-mutated database produces test results you cannot
> trust.

---

## 1. Signup, login, session

| # | Step | Expect |
| --- | --- | --- |
| 1.1 | Sign up with an email already in use | Refused with a readable message, not a 500 |
| 1.2 | Sign up with a 5-character password | Refused before it reaches the server |
| 1.3 | Sign up with Bengali and English shop names | Both saved; the Bengali one shows on the storefront |
| 1.4 | Log in with the wrong password 6 times | Locked out with a cooldown message, not an endless retry |
| 1.5 | Log in correctly after the cooldown passes | Works |
| 1.6 | Open `/dashboard` in a private window | Redirected to `/login`, no dashboard flash first |
| 1.7 | Log out, then press Back | Still logged out — no cached dashboard |

**Tenancy (do not skip).** Log in as `qa2@example.com`, the empty shop.

| # | Step | Expect |
| --- | --- | --- |
| 1.8 | Open Products, Orders, Reports, COD, Expenses | All empty. Not one row from the seeded shop |
| 1.9 | Copy a product id from shop 1, open `/dashboard/products/<that-id>` | Not found — never another shop's product |

---

## 2. Products & catalogue

| # | Step | Expect |
| --- | --- | --- |
| 2.1 | Add a product: name, category, price, stock | Appears in the list and on the storefront |
| 2.2 | Enter the price as `3200.50` | Rejected or rounded — prices are whole taka, stored as poisha |
| 2.3 | Enter a negative price or negative stock | Refused |
| 2.4 | Upload a product image | Shows immediately, no reload needed |
| 2.5 | Upload a `.txt` renamed to `.png` | Refused — content is sniffed, not the extension |
| 2.6 | Upload a file over 5 MB | Refused with a size message |
| 2.7 | Upload images until the cap | Refused past the limit, with the number in the message |
| 2.8 | Delete an image | Gone from the product and from the storefront |
| 2.9 | Set stock to 0 | Storefront shows out of stock; ordering it is refused |
| 2.10 | Soft-delete a product | Gone from the storefront **and** from the assistant's answers |
| 2.11 | Edit a product name with an emoji and Bengali text | Renders correctly on the storefront and in the QR page title |

### Variants

| # | Step | Expect |
| --- | --- | --- |
| 2.12 | Add variants — 4 GB ৳1800, 8 GB ৳3200, both in stock | Product list shows the **cheapest** price and the **summed** stock |
| 2.13 | Order the 8 GB variant | Order total uses ৳3200, not ৳1800 |
| 2.14 | Set 4 GB stock to 0, leave 8 GB in stock | Storefront still sells; the 4 GB option is unavailable, not the whole product |
| 2.15 | Apply a 10% discount, order 8 GB | ৳320 off, not ৳180. *(This was a real bug — discounts priced off the cheapest variant.)* |
| 2.16 | Confirm an order for 8 GB | Only 8 GB stock drops |

---

## 3. QR warranty & used units — the trust layer

This is the differentiator. Test it properly.

| # | Step | Expect |
| --- | --- | --- |
| 3.1 | Add a unit to a pre-owned product: health 92%, grade A, a serial | Row appears with a verification slug |
| 3.2 | Open the QR modal, scan it with a real phone | The page loads on the phone, readable without zooming |
| 3.3 | Add a unit to a **new** product | Allowed — grading fields hidden, serial and warranty still offered |
| 3.4 | Add two units with the same serial | Both allowed (two identical parts happen); the slugs differ |
| 3.5 | Upload a photo of the unit | Shows on the public page |

### Warranty starts itself

| # | Step | Expect |
| --- | --- | --- |
| 3.6 | Add a unit, leave **Warranty start** blank, do not link an order | Public page states the cover period and that the start date is not set. It must **not** read as "no warranty" |
| 3.7 | Link that unit to an order via **যে অর্ডারে বিক্রি** | Unit row shows the warranty is queued, not missing |
| 3.8 | Mark that order **delivered** | Reload the QR page: countdown running, sale date filled in |
| 3.9 | Set a warranty start by hand, then deliver its order | Your date survives. The sale date is still recorded |
| 3.10 | Link two units to one order, deliver it | Both start |
| 3.11 | Deliver an order with no linked units | Works, no error |
| 3.12 | Unlink a delivered unit | Sale date clears; the running warranty stays |
| 3.13 | Link a unit, then edit only its test notes | The link survives the edit |
| 3.14 | Set the phone's clock a week ahead, reload the QR page | Countdown unchanged — the server answers, not the phone |
| 3.15 | Product with 0 months warranty, delivered | No countdown, no end date, no implied warranty |
| 3.16 | Per-unit override of 10 days on a 6-month product | Countdown follows the 10 days |
| 3.17 | View the QR page source | The buyer's phone and the order id appear **nowhere** |
| 3.18 | Open a QR page while logged out, on mobile data | Loads. It is public by design |
| 3.19 | Open `/v/does-not-exist` | Clean not-found page, not a stack trace |

---

## 4. Storefront (buyer side — use the private window)

| # | Step | Expect |
| --- | --- | --- |
| 4.1 | Open `/s/<slug>` on a phone | Readable, no horizontal scroll, tap targets reachable with a thumb |
| 4.2 | Search `8gb`, then `৮gb`, then `8 GB` | All three find the same product |
| 4.3 | Search two words | Narrows the results; it must not widen them |
| 4.4 | Copy the URL after searching, open it fresh | Same results — the query is in the URL |
| 4.5 | Search something absurd | Empty state with a way back, not a blank page |
| 4.6 | Open a product page | Price, condition, warranty, specs, photos all correct |
| 4.7 | Share a product link into Messenger or WhatsApp | Preview card shows the product image, name and price |
| 4.8 | Open `/s/<slug>/prices` | Price list renders; usable as a screenshot to paste into a chat |
| 4.9 | Turn off JavaScript, reload the storefront | Content is still readable |

### Cart

| # | Step | Expect |
| --- | --- | --- |
| 4.10 | Add three different products | Badge counts 3; totals correct |
| 4.11 | Reload the page | Cart survives |
| 4.12 | Open the same shop in another tab | Same cart |
| 4.13 | Open a **different** shop's storefront | Its cart is separate |
| 4.14 | Raise a line quantity past 20 | Capped, with a message |
| 4.15 | In devtools, set the cart's localStorage value to `not json`, reload | Empty cart, no crash |
| 4.16 | Order a cart with a stocked line and an out-of-stock line | Refused clearly, saying which line |

---

## 5. Orders

| # | Step | Expect |
| --- | --- | --- |
| 5.1 | Place an order from the storefront | Appears in the seller's Orders **without a reload** (SSE) |
| 5.2 | Move it through pending → confirmed → delivered | Each step sticks after a reload |
| 5.3 | Confirm an order | Stock drops by exactly the ordered quantity |
| 5.4 | Cancel a confirmed order | Stock is restored — once, not twice |
| 5.5 | Cancel an order that was never confirmed | Stock does **not** change |
| 5.6 | Add a manual order **before noon** | Accepted. *(This 400'd before — the form sent local noon as the sale date.)* |
| 5.7 | Backdate a manual order to last week | Accepted; the sales report counts it under last week |
| 5.8 | Backdate to tomorrow | Refused |
| 5.9 | Filter by source (storefront / manual) | Filters correctly |
| 5.10 | Open the guest tracking link `/t/<token>` in a private window | Buyer sees status only. No other order, no seller controls |
| 5.11 | Change one character of the tracking token | Not found |
| 5.12 | Place an order with a Bengali name and address | Renders correctly everywhere, including the courier note |

### Pre-orders

| # | Step | Expect |
| --- | --- | --- |
| 5.13 | Enable pre-order on an out-of-stock product with a date and a ৳5000 advance | Storefront offers it, showing the promised date |
| 5.14 | Order it | Accepted; the order card is marked pre-order and warns not to ship |
| 5.15 | Confirm it | Stock stays at 0 — a promise is not a shipment |
| 5.16 | Cancel it | Stock stays at 0 — cancelling must not invent stock |
| 5.17 | Order 3 units | Advance required is ৳15,000, not ৳5,000 |
| 5.18 | Submit a bKash transaction id as the buyer | Order shows as verified |
| 5.19 | Submit the **same** transaction id on another order | Refused as a duplicate |
| 5.20 | Out-of-stock product with pre-order **off** | Ordering is refused, as before |

### RTO shield

| # | Step | Expect |
| --- | --- | --- |
| 5.21 | Turn the shield on in Settings | Risky orders ask for OTP or an advance |
| 5.22 | Place an order as the buyer | The buyer is told what is needed, but **never why** — the risk reasoning stays seller-side |
| 5.23 | Check the seller's order card | Reasons are visible there |
| 5.24 | Turn the shield off | Ordering returns to normal, nothing left half-applied |

---

## 6. Money — discounts, coupons, delivery, pickup

| # | Step | Expect |
| --- | --- | --- |
| 6.1 | Create a 10% category discount | Applies to that category only |
| 6.2 | Create a flat ৳200-off discount | Applies; never takes a price below zero |
| 6.3 | Expire a discount by date | Stops applying immediately |
| 6.4 | Create a coupon, use it | Discount applied, use count increments |
| 6.5 | Create a second coupon with the same code | Refused. *(Test this on a **fresh** database too — the unique index is still building then, and duplicates used to slip through.)* |
| 6.6 | Use a coupon past its limit | Refused with a readable message |
| 6.7 | Use an expired coupon | Refused |
| 6.8 | Set a shop-wide ৳50 pickup discount | Applies to pickup orders only |
| 6.9 | Override pickup discount on one product | The product's own value wins |
| 6.10 | Order inside vs outside Dhaka | Correct delivery charge each way |
| 6.11 | Check every total shown | Bengali numerals with ৳, no floating-point tails like ৳320.00000001 |

---

## 7. COD & expenses

| # | Step | Expect |
| --- | --- | --- |
| 7.1 | Deliver three COD orders | All appear under COD to collect, grouped by courier |
| 7.2 | Record a payout for one courier | Its parcels leave the outstanding list |
| 7.3 | Record a payout smaller than owed | Remainder still shows as outstanding |
| 7.4 | Settle everything | "Nothing outstanding" state |
| 7.5 | Add an expense with a category and amount | Appears; the sales report's profit drops by that amount |
| 7.6 | Delete an expense | Report recovers |
| 7.7 | Sales report vs orders list, by hand | Today, this month and COD pending all agree |

---

## 8. Storefront design

| # | Step | Expect |
| --- | --- | --- |
| 8.1 | Switch preset navy → emerald → violet → minimal | Live phone preview updates for each |
| 8.2 | Pick a custom accent colour | Preview updates; text stays readable against it |
| 8.3 | Switch card style grid → list → large | All three usable on a phone |
| 8.4 | Turn off warranty / condition / stock / specs on cards | Each disappears from the real storefront |
| 8.5 | Hide the trust section, reorder sections | Storefront follows |
| 8.6 | Upload a banner, toggle the name overlay | Both states look deliberate |
| 8.7 | Save, then open the storefront in the private window | Matches the preview |
| 8.8 | Set storefront language to English, then Bengali | Buyer-facing text switches; technical terms (RAM, SSD, router) stay English |

---

## 9. Shop settings, policies, features

| # | Step | Expect |
| --- | --- | --- |
| 9.1 | Turn **off** the warranty feature | Warranty vanishes from the dashboard, storefront and QR page — not just hidden in one place |
| 9.2 | Turn off used units | Unit UI gone; existing QR pages still resolve |
| 9.3 | Turn off condition | No new/pre-owned badges anywhere |
| 9.4 | Turn all three off, view the storefront | It reads like a clothing shop, with no leftover electronics language |
| 9.5 | Edit warranty exclusions | Changed text appears on the QR page |
| 9.6 | Add a policy | Appears on the storefront and in the assistant's answers |
| 9.7 | Set a Messenger and WhatsApp number | Buttons open the right app with the order summary prefilled |
| 9.8 | Change the shop slug | Old storefront URL stops working, new one works |

---

## 9b. Opening hours and sold-out-today

| # | Step | Expect |
| --- | --- | --- |
| 9.9 | Leave hours **off**, order at any hour | Works — a shop that never set hours must behave as before |
| 9.10 | Turn hours on, set today's window to end an hour ago, view the storefront | Amber banner: closed, and when it opens next |
| 9.11 | With "Keep taking orders while closed" **on**, order anyway | Accepted, and the banner says you can |
| 9.12 | Turn that off, order again | Refused in Bengali, naming the opening time |
| 9.13 | Set a window like 18:00–02:00 and check at 1am | Shows **open** — the window runs past midnight |
| 9.14 | Mark Friday closed, view on a Friday | Closed all day; the quoted opening time skips to Saturday |
| 9.15 | Change your device clock, reload the storefront | Open/closed unchanged — the server decides |
| 9.16 | Toggle "enabled" off and on again | The seven days you set are still there |
| 9.17 | Product page → **Sold out today** | Storefront shows "আজ শেষ / কাল আবার পাওয়া যাবে", not "STOCK OUT" |
| 9.18 | Try to order it | Refused, saying it is back tomorrow |
| 9.19 | Check that product's stock | Unchanged — a pause is not a sale |
| 9.20 | Enable pre-order on it, then pause it | No pre-order offered; ordering still refused. A pause beats everything |
| 9.21 | Tap **Available again** | Back on the storefront, orderable |

---

## 10. AI tools *(pro plan; skip if `LLM_PROVIDER` is unset)*

| # | Step | Expect |
| --- | --- | --- |
| 10.1 | Ask the assistant about a real product | Bengali answer with sources; the price matches the catalogue exactly |
| 10.2 | Ask about something not in the catalogue | Says it does not know, **in Bengali**. It must not invent a price or a warranty |
| 10.3 | Ask about a soft-deleted product | Does not know it |
| 10.4 | Ask in English | Still answers usefully |
| 10.5 | Ask as shop 2 about shop 1's product | Does not know it — tenancy holds inside the engine |
| 10.6 | Watch an answer stream | Tokens arrive progressively, not in one lump |
| 10.7 | Generate a listing for a product | Bengali post; technical terms in English; no invented specs |
| 10.8 | Change the post style profile, regenerate | Tone changes |
| 10.9 | Run the eval harness | Completes; scores render |
| 10.10 | Unset `LLM_PROVIDER`, restart | Dashboard hides AI tools. Nothing crashes |

---

## 11. Plans, billing, admin

| # | Step | Expect |
| --- | --- | --- |
| 11.1 | Add products past 20 on the free plan | Refused, naming the plan and the limit |
| 11.2 | Use AI on free | Refused with an upgrade prompt, not a crash |
| 11.3 | Submit a payment with a transaction id | Shows as awaiting review; the plan does **not** change yet |
| 11.4 | Submit the same transaction id twice | Refused as a duplicate |
| 11.5 | Approve it as `SUPER_ADMIN_EMAIL` | Plan upgrades; limits lift immediately |
| 11.6 | Reject a payment with a reason | Seller sees the reason |
| 11.7 | Open `/dashboard/admin` as a normal seller | Refused. The nav link is not even shown |
| 11.8 | Let a trial expire (14 days; or edit `planExpiresAt` in Mongo) | Dashboard goes read-only; the storefront **stays up** — a seller's shop must not go dark over billing |

---

## 12. Follow-ups, reviews, poster

| # | Step | Expect |
| --- | --- | --- |
| 12.1 | Start an order as a buyer and abandon it | Appears under Almost ordered |
| 12.2 | Complete an abandoned order | Leaves the list |
| 12.3 | Leave a review as a real buyer | Marked verified buyer |
| 12.4 | Hide a review | Gone from the storefront, still visible to the seller |
| 12.5 | Open the QR poster and print it | Prints on A4 with the QR scannable from ~30 cm |
| 12.6 | Scan the printed poster | Opens the live price list |

---

## 13. Security spot-checks

Run these every release. They are cheap and they have all caught something.

| # | Step | Expect |
| --- | --- | --- |
| 13.1 | Product name `<script>alert(1)</script>`, view the storefront | Rendered as text. No alert |
| 13.2 | Same name, view the page source inside the JSON-LD block | `<` appears escaped as `<` |
| 13.3 | Shop 2's token against shop 1's product id, via curl | 404 or 403 — never data |
| 13.4 | Read the SSE URL in devtools | Carries a short-lived stream token, not the login JWT |
| 13.5 | Order 60 times quickly from one IP | Rate-limited |
| 13.6 | Log in, then delete the token from localStorage, reload | Cleanly logged out |
| 13.7 | Grep a public API response for `email`, `phone`, `shopId`, `orderId` | Only what the buyer is meant to see |

---

## 14. Before you call it done

| # | Check | How |
| --- | --- | --- |
| 14.1 | Automated suites green | `pnpm test` |
| 14.2 | Types clean | `pnpm lint` |
| 14.3 | Production build clean | `NEXT_DIST_DIR=.next-verify pnpm --filter web build` |
| 14.4 | No console errors | Open devtools, walk the dashboard and storefront |
| 14.5 | No hydration warnings | Same walk — these mean a render depends on the browser |
| 14.6 | Real phone, not just devtools | Dashboard and storefront on an actual handset |
| 14.7 | Bengali renders correctly | Check conjuncts on a real phone — not every font gets them right |
| 14.8 | Slow connection | Devtools → Slow 3G. Loading states, not blank screens |

---

## Reporting what you find

Log it in `FEEDBACK.md` with: what you did, what you expected, what happened,
and whether it reproduces. A friction point ("I could not find where to add a
unit") is worth as much as a crash — the crash will be found by someone else,
the friction will not.
