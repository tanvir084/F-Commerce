# F-commerce OS — project handoff

A dense summary of where the project stands, for picking up work in a fresh
session or by another developer. Pairs with `README.md` (how to run it),
`CLAUDE.md` (non-negotiable conventions) and `BUILD_PLAN.md` (the roadmap and
its checkboxes).

---

## What this is

Multi-tenant platform for Bangladeshi Facebook-commerce sellers, dogfooded on
the real shop **Tech Mohol**. pnpm monorepo:

- `apps/api` — NestJS 11 + Mongoose. REST + SSE.
- `apps/web` — Next.js 15 App Router + Tailwind v4. Dashboard (auth),
  storefront (`/s/[shopSlug]`), QR verification (`/v/[publicSlug]`), guest
  order tracking (`/t/[token]`).
- `packages/engine` — RAG engine (`ingest`/`answer`/`runEvals`), plain TS.

Repo: `github.com/tanvir084/F-Commerce`. Node 22 (`nvm use`), Mongo on **27018**.

## Current state

- **Tests:** ~326 API, 36 engine, 43 web. All green; `pnpm lint` clean
  (`noUnusedLocals` + `noUnusedParameters` on in all three packages).
- **Plan:** 70 of 85 items checked.
- Weeks 0–7 complete. Phases 2–5 complete (5 = A RTO shield, B delivery
  analytics, C variants, D chat/tracking, E COD reconciliation, F expenses,
  G cart, H search, I pre-orders).
- Two security/design audits done; every high and medium finding closed.

---

## Conventions that bite if ignored

1. **Never spread a Mongoose document.** `{...doc}` copies internals, not
   fields, and fails *silently*. It has caused four separate bugs here
   (shop features, variant stock, discount matching, adjustStock). Build the
   plain object explicitly, or call `.toObject()` first.
2. **Money is integer poisha.** Never floats. Display in Bengali numerals.
3. **Tenancy:** every repository method takes `shopId`. No raw model access
   from services. The engine filters by `shopId` too.
4. **No invented data** in seeds or evals — real Tech Mohol data or a
   clearly-marked sample.
5. **Don't rely on a unique index alone** for duplicate detection: on a fresh
   database the index is still building and duplicates get accepted. Check
   explicitly, keep the index as a backstop. (Bit `trxId` and coupon codes.)
6. **Never build URLs from `window.location` during render** — server and
   client disagree and hydration breaks. Do it on click or after mount.
7. `.env` is off-limits to edit; `.env.example` is the documented reference.
8. Build with `NEXT_DIST_DIR=.next-verify` while a dev server is running, or
   it corrupts `.next`.

## Architecture worth knowing

- **Swappable providers** behind interfaces, chosen by env: `LLM_PROVIDER`,
  `EMBEDDING_PROVIDER`, `STORAGE_DRIVER`, `SMS_PROVIDER`, `FRAUD_PROVIDER`,
  `COURIER_PROVIDERS` (steadfast, pathao). Every one degrades to a no-op
  rather than failing boot when misconfigured.
- **Variants:** a product's `pricePoisha`/`stock` are *derived* — cheapest
  variant and summed stock. One `resolveUnit()` answers "what is being
  bought" for both shapes, which is why variants didn't ripple everywhere.
- **Orders** carry `placedAt` (sale date, backdatable), `district`/`thana`,
  `courier`, `trackToken`, `verification` (RTO shield), `codPayout`.
- **SSE** at `/events/stream` uses a 60-second stream-only token exchanged
  from the seller JWT — the long-lived token never reaches a URL.
- **Rate limits + login cooldown are in-memory** (single instance by design);
  moving to a shared store is a Week 8 task.

---

## What remains

### Blocked on the shop owner — nobody else can do these
| Need | Where it goes | Unblocks |
| --- | --- | --- |
| ~25 real products | `apps/api/seeds/tech-mohol.json` | plan 17, 58 |
| ~50 real inbox questions | `apps/api/seeds/evals.json` | plan 18, 113 |
| 5 published Tech Mohol posts | — | plan 19, 131 |

Scripts and harness are built and green on sample data; they just need real
input. This is the highest-leverage outstanding item.

### Week 8 — hosting (deferred by the owner)
Deploy + Atlas + HTTPS; S3/R2 for uploads (local disk today, so images do not
survive a clone); backups; demo video; dogfooding. Plus two security items
that genuinely need a deployed environment:
- JWTs from `localStorage` → httpOnly/Secure cookies + CSRF
- rate limits and login cooldown → shared store (Redis)

### Deliberately not built
A research-derived backlog of ~25 features (invoice PDF, CSV import, store
credit, PWA, Eid toolkit, live-sale codes and the rest) is listed under
"Not building" in `BUILD_PLAN.md`. The owner's call on 2026-08-23: these wait
for a real user to ask, because building for hypothetical shops is
speculative. The list is kept so nothing has to be rediscovered.

### Under consideration (2026-08-23)
- **QR warranty depth + testing** — the genuine differentiator; nobody else in
  this market does per-unit verification.
- **Per-shop design customisation**, possibly paid.
- **Prettier shop URLs** — subdomain (`tech-mohol.example.com`) or a seller's
  own domain, instead of `/s/tech-mohol`. The routing layer is buildable now;
  wildcard DNS and TLS are hosting work.

### Known minor issues, none blocking
- Per-phone SMS cap not implemented — only matters once a real gateway
  replaces `SMS_PROVIDER=log`.
- `messenger` accepts any `http(s)` URL as a storefront button target.
- Pathao city auto-select is an exact-name match.
- The dashboard order card is crowded and would benefit from a collapse.
- Old orders predating a feature: `placedAt` and `trackToken` are backfilled
  at boot; nothing else needs it.

---

## Working agreement in force

Build part by part: tests green → hand over exact local verification steps →
on the owner's OK, tick the `BUILD_PLAN.md` box and commit with an imperative
message. Never start a new week with unchecked items in the previous one.
