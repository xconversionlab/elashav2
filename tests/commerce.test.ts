import { describe, it, expect } from 'vitest';
import { allowedFulfilmentStatuses, csvCell, isPaidOrder, matchesProduct } from '../src/lib/commerce';
import { readAll } from '../src/lib/pagination';
import type { Product } from '../src/types';

describe('commerce reporting', () => {
  it('only counts paid orders', () => {
    expect(isPaidOrder({ payment_status: 'paid' })).toBe(true);
    for (const payment_status of ['pending', 'failed', 'refunded', 'requires_reconciliation'] as const) {
      expect(isPaidOrder({ payment_status })).toBe(false);
    }
  });
  it('does not ship unpaid orders or allow fulfilment jumps', () => {
    expect(allowedFulfilmentStatuses({ status: 'pending', payment_status: 'pending' })).toEqual(['pending']);
    expect(allowedFulfilmentStatuses({ status: 'processing', payment_status: 'paid' })).toEqual(['processing', 'shipped']);
    expect(allowedFulfilmentStatuses({ status: 'delivered', payment_status: 'paid' })).toEqual(['delivered']);
  });
  it('escapes spreadsheet formulas and embedded quotes', () => {
    expect(csvCell('=1+1')).toBe('"\'=1+1"');
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
  });
  it('matches multiple search terms across product fields', () => {
    const product = { name: 'Black Graphic Tee', description: 'Oversized cotton' } as Product;
    expect(matchesProduct(product, 'black cotton')).toBe(true);
    expect(matchesProduct(product, 'black hoodie')).toBe(false);
  });
  it('reads across the API page cap and refuses partial data', async () => {
    const all = Array.from({ length: 1201 }, (_, i) => i);
    expect((await readAll(async (from, to) => ({ data: all.slice(from, to + 1), error: null }))).data).toEqual(all);
    expect(await readAll(async (from, to) => from ? { data: null, error: { message: 'failed' } } : { data: all.slice(from, to + 1), error: null })).toEqual({ data: null, error: { message: 'failed' } });
  });
});
