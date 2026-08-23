# F-commerce OS

Multi-tenant platform for Bangladeshi Facebook-commerce sellers: catalogue
management, a public storefront with per-unit QR verification, order automation
with courier booking, and a grounded Bengali inbox assistant (RAG).

Dogfooded on the real shop **Tech Mohol** (pre-owned + new networking/PC gear).

- Where the project stands, and what is left: [`HANDOFF.md`](HANDOFF.md)
- Roadmap and build history: [`BUILD_PLAN.md`](BUILD_PLAN.md)
- Conventions that are non-negotiable: [`CLAUDE.md`](CLAUDE.md)

---

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Node | **22** | `nvm use` reads [`.nvmrc`](.nvmrc) |
| pnpm | 11+ | `corepack enable` |
| Docker | any recent | MongoDB + (optional) local AI models |

> **Node 22 is required.** NestJS 11 and Next.js 15 will not run on older
> versions. Every command below assumes `nvm use` has been run in the shell.

---

## First-time setup

```bash
nvm use                      # Node 22 (from .nvmrc)
corepack enable              # provides pnpm
pnpm install

cp .env.example .env         # then edit — see "Environment" below
docker compose up -d         # MongoDB (+ ollama for local AI)
```

Wait for MongoDB to report healthy (about 20 s on first boot):

```bash
docker compose ps
```

### If you want the AI features (assistant, listing generator, screenshot-to-order)

The default `.env` points at a local Ollama container, so there is no API key
and no cost. Pull the two models once:

```bash
docker exec fcommerce-ollama ollama pull bge-m3     # embeddings
docker exec fcommerce-ollama ollama pull gemma3:4b  # chat / vision
```

To use hosted providers instead, set `EMBEDDING_PROVIDER=openai` /
`LLM_PROVIDER=anthropic` in `.env` and supply the matching API key.
**Switching the embedding provider invalidates every stored vector — you must
re-ingest** (see [Re-ingest](#re-ingest-after-changing-the-embedding-provider)).

Everything except the AI features works with no models pulled at all.

---

## Running it

```bash
pnpm dev
```

That builds `packages/engine`, then starts the API and web app together.

| Service | URL |
| --- | --- |
| Web (dashboard + storefront) | http://localhost:3000 |
| API | http://localhost:4000 |
| MongoDB | `localhost:27018` |

> Port **27018**, not 27017 — a native `mongod` commonly occupies 27017.

Then: open http://localhost:3000, sign up, and you have a shop. The public
storefront is at `/s/<your-shop-slug>`.

---

## Seeding data

Seeding attaches a catalogue to an **existing account**, so sign up first (or
pass `--create`). Run it through the `api` filter — the seed paths resolve
relative to `apps/api/`:

```bash
# uses apps/api/seeds/tech-mohol.sample.json
pnpm --filter api seed -- --email you@example.com
```

Options:

```bash
# create the account as part of seeding (password from SEED_PASSWORD,
# default "seed-password-1")
pnpm --filter api seed -- --email you@example.com --create

# seed from a specific file
pnpm --filter api seed -- --email you@example.com --file seeds/tech-mohol.json
```

### Which data file is used

| File (under `apps/api/seeds/`) | When |
| --- | --- |
| `tech-mohol.json` | used automatically **if present** — the real catalogue |
| `tech-mohol.sample.json` | fallback placeholder, committed to the repo |

The same rule applies to the eval dataset: `evals.json` wins over
`evals.sample.json`. Real Tech Mohol data is not committed; drop it in as
`tech-mohol.json` / `evals.json` and every command picks it up with no flags.

Per `CLAUDE.md`, seeds and evals contain **no invented data** — either the real
catalogue, or a clearly-marked sample.

---

## Testing

```bash
pnpm test                    # everything: api + engine + web
```

The automated suite covers logic. `TESTING.md` is the manual pass — what a
person has to click through before a release, and the things a test runner
cannot check (Bengali conjuncts on a real handset, thumb reach, hydration
warnings).

Per package:

```bash
pnpm --filter api test               # 343 tests, mongodb-memory-server
pnpm --filter @fcommerce/engine test # unit tests, no database
pnpm --filter web test               # vitest
pnpm --filter web test:watch
```

### Integration tests (need Docker)

Vector-search tests cannot run on `mongodb-memory-server` — it has no
`$vectorSearch`. They run against the Docker container instead and wait for the
search index to sync:

```bash
docker compose up -d
pnpm --filter @fcommerce/engine test:int
```

### Typecheck

`lint` is a strict `tsc --noEmit` in every package (unused locals and
parameters are errors):

```bash
pnpm lint
```

---

## Common tasks

### Re-ingest (after changing the embedding provider)

Vectors from a different model are meaningless — rebuild them all:

```bash
pnpm --filter api reingest -- --email you@example.com
```

### Run the eval harness

```bash
pnpm --filter api evals -- --email you@example.com
pnpm --filter api evals -- --email you@example.com --limit 10 --threshold 0.8
```

### Production build

```bash
pnpm build
```

To build the web app **while `pnpm dev` is running**, use a separate output
directory so you do not corrupt the dev server's `.next`:

```bash
NEXT_DIST_DIR=.next-verify pnpm --filter web build
```

---

## Environment

`.env.example` is the reference — every variable is documented there. The ones
that matter most:

| Variable | Purpose |
| --- | --- |
| `MONGO_URI` | Mongo connection (port 27018 locally) |
| `JWT_SECRET` | **Required**, 16+ chars; the API refuses to boot without it |
| `EMBEDDING_PROVIDER` / `LLM_PROVIDER` | `ollama` (local, free) or hosted |
| `STORAGE_DRIVER` | `local` disk in dev, `s3` for R2/S3 in production |
| `SUPER_ADMIN_EMAIL` | The one account promoted to platform admin on signup |
| `VAPID_*` | Web push keys; push is disabled when unset |
| `SMS_PROVIDER` | `log` prints buyer OTPs to the server log in dev |

Rate limits (`RATE_LIMIT_MAX`, `PUBLIC_ORDER_RATE_LIMIT`, …) are configurable
without a code change.

---

## Layout

```
apps/api        NestJS + Mongoose. REST + SSE. All tenancy rules live here.
apps/web        Next.js App Router + Tailwind.
                  /dashboard    seller app (auth)
                  /s/[shopSlug] public storefront
                  /v/[publicSlug] QR unit verification
                  app/icon.svg  favicon (brand mark); apple-icon.png is
                                generated from it — regenerate both together
packages/engine RAG engine: ingest() / answer() / runEvals().
                  Plain TS — no Nest or Next imports.
```

### Rules worth knowing before you touch the code

- **Multi-tenancy:** every repository and service method takes `shopId`. No raw
  model access from services. The engine filters by `shopId` too.
- **Money:** integer **poisha** (1 ৳ = 100 poisha). Never floats.
- **Bengali-first** buyer-facing output; technical terms (RAM, SSD, router)
  stay in English to avoid broken conjuncts. Dashboard UI is English.
- **AI providers are swappable** behind interfaces, chosen by env var. Never
  hardcode a provider in engine logic.
- **Grounding:** the assistant answers only from retrieved context. Missing
  info → say so in Bengali. It never invents prices, warranty or availability.

---

## Troubleshooting

**`pnpm dev` fails with a module-not-found in `.next`**
A production build overwrote the dev server's output. Stop dev, `rm -rf
apps/web/.next`, restart. Use `NEXT_DIST_DIR=.next-verify` for builds while dev
is running.

**`docker compose` fails with `unexpected character "/" in variable name`**
A comment in `.env` starts with `//`. Env files only understand `#` — the
whole file fails to parse, so every `docker compose` command stops before it
starts. Change the offending lines to `#`.

**Mongo connection refused**
`docker compose ps` — the container needs ~20 s on first boot. Confirm nothing
else holds port 27018.

**Vector-search tests fail with "unknown operator $vectorSearch"**
They were pointed at `mongodb-memory-server`. Run them via `test:int` against
Docker. Never swap the `mongodb/mongodb-atlas-local` image for plain `mongo` —
it is what makes `$vectorSearch` work locally.

**AI endpoints return "not configured"**
`LLM_PROVIDER` / `EMBEDDING_PROVIDER` is unset, or the Ollama model was never
pulled. Everything else in the app keeps working.
