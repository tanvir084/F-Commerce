/**
 * Import a catalogue JSON file into an existing account's shop.
 *
 *   pnpm --filter @fcommerce/api seed -- --email you@example.com [--file seeds/tech-mohol.json]
 *
 * The file must contain REAL catalogue data (see CLAUDE.md: no fake data).
 * Format: see seeds/tech-mohol.sample.json. Idempotent: products whose name
 * already exists in the shop are skipped.
 */
import { readFile } from 'node:fs/promises';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { UserRepository } from '../database/repositories/user.repository';
import { ProductRepository } from '../database/repositories/product.repository';
import { UsedUnitRepository } from '../database/repositories/used-unit.repository';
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

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function main() {
  const email = arg('email');
  const file = arg('file') ?? 'seeds/tech-mohol.json';
  if (!email) {
    console.error('Usage: seed -- --email <account-email> [--file <path>]');
    process.exit(1);
  }

  const raw = await readFile(file, 'utf8');
  const catalogue: SeedProduct[] = JSON.parse(raw);

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const user = await app.get(UserRepository).findByEmail(email);
    if (!user) {
      throw new Error(`No account found for ${email} — sign up first.`);
    }
    const shopId = user.shopId.toString();
    const products = app.get(ProductRepository);
    const usedUnits = app.get(UsedUnitRepository);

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

    console.log(
      `Seed done: ${created} products created (${units} used units), ${skipped} already existed.`,
    );
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
