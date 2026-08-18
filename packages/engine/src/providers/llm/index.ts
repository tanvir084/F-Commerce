import { LlmProvider, LlmProviderConfig } from '../../types';
import { OllamaLlmProvider } from './ollama';
import { AnthropicLlmProvider } from './anthropic';

/** Never hardcode a provider in engine logic — always go through this. */
export function createLlmProvider(config: LlmProviderConfig): LlmProvider {
  switch (config.provider) {
    case 'ollama':
      return new OllamaLlmProvider(config.baseUrl, config.model);
    case 'anthropic':
      return new AnthropicLlmProvider(config.apiKey, config.model);
    default: {
      const never: never = config;
      throw new Error(`Unknown LLM provider: ${JSON.stringify(never)}`);
    }
  }
}

export { OllamaLlmProvider, AnthropicLlmProvider };
