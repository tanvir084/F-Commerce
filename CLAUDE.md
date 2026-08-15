# F-commerce OS

Multi-tenant platform for Bangladeshi Facebook-commerce electronics sellers: catalogue
management, public storefront + used-unit trust/verification pages, and a RAG engine
(grounded Bengali inbox assistant, eval harness, listing generator). Dogfooded on the
real shop **Tech Mohol** (pre-owned + new networking/PC gear).

The roadmap lives in `BUILD_PLAN.md` — read it before starting any task and follow its
instructions block (part-by-part workflow, checkbox + commit discipline).

## Layout (pnpm monorepo)

- `apps/api` — NestJS + Mongoose + @nestjs/config. REST + SSE.
- `apps/web` — Next.js App Router + Tailwind. Dashboard (auth) + public routes (`/s/[shopSlug]`, `/v/[publicSlug]`).
- `packages/engine` — RAG engine: `ingest()`, `answer()`, `runEvals()`. No Nest/Next imports here; plain TS consumed by the api.

## Commands

- Requires Node 22: `nvm use` (reads `.nvmrc`). pnpm via corepack.
- `docker compose up -d` — local MongoDB (**`mongodb/mongodb-atlas-local`** image; supports `$vectorSearch` locally — never swap it for plain `mongo`).
- `pnpm dev` — api + web together.
- `pnpm --filter api test` — unit tests (mongodb-memory-server).
- Retrieval/vector tests are integration tests against the docker container (memory server has no vector search); they wait for search-index sync before asserting.

## Conventions (non-negotiable)

- **Multi-tenancy:** every repository/service method takes `shopId`; no raw model access from services. Tenancy applies inside the engine too (retrieval filters by shopId).
- **Money:** prices stored as **integer poisha** (1 ৳ = 100 poisha). Never floats. Display in Bengali numerals with ৳.
- **Bengali-first output:** buyer-facing generated text is Bengali; technical terms (RAM, SSD, router) stay in English to avoid broken conjuncts. Dashboard UI is English for now.
- **AI providers are swappable:** embedding and LLM providers sit behind interfaces, selected by `EMBEDDING_PROVIDER` / `LLM_PROVIDER` env vars. Never hardcode a provider in engine logic. Switching embedding providers requires full re-ingest.
- **Grounding:** the assistant answers only from retrieved context; missing info → say so in Bengali. Never invent prices, warranty, or availability.
- **No fake data** in seeds or evals — real Tech Mohol catalogue and inbox questions only.

## Workflow

- Work part by part. After each part: run tests, hand the user local verification steps, wait for their OK, then check the `BUILD_PLAN.md` box and commit (imperative message).
- Never start a new week with unchecked items in the previous week.
