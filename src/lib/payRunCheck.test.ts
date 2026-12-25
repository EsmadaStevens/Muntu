import { describe, expect, it } from 'vitest';
import { payRunComponents } from './payRunCheck';

describe('payRunComponents', () => {
  it('reads basic pay and puts each named allowance under its part', () => {
    expect(payRunComponents({ basic: '1300', otherPay: [{ name: 'Transport allowance', amount: '200' }, { name: 'Meals allowance', amount: '50.50' }] })).toEqual({
      basic: 130000, transport: 20000, meals: 5050,
    });
  });
  it('counts an item with another name, and several of one part, together under "other" or their part', () => {
    expect(payRunComponents({ basic: '1000', otherPay: [{ name: 'Bonus', amount: '10' }, { name: 'Gift', amount: '5' }, { name: 'Transport allowance', amount: '1' }, { name: 'Transport allowance', amount: '2' }] })).toEqual({
      basic: 100000, other: 1500, transport: 300,
    });
  });
  it('is null until basic pay and every amount can be read', () => {
    expect(payRunComponents({ basic: '', otherPay: [] })).toBeNull();
    expect(payRunComponents({ basic: 'abc', otherPay: [] })).toBeNull();
    expect(payRunComponents({ basic: '1300', otherPay: [{ name: 'Bonus', amount: '' }] })).toBeNull();
    expect(payRunComponents({ basic: '1300', otherPay: [] })).toEqual({ basic: 130000 });
  });
});