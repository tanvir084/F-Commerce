/**
 * Import a catalogue JSON file into an existing account's shop.
 *
 *   pnpm --filter @fcommerce/api seed -- --email you@example.com [--file seeds/tech-mohol.json]
 *
 * The file must contain REAL catalogue data (see CLAUDE.md: no fake data).
 * Format: see seeds/tech-mohol.sample.json. Idempotent: products whose name
 * already exists in the shop are skipped.
 */
import { access, readFile } from 'node:fs/promises';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { UserRepository } from '../database/repositories/user.repository';
import { ProductRepository } from '../database/repositories/product.repository';
import { UsedUnitRepository } from '../database/repositories/used-unit.repository';
import { PolicyRepository } from '../database/repositories/policy.repository';
import { ProductCondition, UnitGrade } from '../schemas';

interface SeedUnit {
  healthPercent: number;
  grade: UnitGrade;
  testNotes?: string;
  warrantyStart?: string;
}

interface SeedProduct {
  name: string;
  category: string;
  condition: ProductCondition;
  pricePoisha: number;
  stock?: number;
  warrantyMonths?: number;
  warrantyNotes?: string;
  pickupDiscountPoisha?: number;
  specs?: Array<{ label: string; value: string }>;
  usedUnits?: SeedUnit[];
}

interface SeedPolicy {
  title: string;
  body: string;
}

/** File is either a plain product array or { products, policies }. */
interface SeedFile {
  products: SeedProduct[];
  policies?: SeedPolicy[];
}

function parseSeedFile(raw: string): SeedFile {
  const data = JSON.parse(raw);
  return Array.isArray(data) ? { products: data } : data;
}

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function main() {
  const email = arg('email');
  // Real catalogue wins; the clearly-marked sample is the fallback.
  let file = arg('file');
  if (!file) {
    file = await access('seeds/tech-mohol.json')
      .then(() => 'seeds/tech-mohol.json')
      .catch(() => 'seeds/tech-mohol.sample.json');
  }
  if (!email) {
    console.error('Usage: seed -- --email <account-email> [--file <path>]');
    process.exit(1);
  }

  console.log(`Seeding from ${file}${file.includes('sample') ? ' (SAMPLE data)' : ''}`);
  const raw = await readFile(file, 'utf8');
  const { products: catalogue, policies: policyEntries = [] } =
    parseSeedFile(raw);

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    let user = await app.get(UserRepository).findByEmail(email);
    if (!user && process.argv.includes('--create')) {
      // CI/bootstrap convenience: create the account first.
      const { AuthService } = await import('../auth/auth.service');
      await app.get(AuthService).signup({
        email,
        password: process.env.SEED_PASSWORD ?? 'seed-password-1',
        shopNameBn: 'টেক মহল',
        shopNameEn: 'Tech Mohol',
        contactPhone: '01700000000',
      });
      user = await app.get(UserRepository).findByEmail(email);
    }
    if (!user) {
      throw new Error(`No account found for ${email} — sign up first (or pass --create).`);
    }
    const shopId = user.shopId.toString();
    const products = app.get(ProductRepository);
    const usedUnits = app.get(UsedUnitRepository);
    const policies = app.get(PolicyRepository);

    let created = 0;
    let skipped = 0;
    let units = 0;

    for (const entry of catalogue) {
      const { usedUnits: entryUnits, ...productData } = entry;

      const existing = await products.findAll(shopId, { search: entry.name });
      if (existing.some((p) => p.name === entry.name)) {
        skipped++;
        continue;
      }

      const product = await products.create(shopId, productData);
      created++;

      for (const unit of entryUnits ?? []) {
        await usedUnits.create(shopId, {
          ...unit,
          warrantyStart: unit.warrantyStart
            ? new Date(unit.warrantyStart)
            : undefined,
          productId: product._id,
        });
        units++;
      }
    }

    let policiesCreated = 0;
    const existingPolicies = await policies.findAll(shopId);
    for (const entry of policyEntries) {
      if (existingPolicies.some((p) => p.title === entry.title)) continue;
      await policies.create(shopId, entry);
      policiesCreated++;
    }

    console.log(
      `Seed done: ${created} products created (${units} used units), ` +
        `${policiesCreated} policies, ${skipped} already existed.`,
    );
    console.log(
      'Now run: pnpm --filter @fcommerce/api reingest -- --email ' + email,
    );
  } finally {
    await app.close();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err.message ?? err);
    process.exit(1);
  });
