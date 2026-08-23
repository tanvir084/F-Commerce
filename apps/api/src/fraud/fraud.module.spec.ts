import { createFraudProvider } from './fraud.module';
import { FraudBdProvider } from './fraudbd.provider';
import { NoneFraudProvider } from './none.provider';

/**
 * The cross-courier check is an optional add-on. Whatever the env looks like,
 * the API must boot and orders must flow — the worst outcome is "no external
 * data", never a crash.
 */
describe('createFraudProvider', () => {
  const warn = jest.fn();
  const logger = { warn };
  const env = (vars: Record<string, string | undefined>) => (key: string) => vars[key];

  beforeEach(() => warn.mockClear());

  it('defaults to none when nothing is configured', () => {
    expect(createFraudProvider(env({}), logger)).toBeInstanceOf(NoneFraudProvider);
    expect(warn).not.toHaveBeenCalled();
  });

  it('treats an empty value like unset', () => {
    expect(createFraudProvider(env({ FRAUD_PROVIDER: '' }), logger)).toBeInstanceOf(NoneFraudProvider);
    expect(createFraudProvider(env({ FRAUD_PROVIDER: '  ' }), logger)).toBeInstanceOf(NoneFraudProvider);
  });

  it('falls back to none, with a warning, when fraudbd has no API key', () => {
    const p = createFraudProvider(env({ FRAUD_PROVIDER: 'fraudbd' }), logger);
    expect(p).toBeInstanceOf(NoneFraudProvider);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('FRAUD_BD_API_KEY'));

    const blank = createFraudProvider(env({ FRAUD_PROVIDER: 'fraudbd', FRAUD_BD_API_KEY: '   ' }), logger);
    expect(blank).toBeInstanceOf(NoneFraudProvider);
  });

  it('falls back to none, with a warning, for an unknown provider name', () => {
    const p = createFraudProvider(env({ FRAUD_PROVIDER: 'courierx' }), logger);
    expect(p).toBeInstanceOf(NoneFraudProvider);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('courierx'));
  });

  it('builds the Fraud BD adapter only when fully configured', () => {
    const p = createFraudProvider(
      env({ FRAUD_PROVIDER: 'FraudBD', FRAUD_BD_API_KEY: 'k-123' }),
      logger,
    );
    expect(p).toBeInstanceOf(FraudBdProvider);
    expect(p.name).toBe('fraudbd');
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('FraudBdProvider network failures', () => {
  const original = global.fetch;
  afterEach(() => {
    global.fetch = original;
  });

  it('returns null on a network error instead of throwing', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('ECONNREFUSED')) as never;
    const p = new FraudBdProvider('k');
    await expect(p.check('01911111111')).resolves.toBeNull();
  });

  it('returns null on a non-2xx response', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 403 }) as never;
    const p = new FraudBdProvider('k');
    await expect(p.check('01911111111')).resolves.toBeNull();
  });

  it('returns null on malformed JSON', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.reject(new Error('bad json')),
    }) as never;
    const p = new FraudBdProvider('k');
    await expect(p.check('01911111111')).resolves.toBeNull();
  });

  it('maps the documented response shape', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          status: true,
          data: {
            Summaries: {
              Pathao: { total: 8, success: 7, cancel: 1 },
              Steadfast: { total: 8, success: 6, cancel: 2 },
              RedX: { total: 0, success: 0, cancel: 0 },
            },
            totalSummary: { total: 16, success: 13, cancel: 3 },
          },
        }),
    }) as never;
    const p = new FraudBdProvider('k');
    const report = await p.check('01911111111');
    expect(report).toMatchObject({ provider: 'fraudbd', totalParcels: 16, delivered: 13, returned: 3 });
    // Couriers with no history are dropped so the dashboard shows only real data.
    expect(report?.couriers?.map((c) => c.courier)).toEqual(['Pathao', 'Steadfast']);
  });
});

describe('FraudModule boots with a broken config (real ConfigService path)', () => {
  it('resolves to "none" when FRAUD_PROVIDER=fraudbd has no key, instead of failing to start', async () => {
    const { Test } = await import('@nestjs/testing');
    const { ConfigModule } = await import('@nestjs/config');
    const { FraudModule } = await import('./fraud.module');
    const { EXTERNAL_FRAUD_PROVIDER } = await import('./fraud-provider.interface');

    process.env.FRAUD_PROVIDER = 'fraudbd';
    delete process.env.FRAUD_BD_API_KEY;
    try {
      const moduleRef = await Test.createTestingModule({
        imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), FraudModule],
      }).compile();
      const provider = moduleRef.get<{ name: string }>(EXTERNAL_FRAUD_PROVIDER);
      expect(provider.name).toBe('none');
      await moduleRef.close();
    } finally {
      delete process.env.FRAUD_PROVIDER;
    }
  });
});
