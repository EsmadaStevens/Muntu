// Word checks shared by the copy test and the screen tests. A claim is banned, not a bare word:
// the tagline "Employ your worker legally and fairly" is a goal, not a claim.
export const BANNED = [
  /\bguarantee[ds]?\b/i,
  /\bcompliant\b/i,
  /\bcompliance\b/i,
  /\b(is|are|was|be|being|fully|totally|completely)\s+(legal|legally|lawful)\b/i,
  /\blegally\s+(compliant|valid|binding|required|correct|safe|sound|approved)\b/i,
  /\b(this|that|it|pay|payslip|record|figure)\s+is\s+correct\b/i,
  /\bcorrect(ly|ed|ion)?\b/i,
  /\bapproved?\b/i,
  // A payslip is an employer-signed record. It is never called official, and nothing says it proves or verifies anything.
  /\bofficial(ly)?\b/i,
  /\bproof\b/i,
  // "verified" is only allowed as part of "rate not verified" (and "not verified").
  /(?<!\bnot\s+)\bverified\b/i,
];
export const AGENCY = /(NAPSA|NHIMA|ZRA|Workers.? Compensation|Ministry of Labour)/i;
export const AGENCY_CLAIMS = [
  new RegExp(`\\b(files?|filed|filing|connects?|connected|links?|linked|syncs?|submits?)\\b[^.]{0,30}\\b(with|to)\\b[^.]{0,20}${AGENCY.source}`, 'i'),
  new RegExp(`${AGENCY.source}[^.]{0,30}\\b(approves?|approved|accepts?|accepted|confirms?|confirmed|registers?|registered)\\b`, 'i'),
  /\bapproved by\b/i,
  /\bofficial(ly)?\b/i,
];
export const ARREARS_WORDS = [/\barrears?\b/i, /\bowe[sd]?\b/i, /\bpenalt(y|ies)\b/i, /\bexposure\b/i, /\bassessment\b/i, /\bfine[sd]?\b/i];
export const STATUS_CODES = [/\b(error|status|code)\s*:?\s*[1-5]\d\d\b/i, /\b[1-5]\d\d\s*(error|not found|unauthori[sz]ed|forbidden|conflict)\b/i, /\bHTTP\b/i, /\bstatus\b/i, /\bP0001\b/, /\bpostgres/i, /\bexception\b/i, /\b(SQL|RLS|RPC|JWT)\b/];


/** Fields a form must never have. */
export const FORBIDDEN_FIELDS = /phone|mobile|nrc|national.?registration|passport|identity|\bid[ -]?(card|document|number|photo)|photo|bank|account.?number|iban|address/i;

/** Every word check that applies to what a screen shows. Returns the patterns that match, or an empty list. */
export function wordProblems(text: string): string[] {
  return [...BANNED, ...AGENCY_CLAIMS, ...ARREARS_WORDS, ...STATUS_CODES].filter((re) => re.test(text)).map((re) => String(re));
}
/**
 * The scan for the arrears estimate's own text. The words "exposure", "penalty" and "assessment" are allowed only inside its set phrases;
 * "you owe", "owed", "official", "proof" and "verified" (outside "rate not verified") are never allowed.
 */
export const ARREARS_SET_PHRASES = [
  /Estimated exposure(: K\d{1,3}(,\d{3})*\.\d{2})?/g,
  /NAPSA charges a late penalty on unpaid contributions\. Muntu does not calculate penalties\. NAPSA makes the final assessment\./g,
];
export const ARREARS_BANNED = [
  /\bowe[sd]?\b/i,
  /\bofficial(ly)?\b/i,
  /\bproof\b/i,
  /(?<!\bnot\s+)\bverified\b/i,
  /\barrears?\b/i,
  /\bexposure\b/i,
  /\bpenalt(y|ies)\b/i,
  /\bassessment\b/i,
  /\bfine[sd]?\b/i,
];
/** Every pattern the text breaks, after the set phrases are taken out. An empty list is a pass. */
export function arrearsProblems(text: string): string[] {
  const stripped = ARREARS_SET_PHRASES.reduce((t, re) => t.replace(re, ' '), text);
  return [...BANNED, ...AGENCY_CLAIMS, ...STATUS_CODES, ...ARREARS_BANNED].filter((re) => re.test(stripped)).map((re) => String(re));
}
