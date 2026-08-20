import { LlmProvider } from '../../types';

const DEFAULT_MODEL = 'claude-sonnet-5';
const API_URL = 'https://api.anthropic.com/v1/messages';

/**
 * Hosted option with the best Bengali generation quality — select with
 * LLM_PROVIDER=anthropic + ANTHROPIC_API_KEY. Plain fetch + SSE parsing so
 * the engine stays dependency-light.
 */
export class AnthropicLlmProvider implements LlmProvider {
  readonly id: string;

  constructor(
    private readonly apiKey: string,
    private readonly model: string = DEFAULT_MODEL,
  ) {
    if (!apiKey) throw new Error('Anthropic LLM provider needs an API key');
    this.id = `anthropic:${this.model}`;
  }

  async *stream(prompt: { system: string; user: string }): AsyncIterable<string> {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 1024,
        stream: true,
        system: prompt.system,
        messages: [{ role: 'user', content: prompt.user }],
      }),
    });
    if (!res.ok || !res.body) {
      throw new Error(`Anthropic API failed (${res.status}): ${await res.text()}`);
    }

    // SSE: "event: ...\ndata: {...}\n\n" — text arrives in content_block_delta.
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const payload = line.slice(6).trim();
        if (payload === '[DONE]') return;
        const event = JSON.parse(payload) as {
          type: string;
          delta?: { type: string; text?: string };
        };
        if (event.type === 'content_block_delta' && event.delta?.text) {
          yield event.delta.text;
        }
      }
    }
  }

  /** Claude vision: image content block + one-shot (non-streaming) call. */
  async vision(
    prompt: { system: string; user: string },
    image: { base64: string; mimeType: string },
  ): Promise<string> {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 1024,
        system: prompt.system,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: image.mimeType,
                  data: image.base64,
                },
              },
              { type: 'text', text: prompt.user },
            ],
          },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`Anthropic API failed (${res.status}): ${await res.text()}`);
    }
    const data = (await res.json()) as {
      content?: Array<{ type: string; text?: string }>;
    };
    return (
      data.content?.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('') ?? ''
    );
  }
}
