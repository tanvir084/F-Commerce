import { LlmProvider } from '../../types';

const DEFAULT_URL = 'http://localhost:11434';
const DEFAULT_MODEL = 'gemma3:4b'; // small enough for CPU, decent Bengali

/** Local Ollama chat model — free dev option, no API key. */
export class OllamaLlmProvider implements LlmProvider {
  readonly id: string;

  constructor(
    private readonly baseUrl: string = DEFAULT_URL,
    private readonly model: string = DEFAULT_MODEL,
  ) {
    this.id = `ollama:${this.model}`;
  }

  async *stream(prompt: { system: string; user: string }): AsyncIterable<string> {
    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        stream: true,
        messages: [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user },
        ],
      }),
    });
    if (!res.ok || !res.body) {
      throw new Error(
        `Ollama chat failed (${res.status}): ${await res.text()}. ` +
          `Is "${this.model}" pulled? (docker exec fcommerce-ollama ollama pull ${this.model})`,
      );
    }

    // Response is NDJSON: one {message:{content}, done} object per line.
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
        if (!line.trim()) continue;
        const event = JSON.parse(line) as {
          message?: { content?: string };
          done?: boolean;
        };
        if (event.message?.content) yield event.message.content;
      }
    }
  }

  /** gemma3 is multimodal — pass the screenshot as a base64 image. */
  async vision(
    prompt: { system: string; user: string },
    image: { base64: string; mimeType: string },
  ): Promise<string> {
    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        stream: false,
        messages: [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user, images: [image.base64] },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(
        `Ollama vision failed (${res.status}): ${await res.text()}. ` +
          `Is "${this.model}" pulled and multimodal?`,
      );
    }
    const data = (await res.json()) as { message?: { content?: string } };
    return data.message?.content ?? '';
  }
}
