import { describe, expect, it } from 'vitest';
import { canTakePayment, formatPrice, orderByPerson, packPrice, paidLabel, paidOnline, parsePaymentUrl, parsePrice } from './payments';
import type { Order, PaymentSetup } from './payments';

const order = (over: Partial<Order>): Order => ({
  id: 'o', user_id: 'u1', source: 'stripe', status: 'paid', amount_cents: 4000, currency: 'aud',
  refunded_cents: 0, dispute_status: null, created_at: '2026-12-19T00:00:00Z', ...over,
});
const setup: PaymentSetup = {
  seller_id: 'l', seller_name: 'Club', enabled: true, connected: true, ready: true, currency: 'aud', can_connect: true,
};

describe('prices', () => {
  it('reads what people type', () => {
    expect(parsePrice('40')).toBe(4000);
    expect(parsePrice(' $40.50 ')).toBe(4050);
    expect(parsePrice('1,200')).toBe(120000);
    expect(parsePrice('19.99')).toBe(1999);
    expect(parsePrice('')).toBeNull();
  });
  it('refuses what cannot be charged', () => {
    for (const bad of ['0', '0.50', '-5', '2000.01', '40.505', '40,50', 'forty', '1e3']) expect(parsePrice(bad)).toBe('invalid');
  });
  it('writes them', () => {
    expect(formatPrice(4000, 'aud', 'en-AU')).toBe('$40.00');
  });
  it('shows none on a free event, or before the columns exist', () => {
    expect(packPrice({ payment_mode: 'free', entry_price_cents: 4000, entry_currency: 'aud' })).toBeNull();
    expect(packPrice({})).toBeNull();
    expect(packPrice({ payment_mode: 'link', entry_price_cents: 4000, entry_currency: 'aud' })).toContain('40.00');
  });
});

describe('payment links', () => {
  it('assumes https and refuses anything else', () => {
    expect(parsePaymentUrl('shop.example/pay')).toBe('https://shop.example/pay');
    expect(parsePaymentUrl('')).toBeNull();
    for (const bad of ['http://shop.example', 'javascript:alert(1)', 'nonsense', 'https://']) expect(parsePaymentUrl(bad)).toBe('invalid');
  });
});

describe('where somebody stands', () => {
  it('a live order beats an older refund, and abandoned ones say nothing', () => {
    const by = orderByPerson([
      order({ id: 'b', created_at: '2026-12-20T00:00:00Z' }),
      order({ id: 'a', status: 'refunded' }),
      order({ id: 'c', status: 'expired', created_at: '2026-12-21T00:00:00Z' }),
      order({ id: 'd', user_id: 'u2', status: 'expired' }),
      order({ id: 'e', user_id: 'u3', source: 'manual', status: 'voided' }),
    ]);
    expect(by.get('u1')?.id).toBe('b');
    expect(by.has('u2')).toBe(false);
    expect(by.has('u3')).toBe(false);
  });
  it('labels', () => {
    expect(paidLabel(undefined, 'free')).toBeNull();
    expect(paidLabel(undefined, 'native')?.text).toBe('Not paid');
    expect(paidLabel(order({}), 'native')?.text).toBe('Paid');
    expect(paidLabel(order({ source: 'manual' }), 'native')?.text).toBe('Paid in person');
    expect(paidLabel(order({ source: 'manual' }), 'link')?.text).toBe('Paid');
    expect(paidLabel(order({ refunded_cents: 500 }), 'native')?.text).toBe('Part refunded');
    expect(paidLabel(order({ status: 'refunded' }), 'native')?.text).toBe('Refunded');
    expect(paidLabel(order({ dispute_status: 'open' }), 'native')?.text).toBe('Disputed');
    expect(paidLabel(order({ dispute_status: 'won' }), 'native')?.text).toBe('Paid');
  });
  it('only online money can be refunded from here', () => {
    expect(paidOnline(order({}))).toBe(true);
    expect(paidOnline(order({ source: 'manual' }))).toBe(false);
    expect(paidOnline(order({ status: 'refunded' }))).toBe(false);
  });
});

describe('ready to take money', () => {
  const pack = { payment_mode: 'native', entry_price_cents: 4000, entry_currency: 'aud' } as const;
  it('needs a price, a working account and one currency', () => {
    expect(canTakePayment(pack, setup)).toBe(true);
    expect(canTakePayment({ ...pack, entry_price_cents: null }, setup)).toBe(false);
    expect(canTakePayment(pack, { ...setup, ready: false })).toBe(false);
    expect(canTakePayment(pack, { ...setup, currency: 'nzd' })).toBe(false);
  });
});
