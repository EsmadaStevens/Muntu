// Exact kwacha parsing and formatting. Money is whole ngwee (1 kwacha = 100 ngwee).
// The text is read digit by digit and combined with `bigint`, so no floating-point number
// ever holds an amount. There is no `Intl` and no division by 100.

export type KwachaError = 'empty' | 'letters' | 'negative' | 'tooManyDecimals' | 'badCommas' | 'tooLarge';

export type KwachaParse = { ok: true; ngwee: number } | { ok: false; reason: KwachaError };

const MAX_SAFE_NGWEE = BigInt(Number.MAX_SAFE_INTEGER);

const fail = (reason: KwachaError): KwachaParse => ({ ok: false, reason });

/**
 * Reads an amount typed by a person: `1300`, `1,300`, `1300.5`, `K1,300.50`.
 * The shape is digits, or digits with a point and one or two digits. One leading `K` and
 * thousands commas (`1,300`, not `1,30,0`) are allowed. A misplaced point is `tooManyDecimals`.
 */
export function parseKwacha(text: string): KwachaParse {
  let t = text.trim();
  if (t.startsWith('K')) t = t.slice(1);
  if (t === '') return fail('empty');
  if (/[^0-9,.\-]/.test(t)) return fail('letters');
  if (t.includes('-')) return fail('negative');

  const parts = t.split('.');
  if (parts.length > 2) return fail('tooManyDecimals');
  const intPart = parts[0]!;
  const fracPart = parts[1];

  if (fracPart !== undefined) {
    if (fracPart.includes(',')) return fail('badCommas');
    if (!/^[0-9]{1,2}$/.test(fracPart) || intPart === '') return fail('tooManyDecimals');
  }

  let digits: string;
  if (intPart.includes(',')) {
    if (!/^[0-9]{1,3}(,[0-9]{3})+$/.test(intPart)) return fail('badCommas');
    digits = intPart.replace(/,/g, '');
  } else {
    if (!/^[0-9]+$/.test(intPart)) return fail('empty');
    digits = intPart;
  }

  const fracDigits = (fracPart ?? '').padEnd(2, '0');
  const ngweeBig = BigInt(digits) * 100n + BigInt(fracDigits);
  if (ngweeBig > MAX_SAFE_NGWEE) return fail('tooLarge');
  return { ok: true, ngwee: Number(ngweeBig) };
}

/** Writes whole ngwee as `K1,300.00`, by string work on the digits. */
/** An amount as plain text for an input, such as `1300.00`. The parser reads it back to the same ngwee. */
export function kwachaInput(ngwee: number): string {
  const digits = String(ngwee).padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

export function formatKwacha(ngwee: number): string {
  if (!Number.isSafeInteger(ngwee) || ngwee < 0) {
    throw new RangeError('formatKwacha needs a whole, non-negative number of ngwee that is a safe integer.');
  }
  const digits = String(ngwee).padStart(3, '0');
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `K${whole}.${digits.slice(-2)}`;
}
