import { validateEnv } from './env.validation';

const base = { MONGO_URI: 'mongodb://localhost:27017/x', JWT_SECRET: 'a'.repeat(32) };

describe('validateEnv', () => {
  it('accepts a minimal valid environment', () => {
    expect(() => validateEnv({ ...base })).not.toThrow();
  });

  it('requires MONGO_URI and a strong-enough JWT_SECRET', () => {
    expect(() => validateEnv({ JWT_SECRET: 'a'.repeat(32) })).toThrow(/MONGO_URI/);
    expect(() => validateEnv({ ...base, JWT_SECRET: 'short' })).toThrow(/16 characters/);
  });

  it('rejects out-of-range numbers and unknown provider names', () => {
    expect(() => validateEnv({ ...base, API_PORT: '99999' })).toThrow(/API_PORT/);
    expect(() => validateEnv({ ...base, RATE_LIMIT_MAX: '2' })).toThrow(/RATE_LIMIT_MAX/);
    expect(() => validateEnv({ ...base, LLM_PROVIDER: 'gpt' })).toThrow(/LLM_PROVIDER/);
    expect(() => validateEnv({ ...base, STORAGE_DRIVER: 'ftp' })).toThrow(/STORAGE_DRIVER/);
  });

  it('requires the key that the selected provider cannot work without', () => {
    expect(() => validateEnv({ ...base, LLM_PROVIDER: 'anthropic' })).toThrow(
      /ANTHROPIC_API_KEY/,
    );
    expect(() =>
      validateEnv({ ...base, LLM_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k' }),
    ).not.toThrow();
    expect(() => validateEnv({ ...base, EMBEDDING_PROVIDER: 'openai' })).toThrow(
      /OPENAI_API_KEY/,
    );
  });

  it('ignores blank optional values', () => {
    expect(() =>
      validateEnv({ ...base, LLM_PROVIDER: '', API_PORT: '', FRAUD_PROVIDER: '' }),
    ).not.toThrow();
  });
});
