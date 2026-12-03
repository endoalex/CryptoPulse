import { decToString, percentChange, sumDecimal, toDecimal } from '../decimal';
import { generateApiKey, extractPrefix, hashApiKey, safeCompare } from '../api-key.util';

describe('decimal helpers', () => {
  it('parses provider strings without float rounding', () => {
    expect(toDecimal('0.1000000000000000055511151231257827')?.toString()).toBe(
      '0.1000000000000000055511151231257827',
    );
    expect(toDecimal('')).toBeNull();
    expect(toDecimal('abc')).toBeNull();
  });

  it('computes percentage change with decimal arithmetic', () => {
    expect(percentChange('59000', '60000')).toBe('1.69491525');
    expect(percentChange('0', '10')).toBeNull();
  });

  it('sums large values exactly', () => {
    expect(sumDecimal(['0.1', '0.2'])).toBe('0.3');
  });

  it('serializes decimals as strings', () => {
    expect(decToString(toDecimal('123456789012345.678901234567'))).toBe('123456789012345.678901234567');
  });
});

describe('api key utilities', () => {
  const pepper = 'unit-test-pepper';

  it('generates prefixed keys with a stable public prefix', () => {
    const generated = generateApiKey(pepper, 'live');
    expect(generated.key.startsWith('cp_live_')).toBe(true);
    expect(extractPrefix(generated.key)).toBe(generated.prefix);
    expect(generated.key.endsWith(generated.last4)).toBe(true);
  });

  it('hashes deterministically and never stores the secret', () => {
    const generated = generateApiKey(pepper, 'test');
    expect(hashApiKey(generated.key, pepper)).toBe(generated.hash);
    expect(generated.hash).not.toContain(generated.key);
    expect(hashApiKey(generated.key, 'other-pepper')).not.toBe(generated.hash);
  });

  it('rejects malformed keys when extracting a prefix', () => {
    expect(extractPrefix('nope')).toBeNull();
    expect(extractPrefix('cp_bad_prefix')).toBeNull();
  });

  it('compares secrets in constant time', () => {
    expect(safeCompare('abc', 'abc')).toBe(true);
    expect(safeCompare('abc', 'abd')).toBe(false);
    expect(safeCompare('abc', 'abcd')).toBe(false);
  });
});
