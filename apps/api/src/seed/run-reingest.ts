/**
 * Full re-ingest of a shop's knowledge base. Required after switching
 * embedding providers (the vector space changes), useful any time you want
 * to rebuild from scratch:
 *
 *   pnpm --filter @fcommerce/api reingest -- --email you@example.com
 */
import { NestFactory } from '@nestjs/core';
import { Engine } from '@fcommerce/engine';
import { AppModule } from '../app.module';
import { UserRepository } from '../database/repositories/user.repository';
import { ENGINE } from '../engine/engine.constants';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function main() {
  const email = arg('email');
  if (!email) {
    console.error('Usage: reingest -- --email <account-email>');
    process.exit(1);
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const engine = app.get<Engine | null>(ENGINE, { strict: false });
    if (!engine) {
      throw new Error('EMBEDDING_PROVIDER is not set — engine is disabled.');
    }
    const user = await app.get(UserRepository).findByEmail(email);
    if (!user) throw new Error(`No account found for ${email}`);

    console.log('Rebuilding vector index + chunks (this embeds everything)…');
    const result = await engine.reingest(user.shopId.toString());
    console.log(
      `Re-ingest done: ${result.chunksUpserted} chunks embedded, ${result.chunksDeleted} removed.`,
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
