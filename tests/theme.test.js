// The two palettes of plan-styles.css, read as text: no browser. How a page
// picks one, live switching and diagrams are tests/runtime/verify-theme.mjs.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PLANR } from './helpers.js';

const SKILL = dirname(PLANR);
const css = readFileSync(join(SKILL, 'plan-styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const runtime = readFileSync(join(SKILL, 'plan-runtime.js'), 'utf8');

const DARK = ':root';
const SYSTEM_LIGHT = ':root:not([data-theme="dark"])';
const FORCED_LIGHT = ':root[data-theme="light"]';

function block(selector) {
  const open = `${selector} {`;
  const at = css.split('\n').findIndex((l) => l.trim() === open);
  if (at === -1) throw new Error(`no block ${selector}`);
  const rest = css.split('\n').slice(at + 1);
  const body = rest.slice(0, rest.findIndex((l) => l.trim() === '}')).join('\n');
  return Object.fromEntries([...body.matchAll(/([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const dark = block(DARK);
const light = block(FORCED_LIGHT);
// Tokens with no colour in them belong to both themes.
const SHARED = ['--radius', '--font', '--mono'];

const hex = (c) => {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c);
  if (!m) throw new Error(`not a hex colour: ${c}`);
  const n = parseInt(m[1], 16);
  return { rgb: [n >> 16, (n >> 8) & 255, n & 255], a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
};
const over = (top, under) => top.rgb.map((v, i) => v * top.a + under[i] * (1 - top.a));
const lum = (rgb) => {
  const [r, g, b] = rgb.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('the light palette', () => {
  it('is the same whether the system or data-theme asks for it', () => {
    expect(block(SYSTEM_LIGHT)).toEqual(light);
  });

  it('answers the system only through prefers-color-scheme', () => {
    const at = css.indexOf(`${SYSTEM_LIGHT} {`);
    expect(css.slice(0, at).trimEnd().endsWith('@media (prefers-color-scheme: light) {')).toBe(true);
  });

  it('sets every colour the dark palette sets, and nothing else', () => {
    expect(Object.keys(light).sort()).toEqual(Object.keys(dark).filter((k) => !SHARED.includes(k)).sort());
  });

  it('tells the browser which scheme its own controls should use', () => {
    expect(dark['color-scheme']).toBe('dark');
    expect(light['color-scheme']).toBe('light');
  });
});

describe('colours outside the palettes', () => {
  it('no component rule writes a literal colour', () => {
    const rules = css.slice(css.indexOf('* { margin: 0;'));
    expect(rules.match(/#[0-9a-f]{3,8}\b|rgba?\(/gi) || []).toEqual([]);
  });

  it('diagrams read every colour from a token', () => {
    const at = runtime.indexOf('themeVariables');
    const vars = runtime.slice(at, runtime.indexOf('},', at));
    expect(vars).toContain('mainBkg');
    expect(vars.match(/#[0-9a-f]{6}/gi) || []).toEqual([]);
    for (const [, name] of vars.matchAll(/v\('(--[\w-]+)'\)/g)) expect(dark, name).toHaveProperty(name);
  });
});

describe.each([['dark', dark], ['light', light]])('contrast, %s', (_, t) => {
  const bgs = ['--bg', '--surface', '--surface-2'];
  const tones = ['accent', 'green', 'amber', 'red', 'purple'];

  it.each(['--text', '--text-muted', '--cyan', ...tones.map((c) => `--${c}`)])('%s reads on every surface', (fg) => {
    for (const bg of bgs) expect(ratio(hex(t[fg]).rgb, hex(t[bg]).rgb), bg).toBeGreaterThanOrEqual(4.5);
  });

  it.each(tones)('a %s badge reads on its own tint', (c) => {
    for (const bg of bgs.slice(0, 2)) {
      expect(ratio(hex(t[`--${c}`]).rgb, over(hex(t[`--${c}-dim`]), hex(t[bg]).rgb)), bg).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('diagram labels read on every node fill, and node borders stand out', () => {
    for (const bg of ['--node', '--node-2', '--node-3']) expect(ratio(hex(t['--text']).rgb, hex(t[bg]).rgb), bg).toBeGreaterThanOrEqual(4.5);
    expect(ratio(hex(t['--node-border']).rgb, hex(t['--surface']).rgb)).toBeGreaterThanOrEqual(3);
  });
});

it('light code reads on the code surface, and on added and removed lines', () => {
  const code = Object.keys(light).filter((k) => k.startsWith('--hl-') && !k.endsWith('-bg'));
  expect(code.length).toBeGreaterThan(8);
  const surface = hex(light['--surface']).rgb;
  const behind = [surface, over(hex(light['--green-dim']), surface), over(hex(light['--red-dim']), surface)];
  for (const k of code) for (const bg of behind) expect(ratio(hex(light[k]).rgb, bg), k).toBeGreaterThanOrEqual(4.5);
});
