import { describe, expect, it } from 'vitest';
import { calculateNetShift, parseShift, shiftExample, shiftDurations, shiftFields } from '../src/utils/netShift';

const values = (override = {}) => parseShift({ ...shiftExample, ...override }).values!;

describe('net cash per shift', () => {
  it('uses the entire shift as the denominator, subtracting unpaid time only from accrual', () => {
    const results = shiftDurations.map(hours => calculateNetShift(values(), hours));
    expect(results.map(r => r?.paidMinutes)).toEqual([165, 225, 465]);
    expect(results.map(r => r?.net)).toEqual([754.75, 1083.75, 2399.75]);
    expect(results[1]?.perHour).toBe(270.94);
  });
  it('taxes cash extras before deducting expenses and keeps noncash bonuses separate', () => {
    const result = calculateNetShift(values({ hourly: '400', extra: '100', points: '500', waiting: '30' }), 3);
    expect(result).toMatchObject({ gross: 1100, tax: 66, cost: 150, net: 884, points: 500 });
    expect(calculateNetShift(values({ hourly: '400', extra: '100', points: '0', waiting: '30' }), 3)?.net).toEqual(result?.net);
  });
  it('preserves losses, comma decimals and a tax already deducted', () => {
    const result = calculateNetShift(values({ hourly: '20,25', waiting: '0', tax: '0', rent: '120.25' }), 3);
    expect(result).toMatchObject({ gross: 60.75, tax: 0, cost: 170.25, net: -109.5, perHour: -36.5 });
  });
  it('keeps longer shifts available when waiting consumes the shortest slot', () => {
    expect(calculateNetShift(values({waiting: '180'}), 3)).toBeNull();
    expect(calculateNetShift(values({waiting: '180'}), 4)?.paidMinutes).toBe(60);
  });
  it('requires explicit values, including zero, and rejects malformed or impossible inputs', () => {
    for (const field of shiftFields) expect(values({[field.key]: ' '})).toBeNull();
    for (const bad of ['NaN', '-1', 'Infinity', '0xFF', '12,333', '1e3', '10000000']) expect(values({expenses: bad})).toBeNull();
    for (const bad of [{tax: '100.01'}, {hourly: '0'}, {waiting: '480'}, {waiting: '30.5'}, {points: '1,5'}]) expect(values(bad)).toBeNull();
  });
});
