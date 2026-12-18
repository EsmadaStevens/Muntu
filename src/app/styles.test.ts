import { readFileSync } from 'node:fs';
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
const variable = (name: string) => {
  const m = new RegExp(`${name}\\s*:\\s*(#[0-9a-fA-F]{3,6})`).exec(css);
  if (!m) throw new Error(`The stylesheet has no ${name} colour.`);
  return m[1]!;
};

describe('globals.css', () => {
  it('has rules to read', () => {
    expect(rules.length).toBeGreaterThan(10);
  });

  it('has no transition, animation, keyframes, smooth scrolling or web font', () => {
    expect(css).not.toMatch(/transition|animation|@keyframes|@font-face|scroll-behavior\s*:\s*smooth|@import/i);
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

  it('has no horizontal scroll rule and a single column layout from 320 px', () => {
    expect(css).not.toMatch(/overflow-x\s*:\s*scroll/);
    expect(css).toMatch(/\.page\s*\{[^}]*max-width/);
    expect(css).not.toMatch(/min-width\s*:\s*(3[3-9]\d|[4-9]\d\d)px/);
  });

  it('has text contrast of at least 4.5:1 on the background', () => {
    const bg = variable('--bg');
    for (const name of ['--fg', '--muted', '--error', '--link']) {
      expect(contrast(variable(name), bg), name).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(variable('--button-fg'), variable('--button-bg'))).toBeGreaterThanOrEqual(4.5);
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
});
