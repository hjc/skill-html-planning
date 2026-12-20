// The design bench's rules, read off its files: a classic script that is safe over file://, framework-neutral, naming
// no consumer's tokens, and the tags planr check knows are exactly the ones it defines.
import { describe, expect, it, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PLANR_URL, SKILL_DIR } from '../helpers.js';

let planr;
beforeAll(async () => { const m = await import(PLANR_URL); planr = m.default ?? m; });

const read = (f) => readFileSync(join(SKILL_DIR, 'bench', f), 'utf8');
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('the design bench', () => {
  it('is a classic script that is safe over file://: no import, export or fetch', () => {
    const js = code(read('bench.js'));
    expect(read('bench.js')).toMatch(/^\/\*[\s\S]+?\*\//);
    expect(js).not.toMatch(/^\s*(import|export)\b/m);
    expect(js).not.toMatch(/\bimport\s*\(/);
    expect(js).not.toMatch(/\bfetch\s*\(/);
  });

  it('takes no framework: no Lit, no module, nothing a consumer must provide', () => {
    for (const f of ['bench.js', 'bench.css']) expect(read(f), f).not.toMatch(/lit-all|LitElement|from ['"]/);
  });

  it('reads custom properties only as its own private --_* names, html-planning\'s --plan-* names, or a token plan-styles.css declares', () => {
    const used = (text) => [...text.matchAll(/var\(\s*--([\w-]+)/g)].map((m) => m[1]);
    for (const f of ['bench.js', 'bench.css']) {
      const names = used(read(f));
      expect(names.length, f).toBeGreaterThan(5);
      // A consumer's design tokens reach the bench only by mapping them onto --plan-bench-*.
      const styles = readFileSync(join(SKILL_DIR, 'plan-styles.css'), 'utf8');
      const own = (n) => n.startsWith('_') || n.startsWith('plan-') || new RegExp(`--${n}\\s*:`).test(styles);
      expect(names.filter((n) => !own(n)), f).toEqual([]);
    }
  });

  it('defines exactly the tags planr check knows as BENCH_TAGS', () => {
    const list = /for \(const \[tag, cls\] of \[([\s\S]*?)\]\)/.exec(read('bench.js'))[1];
    const defined = [...list.matchAll(/\['(plan-[a-z-]+)'/g)].map((m) => m[1]);
    expect([...defined].sort()).toEqual([...planr.BENCH_TAGS].sort());
  });

  it('keeps BENCH_TAGS apart from the runtime\'s components, each with a read --text rule', () => {
    for (const t of planr.BENCH_TAGS) {
      expect(planr.PLAN_TAGS, t).not.toContain(t);
      expect(planr.TEXT_RULES[t], t).toBeTruthy();
    }
  });
});

describe('planr check on a design review page', () => {
  const page = (bench) => `<plan-header title="Bench" status="draft" date="2026-12-19"></plan-header>\n<main>\n<plan-section id="s" title="S">\n${bench}\n</plan-section>\n</main>\n`;

  it('accepts the bench\'s tags written in the page\'s own HTML', () => {
    const { ok, report } = planr.planCheck(page('<plan-bench>\n<plan-variant key="a" label="A"></plan-variant>\n<plan-knob name="k" label="K" type="toggle"></plan-knob>\n<plan-stage label="One">x</plan-stage>\n</plan-bench>'));
    expect(ok, report).toBe(true);
    expect(report).toContain('plan-bench 1');
  });

  it('still refuses a misspelled bench tag', () => {
    const { ok, report } = planr.planCheck(page('<plan-bnech>\n<plan-stage label="One">x</plan-stage>\n</plan-bnech>'));
    expect(ok).toBe(false);
    expect(report).toContain('unknown component <plan-bnech>');
  });

  it('reads the bench as text: each variant, knob and stage by its label', () => {
    const text = planr.planRead(page('<plan-bench>\n<plan-variant key="a" label="Tight"></plan-variant>\n<plan-stage label="A row">x</plan-stage>\n</plan-bench>'), 's', { text: true });
    expect(text).toContain('[variant: Tight]');
    expect(text).toContain('[stage: A row]');
  });

  it('passes on the shipped example, examples/design-bench.html', () => {
    const { ok, report } = planr.planCheck(readFileSync(join(SKILL_DIR, 'examples', 'design-bench.html'), 'utf8'));
    expect(ok, report).toBe(true);
  });
});
