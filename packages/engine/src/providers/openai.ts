import { EmbeddingProvider } from '../types';

const DEFAULT_MODEL = 'text-embedding-3-small';

/** Hosted option — select with EMBEDDING_PROVIDER=openai + OPENAI_API_KEY. */
export class OpenAIEmbeddingProvider implements EmbeddingProvider {
  readonly id: string;

  constructor(
    private readonly apiKey: string,
    private readonly model: string = DEFAULT_MODEL,
  ) {
    if (!apiKey) throw new Error('OpenAI embedding provider needs an API key');
    this.id = `openai:${this.model}`;
  }

  async dimensions(): Promise<number> {
    // Fixed by model; avoids a paid probe call.
    return this.model === 'text-embedding-3-large' ? 3072 : 1536;
  }

  async embed(texts: string[]): Promise<number[][]> {
    const res = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({ model: this.model, input: texts }),
    });
    if (!res.ok) {
      throw new Error(`OpenAI embed failed (${res.status}): ${await res.text()}`);
    }
    const data = (await res.json()) as {
      data: Array<{ index: number; embedding: number[] }>;
    };
    return data.data
      .sort((a, b) => a.index - b.index)
      .map((item) => item.embedding);
  }
}
