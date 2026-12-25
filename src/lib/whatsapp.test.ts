import { describe, expect, it } from 'vitest';
import { advanceMessage, firstNameOf, shareMessage, waLink } from './whatsapp';

describe('waLink', () => {
  it('always starts with https://wa.me/?text= and has no phone number', () => {
    const link = waLink('Hello Mary. K500.00 & more');
    expect(link.startsWith('https://wa.me/?text=')).toBe(true);
    expect(link).not.toMatch(/wa\.me\/\d/);
    expect(link).not.toContain('phone=');
  });
  it('encodes the text so it can be decoded back exactly', () => {
    const text = 'Hello Mary. Please reply YES & "confirm"? 100% #1\nNew line';
    const link = waLink(text);
    expect(link).not.toMatch(/[ \n"#&]/);
    expect(decodeURIComponent(link.slice('https://wa.me/?text='.length))).toBe(text);
  });
  it('takes only text: one argument', () => {
    expect(waLink.length).toBe(1);
  });
});

describe('firstNameOf', () => {
  it('is the first word', () => {
    expect(firstNameOf('Mary Banda')).toBe('Mary');
    expect(firstNameOf('  Joe   Phiri ')).toBe('Joe');
    expect(firstNameOf('Chanda')).toBe('Chanda');
  });
  it('is "there" for an empty name', () => {
    expect(firstNameOf('')).toBe('there');
    expect(firstNameOf('   ')).toBe('there');
  });
});

describe('the advance message', () => {
  const text = advanceMessage({ workerName: 'Mary Banda', amountNgwee: 50000, dateGiven: '2026-12-05' });
  it('has the exact wording', () => {
    expect(text).toBe(
      'Hello Mary. I gave you an advance of K500.00 on 5 December 2026, to be repaid from your next pay. Please reply YES if you received it and agree to this.',
    );
  });
  it('has no link, no phone number and no other personal data', () => {
    expect(text).not.toMatch(/https?:|www\.|\+?\d{7,}/);
    expect(text).not.toContain('Banda');
  });
  it('always states the terms, asks for a YES to both receipt and the terms, and never says it agrees to no deduction', () => {
    expect(text).toContain('to be repaid from your next pay');
    expect(text).toContain('Please reply YES if you received it and agree to this.');
    const withTerms = advanceMessage({ workerName: 'Mary Banda', amountNgwee: 50000, dateGiven: '2026-12-05', repayPerMonthNgwee: 10000 });
    expect(withTerms).toBe('Hello Mary. I gave you an advance of K500.00 on 5 December 2026, to be repaid K100.00 a month from your pay. Please reply YES if you received it and agree to this.');
    for (const t of [text, withTerms]) expect(t).not.toMatch(/does not agree|only confirms/);
  });
});

describe('the share message', () => {
  const link = 'https://muntu.amplify.app/payslip/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde';
  const text = shareMessage({ workerName: 'Mary Banda', month: '2026-11-01', link, expiresOn: '2027-01-20' });
  it('has the exact wording', () => {
    expect(text).toBe(`Hello Mary. Here is your payslip for November 2026: ${link} The link works until 20 January 2027. I can turn it off at any time.`);
  });
  it('holds the link and no pay figure', () => {
    expect(text).toContain(link);
    expect(text.replace(link, '')).not.toMatch(/K\s?\d/);
  });
});
