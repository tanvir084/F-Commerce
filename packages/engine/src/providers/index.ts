import { EmbeddingProvider, EmbeddingProviderConfig } from '../types';
import { OllamaEmbeddingProvider } from './ollama';
import { OpenAIEmbeddingProvider } from './openai';

/** Never hardcode a provider in engine logic — always go through this. */
export function createEmbeddingProvider(
  config: EmbeddingProviderConfig,
): EmbeddingProvider {
  switch (config.provider) {
    case 'ollama':
      return new OllamaEmbeddingProvider(config.baseUrl, config.model);
    case 'openai':
      return new OpenAIEmbeddingProvider(config.apiKey, config.model);
    default: {
      const never: never = config;
      throw new Error(`Unknown embedding provider: ${JSON.stringify(never)}`);
    }
  }
}

export { OllamaEmbeddingProvider, OpenAIEmbeddingProvider };
