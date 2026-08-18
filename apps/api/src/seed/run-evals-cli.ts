/**
 * Run the eval dataset from the command line and fail below a threshold —
 * used by CI on merges to main, and handy for provider comparisons locally:
 *
 *   pnpm --filter @fcommerce/api evals -- --email you@example.com [--limit 10] [--threshold 0.8]
 *
 * Uses seeds/evals.json if present, else seeds/evals.sample.json.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { EvalsService } from '../evals/evals.service';
import { UserRepository } from '../database/repositories/user.repository';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function main() {
  const email = arg('email');
  const limit = arg('limit') ? parseInt(arg('limit')!, 10) : undefined;
  const threshold = parseFloat(arg('threshold') ?? '0.7');
  if (!email) {
    console.error(
      'Usage: evals -- --email <account-email> [--limit N] [--threshold 0.7]',
    );
    process.exit(1);
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const user = await app.get(UserRepository).findByEmail(email);
    if (!user) throw new Error(`No account found for ${email}`);
    const shopId = user.shopId.toString();

    const evals = app.get(EvalsService);
    const info = await evals.datasetInfo();
    console.log(
      `Dataset: ${info.file} (${info.total} cases${info.isSample ? ', SAMPLE data' : ''})`,
    );

    const { runId } = await evals.startRun(shopId, limit);

    // Poll the stored run until it finishes.
    let run = await evals.getRun(shopId, runId);
    while (run.status === 'running') {
      await new Promise((r) => setTimeout(r, 3000));
      run = await evals.getRun(shopId, runId);
      process.stdout.write(
        `\rprogress: ${run.progress.done}/${run.progress.total}   `,
      );
    }
    console.log('');

    if (run.status === 'failed') throw new Error(`Run failed: ${run.error}`);

    const failures = (run.cases as Array<{ id: string; passed: boolean; checks: Record<string, string> }>).filter((c) => !c.passed);
    for (const f of failures) {
      const failedChecks = Object.entries(f.checks)
        .filter(([, v]) => v === 'fail')
        .map(([k]) => k)
        .join(', ');
      console.log(`  FAIL ${f.id} (${failedChecks})`);
    }

    const rate = run.passRate ?? 0;
    console.log(
      `\nPass rate: ${run.passed}/${run.passed + run.failed} = ${(rate * 100).toFixed(1)}% (threshold ${(threshold * 100).toFixed(0)}%)`,
    );

    if (rate < threshold) {
      console.error('Below threshold — failing.');
      process.exit(1);
    }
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
