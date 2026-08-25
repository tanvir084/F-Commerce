# F-commerce OS — Build Plan (8 weeks)

> **Instructions for Claude Code:** Work through this file top to bottom, one task at a
> time. Before starting any task, read CLAUDE.md. For non-trivial tasks, propose a plan
> first and wait for approval. After completing a task: run the tests, then check the
> box `[x]` and commit with an imperative message. Never start a new week's tasks while
> the previous week has unchecked items unless explicitly told to skip.

> **Working process:** Build part by part. Each part ends with: tests green → hand the
> user exact local verification steps → user tests locally → on their OK, check the box,
> commit, move on.

---

## Inputs to collect from the seller (in parallel, not blocking)

- [ ] Real Tech Mohol catalogue, ~25 products (needed for Week 2 seed)
- [ ] ~50 real buyer questions from the Tech Mohol inbox (needed for Weeks 5–6; Week 6 stalls without them)
- [ ] 5 already-published Tech Mohol posts (needed for Week 7 acceptance test)

---

## Week 0 — Bootstrap

- [x] `git init`, save plan docs (`BUILD_PLAN.md`, `CLAUDE.md`)
- [x] Node 22 via nvm (`.nvmrc` committed), pnpm via corepack
- [x] Private GitHub repo created, initial commit pushed

---

## Week 1 — Foundation & schemas

**Goal:** Monorepo runs locally; core data model exists and is tested.

- [x] Scaffold pnpm monorepo: `apps/api` (NestJS + Mongoose + @nestjs/config), `apps/web` (Next.js App Router + Tailwind), `packages/engine` (empty package exporting typed stubs: `ingest()`, `answer()`, `runEvals()`)
- [x] docker-compose for local MongoDB using **`mongodb/mongodb-atlas-local`** (supports `$vectorSearch` locally — required by Week 4); `.env.example` with all required vars
- [x] Mongoose schemas with tests:
  - `Shop` — name (bn + en), **unique URL-safe slug** (used by Week 3 storefront), contact phone, pickup point, courier fees (insideDhaka / outsideDhaka), pickup discount rules
  - `Product` — shopId, name, category, condition (`new` | `pre-owned`), price (integer poisha), stock, warrantyMonths, warrantyNotes, pickupDiscount, specs (label/value pairs)
  - `UsedUnit` — productId, healthPercent, grade, testNotes, warrantyStart, publicSlug (for the verification link)
  - `Policy` — shopId, freeform policy entries (delivery terms, advance payment rules, service scope)
- [x] Multi-tenancy guard: every repository/service method requires shopId; add a test proving cross-tenant reads fail
- [x] Auth: simple email+password with JWT, a `Shop` created at signup (no roles/teams yet)
- [x] GitHub Actions CI: install → lint → unit tests on push/PR (Week 6 extends this with evals)

**Done when:** `pnpm dev` runs api + web; schema and tenancy tests pass; CI green on GitHub.

---

## Week 2 — Catalogue module (API + dashboard)

**Goal:** A seller can manage a full electronics catalogue.

- [x] API: Catalogue CRUD (products + used units) with class-validator DTOs; filtering by category/condition; soft delete
- [x] API: image upload for products (local disk adapter now, S3-compatible interface for later)
- [x] Web: dashboard layout (sidebar, auth pages); product list with search + condition filter
- [x] Web: product create/edit form incl. pre-owned unit fields (health %, grade, test notes, warranty start)
- [ ] Seed script: import the real Tech Mohol catalogue (~25 products: routers, mini PCs, SSDs, RAM, CPUs, motherboards, combos) — no fake data
  - Script done; running on `seeds/tech-mohol.sample.json` (12 sample products, user-approved placeholder 2026-08-16) until the real catalogue arrives as `seeds/tech-mohol.json`

**Done when:** I can add/edit every current Tech Mohol product type through the UI.

---

## Week 3 — Public storefront & trust layer

**Goal:** Every shop has a shareable off-platform presence; every used unit has a verification page.

- [x] Web (public routes): shop page at `/s/[shopSlug]` — product grid, prices in Bengali numerals with ৳, condition badges, courier/pickup info block
- [x] Web (public): live price-list page grouped by category (lean, text-first, fast on mobile data)
- [x] Web (public): used-unit verification page at `/v/[publicSlug]` — health %, grade, test notes, warranty start/end, shop identity
- [x] QR code generation for each verification link (seller prints/attaches to the unit)
- [x] Basic SEO: meta tags, OG images, sitemap for public pages

**Done when:** A Tech Mohol buyer can open a verification link and see that unit's grading and warranty; the storefront renders correctly on a cheap Android phone.

---

## Week 4 — Engine: ingestion & retrieval

**Goal:** `packages/engine` can turn a shop's catalogue + policies into a searchable knowledge base.

- [x] Chunking strategy: one chunk per product (name, specs, price, warranty, condition) and one per policy entry; include Bengali + English keywords in each chunk
- [x] Embedding pipeline with a provider interface — **provider selected via config (`EMBEDDING_PROVIDER` env var)** so a deployment can choose by pricing; implement one provider now, keep it swappable
- [x] Full re-ingest command (switching embedding providers invalidates all vectors)
- [x] MongoDB Vector Search index + retrieval function with shopId filter (tenancy inside the engine too); works against local `mongodb-atlas-local` container
- [x] Auto re-ingestion hooks: product/policy create/update/delete triggers re-embed of affected chunks only
- [x] Retrieval integration tests (against the docker container, with wait-for-index-sync helper): 10 sample queries (Bengali and English) must return the correct product in top-3

**Done when:** "আর্চার সি৬ এর দাম কত?" retrieves the Archer C6 chunk first, and a price edit is reflected in retrieval without manual steps.

---

## Week 5 — Engine: grounded streaming assistant

**Goal:** Paste a buyer question in, get a correct, sourced, streaming Bengali answer out.

- [x] `answer()` in engine: retrieval → prompt with strict grounding rules (answer ONLY from provided context; if not found, say so in Bengali; always include price/warranty exactly as stored; never invent) — **LLM behind a provider interface, selected via `LLM_PROVIDER` env var**
- [x] SSE endpoint in API: token streaming, final message carries source product IDs
- [x] Web: "Inbox assistant" page — textarea for the buyer's question, streaming answer, source product card(s) under the answer, one-tap copy button
- [x] Answer style config per shop (tone rules — e.g. no আমরা, English technical terms) applied in the prompt
- [x] Guardrail tests: question about a product the shop doesn't stock must produce "not available" — never a guessed price

**Done when:** 10 real questions from the Tech Mohol inbox produce answers I would send unedited.

---

## Week 6 — Engine: eval harness

**Goal:** Accuracy is measured, not assumed.

- [x] Eval dataset format (JSON): question, expected facts (price, warranty, availability), tags
- [ ] Build the dataset: ~40 real buyer questions from the Tech Mohol inbox with expected answers
  - Harness runs on `seeds/evals.sample.json` (40 realistic sample questions, user-approved placeholder 2026-08-16); replace with real inbox questions as `seeds/evals.json`
- [x] `runEvals()`: runs the dataset through `answer()`, scores each result (price exact-match, warranty exact-match, correct availability, groundedness — cited source is the right product)
- [x] Results stored per run; dashboard page showing pass rate, failures with diff view, and trend across runs
- [x] CI hook: evals run on every merge to main (extends the Week 1 workflow); drop below threshold fails the build — activates when provider API-key secrets are added

**Done when:** Dashboard shows a pass rate over the 40-question set and I can drill into any failure.

---

## Week 7 — Listing generator with style profile

**Goal:** Product in, publish-ready post out — indistinguishable from a hand-written Tech Mohol post.

- [x] StyleProfile schema per shop: copy rules (voice, forbidden words, terms that stay in English, footer block template, hashtag rules, disclosure rules for used items, hook style per category)
- [x] Generator: product → full Bengali post (headline, hook where the category allows it, ✅ specs, উপযুক্ত line, warranty/box line, footer) + separate "Key Specifications" first-comment block in plain English label:value lines
- [x] Web: generate page — pick product, preview post + comment, edit inline, copy buttons
- [x] Regeneration with feedback ("shorter hook", "no emoji") preserving all style rules
- [ ] Acceptance test: generate posts for 5 already-published Tech Mohol products and compare against the real published posts
  - Pending the 5 real published posts from the seller

**Done when:** A generated post for a new product needs zero edits before publishing.

---

## Week 8 — Polish, deploy, demo

**Goal:** Live product, real daily use, demo material.

- [ ] Deploy: API + web to a low-cost host, MongoDB Atlas, environment secrets, HTTPS
- [ ] Wire image storage interface to S3-compatible storage (e.g. Cloudflare R2) — cheap hosts have ephemeral disks
  - S3 adapter built and selectable via `STORAGE_DRIVER=s3` + `S3_*` env vars; flip + verify on deploy day
- [ ] Backups: Atlas tier with auto-backup, or nightly `mongodump` cron — real shop data lives here
- [ ] **Security items that need the deployed environment** (from the 2026-08-22 audit;
      everything else found there is already fixed)
  - Move seller/customer JWTs from `localStorage` to `httpOnly` + `Secure` +
    `SameSite` cookies, with CSRF tokens on state-changing routes. Needs HTTPS
    to exist first — a `Secure` cookie cannot be exercised over plain
    `http://localhost`, so doing it before deploy would ship untested auth.
    (The XSS hole that made localStorage dangerous is closed; this is
    defence-in-depth for the next one.)
  - Move rate limiting and the login-attempt cooldown to a shared store
    (Redis) — both are in-memory today, so they reset on every restart and
    would not be enforced across more than one API instance.
- [x] Onboarding flow: signup → create shop → add first product → see storefront (under 10 minutes for a non-technical seller)
- [x] Error handling & empty states across dashboard; loading/streaming states audited
- [x] Bengali output QA pass: numerals, ৳ placement, no broken conjuncts (e.g. write "RAM" in English)
- [ ] Record a 3-minute demo video: catalogue → verification link → assistant answering a real question with sources → eval dashboard → listing generation
- [ ] Start dogfooding: run Tech Mohol on it daily for 2 weeks; log every friction point in `FEEDBACK.md`

**Done when:** The product is live, Tech Mohol uses it every day, and the demo video exists.

---

## Phase 2 — user-prioritized features (build BEFORE hosting; added 2026-08-19)

Designs approved on the design canvas. Order fixed by dependencies (i18n last so new screens get translated).

- [x] Storefront theme editor: per-shop `{preset, accent, cardStyle, cardOptions, sections[]}`; dashboard editor with preview; storefront renders from theme
- [x] Discounts: %/৳ campaigns with scope + schedule; sale prices on storefront (banner, badge, strikethrough), in assistant answers, and in generated posts
- [x] Minimal orders + sales report: order tracking (buyer, items, COD, status) feeding stat tiles, weekly revenue chart (new/used split), best sellers, unanswered-questions list
- [x] i18n: বাংলা/English switch for dashboard UI and all success/error messages (absorbs "Bengali dashboard UI" backlog item)
  - v1: sidebar + all pages' headers/buttons/empty states + every client and known-API error/success message via the en→bn dictionary in `apps/web/lib/i18n.tsx`; unknown strings fall back to English; storefront stays Bengali-first by design

---

## Phase 3 — order automation (compete with Bonik AI; added 2026-08-20)

Goal: close the order-taking gaps (buyer self-checkout, screenshot-to-order, fraud
signals, courier dispatch) while pressing our unique advantages (trust layer,
grounded assistant with measured accuracy). Hosting deferred until after this phase.

- [x] Buyer order page: product detail page on the storefront with an order form
  (name, phone, address, qty, courier/pickup) → creates a `requested` order the
  seller confirms/rejects in the dashboard; rate-limited public endpoint; order
  confirmation screen with the shop's phone; dashboard badge for new requests
- [x] Fraud signals: per-phone history shown on every incoming order (orders,
  returns, cancels in this shop) with a risk badge; adapter interface for external
  courier fraud-check APIs (plug in keys later)
- [x] Trust layer upgrades (user request 2026-08-20): per-unit warranty override
  in days/months/years, per-component serial numbers for combos, photos of the
  exact unit on the verification page, editable warranty-void conditions with
  sensible defaults
- [x] Screenshot-to-order: paste/upload a chat screenshot in the Orders page →
  vision model extracts buyer, phone, address, items → prefilled draft order
  (vision behind the LLM provider interface: Claude vision or local multimodal)
- [x] Courier dispatch: Steadfast adapter first (per-shop API keys in settings) —
  book a parcel from the order card, store the consignment id, buyer-facing
  tracking link; Pathao adapter second (done: city/zone picker at booking)
- [ ] Later/optional: AI photo cleanup for product images (background removal)
- [ ] Later/optional: make the storefront "QR warranty" trust chip interactive — link to a short "how verification works" explainer (or scroll to used units)

---

## Phase 4 — polish, security & reach (added 2026-08-20)

Goal: make the product feel professional and safe for any seller, then add the
interactive/reach features that bring buyers back — no new AI cost. Buyer login
stays OPTIONAL (guest checkout is never removed).

- [x] **A. Security & design polish**
  - Global rate limiting (strict on auth/public endpoints), brute-force cooldown
  - Block capability: block a buyer phone/IP from ordering; blocklist manager
  - Hardening: security headers, CORS allowlist, payload limits, input
    sanitization, env validation at boot, secrets never echoed back
  - Crash-safety sweep: null/undefined-safe rendering, loading/empty/error
    states on every page, no raw 500s for predictable cases
  - Design: navbar/sidebar redesign, consistent spacing scale, real icons
    (no emoji buttons), styled modals, mobile drawer, full wording pass
    ("3 months" not "3 mo"), every string translated
  - Storefront banners (2026-08-20): shop cover image with optional name
    overlay, promo images on campaigns, standing shop notice with tones
- [x] **B1. Roles, plans & platform admin** (decisions locked 2026-08-20)
  - Roles on the seller account: owner / staff / superadmin; the super admin
    is seeded from SUPER_ADMIN_EMAIL and can never be created by signup
  - Plans: **free** (restricted), **standard** (no AI), **pro** (AI with a
    monthly quota we control). Read-only on expiry — never delete data
  - Manual payment: seller submits bKash/Nagad trxId → super admin approves
    (payment gateway comes later)
  - Platform admin area: every shop's plan, AI usage, payment approvals,
    per-shop OTP switch
- [x] **B2. Customer accounts (separate from sellers)**
  - Own collection, unique per shop (`{shopId, phone}`) — the same person can
    be a customer of two shops with no collision and no data leak between them
  - Guest checkout stays the default; password login now, OTP later, enabled
    per shop by the super admin
  - "My orders" page with live status/tracking
- [x] **B3. Reach: FB pixel + SEO + push** (SEO only starts paying off once
  the site is publicly reachable — the deferred hosting work.)
  - Facebook Pixel id per shop (social traffic is the priority)
  - Zero-risk SEO only: per-product meta, canonical URLs, product sitemap,
    schema.org Product/Offer, Merchant feed export. No spend, no risky tactics
  - Web push (free, no SMS cost): campaign, discount code, order status
  - Real-time order arrival over SSE, replacing the 60-second badge poll
- [x] **C. Coupons + notify-me + flash sale**
  - Coupon codes at checkout (scoped, expiring, usage-limited)
  - "Notify me when back in stock" (phone only, no login) = demand list
  - Flash-sale countdown banner
- [x] **D. Reach pack**
  - Per-product OG images (share card: photo, name, price, brand)
  - WhatsApp/Messenger share buttons with pre-filled Bengali text
  - Printable shop QR poster for counter/packaging
- [x] **E. Come-back features (needs B)**
  - Abandoned order recovery (form filled, not submitted → reminder)
  - Wishlist + price-drop push
- [x] **F. Trust & money**
  - Reviews only from phones that actually ordered
  - bKash/Nagad advance-payment link on order confirmation
  - Buy-price field → real profit reports (not just revenue)
- [x] **G. Any-shop feature switches** (added 2026-08-22, after dogfooding
  feedback that a clothing brand has no warranty)
  - Per-shop switches for warranty, new/pre-owned condition and per-unit QR
    verification; defaults stay on so electronics shops are unchanged
  - Every surface follows: storefront, product page, price list, OG card,
    schema.org, QR verification page, dashboard forms and tables
  - Seller-written storefront trust badges (icon + text, up to 4) replacing the
    hardcoded "Verified used units / QR warranty" strip
  - Engine follows too: chunks and generated posts never mention a concept the
    shop has switched off

- [x] **H. Manual order bookkeeping** (added 2026-08-22)
  - Sale date on a manually entered order, so a Facebook sale typed in the next
    morning lands on the day it happened (max one year back, never in the
    future); reports and list ordering follow the sale date
  - Free-text note per order (advance trxID, delivery instruction), editable
    after creation
  - Orders list filters by where the order came from — typed in vs storefront —
    and every card says which it was

- [x] **I. QR units on every product** (added 2026-08-22)
  - A QR-tagged unit can be attached to any product, not only pre-owned ones —
    a sealed item still has a serial, a warranty start and a scannable page
  - Health and grade became optional: asked for on second-hand products,
    omitted (and hidden on the verification page) for units sold as new
  - Panel wording follows the shop's features: "Warranty QR units", or
    "Verification QR units" where warranty is switched off

- [x] **J. Shop-wide pickup discount** (added 2026-08-22)
  - One flat ৳ amount in Shop settings, taken off any order the buyer collects
  - A product may override it (blank = follow the shop, 0 = opt this product
    out); one resolver so storefront, product page and manual orders agree
  - Manual orders finally apply it too — previously only storefront orders did

- [x] **K. Security & UI audit** (2026-08-22)
  - Stored XSS closed: seller-written text in the storefront's JSON-LD is now
    escaped, so a product name can no longer break out of the script tag
  - Manual orders no longer 400 before midday (sale date is only sent when
    actually backdating; the server clamps timezone skew instead of rejecting)
  - Push endpoints allowlisted to the real push services — no SSRF via a
    forged "subscription"; uploads identified by magic bytes, not the header
  - Reports: coupon/pickup discounts now spread across items, so the chart,
    best-sellers and profit agree with the stat tiles
  - SSE no longer carries the 7-day seller JWT in the URL — a 60-second
    stream-only token is exchanged for it; legacy `typ`-less tokens rejected
  - Dependency advisories cleared (postcss, sharp) via workspace overrides
  - UI: styled `useConfirm()` dialog replaces all 10 native `confirm()` calls,
    units table scrolls on mobile, one wrapping order-filter bar, and the
    remaining untranslated dashboard strings now go through `t()`

- [ ] Later: referral codes, POS with camera barcode, label printing, staff
  roles, ownership-transfer certificate for resold used units, AI photo cleanup,
  interactive QR-warranty chip

---

## Phase 5 — COD money & catalogue depth (added 2026-08-23; no AI cost)

Research-driven (competitor + RTO literature): COD return-to-origin runs
20–40% nationally (৳100–200 lost per failed delivery), and the "any shop"
pivot is incomplete without variants. Everything here reuses existing infra —
SMS/OTP, advances, per-phone fraud signals, order history.

- [x] **A. RTO shield — selective order verification**
  - Per-shop rules on storefront order requests, keyed off the existing
    per-phone fraud signal: normal buyers feel nothing; a watch/high-risk
    phone must confirm by SMS OTP (existing SMS provider + OTP infra) and/or
    pay a small advance (existing bKash/Nagad flow) before the seller books
    the courier
  - Settings panel: enable per rule, choose the risk tier it applies to,
    advance amount; order card shows "verified ✓ / awaiting confirmation"
  - Never auto-cancel — an unconfirmed request just stays in a holding state
    the seller can see and call
  - External cross-courier fraud check behind the existing FRAUD_PROVIDER
    interface: BD services (Fraud BD-style APIs) return a phone's delivery
    success/return counts across Steadfast/Pathao/RedX — so a serial
    parcel-refuser is flagged on their FIRST order here, not their fourth.
    Adapter + env key only; provider stays swappable, "none" stays default
- [x] **B. Delivery success analytics + structured addresses**
  - Aggregate what orders already store: success/RTO rate per courier and per
    district from this shop's own history ("Pathao 92% in Chattogram"), plus
    a returned-orders cost line (two-way courier fees lost)
  - Structured address entry at checkout: district/thana dropdowns (static BD
    dataset) + street detail, replacing one freeform box — half of RTO is
    bad addresses; also feeds the per-district analytics and Pathao's
    city/zone picker
  - Needs no courier webhooks: outcomes come from the seller's own status
    changes (delivered/returned), which already exist
  - Shipped with district as a validated dropdown (64, by division) and thana
    as free text: ~500 upazila names are not something to reproduce from
    memory (no-invented-data rule). A thana dropdown needs a real dataset
    file first — worth doing, but as its own task.
- [x] **C. Product variants (option-based, e.g. RAM 4 GB / 8 GB)**
  - A product may define up to 2 option axes (e.g. "RAM" → 4 GB / 8 GB, or
    "Size" × "Color"); each combination = a variant with its own price,
    stock, and optional buy price — all integer poisha, inheriting warranty
    and pickup discount from the product
  - Storefront: variant picker on the product page, card shows "from ৳X",
    stock-out per variant; order lines snapshot the variant label so history
    survives edits
  - Dashboard: variant table in the product form; products list shows summed
    stock; profit and best-seller reports split by variant
  - Engine: chunks include per-variant prices so the assistant answers
    "8 GB কত?" correctly; re-embed on variant change
  - Products without variants behave exactly as today (single implicit
    variant) — no migration for existing catalogues

- [x] **D. Chat, payment & tracking quick wins**
  - Click-to-chat: configurable WhatsApp/Messenger button on storefront and
    product pages, opening with the product name + price pre-filled in
    Bengali — the buyers who never fill forms still chat
  - Send-order-summary: one tap on an order builds a wa.me link to the buyer
    with a Bengali order summary + tracking link pre-filled, replacing the
    message sellers currently type by hand for every order
  - Advance trxID ledger: the trxID becomes a structured field; the system
    flags the same trxID claimed on two orders (the reused-payment-screenshot
    scam) and lists unverified advances as a morning checklist
  - Guest tracking link: tokenized per-order status page, no login — the
    ~90% who check out as guests currently get nothing after the
    confirmation screen; this closes it and cuts "order kothay?" calls

- [x] **E. COD payout reconciliation** (added 2026-08-23)
  - Delivered is not paid: the courier holds the buyer's cash until its
    settlement cycle, minus its fee. Orders carry a payout record, so the
    reports stop counting money the shop has not received
  - A receivables screen grouped by courier — that is how settlement arrives
    — with ageing, so a late or short payout is visible instead of silent
  - The amount received is entered rather than assumed from codDue, because
    couriers deduct their charge from the settlement
- [x] **F. Expense ledger** (added 2026-08-23)
  - Courier bills, packaging, boosting, rent — the spend that decides whether
    a good month was profitable. Buy price stays on the product
  - Costs carry their own spend date, so a bill entered late still lands in
    the month it belongs to
  - The report now shows profit after running costs, broken down by category;
    it stays null without buy prices rather than reading as a false loss

- [x] **G. Multi-item cart** (added 2026-08-23)
  - A basket per shop in the browser, since guests have no account to hang a
    server-side cart on. Several products, several variants, one order — and
    one courier fee instead of one per product
  - Single-product "buy now" still works untouched, so nothing is forced
    through a basket and older clients keep functioning
  - A scoped coupon discounts only the lines it covers; one unfillable line
    fails the whole basket rather than silently dropping out of it

- [x] **H. Storefront search** (added 2026-08-23)
  - Buyers search by name, model, category, spec value or variant value;
    category tabs alone stop working past a few dozen products
  - Folds case, Bengali digits and punctuation, so "8 GB", "8gb" and "৮GB"
    all find the same thing on a Bangla keyboard
  - Every term must match, so a second word narrows rather than widens; the
    query lives in the URL, keeping a result shareable

- [x] **I. Pre-orders** (added 2026-08-23)
  - A product can be sold while out of stock, against a promised date and an
    optional advance. Opt-in per product: overselling by accident is worse
    than not having it
  - A pre-ordered line never moves stock — in either direction — so a promise
    cannot drive inventory negative or invent goods on cancellation
  - Buyers see the date before ordering; the seller's order card warns not to
    ship until the goods arrive
  - The advance is enforced, not advertised: it rides the existing
    verification record, scales with quantity, and does not stack with the
    RTO shield's own advance — both are deposits, so the larger covers both

- [x] **J. Warranty that starts itself** (added 2026-08-23)
  - A QR-tagged unit can be linked to the sale it went out on, so delivery
    stamps the sale date and starts any warranty the seller left unset — the
    common failure was a printed sticker whose page read "Warranty তথ্য দেওয়া
    হয়নি" at the exact moment a buyer scanned it
  - A seller-set start date is never overwritten; unlinking clears the sale
    date but leaves a running warranty alone
  - The scan now leads with the number people actually want — days or months
    of cover remaining — computed on the server, so a phone with the wrong
    date cannot show a live warranty as expired
  - With no start date the page states the cover period and what is missing,
    instead of implying there is no warranty at all
  - A link to a missing or another shop's order is refused rather than stored

---

## Not building (owner's call, 2026-08-23)

These came out of competitor and market research, not from anyone asking for
them. Building for hypothetical shops is speculative work, so they wait for a
real user to ask. Recorded here so the decision is not quietly re-litigated —
and so nothing has to be rediscovered if one is ever wanted.

**Selling**
- Duplicate-order merge (same phone twice in an hour → one parcel)
- Size-exchange workflow (pairs with variants)
- Store credit + loyalty points
- Wholesale quantity pricing; per-district courier fee table
- Trade-in intake form for used-goods shops
- Live-sale mode with per-product short codes
- Spin-the-wheel coupon (prizes ride the existing coupon engine)
- Consumable reorder reminders

**Paperwork and money**
- Invoice / packing-slip PDF
- Accountant-friendly CSV export of orders and expenses
- Courier claim tracker for lost or damaged parcels

**Reach**
- Bulk product import from CSV/Excel (onboarding and migration)
- Public product Q&A on the storefront (trust + SEO, no AI)
- WhatsApp Business catalog export alongside the FB feed
- Opt-in platform shop directory ("mall" page)
- Eid/festival toolkit (delivery-deadline countdown, holiday notice,
  pre-peak stock checklist — pre-Eid volume runs ~25% above normal)
- Installable dashboard PWA (manifest + the existing service worker)

**Needs something we do not have yet**
- Courier status auto-sync from Steadfast/Pathao (needs live API access)
- Platform-wide cross-shop fraud signals (needs many shops to be meaningful,
  and a privacy decision before it is built)
- Buyer-side digital warranty *reminder push* — the warranty page itself now
  shows remaining cover (Phase 5 J), so what is left is notifying a buyer
  before it expires. Needs a push audience we do not have on a public QR page

**Earlier parked items, unchanged**
- AI photo cleanup for product images (background removal)
- Referral codes, POS with camera barcode, label printing, staff roles,
  ownership-transfer certificate for resold used units

- [x] **K. Opening hours and sold-out-today** (added 2026-08-24)
  - Two gaps that showed up while asking whether a food shop could run on
    this. Neither is a food feature: an electronics shop closes too, and
    "আজ শেষ, কাল আসবে" is an ordinary answer for it
  - **Opening hours**: seven days, each with its own window or marked closed,
    windows may run past midnight. Off by default — a shop that never set
    hours behaves exactly as before. Computed server-side in Asia/Dhaka, so a
    buyer's phone clock cannot decide whether a shop is open
  - Whether a closed shop still takes orders is the seller's choice and
    defaults to yes: a shop that ships next morning must not lose the sale.
    A kitchen turns it off
  - **Sold out today**: one tap, clears itself at the shop's next local
    midnight. Stock is untouched — it is a pause, not a sale — and it beats
    pre-order, because a seller who tapped it wants no orders at all
  - The storefront says "কাল আবার পাওয়া যাবে" rather than "stock out": one is
    a promise the shop can keep

---

## What we build later — the one list (written 2026-08-24)

Future work lives in three places below and it is easy to lose. This table is
the index; the sections after it carry the reasoning.

| # | What | When | Why not now |
| --- | --- | --- | --- |
| 1 | Load the real Tech Mohol catalogue, inbox questions and posts | The moment the owner supplies them | Only the owner can produce them |
| 2 | Week 8 — deploy, Atlas, HTTPS, S3/R2 images, backups | Next build block | Needs paid infrastructure and the owner's accounts |
| 3 | JWT → httpOnly cookies; rate limits → Redis | With Week 8 | Cannot be tested without a deployed environment |
| 4 | Pretty shop URLs (subdomain or custom domain) | With Week 8 | Routing is buildable now, but wildcard DNS and TLS are hosting work — build it once, not twice |
| 5 | Design extras: font pairing, per-section copy | Only if a seller asks | Storefront design already covers presets, accent, layout, sections, banner |
| 5b | **Food delivery: add-ons, hyperlocal zones, prep time** | Only when a real food seller signs up | See "Food delivery" below — the cheap half is built, the rest is a vertical |
| 6 | Warranty-expiry reminder push to buyers | After hosting | Needs a push audience a public QR page does not have |
| 7 | Courier status auto-sync (Steadfast/Pathao) | After live API access | Adapters exist; credentials do not |
| 8 | Per-shop AI provider choice | After Week 8 | Env-level provider choice ships first and is enough for one shop |
| 9 | The ~25 researched features under "Not building" | When a real user asks | Building for hypothetical shops is speculative |
| 10 | Cross-shop fraud signals | Many shops, plus a privacy decision | Meaningless with one shop, and not to be built without that decision |

Nothing in this table is started. Items 1–4 are the real queue; 5–10 are
conditional on something outside the code.

---

## Where this goes next (written 2026-08-23)

Ordering, and the reasoning behind it. This is the section to read first when
picking the project back up.

### 1. Real Tech Mohol data — highest leverage, blocked on the owner
Three inputs, listed at the top of this file: ~25 products, ~50 inbox
questions, 5 published posts. Every engine number today is measured against
sample data, which means the eval harness cannot yet tell us whether the
assistant is *good* — only that it runs. Six plan items unblock the moment
these land, and no amount of building substitutes for them.

### 2. Week 8 — hosting
Nothing can be dogfooded from localhost, and two security items are genuinely
blocked on having a deployed environment (JWT-in-localStorage → httpOnly
cookies; in-memory rate limits → a shared store). Image uploads also live on
local disk today, so they do not survive a redeploy. Until this is done the
project cannot be put in front of a real seller, which makes every feature
decision after it a guess.

### 3. Prettier shop URLs
`tech-mohol.example.com` — or a seller's own domain — instead of
`/s/tech-mohol`. A storefront link is pasted into Facebook posts dozens of
times a week, so this is more than cosmetic. The routing layer (host header →
shop lookup, canonical URLs, sitemap, OG tags) is buildable today; wildcard
DNS and TLS are hosting work, so it should ride along with Week 8 rather than
be built twice.

### 4. Per-shop design customisation — mostly already built
**Storefront design** (Phase 4) already ships constrained theming: four
presets, an accent colour, three card layouts, per-card toggles (warranty,
condition badge, stock, specs), section show/hide and reorder, a banner with
optional name overlay, a tagline, storefront language, and a live phone
preview. Deliberately constrained rather than free-form CSS — free-form
theming is a support burden and a way for a seller to make their own shop
unreadable.

What is genuinely missing is small: a font pairing choice, per-section
copy, and custom-domain branding (which is item 3). So this is not a project
to start — it is a handful of additions, and only if a seller asks.

Two things recorded so the pricing decision is not relitigated:
- **Theming is not a differentiator.** It is table stakes on Shopify, Wix and
  every local storefront builder. Charging for it reads as catching up, not as
  a reason to choose this platform.
- **Per-unit QR verification is what competitors here do not have.** Charge
  for the trust layer; leave theming free so the storefront feels owned.

### Food delivery — assessed 2026-08-24, half built

The question was whether a food shop could run on this. Most of it already
could: free-text categories, cart, discounts, manual orders, COD, expenses,
reports, storefront design, and the three feature switches that turn off
warranty, used units and condition. Two fit better than expected — variants
cover Half/Full and ৫০০g/১kg, and pre-orders are the right mechanic for a
cake ordered three days out.

Four things were missing. Two were **not food features at all** and are now
built (Phase 5 K): opening hours, and a sold-out-for-today pause. Tech Mohol
closes and runs out too.

The remaining two are a genuine vertical, and are **not** to be built until a
food seller actually signs up:
- **Add-ons.** Variants are single-choice — `values[]` positionally matched
  to `options`. Food needs multi-select modifiers ("extra cheese" *and* "no
  onion"), each priced. That is a new concept, not a tweak to variants.
- **Hyperlocal delivery.** The model is 64 districts plus Steadfast/Pathao
  parcels. Food is one neighbourhood, an own rider, thirty minutes hot.
  `ORDER_CHANNELS` has no rider. Getting it right reworks delivery charges,
  zones and the courier integration.

Smaller ones, same gate: per-item instructions ("ঝাল কম"), minimum order
value, veg/spicy labels.

### 5. Only then, the parked backlog
The "Not building" list below is a research-derived backlog, not a to-do list.
The rule agreed on 2026-08-23 stands: a feature moves out of it when a real
user asks for it, not because it sounded good in a competitor teardown. The
list exists so nothing has to be rediscovered.

### What would change this order
- A real seller other than Tech Mohol signing up → hosting jumps to first.
- The eval harness scoring badly on real questions → engine work displaces
  everything in this list until it is fixed.
- A concrete request from the shop owner → it goes to the front, per the
  standing rule that a real ask beats a researched guess.

---

## Backlog (do NOT build before Week 8 completes)

- Order & COD tracking, daily cash summary
- Messenger / WhatsApp Business API adapters
- Billing & subscription tiers
- Screenshot-to-order
- Team roles / multi-user shops
- Bengali dashboard UI
- Generic "docs chatbot" skin of the engine
- Per-shop AI provider choice (deployment-level choice ships first via env config)
