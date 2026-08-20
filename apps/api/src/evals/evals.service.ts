import { readFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Engine, EvalCase, runEvals } from '@fcommerce/engine';
import { EvalRunRepository } from '../database/repositories/eval-run.repository';
import { ShopRepository } from '../database/repositories/shop.repository';
import { ENGINE } from '../engine/engine.constants';

const DATASET_FILES = ['seeds/evals.json', 'seeds/evals.sample.json'];

@Injectable()
export class EvalsService {
  private readonly logger = new Logger(EvalsService.name);

  constructor(
    @Optional() @Inject(ENGINE) private readonly engine: Engine | null,
    private readonly runs: EvalRunRepository,
    private readonly shops: ShopRepository,
  ) {}

  /** seeds/evals.json (real) wins over seeds/evals.sample.json (placeholder). */
  async loadDataset(): Promise<{ file: string; cases: EvalCase[] }> {
    for (const file of DATASET_FILES) {
      const path = join(process.cwd(), file);
      try {
        await access(path);
      } catch {
        continue;
      }
      let data: unknown;
      try {
        data = JSON.parse(await readFile(path, 'utf8'));
      } catch {
        throw new BadRequestException(`${file} is not valid JSON`);
      }
      const cases = (data as { cases?: unknown }).cases;
      if (!Array.isArray(cases) || cases.length === 0) {
        throw new BadRequestException(`${file} has no "cases" array`);
      }
      return { file, cases: cases as EvalCase[] };
    }
    throw new NotFoundException('No eval dataset found in seeds/');
  }

  async datasetInfo() {
    const { file, cases } = await this.loadDataset();
    return {
      file,
      isSample: file.includes('sample'),
      total: cases.length,
      tags: [...new Set(cases.flatMap((c) => c.tags ?? []))].sort(),
    };
  }

  async startRun(shopId: string, limit?: number) {
    if (!this.engine?.llm) {
      throw new ServiceUnavailableException(
        'Assistant is not configured — set LLM_PROVIDER before running evals.',
      );
    }

    const running = (await this.runs.findAll(shopId, 1))[0];
    if (running?.status === 'running') {
      throw new ConflictException('An eval run is already in progress');
    }

    const { file, cases } = await this.loadDataset();
    const shop = await this.shops.findById(shopId);
    const total = limit ? Math.min(limit, cases.length) : cases.length;

    const run = await this.runs.create(shopId, {
      status: 'running',
      progress: { done: 0, total },
      llmId: this.engine.llm.id,
      embeddingId: this.engine.embedding.id,
      datasetFile: file,
    });
    const runId = run._id.toString();

    // Fire and forget — the dashboard polls for progress.
    this.execute(shopId, runId, cases, limit, shop?.answerStyle || undefined).catch(
      (err) => {
        this.logger.error(`Eval run ${runId} crashed: ${err.message}`);
        return this.runs.updateById(shopId, runId, {
          $set: { status: 'failed', error: err.message, finishedAt: new Date() },
        });
      },
    );

    return { runId, total, datasetFile: file };
  }

  private async execute(
    shopId: string,
    runId: string,
    cases: EvalCase[],
    limit: number | undefined,
    styleRules: string | undefined,
  ) {
    const summary = await runEvals(this.engine!, cases, {
      shopId,
      limit,
      styleRules,
      onCaseDone: (done, total, result) => {
        // Progress is best-effort: a transient write failure must never
        // become an unhandled rejection (which would kill the process).
        void this.runs
          .updateById(shopId, runId, {
            $set: { progress: { done, total } },
            $push: { cases: result },
          })
          .catch((err: Error) =>
            this.logger.warn(`Eval progress write failed: ${err.message}`),
          );
      },
    });

    await this.runs.updateById(shopId, runId, {
      $set: {
        status: 'done',
        passed: summary.passed,
        failed: summary.failed,
        passRate: summary.passRate,
        progress: { done: summary.total, total: summary.total },
        finishedAt: new Date(),
      },
    });
    this.logger.log(
      `Eval run ${runId}: ${summary.passed}/${summary.total} passed (${Math.round(summary.passRate * 100)}%)`,
    );
  }

  async listRuns(shopId: string) {
    const runs = await this.runs.findAll(shopId);
    return runs.map((r) => this.runView(r, false));
  }

  async getRun(shopId: string, runId: string) {
    const run = await this.runs.findById(shopId, runId);
    if (!run) throw new NotFoundException('Eval run not found');
    return this.runView(run, true);
  }

  private runView(run: NonNullable<Awaited<ReturnType<EvalRunRepository['findById']>>>, withCases: boolean) {
    return {
      id: run._id.toString(),
      status: run.status,
      progress: run.progress,
      passRate: run.passRate,
      passed: run.passed,
      failed: run.failed,
      llmId: run.llmId ?? null,
      embeddingId: run.embeddingId ?? null,
      datasetFile: run.datasetFile ?? null,
      error: run.error,
      createdAt: (run as unknown as { createdAt: Date }).createdAt,
      finishedAt: run.finishedAt ?? null,
      ...(withCases ? { cases: run.cases } : {}),
    };
  }
}
