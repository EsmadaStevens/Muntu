import { PAYSLIP_CSS, TOKENS_CSS } from '../lib/payslipCss';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const raw = readFileSync(join(__dirname, 'globals.css'), 'utf8');
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');

/** Splits CSS into rules: selector text and declaration text. Good enough for a flat stylesheet. */
function rulesOf(text: string): { selector: string; body: string }[] {
  const out: { selector: string; body: string }[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push({ selector: m[1]!.trim(), body: m[2]! });
  return out;
}
const rules = rulesOf(css);

const px = (value: string): number | null => {
  const m = /^(-?\d*\.?\d+)(px|rem|em)$/.exec(value.trim());
  if (!m) return null;
  return m[2] === 'px' ? Number(m[1]) : Number(m[1]) * 16;
};

function luminance(hex: string): number {
  const n = hex.replace('#', '');
  const full = n.length === 3 ? n.split('').map((c) => c + c).join('') : n;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(full.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
const token = (name: string): string => {
  const m = new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(css);
  if (!m) throw new Error(`The stylesheet has no ${name} token.`);
  return m[1]!.trim();
};
const colour = (name: string) => token(name).toLowerCase();

describe('design tokens', () => {
  it('defines every colour with the agreed value', () => {
    const expected: Record<string, string> = {
      '--color-primary': '#174b3a',
      '--color-on-primary': '#ffffff',
      '--color-primary-hover': '#0f3a2c',
      '--color-page': '#f7f4ec',
      '--color-card': '#ffffff',
      '--color-panel': '#efebe1',
      '--color-border': '#e3ded1',
      '--color-text': '#29352f',
      '--color-muted': '#56625b',
      '--color-link': '#1d5b86',
      '--color-accent': '#c58a42',
      '--color-positive': '#1b5e36',
      '--color-positive-bg': '#e5eee7',
      '--color-caution': '#7a4300',
      '--color-caution-bg': '#fff0d9',
      '--color-error': '#ba1a1a',
      '--color-error-bg': '#ffdad6',
    };
    for (const [name, value] of Object.entries(expected)) expect(colour(name), name).toBe(value);
  });

  it('defines the radii, the spacing and the page margin', () => {
    const expected: Record<string, string> = {
      '--radius-sm': '8px',
      '--radius-md': '12px',
      '--radius-lg': '16px',
      '--radius-xl': '24px',
      '--radius-pill': '999px',
      '--space-1': '4px',
      '--space-2': '8px',
      '--space-3': '16px',
      '--space-4': '24px',
      '--space-5': '32px',
      '--space-6': '40px',
      '--page-margin': '24px',
    };
    for (const [name, value] of Object.entries(expected)) expect(token(name), name).toBe(value);
  });

  it('defines the tokens on :root, once', () => {
    const root = rules.find((r) => r.selector === ':root');
    expect(root).toBeTruthy();
    for (const name of ['--color-primary', '--radius-md', '--space-3', '--page-margin']) {
      expect((css.match(new RegExp(`${name}\\s*:`, 'g')) ?? []).length, name).toBe(1);
    }
  });

  it('uses the tokens: no hex colour outside :root', () => {
    for (const r of rules.filter((x) => x.selector !== ':root')) {
      expect(r.body, r.selector).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });

  it('uses the tokens: no pixel radius or spacing outside :root, except the 44 px target and the focus outline', () => {
    for (const r of rules.filter((x) => x.selector !== ':root')) {
      for (const [, prop, value] of r.body.matchAll(/(?:^|[;\s])((?:border-)?radius|padding(?:-[a-z]+)?|margin(?:-[a-z]+)?|gap)\s*:\s*([^;]+)/g)) {
        expect(value, `${r.selector} { ${prop}: ${value} }`).not.toMatch(/\d+(\.\d+)?(px|rem)\b/);
      }
    }
  });
});

describe('globals.css', () => {
  it('has rules to read', () => {
    expect(rules.length).toBeGreaterThan(20);
  });

  it('has no transition, animation, keyframes, smooth scrolling or web font', () => {
    expect(css).not.toMatch(/transition|animation|@keyframes|@font-face|scroll-behavior\s*:\s*smooth/i);
  });

  it('loads nothing from outside: no @import, no remote url(), no CDN, no icon font', () => {
    expect(css).not.toMatch(/@import|url\(\s*['"]?\s*(https?:)?\/\//i);
    expect(raw).not.toMatch(/cdn|fonts\.googleapis|fonts\.gstatic|material.?symbols|icon.?font|font-?awesome/i);
  });

  it('uses only the system font stack', () => {
    const allowed = new Set(['system-ui', '-apple-system', 'segoe ui', 'roboto', 'arial', 'sans-serif', 'monospace', 'inherit']);
    const decls = [...css.matchAll(/font-family\s*:\s*([^;}]+)/gi)].map((m) => m[1]!);
    expect(decls.length).toBeGreaterThan(0);
    for (const d of decls) {
      for (const family of d.split(',').map((f) => f.trim().replace(/['"]/g, '').toLowerCase())) {
        expect(allowed.has(family), `${family} in "${d}"`).toBe(true);
      }
    }
    const body = rules.find((r) => r.selector === 'body')!;
    expect(body.body).toMatch(/font-family\s*:\s*system-ui/);
  });

  it('shows money in tabular figures', () => {
    const body = rules.find((r) => r.selector === 'body')!;
    expect(body.body).toMatch(/font-variant-numeric\s*:\s*tabular-nums/);
    const money = rules.find((r) => r.selector === '.money');
    expect(money?.body).toMatch(/font-variant-numeric\s*:\s*tabular-nums/);
  });

  it('declares no width or height under 44 px for anything a finger taps', () => {
    for (const r of rules) {
      for (const [, prop, value] of r.body.matchAll(/(?:^|[;\s])((?:min-)?(?:height|width))\s*:\s*([^;]+)/g)) {
        const size = px(value!);
        if (size !== null && size > 0) expect(size, `${r.selector} { ${prop}: ${value} }`).toBeGreaterThanOrEqual(44);
      }
    }
  });

  it('gives every control at least 44 px of height', () => {
    const wanted = ['button', 'input', 'select', 'textarea', '.nav-link', '.choice', '.button'];
    for (const sel of wanted) {
      const hit = rules.find((r) => r.selector.split(',').map((s) => s.trim()).includes(sel) && /min-height\s*:\s*44px/.test(r.body));
      expect(hit, `${sel} has min-height: 44px`).toBeTruthy();
    }
  });

  it('keeps a visible focus outline and never removes it', () => {
    expect(css).toMatch(/:focus-visible[^{]*\{[^}]*outline\s*:\s*[^;]*\d+px/);
    expect(css).not.toMatch(/outline\s*:\s*(none|0)\b/);
  });

  it('has no horizontal scroll rule, one column on phones, and wide layouts only from 900 px', () => {
    expect(css).not.toMatch(/overflow-x\s*:\s*scroll/);
    expect(css).toMatch(/\.page\s*\{[^}]*max-width/);
    // Only screens 900 px and wider get two columns.
    const widths = [...css.matchAll(/@media \(min-width:\s*(\d+)px\)/g)].map((m) => m[1]);
    expect(widths.length).toBeGreaterThan(0);
    for (const w of widths) expect(w).toBe('900');
    expect(css).not.toMatch(/\(min-width\s*:\s*(3[3-9]\d|[4-8]\d\d)px\)/);
  });
});

describe('contrast', () => {
  const PAIRS: [string, string, string][] = [
    ['--color-on-primary', '--color-primary', 'button text'],
    ['--color-on-primary', '--color-primary-hover', 'button text on hover'],
    ['--color-primary', '--color-card', 'secondary button text'],
    ['--color-text', '--color-page', 'text on the page'],
    ['--color-text', '--color-card', 'text on a card'],
    ['--color-text', '--color-panel', 'text on a panel'],
    ['--color-text', '--color-error-bg', 'text in the error summary'],
    ['--color-muted', '--color-page', 'muted text on the page'],
    ['--color-muted', '--color-card', 'muted text on a card'],
    ['--color-muted', '--color-panel', 'muted text on a panel (also disabled buttons)'],
    ['--color-link', '--color-page', 'link on the page'],
    ['--color-link', '--color-card', 'link on a card'],
    ['--color-link', '--color-panel', 'link on a panel'],
    ['--color-positive', '--color-positive-bg', 'positive'],
    ['--color-caution', '--color-caution-bg', 'caution'],
    ['--color-error', '--color-error-bg', 'error'],
    ['--color-error', '--color-page', 'error text on the page'],
    ['--color-error', '--color-card', 'error text on a card'],
    ['--color-primary', '--color-page', 'secondary button text on the page'],
    ['--color-primary', '--color-positive-bg', 'primary text on the positive surface'],
    ['--color-text', '--color-caution-bg', 'text in a caution box'],
    ['--color-text', '--color-positive-bg', 'text on the positive surface'],
    ['--color-link', '--color-caution-bg', 'link in a caution box'],
  ];

  it.each(PAIRS)('%s on %s is at least 4.5:1 (%s)', (fg, bg) => {
    expect(contrast(colour(fg), colour(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it('the edge of a form control is at least 3:1 against every background it sits on', () => {
    for (const bg of ['--color-card', '--color-page', '--color-panel']) {
      expect(contrast(colour('--color-border-control'), colour(bg)), bg).toBeGreaterThanOrEqual(3);
    }
  });

  it('the decorative card border is the only edge allowed to be lighter, and no control uses it', () => {
    expect(contrast(colour('--color-border'), colour('--color-card'))).toBeLessThan(3);
    for (const r of rules.filter((x) => /(^|[\s,.])(input|select|textarea)\b/.test(x.selector))) {
      expect(r.body, r.selector).not.toMatch(/var\(--color-border\)/);
    }
  });

  it('uses the accent for small highlights only: never as the colour of text', () => {
    expect(contrast(colour('--color-accent'), colour('--color-card'))).toBeLessThan(4.5);
    for (const r of rules) expect(r.body, r.selector).not.toMatch(/(^|[;\s])color\s*:\s*var\(--color-accent\)/);
  });
  it('uses every pair the stylesheet declares: the colour tokens in rules are all covered by a pair above', () => {
    const covered = new Set(PAIRS.flatMap(([a, b]) => [a, b]));
    const used = new Set([...css.matchAll(/var\((--color-[a-z-]+)\)/g)].map((m) => m[1]!));
    // Edges are not text and are checked on their own above.
    for (const name of used) {
      if (name === '--color-border' || name === '--color-border-control' || name === '--color-accent') continue;
      expect(covered.has(name), `${name} is used but not in a contrast pair`).toBe(true);
    }
  });
});

describe('colour states', () => {
  // Green: a pass of the live check, and the two status pills that state a fact ("Registered", as the employer told us, and "Payslip ready").
  it('positive green is used by .check-pass and .status-positive only', () => {
    const users = rules.filter((r) => r.selector !== ':root' && /var\(--color-positive/.test(r.body));
    expect(users.length).toBeGreaterThan(0);
    for (const r of users) expect(['.check-pass', '.status-positive'], r.selector).toContain(r.selector);
  });

  it('caution and error have their own selectors, and neither uses green', () => {
    for (const sel of ['.check-caution', '.check-error', '.check-note', '.notice']) {
      const r = rules.find((x) => x.selector === sel)!;
      expect(r, sel).toBeTruthy();
      expect(r.body, sel).not.toMatch(/positive/);
    }
    expect(rules.find((x) => x.selector === '.check-caution')!.body).toMatch(/--color-caution/);
    expect(rules.find((x) => x.selector === '.check-error')!.body).toMatch(/--color-error/);
  });
});

describe('nothing from outside the app', () => {
  const root = join(__dirname, '..', '..');
  it('has no Tailwind, no CDN, no icon font and no web font in the project', () => {
    const pkg = readFileSync(join(root, 'package.json'), 'utf8');
    expect(pkg).not.toMatch(/tailwind|fontsource|font-?awesome|material-symbols|@mui|bootstrap/i);
    for (const name of ['tailwind.config.js', 'tailwind.config.ts', 'tailwind.config.mjs', 'postcss.config.js', 'postcss.config.mjs']) {
      expect(existsSync(join(root, name)), name).toBe(false);
    }
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx|css)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) files.push(full);
      }
    };
    walk(join(root, 'src'));
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/tailwind|fonts\.googleapis|fonts\.gstatic|cdn\.|cdnjs|unpkg\.com|jsdelivr|font-?awesome|material-symbols/i);
      expect(text, f).not.toMatch(/@font-face|<link[^>]+stylesheet/i);
    }
  });
});

describe('the style checks can fail', () => {
  it('px() reads small and large sizes', () => {
    expect(px('40px')).toBe(40);
    expect(px('2.75rem')).toBe(44);
    expect(px('100%')).toBeNull();
  });
  it('contrast() rejects light grey on white and accepts black on white', () => {
    expect(contrast('#999999', '#ffffff')).toBeLessThan(4.5);
    expect(contrast('#000000', '#ffffff')).toBeGreaterThan(20);
  });
  it('rulesOf() finds a hex colour that a rule hides outside :root', () => {
    const bad = rulesOf('.x { color: #123456; } :root { --a: #fff; }');
    expect(bad.find((r) => r.selector === '.x')!.body).toMatch(/#[0-9a-f]{6}/);
  });
});

describe('the payslip stylesheet', () => {
  it('the text for the public page equals the marked block in globals.css', () => {
    const m = /\/\* payslip:start \*\/\n([\s\S]*?)\/\* payslip:end \*\//.exec(raw.replace(/\r\n/g, '\n'));
    expect(m).not.toBeNull();
    expect(PAYSLIP_CSS).toBe(m![1]);
  });
  it('the tokens for the public page equal the :root block in globals.css', () => {
    const m = /:root \{\n([\s\S]*?)\n\}/.exec(raw.replace(/\r\n/g, '\n'));
    expect(TOKENS_CSS).toBe(`:root {\n${m![1]}\n}`);
  });
  it('has print rules that hide the navigation, the buttons and the share controls, print black on white, and keep rows whole', () => {
    const print = /@media print \{([\s\S]*?)\n\}\n/.exec(css.replace(/\r\n/g, '\n'));
    expect(print).not.toBeNull();
    const body = print![1]!;
    expect(body).toMatch(/nav/);
    expect(body).toMatch(/button/);
    expect(body).toMatch(/\.share-panel/);
    expect(body).toMatch(/display:\s*none/);
    expect(body).toMatch(/color:\s*black/);
    expect(body).toMatch(/background:\s*white/);
    expect(body).toMatch(/break-inside:\s*avoid/);
  });
  it('sets the page margin to zero, so the browser has no room for its own header and footer, and pads the body instead', () => {
    expect(PAYSLIP_CSS).toMatch(/@page \{\s*size: A4;\s*margin: 0;\s*\}/);
    const print = PAYSLIP_CSS.split('@media print')[1]!;
    expect(print).toMatch(/body \{\s*padding: \d+mm \d+mm;/);
    // @page sits outside @media print, so it applies to the public page too.
    expect(PAYSLIP_CSS.indexOf('@page')).toBeLessThan(PAYSLIP_CSS.indexOf('@media print'));
  });
  it('prints every piece of text at 10pt or larger', () => {
    const print = PAYSLIP_CSS.split('@media print')[1]!;
    const sizes = [...print.matchAll(/font-size:\s*([\d.]+)pt/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThanOrEqual(3);
    for (const size of sizes) expect(size).toBeGreaterThanOrEqual(10);
    expect(print).not.toMatch(/font-size:\s*[\d.]+(px|em|rem|%)/);
    expect(print).toMatch(/body \{[^}]*font-size: 1\dpt/);
  });
  it('styles the arrears estimate with tokens only, and prints its summary on white with a black edge', () => {
    const screenPart = PAYSLIP_CSS.split('@media print')[0]!;
    for (const sel of ['.estimate-summary', '.estimate-headline', '.estimate-month', '.estimate-penalty']) expect(screenPart, sel).toContain(sel + ' {');
    expect(screenPart).toMatch(/\.estimate-summary \{[^}]*var\(--color-panel\)/);
    const print = PAYSLIP_CSS.split('@media print')[1]!;
    expect(print).toMatch(/\.estimate-summary \{[^}]*background: white;[^}]*border: 1px solid black;/);
    expect(print).toMatch(/\.estimate-headline \{\s*font-size: 1[0-9]pt;/);
  });
  it('hides the signature lines on screen and shows them only in the print rules', () => {
    const [screenPart, printPart] = PAYSLIP_CSS.split('@media print');
    expect(screenPart).toMatch(/\.print-only \{\s*display: none;/);
    expect(printPart).toMatch(/\.print-only \{\s*display: block;/);
  });
  it('has no transition or animation in the print rules or the payslip block', () => {
    expect(PAYSLIP_CSS).not.toMatch(/transition|animation|@keyframes/);
  });
  it('uses only tokens for colour in the payslip block (black and white only inside @media print)', () => {
    const screenPart = PAYSLIP_CSS.split('@media print')[0]!;
    expect(screenPart).not.toMatch(/#[0-9a-f]{3,8}\b|\bblack\b|\bwhite\b/i);
  });
});
describe('money rows', () => {
  it('keep the amount on the same row as its label: the row does not wrap, the label may, the amount never does', () => {
    const line = rules.find((r) => r.selector === '.line')!;
    expect(line.body).toMatch(/flex-wrap:\s*nowrap/);
    expect(rules.find((r) => r.selector === '.line dt' && /flex:\s*1 1 auto/.test(r.body))!.body).toMatch(/min-width:\s*0/);
    const dd = rules.filter((r) => r.selector === '.line dd').map((r) => r.body).join(' ');
    expect(dd).toMatch(/flex:\s*none/);
    expect(dd).toMatch(/text-align:\s*right/);
    expect(PAYSLIP_CSS).toMatch(/\.line dd \{[^}]*flex: none/);
  });
});
