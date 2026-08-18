import { Inject, Injectable, Logger, Module, Optional } from '@nestjs/common';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createEngine, Engine } from '@fcommerce/engine';
import { ReembedService } from './reembed.service';
import { ENGINE } from './engine.constants';

export { ENGINE };

/**
 * Provides the RAG engine, configured entirely from env (CLAUDE.md: providers
 * are swappable via EMBEDDING_PROVIDER). When EMBEDDING_PROVIDER is unset the
 * engine is null and all hooks become no-ops — the API works without ollama.
 */
@Injectable()
class EngineBootstrap implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Engine');

  constructor(@Optional() @Inject(ENGINE) private readonly engine: Engine | null) {}

  /** app.close() must release the engine's MongoClient or CLIs never exit. */
  async onApplicationShutdown() {
    await this.engine?.close().catch(() => {});
  }

  onApplicationBootstrap() {
    if (!this.engine) {
      this.logger.warn('EMBEDDING_PROVIDER not set — engine disabled');
      return;
    }
    // Vector index creation is idempotent; recreated only on dimension change.
    this.engine
      .ensureIndex()
      .then(() => this.logger.log('Vector index ready'))
      .catch((err) => this.logger.error(`Vector index setup failed: ${err.message}`));
  }
}

@Module({
  providers: [
    {
      provide: ENGINE,
      inject: [ConfigService],
      useFactory: (config: ConfigService): Engine | null => {
        const provider = config.get<string>('EMBEDDING_PROVIDER');
        if (!provider) return null;

        const mongoUri = config.getOrThrow<string>('MONGO_URI');

        // Chat LLM (Week 5) — optional; answer() is unavailable without it.
        const llmProvider = config.get<string>('LLM_PROVIDER');
        const llm =
          llmProvider === 'ollama'
            ? {
                provider: 'ollama' as const,
                baseUrl: config.get<string>('OLLAMA_URL'),
                model: config.get<string>('OLLAMA_LLM_MODEL'),
              }
            : llmProvider === 'anthropic'
              ? {
                  provider: 'anthropic' as const,
                  apiKey: config.getOrThrow<string>('ANTHROPIC_API_KEY'),
                  model: config.get<string>('ANTHROPIC_MODEL'),
                }
              : undefined;
        if (llmProvider && !llm) {
          throw new Error(`Unknown LLM_PROVIDER: ${llmProvider}`);
        }

        switch (provider) {
          case 'ollama':
            return createEngine({
              mongoUri,
              embedding: {
                provider: 'ollama',
                baseUrl: config.get<string>('OLLAMA_URL'),
                model: config.get<string>('OLLAMA_EMBED_MODEL'),
              },
              llm,
            });
          case 'openai':
            return createEngine({
              mongoUri,
              embedding: {
                provider: 'openai',
                apiKey: config.getOrThrow<string>('OPENAI_API_KEY'),
                model: config.get<string>('OPENAI_EMBED_MODEL'),
              },
              llm,
            });
          default:
            throw new Error(`Unknown EMBEDDING_PROVIDER: ${provider}`);
        }
      },
    },
    EngineBootstrap,
    ReembedService,
  ],
  exports: [ENGINE, ReembedService],
})
export class EngineModule {}
