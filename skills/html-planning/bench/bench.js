/* ═══════════════════════════════════════════════════════════
   plan-bench — the design bench

   One control bar for every design review page: a component's catalogue page,
   a foundation specimen, a mockup page. A page declares what can vary; the
   bench draws the controls, keeps every setting in the URL, and drives the page.

     <plan-bench widths="320 480" overlays="rulers outline">
       <plan-variant key="a" label="A" props="--gap: 8px"></plan-variant>
       <plan-variant key="b" label="B" props="--gap: 12px"></plan-variant>
       <plan-knob name="size" label="Body size" type="choice" options="16 17 18" prop="--size" unit="px"></plan-knob>
       <plan-stage label="Default">…what is judged…</plan-stage>
     </plan-bench>

   Elements
     <plan-bench>    the control bar and the state. Slots: head (above the bar), default.
                     Attributes: widths, overlays (default "rulers outline"), label, isolate.
     <plan-variant>  one option: key (in the URL), label (on its button), props (custom
                     properties set on every frame that shows it), props-light and
                     props-dark (more, set only while the light or the dark scheme is in
                     force: the pinned scheme, or the system's), attrs ("option=b; tone=warm",
                     set on every element matching target inside that frame, default its
                     children), default (the one shown first). Digit keys pick one.
     <plan-knob>     one shared tweak: name (in the URL), label, type (choice, range,
                     toggle, fixture, or one registered with registerKnobType), key (its
                     shortcut), when (the variant keys it applies to; its control hides
                     otherwise), prop (+ unit) sets a custom property on every stage, attr
                     sets an attribute on every stage, or on every element matching target
                     inside each frame. choice takes options="a b" or <option value>label
                     </option> children, default, and multiple (drawn as separate pills);
                     range takes min, max, step, default; toggle takes default="on";
                     fixture takes <script type="application/json" data-value data-label>
                     children and property, and sets that property on every target to a
                     fresh copy of the dataset picked.
     <plan-stage>    the frame around what is judged: label (caption, anchor and Isolate
                     link), height, bare, widths. Its content moves into a .plan-frame; in
                     compare a second frame holds a copy showing the second variant. A copy
                     keeps no state (listeners, canvas pixels, an iframe's document): a
                     stateful page redraws each frame on plan-bench-change.

   Built in: the variant switcher (1-9), compare side by side (c), scheme (s),
   motion (System, Reduced, Off or Preview; m cycles them, p toggles Preview), widths, replay, isolate (?state=<slug>; Escape or
   the corner link returns), and the rulers (r) and outline (o) overlays, which
   reach into same-origin iframes. Every setting is in the URL. A change fires
   plan-bench-change (bubbles, composed) with { state, changed }.

   Theming: only --plan-bench-* custom properties (ink, muted, line, raise, panel,
   accent, accent-ink, pin, pin-ink, font, mono, text, body), then html-planning's
   own names (--text, --text-muted, --border, --surface, --surface-2, --font),
   then system colors. A project maps its tokens onto --plan-bench-*.

   Extensions
     PlanBench.registerOverlay(name, { label, key, description, start(ctx) })
     PlanBench.registerKnobType(type, { parse, format, attr, prop, apply, control, sync, next })
   An extension that may load before this file queues itself:
     (window.PlanBenchQueue = window.PlanBenchQueue || []).push((PlanBench) => { … });

   Conventions: a classic script with no imports and no dependencies, safe over
   file://. It renders nothing of its own inside a variant: what a stage shows is
   the page's, in whatever framework the page uses. It sets data-theme and
   data-motion ("reduce" as the system's request would; "off" for no motion at all; or
   "preview" to run motion despite the system setting, for judging only) on <html>; the
   page decides what each means. One bench per page owns the URL and the keys.
   Load bench.css beside it.
   ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.PlanBench) return;

  /* URL keys the bench owns. A knob may not take one as its name. */
  const RESERVED = ['variant', 'compare', 'theme', 'motion', 'width', 'state', 'overlays'];
  /* Attributes a stage owns. A knob may not set one. */
  const STAGE_ATTRS = ['label', 'height', 'bare', 'widths', 'isolated', 'compare', 'hidden', 'id', 'class', 'style', 'slot'];
  const DEFAULT_OVERLAYS = 'rulers outline';

  const knobTypes = new Map();
  const overlays = new Map();
  const registry = new EventTarget();
  /** Connected benches, in connection order. The first owns the URL and the keys. */
  const benches = [];

  /* ── helpers ─────────────────────────────────────────── */

  const words = (s) => String(s || '').split(/\s+/).filter(Boolean);
  /** A label's slug: its id, its anchor and its ?state= value. "Hover, focused" is "hover-focused". */
  const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'state';
  const round = (n) => Math.round(n * 10) / 10;
  /* Node type tests, not instanceof: a node in an iframe belongs to that frame's realm. */
  const isEl = (n) => !!n && n.nodeType === 1;
  const isText = (n) => !!n && n.nodeType === 3;
  const styleOf = (n) => ((n.ownerDocument && n.ownerDocument.defaultView) || window).getComputedStyle(n);

  function el(tag, attrs, ...kids) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    node.append(...kids.filter((k) => k !== null && k !== undefined && k !== false));
    return node;
  }

  /** "--a: 1px; --b: x" as [["--a", "1px"], ["--b", "x"]]. */
  function parseProps(text) {
    return String(text || '').split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
      const at = d.indexOf(':');
      return at < 0 ? null : [d.slice(0, at).trim(), d.slice(at + 1).trim()];
    }).filter((d) => d && d[0].startsWith('--'));
  }

  /** "option=b; tone=warm" as [["option", "b"], ["tone", "warm"]]. */
  function parseAttrs(text) {
    return String(text || '').split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
      const at = d.indexOf('=');
      return at < 0 ? [d, ''] : [d.slice(0, at).trim(), d.slice(at + 1).trim()];
    });
  }

  /** Take back the props and attributes a variant set on a frame, from the frame's own record of them. */
  function unvary(frame) {
    for (const name of frame._props || []) frame.style.removeProperty(name);
    for (const [node, name, was] of frame._attrs || []) {
      if (was === null) node.removeAttribute(name);
      else node.setAttribute(name, was);
    }
    frame._props = [];
    frame._attrs = [];
  }

  /**
   * Every element under root (its children down) matching selector, following <slot> elements to what they are
   * assigned, so a bench inside another element's shadow root still finds the stages that element slots in.
   * A match is not descended into.
   */
  function findAll(root, selector) {
    const out = [];
    const visit = (node) => {
      if (node.matches(selector)) { out.push(node); return; }
      if (node.localName === 'slot') { for (const a of node.assignedElements({ flatten: true })) visit(a); return; }
      for (const c of node.children) visit(c);
    };
    for (const c of root.children) visit(c);
    return out;
  }

  /** A node's parent across shadow boundaries and out of a same-origin iframe. */
  function up(node) {
    if (node.parentElement) return node.parentElement;
    const p = node.parentNode;
    if (p && p.host) return p.host;
    if (p && p.nodeType === 9) return (p.defaultView && p.defaultView.frameElement) || null;
    return null;
  }

  /** True when ancestor contains node, across shadow boundaries and iframes. */
  function holds(ancestor, node) {
    for (let n = node; n; n = up(n)) if (n === ancestor) return true;
    return false;
  }

  /** The document of a same-origin iframe, or null. */
  function docOf(iframe) {
    try { return iframe.contentDocument && iframe.contentDocument.documentElement ? iframe.contentDocument : null; } catch { return null; }
  }

  /** Every same-origin iframe document under root, nested ones included. */
  function framedDocs(root) {
    const out = [];
    for (const f of root.querySelectorAll('iframe')) {
      const d = docOf(f);
      if (d) out.push(d, ...framedDocs(d));
    }
    return out;
  }

  /** A rect in this window's coordinates, for a node inside any depth of same-origin iframes. */
  function topRect(r, node) {
    let x = 0;
    let y = 0;
    let w = node.ownerDocument && node.ownerDocument.defaultView;
    while (w && w !== window && w.frameElement) {
      const fe = w.frameElement;
      const fr = fe.getBoundingClientRect();
      const fs = styleOf(fe);
      x += fr.left + parseFloat(fs.borderLeftWidth) + parseFloat(fs.paddingLeft);
      y += fr.top + parseFloat(fs.borderTopWidth) + parseFloat(fs.paddingTop);
      w = w.parent;
    }
    return { left: r.left + x, top: r.top + y, right: r.right + x, bottom: r.bottom + y, width: r.width, height: r.height };
  }

  /** An element's or a text node's rect (a text run's first line), in this window's coordinates. */
  function rectOf(node) {
    if (isText(node)) {
      const range = node.ownerDocument.createRange();
      range.selectNodeContents(node);
      const first = range.getClientRects()[0] || range.getBoundingClientRect();
      return topRect(first, node);
    }
    return topRect(node.getBoundingClientRect(), node);
  }

  /** Report a declaration the bench ignores, once per element. */
  const refused = new WeakSet();
  function refuse(node, why) {
    if (refused.has(node)) return;
    refused.add(node);
    console.error(`plan-bench: ${why}`);
  }

  /** True when a key event comes from somewhere text is typed. */
  function typing(path) {
    return path.some((n) => isEl(n) && n.matches(
      'textarea, select, [contenteditable=""], [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"])'));
  }

  /* ── knob types ──────────────────────────────────────── */

  /** Options of a choice knob: <option> children, else its options attribute. */
  function optionsOf(knob) {
    const kids = [...knob.querySelectorAll('option')];
    if (kids.length) return kids.map((o) => ({ value: o.getAttribute('value') ?? o.textContent.trim(), label: o.textContent.trim() }));
    return words(knob.getAttribute('options')).map((v) => ({ value: v, label: v }));
  }

  /** A key hint, drawn as a cap, kept out of the control's accessible name. */
  const cap = (key) => el('kbd', { 'aria-hidden': 'true', text: key });

  /** A row of joined buttons, one pressed: one choice of many. */
  function segmented(items, onPick) {
    return el('div', { class: 'seg' }, ...items.map((it) => el('button', {
      type: 'button', 'data-value': it.value, 'aria-pressed': 'false', 'aria-keyshortcuts': it.shortcut || null,
      onclick: () => onPick(it.value),
    }, it.label, it.shortcut ? cap(it.shortcut) : null)));
  }

  /** Separate toggle pills, any number pressed: a set. */
  function pills(items, onToggle) {
    return el('div', { class: 'pills' }, ...items.map((it) => el('button', {
      type: 'button', class: 'pill', 'data-value': it.value, 'aria-pressed': 'false', onclick: () => onToggle(it.value),
    }, el('span', { class: 'mark', 'aria-hidden': 'true' }), it.label)));
  }

  function syncPressed(control, isOn) {
    for (const b of control.querySelectorAll('button[data-value]')) b.setAttribute('aria-pressed', String(isOn(b.dataset.value)));
  }

  registerKnobType('choice', {
    parse(raw, knob) {
      const values = optionsOf(knob).map((o) => o.value);
      if (knob.hasAttribute('multiple')) {
        const list = raw === null ? words(knob.getAttribute('default')) : raw.split(',').map((s) => s.trim());
        return values.filter((v) => list.includes(v));
      }
      if (values.includes(raw)) return raw;
      const fallback = knob.getAttribute('default');
      return values.includes(fallback) ? fallback : values[0];
    },
    format: (value, knob) => (knob.hasAttribute('multiple') ? value.join(',') : String(value)),
    attr: (value, knob) => (knob.hasAttribute('multiple') ? value.join(' ') : String(value)),
    control(knob, ctx) {
      if (!knob.hasAttribute('multiple')) return segmented(optionsOf(knob), (v) => ctx.set(v));
      return pills(optionsOf(knob), (v) => {
        const now = ctx.value();
        ctx.set(now.includes(v) ? now.filter((x) => x !== v) : [...now, v]);
      });
    },
    sync(control, value, knob) {
      const multiple = knob.hasAttribute('multiple');
      syncPressed(control, (v) => (multiple ? value.includes(v) : v === value));
    },
    next(value, knob) {
      if (knob.hasAttribute('multiple')) return value;
      const values = optionsOf(knob).map((o) => o.value);
      return values[(values.indexOf(value) + 1) % values.length];
    },
  });

  registerKnobType('range', {
    parse(raw, knob) {
      const min = Number(knob.getAttribute('min') ?? 0);
      const max = Number(knob.getAttribute('max') ?? 100);
      const fallback = Number(knob.getAttribute('default') ?? min);
      const n = raw === null || raw === '' ? fallback : Number(raw);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    },
    format: (value) => String(value),
    control(knob, ctx) {
      const input = el('input', {
        type: 'range', min: knob.getAttribute('min') ?? 0, max: knob.getAttribute('max') ?? 100,
        step: knob.getAttribute('step') ?? 1, 'aria-label': knob.getAttribute('label') || knob.getAttribute('name'),
        oninput: (e) => ctx.set(Number(e.target.value)),
      });
      return el('span', { class: 'range' }, input, el('output', { 'aria-hidden': 'true' }));
    },
    sync(control, value, knob) {
      control.querySelector('input').value = String(value);
      control.querySelector('output').textContent = `${value}${knob.getAttribute('unit') || ''}`;
    },
    next(value, knob) {
      const min = Number(knob.getAttribute('min') ?? 0);
      const max = Number(knob.getAttribute('max') ?? 100);
      const step = Number(knob.getAttribute('step') ?? 1);
      const places = (String(step).split('.')[1] || '').length;
      return value + step > max ? min : Number((value + step).toFixed(places));
    },
  });

  registerKnobType('toggle', {
    parse(raw, knob) {
      if (raw === '1' || raw === 'on') return true;
      if (raw === '0' || raw === 'off') return false;
      return knob.getAttribute('default') === 'on';
    },
    format: (value) => (value ? '1' : '0'),
    attr: (value) => (value ? '' : null),
    prop: (value) => (value ? '1' : '0'),
    control(knob, ctx) {
      const label = knob.getAttribute('label') || knob.getAttribute('name');
      const key = knob.getAttribute('key');
      return el('button', {
        type: 'button', class: 'toggle', 'aria-pressed': 'false', 'aria-keyshortcuts': key || null,
        onclick: () => ctx.set(!ctx.value()),
      }, label, key ? cap(key) : null);
    },
    sync(control, value) { control.setAttribute('aria-pressed', String(!!value)); },
    next: (value) => !value,
  });

  /** A fixture knob's datasets: its <script type="application/json" data-value data-label> children. */
  function datasetsOf(knob) {
    return [...knob.querySelectorAll('script[type="application/json"]')]
      .filter((s) => s.getAttribute('data-value'))
      .map((s) => ({ value: s.getAttribute('data-value'), label: s.getAttribute('data-label') || s.getAttribute('data-value'), node: s }));
  }

  registerKnobType('fixture', {
    parse(raw, knob) {
      const values = datasetsOf(knob).map((d) => d.value);
      if (values.includes(raw)) return raw;
      const fallback = knob.getAttribute('default');
      return values.includes(fallback) ? fallback : values[0];
    },
    format: (value) => String(value),
    apply(stage, value, knob) {
      const property = knob.getAttribute('property');
      const set = datasetsOf(knob).find((d) => d.value === value);
      if (!property || !set) return;
      const target = knob.getAttribute('target');
      const nodes = target ? stage.frames.flatMap((f) => [...f.querySelectorAll(target)]) : stage.frames;
      for (const node of nodes) node[property] = JSON.parse(set.node.textContent);
    },
    control: (knob, ctx) => segmented(datasetsOf(knob), (v) => ctx.set(v)),
    sync: (control, value) => syncPressed(control, (v) => v === value),
    next(value, knob) {
      const values = datasetsOf(knob).map((d) => d.value);
      return values[(values.indexOf(value) + 1) % values.length];
    },
  });

  /* ── registration ────────────────────────────────────── */

  /**
   * Add a knob type. def: parse(raw, knob) → value (raw is the URL's string, or null for the default);
   * format(value, knob) → the URL's string; attr(value, knob) → an attribute value, or null to remove it
   * (default format); prop(value, knob) → a custom property's value before its unit (default attr);
   * apply(stage, value, knob) → anything else the type does to a stage, after attr and prop;
   * control(knob, ctx) → the control element, where ctx is { value(), set(value) }; sync(control, value, knob);
   * next(value, knob) → the value after the knob's shortcut key.
   */
  function registerKnobType(type, def) {
    for (const fn of ['parse', 'format', 'control', 'sync']) {
      if (typeof def[fn] !== 'function') throw new TypeError(`knob type "${type}" has no ${fn}()`);
    }
    knobTypes.set(type, def);
    registry.dispatchEvent(new Event('change'));
  }

  /**
   * Add an overlay. def: label (its button), key (optional shortcut), description (its button's title),
   * start(ctx) → a stop function, or { update(), stop(), key(event) → true when it handled the key }.
   * ctx: { bench, layer (a fixed, full-viewport element in the bench's shadow root, pointer-events none, hidden
   * from assistive technology), frames() (every frame on screen), stages() (every stage on screen),
   * roots() (every frame and every same-origin iframe document inside one, as { root, frame }),
   * rectOf(node) (an element's or text node's rect in the page's coordinates, through iframes),
   * announce(text) (the live region: say only what the user just did), signal (aborted on stop) }.
   */
  function registerOverlay(name, def) {
    if (typeof def.start !== 'function') throw new TypeError(`overlay "${name}" has no start()`);
    overlays.set(name, def);
    registry.dispatchEvent(new Event('change'));
  }

  /* ── styles of the bar, inside the bench's shadow root ── */

  const BAR_CSS = `
    :host { display: block;
      --_ink: var(--plan-bench-ink, var(--text, CanvasText));
      --_muted: var(--plan-bench-muted, var(--text-muted, GrayText));
      --_line: var(--plan-bench-line, var(--border, GrayText));
      --_raise: var(--plan-bench-raise, var(--surface-2, Canvas));
      --_panel: var(--plan-bench-panel, var(--surface, Canvas));
      --_accent: var(--plan-bench-accent, Highlight);
      --_accent-ink: var(--plan-bench-accent-ink, HighlightText);
      --_select: var(--plan-bench-select, var(--plan-bench-accent, Highlight));
      --_select-line: var(--plan-bench-select-line, var(--_select));
      --_pin: var(--plan-bench-pin, Mark);
      --_pin-ink: var(--plan-bench-pin-ink, MarkText);
      --_font: var(--plan-bench-font, var(--font, system-ui, sans-serif));
      --_mono: var(--plan-bench-mono, ui-monospace, monospace);
      --_size: var(--plan-bench-text, 0.8125rem); }
    :host([isolate]) .bar, :host([isolate]) slot[name="head"] { display: none; }
    /* Sticky to the top of the viewport, so every control is in reach wherever the page is scrolled. The layer above
       the stages and the overlays hides a tag that scrolls under it. Sticky needs no scrolling ancestor between the
       bench and the viewport: a page that wraps it in overflow: auto keeps the bar in that box instead. */
    .bar { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: center; margin: 0 0 16px; padding: 10px 0;
      position: sticky; top: 0; z-index: 2147483002; background: var(--_panel); border-bottom: 1px solid var(--_line);
      font: var(--_size)/1.4 var(--_font); color: var(--_muted); }
    .motion-note { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 16px; padding: 8px 12px;
      border: 1px solid var(--_line); border-radius: 10px; background: var(--_raise); color: var(--_ink); font: var(--_size)/1.4 var(--_font); }
    .motion-note[hidden] { display: none; }
    :host([isolate]) .motion-note { display: none; }
    .motion-note button { border: 1px solid var(--_line); border-radius: 8px; background: var(--_panel); }
    .grp { display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .grp[hidden] { display: none; }
    .grp > .name { white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; }
    .seg { display: inline-flex; flex-wrap: wrap; border: 1px solid var(--_line); border-radius: 8px; background: var(--_raise); }
    button { font: inherit; color: var(--_ink); border: 0; background: none; padding: 3px 10px; cursor: pointer;
      display: inline-flex; align-items: center; gap: 6px; }
    .seg button { border-left: 1px solid var(--_line); }
    .seg button:first-child { border-left: 0; border-radius: 7px 0 0 7px; }
    .seg button:last-child { border-radius: 0 7px 7px 0; }
    .seg button:only-child { border-radius: 7px; }
    button[aria-pressed="true"] { background: var(--_accent); color: var(--_accent-ink); }
    /* A set: separate pills with gaps, a check mark on each one in it. */
    .pills { display: inline-flex; flex-wrap: wrap; gap: 6px; }
    .pill { border: 1px solid var(--_line); border-radius: 999px; background: var(--_raise); }
    .pill .mark::before { content: "+"; display: inline-block; width: 1ch; text-align: center; }
    .pill[aria-pressed="true"] .mark::before { content: "\\2713"; }
    .pill[aria-pressed="true"] { border-color: var(--_accent); }
    .toggle, .act { border: 1px solid var(--_line); border-radius: 8px; background: var(--_raise); }
    .toggle[aria-pressed="true"] { border-color: var(--_accent); }
    /* The keyboard's place: a thin rounded ring outside the control with a real gap, an outline 2px out in the selection's
       edge color, so the bar shows through and nothing bleeds at a rounded corner (never stacked box-shadow spreads).
       Forced colors keep the outline. A pressed (filled) control shows it as well. */
    button:focus-visible, select:focus-visible, input:focus-visible, a:focus-visible {
      outline: 2px solid var(--_select-line); outline-offset: 2px; position: relative; z-index: 1; }
    .seg button:focus-visible { border-radius: 7px; }
    .pill:focus-visible, .toggle:focus-visible, .act:focus-visible { border-radius: 999px; }
    .toggle:focus-visible, .act:focus-visible { border-radius: 8px; }
    select { font: inherit; color: var(--_ink); background: var(--_raise); border: 1px solid var(--_line); border-radius: 8px; padding: 2px 6px; }
    select:disabled { opacity: 0.6; }
    /* A key hint is a cap, in the color of whatever it sits in. */
    kbd { font: inherit; font-family: var(--_mono); line-height: 1.25; padding: 0 4px; border-radius: 4px;
      border: 1px solid color-mix(in srgb, currentColor 45%, transparent); }
    .range { display: inline-flex; align-items: center; gap: 6px; }
    .range input { accent-color: var(--_accent); }
    .range output { color: var(--_ink); font-variant-numeric: tabular-nums; min-width: 4ch; }
    .missing { margin: 0; padding: 24px; font: var(--_size)/1.5 var(--_font); color: var(--_muted); }
    .missing a { color: var(--_accent); }
    .back { position: fixed; top: 8px; right: 8px; z-index: 2147483001; display: inline-flex; align-items: center; gap: 6px;
      padding: 3px 10px; border-radius: 8px; border: 1px solid var(--_line); background: var(--_raise); color: var(--_ink);
      font: var(--_size)/1.4 var(--_font); text-decoration: none; }
    .back[hidden] { display: none; }
    /* The live region is pinned to the top corner with no margin: left at its place after the stages, its 1px and
       a paragraph's margins stood below an isolated stage and made the page taller than the viewport. */
    .sr { position: absolute; top: 0; left: 0; margin: 0; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .layer { position: fixed; inset: 0; pointer-events: none; z-index: 2147483000; font: var(--_size)/1.3 var(--_font); }
    .layer:empty { display: none; }
    .g { position: absolute; }
    .g.h { left: 0; right: 0; height: 0; border-top: 1px solid var(--_c); }
    .g.v { top: 0; bottom: 0; width: 0; border-left: 1px solid var(--_c); }
    .g.mid { border-top-style: dashed; border-left-style: dashed; }
    .g.x { border-top-style: dotted; }
    .box { position: absolute; outline: 1px solid var(--_c); background: color-mix(in srgb, var(--_c) 8%, transparent); }
    .tag { position: absolute; white-space: nowrap; padding: 1px 6px; border-radius: 4px; background: var(--_c); color: var(--_c-ink);
      font-variant-numeric: tabular-nums; }
    .hover { --_c: var(--_accent); --_c-ink: var(--_accent-ink); }
    .pin { --_c: var(--_pin); --_c-ink: var(--_pin-ink); }
    .span { position: absolute; height: 0; border-top: 1px dotted var(--_pin); }
  `;

  /* ── <plan-variant>, <plan-knob> ─────────────────────── */

  /* Read by attribute, never by a getter: markup inserted with innerHTML connects the bench before its children upgrade. */
  const keyOf = (variant) => variant.getAttribute('key') || '';
  const labelOf = (variant) => variant.getAttribute('label') || keyOf(variant);
  const nameOf = (knob) => knob.getAttribute('name') || '';
  const typeOf = (knob) => knob.getAttribute('type') || 'choice';

  class PlanVariant extends HTMLElement {}
  class PlanKnob extends HTMLElement {}

  /* ── <plan-stage> ────────────────────────────────────── */

  class PlanStage extends HTMLElement {
    static observedAttributes = ['label', 'height', 'isolated'];

    connectedCallback() { this._render(); }

    attributeChangedCallback() { if (this._built) this._render(); }

    /**
     * Move the stage's content into its first frame, under a caption. Runs once, when the stage first connects or a
     * bench first reaches it; content appended later is moved into the first frame as it arrives.
     */
    _build() {
      if (this._built) return;
      this._built = true;
      const content = [...this.childNodes];
      this._cap = el('div', { class: 'plan-stage-cap' }, el('span', { class: 'plan-stage-label' }),
        el('a', { class: 'plan-stage-isolate', text: 'Isolate' }));
      this._box = el('div', { class: 'plan-stage-frames' });
      const first = el('div', { class: 'plan-frame' });
      first.append(...content);
      this._box.append(first);
      this.append(this._cap, this._box);
      new MutationObserver(() => {
        const stray = [...this.childNodes].filter((n) => n !== this._cap && n !== this._box);
        if (stray.length) this._box.firstElementChild.append(...stray);
      }).observe(this, { childList: true });
    }

    /** The stage's frames: one, or two in compare. */
    get frames() { this._build(); return [...this._box.children]; }

    _render() {
      this._build();
      const label = this.getAttribute('label') || '';
      if (label) this.id = slug(label);
      this._cap.hidden = !label;
      this._cap.querySelector('.plan-stage-label').textContent = label;
      const link = this._cap.querySelector('a');
      link.setAttribute('aria-label', `Isolate ${label}`);
      link.href = this.isolateHref();
      const height = Number(this.getAttribute('height'));
      for (const f of this.frames) f.style.height = height && !this.hasAttribute('isolated') ? `${height}px` : '';
    }

    /** This page's URL showing this stage alone. */
    isolateHref() {
      const url = new URL(location.href);
      url.searchParams.set('state', slug(this.getAttribute('label') || ''));
      url.hash = '';
      return url.href;
    }

    /**
     * Show these variants, one frame each: [{ key, props, attrs, target }], one or two. A second frame starts as a
     * copy of the first's content; a page that draws per variant, or holds state a copy loses, redraws it on
     * plan-bench-change.
     */
    _showVariants(list) {
      const frames = this.frames;
      for (const frame of frames) unvary(frame);
      while (frames.length < list.length) {
        const copy = el('div', { class: 'plan-frame' });
        copy.append(...[...frames[0].childNodes].map((n) => n.cloneNode(true)));
        if (copy.querySelector('canvas, iframe')) {
          console.warn(`plan-bench: compare copied a canvas or iframe in "${this.getAttribute('label') || 'a stage'}" without its `
            + 'pixels or document; redraw each stage.frames element on plan-bench-change');
        }
        this._box.append(copy);
        frames.push(copy);
      }
      while (frames.length > list.length) frames.pop().remove();
      list.forEach((v, i) => {
        const frame = frames[i];
        frame._props = [];
        frame._attrs = [];
        if (v.key) frame.dataset.variant = v.key;
        else delete frame.dataset.variant;
        for (const [name, value] of v.props || []) { frame.style.setProperty(name, value); frame._props.push(name); }
        const targets = v.attrs && v.attrs.length ? (v.target ? [...frame.querySelectorAll(v.target)] : [...frame.children]) : [];
        for (const node of targets) {
          for (const [name, value] of v.attrs) {
            frame._attrs.push([node, name, node.getAttribute(name)]);
            node.setAttribute(name, value);
          }
        }
      });
      this.toggleAttribute('compare', list.length > 1);
      this._render();
    }

    /** Mount every frame's content again, so entrance motion plays. */
    replay() {
      for (const f of this.frames) unvary(f);
      for (const f of this.frames) f.replaceChildren(...[...f.childNodes].map((n) => n.cloneNode(true)));
    }
  }

  /* ── <plan-bench> ────────────────────────────────────── */

  class PlanBench extends HTMLElement {
    static observedAttributes = ['widths', 'overlays', 'isolate'];

    constructor() {
      super();
      const root = this.attachShadow({ mode: 'open' });
      const style = el('style', { text: BAR_CSS });
      this._bar = el('div', { class: 'bar', part: 'bar', role: 'group' });
      this._missing = el('p', { class: 'missing', hidden: true });
      this._back = el('a', { class: 'back', hidden: true, 'aria-keyshortcuts': 'Escape', onclick: (e) => { e.preventDefault(); this.set({ isolate: null }); } },
        'Every state', cap('Esc'));
      this._note = el('p', { class: 'motion-note', role: 'status', hidden: true }, el('span', { text: 'Your system asks for reduced motion, so this page may hide some motion.' }),
        el('button', { type: 'button', 'aria-keyshortcuts': 'p', onclick: () => this.set({ motion: 'preview' }) }, 'Preview it', cap('p')));
      this._live = el('p', { class: 'sr', 'aria-live': 'polite' });
      this._layer = el('div', { class: 'layer', part: 'layer', 'aria-hidden': 'true' });
      root.append(style, el('slot', { name: 'head' }), this._bar, this._note, this._missing, this._back, el('slot'), this._layer, this._live);
      this._running = new Map();
      this._state = null;
      this._onKey = (e) => this._key(e);
      this._onRegistry = () => { if (this.isConnected) this.refresh(); };
      this._onScroll = () => this._schedule();
      this._reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
      this._darkQuery = matchMedia('(prefers-color-scheme: dark)');
      this._onSystem = () => { if (this._state) this._apply([]); };
      root.addEventListener('slotchange', () => this.refresh());
      this.addEventListener('slotchange', () => this.refresh());
    }

    connectedCallback() {
      benches.push(this);
      document.addEventListener('keydown', this._onKey);
      registry.addEventListener('change', this._onRegistry);
      window.addEventListener('scroll', this._onScroll, true);
      window.addEventListener('resize', this._onScroll);
      this._reducedQuery.addEventListener('change', this._onSystem);
      this._darkQuery.addEventListener('change', this._onSystem);
      this._state = this._read();
      // The sticky bar covers the top of the viewport: tell the page how far, so an anchor or an Isolate jump
      // lands below it (scroll-padding-top on the root), and give the page's own value back when the bench goes.
      const root = document.documentElement;
      this._scrollPadding = root.style.scrollPaddingTop;
      this._barWatch = new ResizeObserver(() => { root.style.scrollPaddingTop = `${Math.ceil(this._bar.getBoundingClientRect().height)}px`; });
      this._barWatch.observe(this._bar);
      this.refresh();
    }

    disconnectedCallback() {
      if (this._barWatch) {
        this._barWatch.disconnect();
        this._barWatch = null;
        document.documentElement.style.scrollPaddingTop = this._scrollPadding || '';
      }
      benches.splice(benches.indexOf(this), 1);
      document.removeEventListener('keydown', this._onKey);
      registry.removeEventListener('change', this._onRegistry);
      window.removeEventListener('scroll', this._onScroll, true);
      window.removeEventListener('resize', this._onScroll);
      this._reducedQuery.removeEventListener('change', this._onSystem);
      this._darkQuery.removeEventListener('change', this._onSystem);
      for (const name of [...this._running.keys()]) this._stopOverlay(name);
      this._watchFrames();
    }

    attributeChangedCallback(name, old, value) {
      if (!this._state || this._reflecting || old === value) return;
      if (name === 'isolate') {
        if ((value || null) === this._state.isolate) return;
        this._state.isolate = value || null;
        this._apply(['isolate']);
      } else {
        this.refresh();
      }
    }

    /* The declared parts, found through slots. */
    get variants() { return findAll(this, 'plan-variant').filter((v) => v.getAttribute('key')); }
    get knobs() {
      return findAll(this, 'plan-knob').filter((k) => {
        const name = k.getAttribute('name');
        if (!name) return false;
        if (RESERVED.includes(name)) { refuse(k, `a knob may not be named "${name}", which the bench keeps in the URL`); return false; }
        const attr = k.getAttribute('attr');
        if (attr && !k.getAttribute('target') && STAGE_ATTRS.includes(attr)) {
          refuse(k, `knob "${name}" may not set "${attr}", an attribute the stage owns`);
          return false;
        }
        if (!knobTypes.has(typeOf(k))) return false;
        return true;
      });
    }
    get stages() { return findAll(this, 'plan-stage').filter((s) => s instanceof PlanStage); }

    /** The widths offered beside Fill: the bench's and every stage's, ascending. */
    get widthOptions() {
      const all = [this.getAttribute('widths'), ...this.stages.map((s) => s.getAttribute('widths'))]
        .flatMap(words).map(Number).filter((n) => n > 0);
      return [...new Set(all)].sort((a, b) => a - b);
    }

    get overlayNames() {
      return words(this.getAttribute('overlays') ?? DEFAULT_OVERLAYS).filter((n) => overlays.has(n));
    }

    /** A copy of every setting. */
    get state() {
      const s = this._state;
      return s && { ...s, knobs: { ...s.knobs }, overlays: [...s.overlays] };
    }

    /** True when this bench owns the URL and the keys. */
    get _owner() { return benches[0] === this; }

    /** True when a knob applies to the variants on show: it has no when, or when names one of them. */
    _applies(knob) {
      const when = words(knob.getAttribute('when'));
      return !when.length || when.includes(this._state.variant) || when.includes(this._state.compare);
    }

    /** Change settings, as a user would: set({ variant: 'b', knobs: { size: 18 } }). */
    set(partial) {
      const s = this._state;
      const changed = [];
      for (const [k, v] of Object.entries(partial)) {
        if (k === 'knobs') { Object.assign(s.knobs, v); changed.push(...Object.keys(v)); }
        else if (k === 'overlays') { s.overlays = new Set(v); changed.push(k); }
        else { s[k] = v; changed.push(k); }
      }
      this._normalize();
      this._apply(changed);
    }

    /** Mount every stage's content again, so entrance motion plays. */
    replay() {
      for (const st of this.stages) st.replay();
      this._apply(['replay']);
    }

    /** Re-read the declared variants, knobs, stages, widths and overlays, then redraw. */
    refresh() {
      if (!this._state) return;
      this._normalize();
      this._buildBar();
      this._apply([]);
    }

    /* ── state ── */

    _read() {
      const q = this._owner ? new URLSearchParams(location.search) : new URLSearchParams();
      const theme = q.get('theme');
      const width = Number(q.get('width'));
      return {
        variant: q.get('variant'),
        compare: q.get('compare'),
        theme: theme === 'light' || theme === 'dark' ? theme : 'system',
        motion: ['reduce', 'off', 'preview'].includes(q.get('motion')) ? q.get('motion') : 'system',
        width: width > 0 ? width : 'fill',
        isolate: this.getAttribute('isolate') || q.get('state') || null,
        knobs: Object.fromEntries([...q.entries()].filter(([k]) => !RESERVED.includes(k))),
        raw: true,
        overlays: new Set((q.get('overlays') || '').split(',').filter(Boolean)),
      };
    }

    /** Bring every setting inside what the page declares: a knob's raw URL string becomes its value. */
    _normalize() {
      const s = this._state;
      const keys = this.variants.map((v) => keyOf(v));
      const preferred = this.variants.find((v) => v.hasAttribute('default'));
      if (!keys.includes(s.variant)) s.variant = keys.length ? (preferred ? keyOf(preferred) : keys[0]) : null;
      if (!keys.includes(s.compare) || s.compare === s.variant || keys.length < 2) s.compare = null;
      if (s.width !== 'fill' && !this.widthOptions.includes(s.width)) s.width = 'fill';
      const knobs = {};
      for (const k of this.knobs) {
        const type = knobTypes.get(typeOf(k));
        const v = s.knobs[nameOf(k)];
        knobs[nameOf(k)] = s.raw || v === undefined ? type.parse(v === undefined ? null : String(v), k) : type.parse(type.format(v, k), k);
      }
      s.knobs = knobs;
      s.raw = false;
      for (const name of [...s.overlays]) if (!this.overlayNames.includes(name) && overlays.has(name)) s.overlays.delete(name);
    }

    _defaultOf(knob) { return knobTypes.get(typeOf(knob)).parse(null, knob); }

    /** This page's URL with no stage isolated. */
    _everyStateHref() {
      const back = new URL(location.href);
      back.searchParams.delete('state');
      back.hash = '';
      return back.href;
    }

    _writeUrl() {
      if (!this._owner) return;
      const s = this._state;
      const url = new URL(location.href);
      const q = url.searchParams;
      for (const k of [...RESERVED.filter((k) => k !== 'state'), ...this.knobs.map((k) => nameOf(k))]) q.delete(k);
      const preferred = this.variants.find((v) => v.hasAttribute('default'));
      const firstKey = preferred ? keyOf(preferred) : (this.variants[0] && keyOf(this.variants[0]));
      if (s.variant && s.variant !== firstKey) q.set('variant', s.variant);
      if (s.compare) q.set('compare', s.compare);
      if (s.theme !== 'system') q.set('theme', s.theme);
      if (s.motion !== 'system') q.set('motion', s.motion);
      if (s.width !== 'fill') q.set('width', String(s.width));
      for (const k of this.knobs) {
        const type = knobTypes.get(typeOf(k));
        const v = type.format(s.knobs[nameOf(k)], k);
        if (v !== type.format(this._defaultOf(k), k)) q.set(nameOf(k), v);
      }
      const shown = [...s.overlays].filter((n) => this.overlayNames.includes(n));
      if (shown.length) q.set('overlays', shown.join(','));
      if (s.isolate) q.set('state', s.isolate);
      else q.delete('state');
      if (url.href !== location.href) history.replaceState(history.state, '', url.href);
    }

    /* ── the bar ── */

    _group(name, label, control, shortcut) {
      const id = `plan-bench-${name}`;
      return el('div', { class: 'grp', role: 'group', 'aria-labelledby': id, 'data-group': name },
        el('span', { class: 'name', id }, label, shortcut ? cap(shortcut) : null),
        control);
    }

    _buildBar() {
      const bar = this._bar;
      const focused = this.shadowRoot.activeElement;
      const focusKey = focused && focused.closest('[data-group]') ? [focused.closest('[data-group]').dataset.group, focused.dataset.value] : null;
      bar.replaceChildren();
      bar.setAttribute('aria-label', this.getAttribute('label') || 'Bench controls');
      this._controls = [];
      const variants = this.variants;

      if (variants.length > 1) {
        const items = variants.map((v, i) => ({ value: keyOf(v), label: labelOf(v), shortcut: i < 9 ? String(i + 1) : null }));
        const seg = segmented(items, (key) => this.set({ variant: key }));
        bar.append(this._group('variant', 'Variant', seg));
        this._controls.push(() => syncPressed(seg, (v) => v === this._state.variant));

        const toggle = el('button', { type: 'button', class: 'toggle', 'aria-pressed': 'false', 'aria-keyshortcuts': 'c',
          onclick: () => this._toggleCompare() }, 'Side by side', cap('c'));
        const pick = el('select', { 'aria-label': 'Compare with', onchange: (e) => this.set({ compare: e.target.value }) },
          ...variants.map((v) => el('option', { value: keyOf(v), text: labelOf(v) })));
        bar.append(this._group('compare', 'Compare', el('span', { class: 'grp' }, toggle, pick)));
        this._controls.push(() => {
          const s = this._state;
          toggle.setAttribute('aria-pressed', String(!!s.compare));
          for (const o of pick.options) o.disabled = o.value === s.variant;
          pick.value = s.compare || this._nextVariant();
          pick.disabled = !s.compare;
        });
      }

      for (const knob of this.knobs) {
        const type = knobTypes.get(typeOf(knob));
        const name = nameOf(knob);
        const control = type.control(knob, { value: () => this._state.knobs[name], set: (v) => this.set({ knobs: { [name]: v } }) });
        const label = knob.getAttribute('label') || name;
        const grp = typeOf(knob) === 'toggle' ? el('div', { class: 'grp', 'data-group': `knob-${name}` }, control)
          : this._group(`knob-${name}`, label, control, knob.getAttribute('key'));
        bar.append(grp);
        this._controls.push(() => {
          grp.hidden = !this._applies(knob);
          type.sync(control, this._state.knobs[name], knob);
        });
      }

      const scheme = segmented([{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }],
        (v) => this.set({ theme: v }));
      bar.append(this._group('scheme', 'Scheme', scheme, 's'));
      this._controls.push(() => syncPressed(scheme, (v) => v === this._state.theme));

      const motion = segmented([{ value: 'system', label: 'System' }, { value: 'reduce', label: 'Reduced' }, { value: 'off', label: 'Off' },
        { value: 'preview', label: 'Preview', shortcut: 'p' }],
        (v) => this.set({ motion: v }));
      /* m cycles Motion unless a knob or an overlay on this page takes m, as p gives way to them too. */
      const mTaken = this.knobs.some((k) => k.getAttribute('key') === 'm') || this.overlayNames.some((n) => overlays.get(n).key === 'm');
      bar.append(this._group('motion', 'Motion', motion, mTaken ? null : 'm'));
      this._controls.push(() => syncPressed(motion, (v) => v === this._state.motion));

      const widths = this.widthOptions;
      if (widths.length) {
        const seg = segmented([{ value: 'fill', label: 'Fill' }, ...widths.map((w) => ({ value: String(w), label: `${w} px` }))],
          (v) => this.set({ width: v === 'fill' ? 'fill' : Number(v) }));
        bar.append(this._group('width', 'Width', seg));
        this._controls.push(() => syncPressed(seg, (v) => v === String(this._state.width)));
      }

      bar.append(el('button', { type: 'button', class: 'act', onclick: () => this.replay() }, 'Replay'));

      const names = this.overlayNames;
      if (names.length) {
        const items = names.map((n) => ({ value: n, label: overlays.get(n).label || n, shortcut: overlays.get(n).key || null }));
        const seg = segmented(items, (n) => this._toggleOverlay(n));
        names.forEach((n, i) => { const d = overlays.get(n).description; if (d) seg.children[i].title = d; });
        bar.append(this._group('overlays', 'Overlays', seg));
        this._controls.push(() => syncPressed(seg, (v) => this._state.overlays.has(v)));
      }

      if (focusKey) {
        const again = [...bar.querySelectorAll(`[data-group="${focusKey[0]}"] button, [data-group="${focusKey[0]}"] select, [data-group="${focusKey[0]}"] input`)]
          .find((b) => !focusKey[1] || b.dataset.value === focusKey[1]);
        if (again) again.focus();
      }
    }

    _nextVariant() {
      const keys = this.variants.map((v) => keyOf(v));
      return keys[(keys.indexOf(this._state.variant) + 1) % keys.length];
    }

    _toggleCompare() {
      this.set({ compare: this._state.compare ? null : this._nextVariant() });
    }

    _toggleOverlay(name) {
      const next = new Set(this._state.overlays);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      this.set({ overlays: [...next] });
    }

    /* ── applying the state to the page ── */

    /** The scheme in force: the one pinned, or the system's. */
    _scheme() {
      const t = this._state && this._state.theme;
      return t === 'light' || t === 'dark' ? t : (this._darkQuery.matches ? 'dark' : 'light');
    }

    _apply(changed) {
      const s = this._state;
      const root = document.documentElement;
      if (s.theme === 'system') delete root.dataset.theme;
      else root.dataset.theme = s.theme;
      if (s.motion === 'system') delete root.dataset.motion;
      else root.dataset.motion = s.motion;
      this.style.setProperty('--plan-stage-width', s.width === 'fill' ? 'auto' : `${s.width}px`);

      const byKey = new Map(this.variants.map((v) => [keyOf(v), {
        key: keyOf(v), attrs: parseAttrs(v.getAttribute('attrs')), target: v.getAttribute('target'),
        props: [...parseProps(v.getAttribute('props')), ...parseProps(v.getAttribute(`props-${this._scheme()}`))],
      }]));
      const shown = [s.variant, s.compare].filter(Boolean).map((key) => byKey.get(key));
      const knobs = this.knobs;
      const stages = this.stages;
      for (const stage of stages) {
        stage._showVariants(shown.length ? shown : [{ key: null }]);
        for (const knob of knobs) this._applyKnob(stage, knob, s.knobs[nameOf(knob)]);
      }

      let found = 0;
      for (const stage of stages) {
        const alone = !!s.isolate && slug(stage.getAttribute('label') || '') === s.isolate;
        if (alone) found += 1;
        stage.hidden = !!s.isolate && !alone;
        stage.toggleAttribute('isolated', alone);
      }
      this._reflecting = true;
      if (!s.isolate) this.removeAttribute('isolate');
      else if (this.getAttribute('isolate') !== s.isolate) this.setAttribute('isolate', s.isolate);
      this._reflecting = false;
      this._missing.hidden = !s.isolate || found > 0 || !stages.length;
      if (!this._missing.hidden) {
        this._missing.replaceChildren(el('span', { text: `No state named "${s.isolate}".` }), ' ',
          el('a', { href: this._everyStateHref(), text: 'Show every state' }));
      }
      this._note.hidden = !this._reducedQuery.matches || s.motion === 'preview' || s.motion === 'off' || !!s.isolate;
      this._back.hidden = !(s.isolate && found > 0);
      this._back.href = this._everyStateHref();

      this._writeUrl();
      for (const stage of stages) stage._render();
      for (const sync of this._controls || []) sync();
      /* The page redraws its frames on the event first, so the overlays measure what it drew. */
      this.dispatchEvent(new CustomEvent('plan-bench-change', { bubbles: true, composed: true, detail: { state: this.state, changed } }));
      this._syncOverlays();
    }

    _applyKnob(stage, knob, value) {
      const type = knobTypes.get(typeOf(knob));
      const attr = knob.getAttribute('attr');
      if (attr) {
        const v = (type.attr || type.format)(value, knob);
        const targets = knob.getAttribute('target')
          ? stage.frames.flatMap((f) => [...f.querySelectorAll(knob.getAttribute('target'))]) : [stage];
        for (const t of targets) {
          if (v === null || v === undefined) t.removeAttribute(attr);
          else t.setAttribute(attr, v);
        }
      }
      const prop = knob.getAttribute('prop');
      if (prop) {
        const v = (type.prop || type.attr || type.format)(value, knob);
        stage.style.setProperty(prop, `${v}${knob.getAttribute('unit') || ''}`);
      }
      if (type.apply) type.apply(stage, value, knob);
    }

    /* ── overlays ── */

    /** Every frame on screen. */
    _frames() { return this.stages.filter((s) => !s.hidden).flatMap((s) => s.frames); }

    _syncOverlays() {
      const want = [...this._state.overlays].filter((n) => this.overlayNames.includes(n));
      for (const name of [...this._running.keys()]) if (!want.includes(name)) this._stopOverlay(name);
      for (const name of want) {
        if (!this._running.has(name)) this._startOverlay(name);
        else this._running.get(name).update();
      }
      this._watchFrames();
    }

    /**
     * While an overlay runs, redraw it when a frame's content or size changes, when an iframe in one loads or
     * scrolls, and when the fonts arrive: a page that draws asynchronously, a component rendering late.
     */
    _watchFrames() {
      if (this._watching) { this._watching.abort.abort(); this._watching.mo.disconnect(); this._watching.ro.disconnect(); this._watching = null; }
      if (!this._running.size) return;
      const mo = new MutationObserver(() => this._schedule());
      const ro = new ResizeObserver(() => this._schedule());
      const abort = new AbortController();
      for (const frame of this._frames()) {
        mo.observe(frame, { childList: true, subtree: true, characterData: true });
        ro.observe(frame);
        for (const child of frame.children) ro.observe(child);
        for (const iframe of frame.querySelectorAll('iframe')) iframe.addEventListener('load', () => this._schedule(), { signal: abort.signal });
        for (const doc of framedDocs(frame)) doc.addEventListener('scroll', () => this._schedule(), { capture: true, signal: abort.signal });
      }
      this._watching = { mo, ro, abort };
      document.fonts.ready.then(() => this._schedule());
    }

    _startOverlay(name) {
      const abort = new AbortController();
      const layer = el('div', { 'data-overlay': name });
      this._layer.append(layer);
      const ctx = {
        bench: this, layer, signal: abort.signal, rectOf,
        frames: () => this._frames(),
        stages: () => this.stages.filter((s) => !s.hidden),
        roots: () => this._frames().flatMap((frame) => [{ root: frame, frame }, ...framedDocs(frame).map((d) => ({ root: d.documentElement, frame }))]),
        announce: (text) => { this._live.textContent = text; },
      };
      const made = overlays.get(name).start(ctx);
      const handle = typeof made === 'function' ? { stop: made } : (made || {});
      this._running.set(name, {
        update: () => handle.update && handle.update(),
        key: (e) => !!(handle.key && handle.key(e)),
        stop: () => { abort.abort(); if (handle.stop) handle.stop(); layer.remove(); },
      });
      this._running.get(name).update();
    }

    _stopOverlay(name) {
      const run = this._running.get(name);
      this._running.delete(name);
      if (run) run.stop();
    }

    /** Redraw the overlays once per frame while the page scrolls or resizes. */
    _schedule() {
      if (!this._running.size || this._pending) return;
      this._pending = requestAnimationFrame(() => {
        this._pending = 0;
        for (const run of this._running.values()) run.update();
      });
    }

    /* ── keys ── */

    _key(e) {
      if (!this._owner || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const path = e.composedPath();
      for (const run of this._running.values()) {
        if (run.key(e)) { e.preventDefault(); return; }
      }
      if (e.key === 'Escape' && !this._back.hidden) { this.set({ isolate: null }); e.preventDefault(); return; }
      if (typing(path) || e.shiftKey) return;
      if (path.some((n) => isEl(n) && n.localName === 'plan-stage')) return;
      const s = this._state;
      const variants = this.variants;
      if (/^[1-9]$/.test(e.key) && variants.length > 1) {
        const v = variants[Number(e.key) - 1];
        if (!v) return;
        this.set({ variant: keyOf(v) });
      } else if (e.key === 'c' && variants.length > 1) {
        this._toggleCompare();
      } else if (e.key === 's') {
        const order = ['system', 'light', 'dark'];
        this.set({ theme: order[(order.indexOf(s.theme) + 1) % order.length] });
      } else {
        const knob = this.knobs.find((k) => k.getAttribute('key') === e.key && this._applies(k));
        const overlay = this.overlayNames.find((n) => overlays.get(n).key === e.key);
        if (knob) {
          const type = knobTypes.get(typeOf(knob));
          if (!type.next) return;
          this.set({ knobs: { [nameOf(knob)]: type.next(s.knobs[nameOf(knob)], knob) } });
        } else if (overlay) {
          this._toggleOverlay(overlay);
        } else if (e.key === 'm') {
          const order = ['system', 'reduce', 'off', 'preview'];
          this.set({ motion: order[(order.indexOf(s.motion) + 1) % order.length] });
        } else if (e.key === 'p') {
          this.set({ motion: s.motion === 'preview' ? 'system' : 'preview' });
        } else {
          return;
        }
      }
      e.preventDefault();
    }
  }

  /* ── the rulers ──────────────────────────────────────── */

  /** "6", "6 13" or "6 13 4 2", as CSS writes padding. */
  function padText([t, r, b, l]) {
    if (t === r && r === b && b === l) return `${t}`;
    if (t === b && r === l) return `${t} ${r}`;
    return `${t} ${r} ${b} ${l}`;
  }

  /* Canvas rounds ink bounds to whole pixels at small sizes, so text is measured at ten times its size. */
  const SCALE = 10;
  let pen = null;

  /** A text run's font and ink metrics: ascent and descent (the content area), cap height and x-height. */
  function inkOf(text) {
    const s = styleOf(text.parentElement);
    const size = parseFloat(s.fontSize);
    pen = pen || document.createElement('canvas').getContext('2d');
    pen.font = `${s.fontStyle} ${s.fontWeight} ${size * SCALE}px ${s.fontFamily}`;
    const run = pen.measureText(text.textContent.trim() || 'H');
    return {
      family: s.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, ''),
      size: round(size),
      ascent: run.fontBoundingBoxAscent / SCALE,
      descent: run.fontBoundingBoxDescent / SCALE,
      cap: pen.measureText('H').actualBoundingBoxAscent / SCALE,
      x: pen.measureText('x').actualBoundingBoxAscent / SCALE,
    };
  }

  /** The text node of el's own whose glyphs are under the point, in el's own coordinates, or null. */
  function textAt(node, x, y) {
    for (const child of node.childNodes) {
      if (!isText(child) || !child.textContent.trim()) continue;
      const range = node.ownerDocument.createRange();
      range.selectNodeContents(child);
      for (const r of range.getClientRects()) if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return child;
    }
    return null;
  }

  /** What the rulers measure about a target: its rect, offset in its frame, padding, overflow, and a text run's ink. */
  function measure(node, frame) {
    const r = rectOf(node);
    const fr = rectOf(frame);
    const fs = styleOf(frame);
    const m = {
      rect: r,
      width: round(r.width), height: round(r.height),
      x: round(r.left - fr.left - (parseFloat(fs.borderLeftWidth) || 0)),
      y: round(r.top - fr.top - (parseFloat(fs.borderTopWidth) || 0)),
      midX: r.left + r.width / 2,
      midY: r.top + r.height / 2,
    };
    if (isText(node)) {
      const ink = inkOf(node);
      m.ink = ink;
      m.baseline = r.top + ink.ascent;
      m.capTop = m.baseline - ink.cap;
      m.xTop = m.baseline - ink.x;
      /* A text run's optical center is its cap height's: what a label is centered by. */
      m.textMidY = m.baseline - ink.cap / 2;
    } else {
      const s = styleOf(node);
      m.padding = ['Top', 'Right', 'Bottom', 'Left'].map((side) => round(parseFloat(s[`padding${side}`]) || 0));
      m.overflowX = Math.max(0, node.scrollWidth - node.clientWidth);
      m.overflowY = Math.max(0, node.scrollHeight - node.clientHeight);
      m.textMidY = m.midY;
    }
    return m;
  }

  /** The readout of one target. */
  function describe(m, name) {
    const lead = name ? `${name} · ` : '';
    if (m.ink) {
      return `${lead}text · ${m.ink.family} ${m.ink.size}px · cap ${round(m.ink.cap)} · x ${round(m.ink.x)} · baseline at ${m.x}, ${round(m.y + m.ink.ascent)}`;
    }
    const over = [m.overflowX > 1 ? `${round(m.overflowX)} across` : '', m.overflowY > 1 ? `${round(m.overflowY)} down` : ''].filter(Boolean);
    return `${lead}${m.width} × ${m.height} · padding ${padText(m.padding)} · at ${m.x}, ${m.y}${over.length ? ` · overflows ${over.join(', ')}` : ''}`;
  }

  /** True when rect a contains rect b. */
  const within = (a, b) => b.left >= a.left - 0.5 && b.right <= a.right + 0.5 && b.top >= a.top - 0.5 && b.bottom <= a.bottom + 0.5;

  /**
   * Stack the tags in one column above the topmost box they measure, each keeping its own left, or below the lowest
   * box when there is no room above (below the sticky bar, whose bottom is `floor`): a tag never covers a pinned or
   * hovered box, another tag, or the bar.
   */
  function stack(tags, boxes, floor = 0) {
    if (!tags.length) return;
    if (!boxes.length) return;
    const gap = 2;
    const heights = tags.map((t) => t.getBoundingClientRect().height);
    const top = Math.min(...boxes.map((r) => r.top));
    const bottom = Math.max(...boxes.map((r) => r.bottom));
    const need = heights.reduce((sum, h) => sum + h + gap, 0);
    if (top - need >= floor) {
      let cursor = top - gap;
      tags.forEach((tag, i) => { cursor -= heights[i]; tag.style.top = `${cursor}px`; cursor -= gap; });
    } else {
      let cursor = bottom + gap;
      tags.forEach((tag, i) => { tag.style.top = `${cursor}px`; cursor += heights[i] + gap; });
    }
  }

  registerOverlay('rulers', {
    label: 'Rulers',
    key: 'r',
    description: 'Guides for the element or text run under the pointer or in focus: edges and midlines with size, padding, '
      + 'offset and overflow, or a run\'s baseline, x-height and cap height. Click (or p) pins it; pin a second to '
      + 'measure between them. Alt+click clicks through. Shift and an arrow walks the tree; Escape clears.',
    start(ctx) {
      let hover = null;
      let a = null;
      let b = null;
      const frameOf = (node) => ctx.frames().find((f) => f !== node && holds(f, node)) || null;
      /** The deepest element under an event, or the text run of its own under the pointer. */
      const targetOf = (e) => {
        const node = e.composedPath().find(isEl) || null;
        if (!node) return null;
        const run = e.clientX !== undefined ? textAt(node, e.clientX, e.clientY) : null;
        return run || node;
      };
      const hooked = new WeakSet();
      function hook(doc) {
        if (hooked.has(doc)) return;
        hooked.add(doc);
        const opts = { capture: true, signal: ctx.signal };
        doc.addEventListener('pointermove', (e) => {
          const t = targetOf(e);
          const next = t && frameOf(t) ? t : null;
          if (next !== hover) { hover = next; draw(); }
        }, opts);
        doc.addEventListener('focusin', (e) => {
          const t = e.composedPath().find(isEl);
          if (t && frameOf(t)) { hover = t; draw(); }
        }, opts);
        doc.addEventListener('click', (e) => {
          if (e.altKey) return;
          const t = targetOf(e);
          if (!t || !frameOf(t)) return;
          e.preventDefault();
          e.stopPropagation();
          pick(t);
        }, opts);
      }
      hook(document);

      function pick(t) {
        if (!a) a = t;
        else if (t === a) { a = null; b = null; }
        else b = t;
        const said = draw();
        ctx.announce(a ? said.filter((line) => !line.startsWith('hover:')).join('. ') : 'Pins cleared');
      }

      /** The targets under a node, in order: a shadow root's children first, then its own elements and text runs. */
      const kids = (node) => (isText(node) ? [] : [
        ...(node.shadowRoot ? [...node.shadowRoot.children].filter((c) => c.localName !== 'style') : []),
        ...[...node.childNodes].filter((c) => (isEl(c) && c.localName !== 'style' && c.localName !== 'script') || (isText(c) && c.textContent.trim())),
      ]);

      function walk(dir) {
        const frame = frameOf(hover);
        let next = null;
        if (dir === 'ArrowUp') { const p = up(hover); next = p && p !== frame ? p : null; }
        else if (dir === 'ArrowDown') next = kids(hover)[0] || null;
        else {
          const parent = up(hover);
          const row = parent ? kids(parent) : [];
          const at = row.indexOf(hover);
          next = row[at + (dir === 'ArrowLeft' ? -1 : 1)] || null;
        }
        if (next && frameOf(next)) {
          hover = next;
          const said = draw();
          ctx.announce(said.find((line) => line.startsWith('hover:'))?.slice(7) || '');
        }
      }

      function guides(node, cls, name) {
        const frame = frameOf(node);
        if (!frame) return null;
        const m = measure(node, frame);
        const { left, top, right, bottom, width, height } = m.rect;
        const g = (dir, at, kind) => el('div', { class: `g ${dir}${kind ? ` ${kind}` : ''}`, style: dir === 'h' ? `top:${at}px` : `left:${at}px` });
        const lines = m.ink
          ? [g('h', m.baseline), g('h', m.capTop), g('h', m.xTop, 'x'), g('h', m.textMidY, 'mid'), g('v', left), g('v', right)]
          : [g('h', top), g('h', bottom), g('h', top + height / 2, 'mid'), g('v', left), g('v', right), g('v', left + width / 2, 'mid')];
        const text = describe(m, name);
        const tag = el('div', { class: 'tag', 'data-ruler': name || 'hover', text, style: `left:${left}px;top:${Math.max(0, top - 20)}px` });
        ctx.layer.append(el('div', { class: cls },
          el('div', { class: 'box', style: `left:${left}px;top:${top}px;width:${width}px;height:${height}px` }), ...lines, tag));
        return { m, text, tag };
      }

      function between(pa, pb) {
        const ra = pa.m.rect;
        const rb = pb.m.rect;
        const text = pa.m.ink || pb.m.ink;
        const capDy = round(pb.m.textMidY - pa.m.textMidY);
        const capPart = text ? ` · cap centers ${capDy} down` : '';
        const nested = within(ra, rb) ? ['B', 'A', ra, rb] : within(rb, ra) ? ['A', 'B', rb, ra] : null;
        let words2;
        let data;
        if (nested) {
          const [inner, outer, ro, ri] = nested;
          const ins = { left: round(ri.left - ro.left), right: round(ro.right - ri.right), top: round(ri.top - ro.top), bottom: round(ro.bottom - ri.bottom) };
          const offX = round((ins.left - ins.right) / 2);
          const offY = round((ins.top - ins.bottom) / 2);
          words2 = `${inner} inside ${outer} · insets ${ins.left} left, ${ins.right} right, ${ins.top} top, ${ins.bottom} bottom · off center ${offX} across, ${offY} down${capPart}`;
          data = { 'data-inset-left': ins.left, 'data-inset-right': ins.right, 'data-inset-top': ins.top, 'data-inset-bottom': ins.bottom, 'data-off-x': offX, 'data-off-y': offY };
        } else {
          const gx = round(Math.max(0, rb.left - ra.right, ra.left - rb.right));
          const gy = round(Math.max(0, rb.top - ra.bottom, ra.top - rb.bottom));
          const dx = round(pb.m.midX - pa.m.midX);
          const dy = round(pb.m.midY - pa.m.midY);
          words2 = `A to B · gap ${gx} across, ${gy} down · centers ${dx} across, ${dy} down${capPart}`;
          data = { 'data-gap-x': gx, 'data-gap-y': gy, 'data-mid-x': dx, 'data-mid-y': dy };
        }
        if (text) data['data-cap-y'] = capDy;
        const ax = pa.m.midX;
        const ay = pa.m.textMidY;
        const bx = pb.m.midX;
        const span = el('div', { class: 'span', style: `left:${Math.min(ax, bx)}px;top:${ay}px;width:${Math.abs(bx - ax)}px` });
        const tag = el('div', { class: 'tag', 'data-ruler': 'distance', ...data, text: words2, style: `left:${Math.max(ax, bx) + 8}px;top:${ay + 4}px` });
        ctx.layer.append(el('div', { class: 'pin' }, span, tag));
        return { text: words2, tag };
      }

      /** Redraw every guide and tag; returns the readouts, the hover's marked "hover: ". */
      function draw() {
        for (const d of framedDocs(document)) hook(d);
        for (const f of ctx.frames()) for (const d of framedDocs(f)) hook(d);
        ctx.layer.replaceChildren();
        if (a && !frameOf(a)) a = null;
        if (b && !frameOf(b)) b = null;
        if (hover && !frameOf(hover)) hover = null;
        const said = [];
        const tags = [];
        const pa = a && guides(a, 'pin', 'A');
        const pb = b && guides(b, 'pin', 'B');
        if (pa) { said.push(pa.text); tags.push(pa.tag); }
        if (pb) { said.push(pb.text); tags.push(pb.tag); }
        if (pa && pb) { const d = between(pa, pb); said.push(d.text); tags.push(d.tag); }
        if (hover && hover !== a && hover !== b) { const h = guides(hover, 'hover', ''); said.push(`hover: ${h.text}`); tags.push(h.tag); }
        stack(tags, [...ctx.layer.querySelectorAll('.box')].map((n) => n.getBoundingClientRect()), ctx.bench._bar.getBoundingClientRect().bottom);
        return said;
      }

      return {
        update: draw,
        key(e) {
          if (e.key === 'Escape' && (a || b)) { a = null; b = null; draw(); ctx.announce('Pins cleared'); return true; }
          if (!hover) return false;
          if (e.key === 'p' && !e.shiftKey) { pick(hover); return true; }
          if (e.shiftKey && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) { walk(e.key); return true; }
          return false;
        },
        stop() { hover = null; a = null; b = null; },
      };
    },
  });

  /* ── the outline ─────────────────────────────────────── */

  const OUTLINE_CSS = '* { outline: 1px solid color-mix(in srgb, Highlight 60%, transparent) !important; outline-offset: -1px !important; }';

  registerOverlay('outline', {
    label: 'Outline',
    key: 'o',
    description: 'Outline every element inside every stage and its same-origin iframes (a component\'s shadow root stays closed to it).',
    start(ctx) {
      const styled = new Set();
      const mark = () => {
        for (const s of ctx.stages()) s.setAttribute('data-bench-outline', '');
        for (const { root } of ctx.roots()) {
          if (root.localName !== 'html' || styled.has(root)) continue;
          const style = root.ownerDocument.createElement('style');
          style.setAttribute('data-plan-bench-outline', '');
          style.textContent = OUTLINE_CSS;
          (root.ownerDocument.head || root).append(style);
          styled.add(root);
        }
      };
      return {
        update: mark,
        stop() {
          for (const s of ctx.bench.stages) s.removeAttribute('data-bench-outline');
          for (const root of styled) root.ownerDocument.querySelector('style[data-plan-bench-outline]')?.remove();
        },
      };
    },
  });

  /* ── public API ──────────────────────────────────────── */

  const api = { registerOverlay, registerKnobType, slug, rectOf, overlays, knobTypes };
  window.PlanBench = api;

  const queued = Array.isArray(window.PlanBenchQueue) ? window.PlanBenchQueue : [];
  window.PlanBenchQueue = { push: (fn) => { fn(api); return 0; } };
  for (const fn of queued) fn(api);

  function define() {
    for (const [tag, cls] of [['plan-variant', PlanVariant], ['plan-knob', PlanKnob], ['plan-stage', PlanStage], ['plan-bench', PlanBench]]) {
      if (!customElements.get(tag)) customElements.define(tag, cls);
    }
  }
  /* Defined once the document has parsed, so an element's children exist when it connects. */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', define, { once: true });
  else define();
})();
