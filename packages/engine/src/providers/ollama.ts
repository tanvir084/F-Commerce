import { EmbeddingProvider } from '../types';

const DEFAULT_URL = 'http://localhost:11434';
const DEFAULT_MODEL = 'bge-m3'; // multilingual, solid Bengali support, free

/** Local Ollama server (docker compose service `ollama`). No API key. */
export class OllamaEmbeddingProvider implements EmbeddingProvider {
  readonly id: string;
  private dims: number | null = null;

  constructor(
    private readonly baseUrl: string = DEFAULT_URL,
    private readonly model: string = DEFAULT_MODEL,
  ) {
    this.id = `ollama:${this.model}`;
  }

  async dimensions(): Promise<number> {
    if (this.dims === null) {
      const [probe] = await this.embed(['probe']);
      this.dims = probe.length;
    }
    return this.dims;
  }

  async embed(texts: string[]): Promise<number[][]> {
    const res = await fetch(`${this.baseUrl}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: this.model, input: texts }),
    });
    if (!res.ok) {
      throw new Error(
        `Ollama embed failed (${res.status}): ${await res.text()}. ` +
          `Is the ollama container running and "${this.model}" pulled?`,
      );
    }
    const data = (await res.json()) as { embeddings: number[][] };
    return data.embeddings;
  }
}
