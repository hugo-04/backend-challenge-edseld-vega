import { noJitterGenerator } from 'cockatiel';
import { ExponentialBackoffPolicy } from '../../../src/infrastructure/resilience/exponential-backoff.policy';

describe('ExponentialBackoffPolicy', () => {
  const opts = { baseMs: 1000, maxMs: 60000 };

  it('crece exponencialmente desde el primer intento', () => {
    const policy = new ExponentialBackoffPolicy(opts, noJitterGenerator);
    expect([1, 2, 3, 4].map((a) => policy.delayMs(a, 'TRANSIENT'))).toEqual([1000, 2000, 4000, 8000]);
  });

  it('nunca supera el máximo', () => {
    expect(new ExponentialBackoffPolicy(opts, noJitterGenerator).delayMs(30, 'TRANSIENT')).toBe(60000);
  });

  it('con el jitter por defecto queda entre la mitad y el total', () => {
    const policy = new ExponentialBackoffPolicy(opts);
    for (let i = 0; i < 200; i++) {
      const v = policy.delayMs(3, 'THROTTLED');
      expect(v).toBeGreaterThanOrEqual(2000);
      expect(v).toBeLessThanOrEqual(4000);
    }
  });
});
