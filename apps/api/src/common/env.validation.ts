/**
 * Fail fast at boot on a misconfigured environment: a half-configured API
 * that starts and then 500s per request is worse than one that refuses to
 * start with a clear message.
 */
export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const errors: string[] = [];
  const get = (key: string) => {
    const value = config[key];
    return typeof value === 'string' ? value.trim() : value;
  };

  if (!get('MONGO_URI')) errors.push('MONGO_URI is required');

  const secret = get('JWT_SECRET');
  if (!secret) {
    errors.push('JWT_SECRET is required');
  } else if (typeof secret === 'string' && secret.length < 16) {
    errors.push('JWT_SECRET must be at least 16 characters');
  }

  const numeric: Array<[string, number, number]> = [
    ['API_PORT', 1, 65535],
    ['RATE_LIMIT_MAX', 10, 100_000],
    ['LOGIN_MAX_ATTEMPTS', 3, 100],
    ['PUBLIC_ORDER_RATE_LIMIT', 1, 1000],
    ['PUBLIC_COUPON_RATE_LIMIT', 1, 1000],
    ['PUBLIC_NOTIFY_RATE_LIMIT', 1, 1000],
    ['PUBLIC_REVIEW_RATE_LIMIT', 1, 1000],
  ];
  for (const [key, min, max] of numeric) {
    const raw = get(key);
    if (raw === undefined || raw === '') continue;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < min || value > max) {
      errors.push(`${key} must be an integer between ${min} and ${max}`);
    }
  }

  const enums: Array<[string, string[]]> = [
    ['EMBEDDING_PROVIDER', ['ollama', 'openai']],
    ['LLM_PROVIDER', ['ollama', 'anthropic']],
    ['STORAGE_DRIVER', ['local', 's3']],
    ['FRAUD_PROVIDER', ['none', 'fraudbd']],
    ['SMS_PROVIDER', ['log']],
  ];
  for (const [key, allowed] of enums) {
    const raw = get(key);
    if (raw === undefined || raw === '') continue;
    if (!allowed.includes(String(raw))) {
      errors.push(`${key} must be one of: ${allowed.join(', ')}`);
    }
  }

  // Push needs both halves of the key pair or neither.
  const hasPublic = !!get('VAPID_PUBLIC_KEY');
  const hasPrivate = !!get('VAPID_PRIVATE_KEY');
  if (hasPublic !== hasPrivate) {
    errors.push('VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must be set together');
  }

  // Providers that cannot work without their key.
  if (get('LLM_PROVIDER') === 'anthropic' && !get('ANTHROPIC_API_KEY')) {
    errors.push('ANTHROPIC_API_KEY is required when LLM_PROVIDER=anthropic');
  }
  if (get('EMBEDDING_PROVIDER') === 'openai' && !get('OPENAI_API_KEY')) {
    errors.push('OPENAI_API_KEY is required when EMBEDDING_PROVIDER=openai');
  }

  if (errors.length > 0) {
    throw new Error(`Invalid environment:\n  - ${errors.join('\n  - ')}`);
  }
  return config;
}
