// A tiny renderer for hook-free components, because Next does not let a route handler use react-dom/server.
// It walks the element tree: text is escaped, a function component is called, a fragment shows its children.
// `Payslip` and `ResultLines` are written for this (no hook, no context), and a test checks that this gives the same
// markup as react-dom/server for every payslip state.
import type { ReactNode } from 'react';

// The same five characters React escapes, in text and in attribute values.
export const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
const escapeAttr = escapeText;
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link']);
const FRAGMENT = Symbol.for('react.fragment');
const ATTRIBUTE_NAMES: Record<string, string> = { className: 'class', htmlFor: 'for' };

interface ElementLike {
  type: unknown;
  props: Record<string, unknown>;
}

const isElement = (n: unknown): n is ElementLike => typeof n === 'object' && n !== null && 'type' in n && 'props' in n;

export function renderStatic(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string') return escapeText(node);
  if (typeof node === 'number' || typeof node === 'bigint') return String(node);
  if (Array.isArray(node)) return node.map((n) => renderStatic(n)).join('');
  if (!isElement(node)) throw new Error('renderStatic cannot render this value.');
  const { type, props } = node;
  const children = renderStatic(props.children as ReactNode);
  if (type === FRAGMENT) return children;
  if (typeof type === 'function') return renderStatic((type as (p: Record<string, unknown>) => ReactNode)(props));
  if (typeof type !== 'string') throw new Error('renderStatic cannot render this element.');
  let attributes = '';
  for (const [name, value] of Object.entries(props)) {
    if (name === 'children' || value === undefined || value === null || value === false) continue;
    const attr = ATTRIBUTE_NAMES[name] ?? name;
    attributes += value === true ? ` ${attr}=""` : ` ${attr}="${escapeAttr(String(value))}"`;
  }
  return VOID.has(type) ? `<${type}${attributes}>` : `<${type}${attributes}>${children}</${type}>`;
}