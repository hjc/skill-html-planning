// The design bench in a real browser. It is framework-neutral, so these tests mount plain markup and assert on
// what the page sees: attributes, custom properties, frames, the URL and the bar's controls.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { page, userEvent, commands } from 'vitest/browser';
import '../../skills/html-planning/bench/bench.css';
import '../../skills/html-planning/bench/bench.js';

/** Mount markup in the test page. The bench's elements upgrade as they connect. */
function mount(markup) {
  const holder = document.createElement('div');
  holder.innerHTML = markup;
  document.body.append(holder);
  return holder;
}

const bench = () => document.querySelector('plan-bench');
const frames = (stage = document.querySelector('plan-stage')) => stage.frames;
const query = () => new URLSearchParams(location.search);
const group = (name) => page.getByRole('group', { name, exact: true });
const press = (key) => userEvent.keyboard(key);

beforeEach(() => history.replaceState(null, '', location.pathname));
afterEach(() => {
  document.body.replaceChildren();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.motion;
  history.replaceState(null, '', location.pathname);
  vi.restoreAllMocks();
  return commands.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
});

const TWO = `
  <plan-variant key="warm" label="Warm" props="--tone: rgb(200, 100, 0)"></plan-variant>
  <plan-variant key="cool" label="Cool" props="--tone: rgb(0, 100, 200)"></plan-variant>`;

describe('plan-stage', () => {
  it('captions what it holds and moves it into a frame', async () => {
    mount('<plan-stage label="Hover, focused"><button>Inside</button></plan-stage>');
    await expect.element(page.getByText('Hover, focused')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Inside' })).toBeVisible();
    expect(frames()[0].querySelector('button').textContent).toBe('Inside');
  });

  it('is an anchor named by its label, and links to itself alone', async () => {
    mount('<plan-stage label="Hover, focused"><span>x</span></plan-stage>');
    expect(document.querySelector('plan-stage').id).toBe('hover-focused');
    const link = page.getByRole('link', { name: 'Isolate Hover, focused' });
    expect(new URL(link.element().href).searchParams.get('state')).toBe('hover-focused');
  });

  it('shows no caption when it has no label', async () => {
    mount('<plan-stage><span>x</span></plan-stage>');
    await expect.element(page.getByRole('link', { name: /Isolate/ })).not.toBeInTheDocument();
  });

  it('is the containing block, so a fixed-position part stays inside its frame', () => {
    mount('<plan-stage label="Overlay"><div id="pinned" style="position: fixed; top: 0; left: 0; width: 10px; height: 10px"></div></plan-stage>');
    const frame = frames()[0].getBoundingClientRect();
    const pinned = document.getElementById('pinned').getBoundingClientRect();
    expect(pinned.top).toBeGreaterThanOrEqual(frame.top);
    expect(pinned.left).toBeGreaterThanOrEqual(frame.left);
  });

  it('takes a height, and drops its padding and fill when bare', () => {
    mount('<plan-stage label="Canvas" height="300" bare><div style="height: 100%"></div></plan-stage>');
    const style = getComputedStyle(frames()[0]);
    expect(style.height).toBe('300px');
    expect(style.paddingTop).toBe('0px');
    expect(style.backgroundColor).toBe('rgba(0, 0, 0, 0)');
  });

  it('shares a row with its siblings at equal widths', () => {
    mount(`<div class="row"><plan-stage label="A"><span>a</span></plan-stage>
      <plan-stage label="B"><span>a much longer line of content that wants to be wide and would otherwise squeeze its sibling</span></plan-stage></div>`);
    const [a, b] = [...document.querySelectorAll('plan-stage')].map((s) => s.getBoundingClientRect());
    expect(a.top).toBe(b.top);
    expect(a.width).toBeGreaterThan(100);
    expect(a.width).toBe(b.width);
  });
});

describe('plan-bench: the built-in controls', () => {
  it('pins the color scheme, keeps it in the URL, and returns it to the OS', async () => {
    mount('<plan-bench><plan-stage label="Default"><span>x</span></plan-stage></plan-bench>');
    await expect.element(group('Scheme').getByRole('button', { name: 'System' })).toHaveAttribute('aria-pressed', 'true');
    await group('Scheme').getByRole('button', { name: 'Dark' }).click();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(query().get('theme')).toBe('dark');
    await group('Scheme').getByRole('button', { name: 'System' }).click();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(query().has('theme')).toBe(false);
  });

  it('cycles the scheme with s', async () => {
    mount('<plan-bench></plan-bench>');
    await press('s');
    expect(document.documentElement.dataset.theme).toBe('light');
    await press('s');
    expect(document.documentElement.dataset.theme).toBe('dark');
    await press('s');
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('offers System, Reduced, Off and Preview motion, and each sets data-motion on the page and in the URL', async () => {
    mount('<plan-bench><plan-stage label="One"><b>x</b></plan-stage></plan-bench>');
    const order = [...bench().shadowRoot.querySelectorAll('[data-group="motion"] button')].map((b) => b.dataset.value);
    expect(order).toEqual(['system', 'reduce', 'off', 'preview']);
    await expect.element(group('Motion').getByRole('button', { name: 'System' })).toHaveAttribute('aria-pressed', 'true');
    await expect.element(group('Motion').getByRole('button', { name: 'Full' })).not.toBeInTheDocument();
    await group('Motion').getByRole('button', { name: 'Reduced' }).click();
    expect(document.documentElement.dataset.motion).toBe('reduce');
    expect(query().get('motion')).toBe('reduce');
    await group('Motion').getByRole('button', { name: 'Off', exact: true }).click();
    expect(document.documentElement.dataset.motion).toBe('off');
    expect(query().get('motion')).toBe('off');
    await expect.element(group('Motion').getByRole('button', { name: 'Off', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await group('Motion').getByRole('button', { name: 'Preview' }).click();
    expect(document.documentElement.dataset.motion).toBe('preview');
    expect(query().get('motion')).toBe('preview');
    await group('Motion').getByRole('button', { name: 'System' }).click();
    expect(document.documentElement.dataset.motion).toBeUndefined();
    expect(query().has('motion')).toBe(false);
  });

  it('cycles System, Reduced, Off and Preview with m, shown as a cap on the group', async () => {
    mount('<plan-bench><plan-stage label="One"><b>x</b></plan-stage></plan-bench>');
    expect(bench().shadowRoot.querySelector('[data-group="motion"] .name kbd')?.textContent).toBe('m');
    const seen = [];
    for (let i = 0; i < 4; i++) {
      await press('m');
      seen.push(document.documentElement.dataset.motion ?? 'system');
    }
    expect(seen).toEqual(['reduce', 'off', 'preview', 'system']);
  });

  it('gives m to a knob that takes it, and drops the cap', async () => {
    mount('<plan-bench><plan-knob name="mark" label="Mark" type="toggle" attr="mark" key="m"></plan-knob><plan-stage label="One"><b>x</b></plan-stage></plan-bench>');
    expect(bench().shadowRoot.querySelector('[data-group="motion"] .name kbd')).toBeNull();
    await press('m');
    expect(document.documentElement.dataset.motion).toBeUndefined();
    expect(document.querySelector('plan-stage').hasAttribute('mark')).toBe(true);
  });

  it('reads Off from the URL, and keeps it there', async () => {
    history.replaceState(null, '', '?motion=off');
    mount('<plan-bench><plan-stage label="One"><b>x</b></plan-stage></plan-bench>');
    expect(document.documentElement.dataset.motion).toBe('off');
    expect(query().get('motion')).toBe('off');
    await expect.element(group('Motion').getByRole('button', { name: 'Off', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  it('reads Preview from the URL', async () => {
    history.replaceState(null, '', '?motion=preview');
    mount('<plan-bench><plan-stage label="One"><b>x</b></plan-stage></plan-bench>');
    expect(document.documentElement.dataset.motion).toBe('preview');
    await expect.element(group('Motion').getByRole('button', { name: 'Preview' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('offers the widths it names and every width a stage names, and sets each frame to the one picked', async () => {
    mount(`<plan-bench widths="200">
      <plan-stage label="Default"><span>x</span></plan-stage>
      <plan-stage label="Roomy" widths="400"><span>y</span></plan-stage></plan-bench>`);
    await expect.element(group('Width').getByRole('button', { name: '400 px' })).toBeVisible();
    await group('Width').getByRole('button', { name: '200 px' }).click();
    const frame = frames()[0];
    const cs = getComputedStyle(frame);
    const content = frame.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth);
    expect(content).toBe(200);
    expect(query().get('width')).toBe('200');
    await group('Width').getByRole('button', { name: 'Fill' }).click();
    expect(frame.getBoundingClientRect().width).toBeGreaterThan(400);
  });

  it('offers no width control when nothing names a width', async () => {
    mount('<plan-bench><plan-stage label="Default"><span>x</span></plan-stage></plan-bench>');
    await expect.element(group('Width')).not.toBeInTheDocument();
  });

  it('replays every stage by mounting its content again', async () => {
    mount('<plan-bench><plan-stage label="Default"><span class="probe" data-tone="warm">x</span></plan-stage></plan-bench>');
    const before = document.querySelector('.probe');
    await page.getByRole('button', { name: 'Replay' }).click();
    const after = document.querySelector('.probe');
    expect(after).not.toBe(before);
    expect(after.dataset.tone).toBe('warm');
  });

  it('shows focus on a pressed button, outside its fill', async () => {
    // A page maps its selection and accent colors apart; the ring stands 2px outside the fill either way.
    mount('<button id="before">before</button><plan-bench style="--plan-bench-select-line: rgb(1, 108, 151); --plan-bench-accent: rgb(107, 85, 161)"></plan-bench>');
    document.getElementById('before').focus();
    await userEvent.tab();
    const pressed = group('Scheme').getByRole('button', { name: 'System' }).element();
    expect(pressed.matches(':focus-visible')).toBe(true);
    const style = getComputedStyle(pressed);
    expect(style.outlineStyle).toBe('solid');
    expect(style.outlineOffset).toBe('2px');
    expect(style.outlineColor).not.toBe(style.backgroundColor);
  });

  it('draws focus as a rounded ring with a real gap, in the selection edge color the page maps, never stacked shadows', async () => {
    mount('<button id="before">before</button><plan-bench style="--plan-bench-select: rgb(157, 218, 254); --plan-bench-select-line: rgb(1, 108, 151)"></plan-bench>');
    document.getElementById('before').focus();
    await userEvent.tab();
    await userEvent.tab();
    const focused = bench().shadowRoot.activeElement;
    expect(focused.matches(':focus-visible')).toBe(true);
    const style = getComputedStyle(focused);
    expect(style.outlineStyle).toBe('solid');
    expect(style.outlineColor).toBe('rgb(1, 108, 151)');
    expect(style.outlineOffset).toBe('2px');
    expect(style.boxShadow).toBe('none');
    expect(parseFloat(style.borderTopLeftRadius)).toBeGreaterThan(0);
    expect(parseFloat(style.borderTopRightRadius)).toBeGreaterThan(0);
  });

  it('draws its focus ring in its accent when the page maps no selection color', async () => {
    mount('<button id="before">before</button><plan-bench style="--plan-bench-accent: rgb(10, 20, 30)"></plan-bench>');
    document.getElementById('before').focus();
    await userEvent.tab();
    const style = getComputedStyle(bench().shadowRoot.activeElement);
    expect(style.outlineColor).toBe('rgb(10, 20, 30)');
  });

  it('draws its key hints as caps, kept out of the controls\' names', () => {
    mount(`<plan-bench>${TWO}<plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    const hint = bench().shadowRoot.querySelector('[data-group="variant"] kbd');
    const style = getComputedStyle(hint);
    expect(hint.getAttribute('aria-hidden')).toBe('true');
    expect(style.borderTopStyle).toBe('solid');
    expect(style.borderTopLeftRadius).toBe('4px');
  });

  it('hides its overlay layer from assistive technology', () => {
    mount('<plan-bench></plan-bench>');
    expect(bench().shadowRoot.querySelector('.layer').getAttribute('aria-hidden')).toBe('true');
  });

  it('puts what it is given in the head slot above the bar', async () => {
    mount('<plan-bench><h1 slot="head">The page</h1><plan-stage label="Default"><span>x</span></plan-stage></plan-bench>');
    const heading = page.getByRole('heading', { name: 'The page' }).element().getBoundingClientRect();
    const scheme = group('Scheme').element().getBoundingClientRect();
    expect(heading.bottom).toBeLessThanOrEqual(scheme.top);
  });
});

describe('plan-bench: the reduced-motion notice', () => {
  const MARKUP = '<plan-bench><plan-stage label="One"><b>x</b></plan-stage></plan-bench>';
  const notice = () => bench().shadowRoot.querySelector('.motion-note');
  const NOTE = 'Your system asks for reduced motion, so this page may hide some motion.';

  it('says so when the system asks for reduced motion, and offers Preview with its key', async () => {
    await commands.emulateMedia({ reducedMotion: 'reduce' });
    mount(MARKUP);
    expect(notice().hidden).toBe(false);
    expect(notice().textContent).toContain(NOTE);
    expect(notice().textContent).toContain('Preview it');
    expect(notice().getAttribute('role')).toBe('status');
    expect(notice().querySelector('kbd').getAttribute('aria-hidden')).toBe('true');
  });

  it('shows nothing when the system does not ask for reduced motion', async () => {
    mount(MARKUP);
    expect(notice().hidden).toBe(true);
  });

  it('is reachable from the keyboard: Tab to its button, Enter previews, and the notice goes', async () => {
    await commands.emulateMedia({ reducedMotion: 'reduce' });
    mount(MARKUP);
    const button = notice().querySelector('button');
    expect(button.getAttribute('aria-keyshortcuts')).toBe('p');
    button.focus();
    expect(bench().shadowRoot.activeElement).toBe(button);
    await userEvent.keyboard('{Enter}');
    expect(document.documentElement.dataset.motion).toBe('preview');
    expect(query().get('motion')).toBe('preview');
    expect(notice().hidden).toBe(true);
  });

  it('turns Preview on and off with p', async () => {
    await commands.emulateMedia({ reducedMotion: 'reduce' });
    mount(MARKUP);
    await press('p');
    expect(document.documentElement.dataset.motion).toBe('preview');
    expect(notice().hidden).toBe(true);
    await press('p');
    expect(document.documentElement.dataset.motion).toBeUndefined();
    expect(notice().hidden).toBe(false);
  });

  it('hides the notice under Off, where the reviewer turned motion off, not the system', async () => {
    await commands.emulateMedia({ reducedMotion: 'reduce' });
    mount(MARKUP);
    expect(notice().hidden).toBe(false);
    await group('Motion').getByRole('button', { name: 'Off', exact: true }).click();
    expect(notice().hidden).toBe(true);
  });

  it('keeps the notice for Reduced, which hides motion too, and hides it while a state is isolated', async () => {
    await commands.emulateMedia({ reducedMotion: 'reduce' });
    mount(MARKUP);
    await group('Motion').getByRole('button', { name: 'Reduced' }).click();
    expect(notice().hidden).toBe(false);
    history.replaceState(null, '', '?state=one');
    document.body.replaceChildren();
    mount(MARKUP);
    expect(notice().hidden).toBe(true);
  });

  it('follows the system setting as it changes', async () => {
    mount(MARKUP);
    expect(notice().hidden).toBe(true);
    await commands.emulateMedia({ reducedMotion: 'reduce' });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    expect(notice().hidden).toBe(false);
  });
});

describe('plan-bench: the sticky bar', () => {
  const LONG = `<plan-bench overlays="rulers"><plan-stage label="Top"><p>the top of a long page</p></plan-stage>
    <div style="height: 2400px"></div><plan-stage label="Deep"><button id="deepbtn" style="all: unset; display: block; width: 90px; height: 24px">Deep button</button></plan-stage>
    <div style="height: 600px"></div></plan-bench>`;
  const bar = () => bench().shadowRoot.querySelector('.bar');
  const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const scrollTo = async (y) => { window.scrollTo(0, y); await frame(); };

  it('stays at the top of the viewport after the page scrolls, with its controls working', async () => {
    mount(LONG);
    await scrollTo(1500);
    expect(window.scrollY).toBeGreaterThan(1000);
    expect(bar().getBoundingClientRect().top).toBe(0);
    await page.getByRole('button', { name: 'Dark' }).click();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(query().get('theme')).toBe('dark');
    expect(bar().getBoundingClientRect().top).toBe(0);
  });

  it('has an opaque background, a hairline bottom border and a layer above the stages and the overlays', async () => {
    mount(LONG);
    const style = getComputedStyle(bar());
    expect(style.position).toBe('sticky');
    expect(style.backgroundColor).not.toMatch(/rgba\(.*, 0\)|transparent/);
    expect(style.borderBottomStyle).toBe('solid');
    expect(parseFloat(style.borderBottomWidth)).toBe(1);
    const layer = bench().shadowRoot.querySelector('.layer');
    expect(Number(style.zIndex)).toBeGreaterThan(Number(getComputedStyle(layer).zIndex));
  });

  it('keeps an anchor jump from landing under the bar, and gives the page its scroll padding back when it goes', async () => {
    const before = getComputedStyle(document.documentElement).scrollPaddingTop;
    mount(LONG);
    await frame();
    const height = bar().getBoundingClientRect().height;
    expect(height).toBeGreaterThan(20);
    expect(parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)).toBeGreaterThanOrEqual(height);
    location.hash = '#deep';
    await frame();
    await frame();
    expect(document.getElementById('deep').getBoundingClientRect().top).toBeGreaterThanOrEqual(height - 0.5);
    history.replaceState(null, '', location.pathname);
    document.body.replaceChildren();
    await frame();
    expect(getComputedStyle(document.documentElement).scrollPaddingTop).toBe(before);
  });

  it('keeps the focus ring of a control in the bar visible at the top of the viewport', async () => {
    mount(LONG);
    await scrollTo(1500);
    await userEvent.tab();
    const focused = bench().shadowRoot.activeElement;
    expect(focused).toBeTruthy();
    const ring = getComputedStyle(focused);
    expect(ring.outlineStyle).toBe('solid');
    expect(focused.getBoundingClientRect().top - parseFloat(ring.outlineOffset) - parseFloat(ring.outlineWidth)).toBeGreaterThanOrEqual(0);
  });

  it('has no transition or animation, so reduced motion has nothing to change', async () => {
    mount(LONG);
    const style = getComputedStyle(bar());
    expect(style.transitionDuration).toBe('0s');
    expect(style.animationName).toBe('none');
  });

  it('measures the rulers from where the element is on screen once the page has scrolled', async () => {
    mount(LONG);
    await press('r');
    await scrollTo(2000);
    const target = document.getElementById('deepbtn');
    await userEvent.hover(page.elementLocator(target));
    const r = target.getBoundingClientRect();
    const box = bench().shadowRoot.querySelector('[data-overlay="rulers"] .box').getBoundingClientRect();
    expect(Math.abs(box.top - r.top)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(box.left - r.left)).toBeLessThanOrEqual(1.5);
    expect(box.top).toBeGreaterThan(bar().getBoundingClientRect().bottom - 1);
  });
});

describe('plan-bench: variants and compare', () => {
  it('marks every frame with the variant shown and sets its custom properties', async () => {
    mount(`<plan-bench>${TWO}<plan-stage label="One"><b>x</b></plan-stage><plan-stage label="Two"><b>y</b></plan-stage></plan-bench>`);
    for (const stage of document.querySelectorAll('plan-stage')) {
      expect(stage.frames[0].dataset.variant).toBe('warm');
      expect(getComputedStyle(stage.frames[0]).getPropertyValue('--tone')).toBe('rgb(200, 100, 0)');
    }
    await group('Variant').getByRole('button', { name: 'Cool' }).click();
    expect(frames()[0].dataset.variant).toBe('cool');
    expect(getComputedStyle(frames()[0]).getPropertyValue('--tone')).toBe('rgb(0, 100, 200)');
    expect(query().get('variant')).toBe('cool');
  });

  it('gives a variant separate light and dark props, applied for the scheme in force', async () => {
    mount(`<plan-bench><plan-variant key="a" label="A" props="--shared: 1px" props-light="--tone: rgb(250, 250, 250)" props-dark="--tone: rgb(10, 10, 10)"></plan-variant>
      <plan-variant key="b" label="B" props-light="--tone: rgb(200, 0, 0)" props-dark="--tone: rgb(0, 0, 200)"></plan-variant>
      <plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    const tone = () => getComputedStyle(frames()[0]).getPropertyValue('--tone');
    await group('Scheme').getByRole('button', { name: 'Light' }).click();
    expect(tone()).toBe('rgb(250, 250, 250)');
    expect(getComputedStyle(frames()[0]).getPropertyValue('--shared')).toBe('1px');
    await group('Scheme').getByRole('button', { name: 'Dark' }).click();
    expect(tone()).toBe('rgb(10, 10, 10)');
    expect(getComputedStyle(frames()[0]).getPropertyValue('--shared')).toBe('1px');
    await group('Variant').getByRole('button', { name: 'B' }).click();
    expect(tone()).toBe('rgb(0, 0, 200)');
    await group('Scheme').getByRole('button', { name: 'Light' }).click();
    expect(tone()).toBe('rgb(200, 0, 0)');
  });

  it('follows the operating system for the scheme when none is pinned, and in compare', async () => {
    await commands.emulateMedia({ colorScheme: 'dark' });
    mount(`<plan-bench><plan-variant key="a" label="A" props-light="--tone: rgb(1, 1, 1)" props-dark="--tone: rgb(2, 2, 2)"></plan-variant>
      <plan-variant key="b" label="B" props-light="--tone: rgb(3, 3, 3)" props-dark="--tone: rgb(4, 4, 4)"></plan-variant>
      <plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    const tones = () => frames().map((f) => getComputedStyle(f).getPropertyValue('--tone'));
    expect(tones()).toEqual(['rgb(2, 2, 2)']);
    await press('c');
    expect(tones()).toEqual(['rgb(2, 2, 2)', 'rgb(4, 4, 4)']);
    await commands.emulateMedia({ colorScheme: 'light' });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    expect(tones()).toEqual(['rgb(1, 1, 1)', 'rgb(3, 3, 3)']);
  });

  it('picks a variant with its number key, and leaves the first out of the URL', async () => {
    mount(`<plan-bench>${TWO}<plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    await press('2');
    expect(frames()[0].dataset.variant).toBe('cool');
    await press('1');
    expect(frames()[0].dataset.variant).toBe('warm');
    expect(query().has('variant')).toBe(false);
  });

  it('offers no variant control for one variant or none', async () => {
    mount('<plan-bench><plan-variant key="only"></plan-variant><plan-stage label="One"><b>x</b></plan-stage></plan-bench>');
    await expect.element(group('Variant')).not.toBeInTheDocument();
    await expect.element(group('Compare')).not.toBeInTheDocument();
    expect(frames()[0].dataset.variant).toBe('only');
  });

  it('compares two variants side by side, each stage in both', async () => {
    mount(`<plan-bench>${TWO}<plan-stage label="One"><b class="probe">x</b></plan-stage></plan-bench>`);
    await group('Compare').getByRole('button', { name: 'Side by side' }).click();
    const [a, b] = frames();
    expect([a.dataset.variant, b.dataset.variant]).toEqual(['warm', 'cool']);
    expect(b.querySelector('.probe').textContent).toBe('x');
    expect(getComputedStyle(b).getPropertyValue('--tone')).toBe('rgb(0, 100, 200)');
    expect(a.getBoundingClientRect().top).toBe(b.getBoundingClientRect().top);
    expect(b.getBoundingClientRect().left).toBeGreaterThan(a.getBoundingClientRect().left);
    expect(query().get('compare')).toBe('cool');
    await press('c');
    expect(frames()).toHaveLength(1);
    expect(query().has('compare')).toBe(false);
  });

  it('warns on the console when compare copies a canvas or an iframe, which keep no state in a copy', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount(`<plan-bench>${TWO}<plan-stage label="Graph"><canvas width="10" height="10"></canvas></plan-stage></plan-bench>`);
    await press('c');
    expect(warn).toHaveBeenCalledWith('plan-bench: compare copied a canvas or iframe in "Graph" without its pixels or document; '
      + 'redraw each stage.frames element on plan-bench-change');
  });

  it('compares any two: the second is picked from a list that leaves out the first', async () => {
    mount(`<plan-bench>${TWO}<plan-variant key="dim" label="Dim"></plan-variant><plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    await press('c');
    const pick = page.getByRole('combobox', { name: 'Compare with' });
    await pick.selectOptions('dim');
    expect(frames()[1].dataset.variant).toBe('dim');
    expect([...pick.element().options].find((o) => o.value === 'warm').disabled).toBe(true);
  });

  it('sets a variant\'s attributes on what it targets in each frame, and takes them back when another shows', async () => {
    mount(`<plan-bench>
      <plan-variant key="a" label="C1 · A"></plan-variant>
      <plan-variant key="b" label="C1 · B" target="i" attrs="option=b; tone=on-accent"></plan-variant>
      <plan-stage label="One"><i>x</i><i option="keep">y</i></plan-stage></plan-bench>`);
    const marks = () => [...document.querySelectorAll('plan-stage i')].map((i) => `${i.getAttribute('option')}/${i.getAttribute('tone')}`);
    await press('2');
    expect(marks()).toEqual(['b/on-accent', 'b/on-accent']);
    await press('1');
    expect(marks()).toEqual(['null/null', 'keep/null']);
    await press('c');
    expect(marks()).toEqual(['null/null', 'keep/null', 'b/on-accent', 'b/on-accent']);
  });

  it('starts a compared frame from the unvaried content, not from the variant on show', async () => {
    mount(`<plan-bench>
      <plan-variant key="a" label="Plain"></plan-variant>
      <plan-variant key="b" label="On accent" target="i" attrs="option=b"></plan-variant>
      <plan-stage label="One"><i>x</i></plan-stage></plan-bench>`);
    const marks = () => [...document.querySelectorAll('plan-stage i')].map((i) => i.getAttribute('option'));
    await press('2');
    await press('c');
    expect(frames().map((f) => f.dataset.variant)).toEqual(['b', 'a']);
    expect(marks()).toEqual(['b', null]);
  });

  it('takes a variant\'s attributes back after a replay', async () => {
    mount(`<plan-bench>
      <plan-variant key="a" label="Plain"></plan-variant>
      <plan-variant key="b" label="On accent" target="i" attrs="option=b"></plan-variant>
      <plan-stage label="One"><i>x</i></plan-stage></plan-bench>`);
    const marks = () => [...document.querySelectorAll('plan-stage i')].map((i) => i.getAttribute('option'));
    await press('2');
    document.querySelector('plan-bench').replay();
    expect(marks()).toEqual(['b']);
    await press('1');
    expect(marks()).toEqual([null]);
  });

  it('shows the variant marked default first', () => {
    mount(`<plan-bench><plan-variant key="a"></plan-variant><plan-variant key="b" default></plan-variant>
      <plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    expect(frames()[0].dataset.variant).toBe('b');
  });

  it('reads the variant and the comparison from the URL', () => {
    history.replaceState(null, '', '?variant=cool&compare=warm');
    mount(`<plan-bench>${TWO}<plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    expect(frames().map((f) => f.dataset.variant)).toEqual(['cool', 'warm']);
  });

  it('ignores a variant the page does not declare', () => {
    history.replaceState(null, '', '?variant=nope&compare=nope');
    mount(`<plan-bench>${TWO}<plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    expect(frames().map((f) => f.dataset.variant)).toEqual(['warm']);
  });
});

describe('plan-bench: knobs', () => {
  it('a choice sets an attribute and a custom property, with its unit, on every stage', async () => {
    mount(`<plan-bench>
      <plan-knob name="size" label="Body size" type="choice" options="16 17 18" attr="size" prop="--size" unit="px" key="b"></plan-knob>
      <plan-stage label="One"><b>x</b></plan-stage><plan-stage label="Two"><b>y</b></plan-stage></plan-bench>`);
    for (const stage of document.querySelectorAll('plan-stage')) {
      expect(stage.getAttribute('size')).toBe('16');
      expect(stage.style.getPropertyValue('--size')).toBe('16px');
    }
    await group('Body size').getByRole('button', { name: '18' }).click();
    expect(document.querySelector('plan-stage').getAttribute('size')).toBe('18');
    expect(query().get('size')).toBe('18');
    await press('b');
    expect(document.querySelector('plan-stage').getAttribute('size')).toBe('16');
    expect(query().has('size')).toBe(false);
  });

  it('a choice labels its options from option children, and starts at its default', async () => {
    mount(`<plan-bench><plan-knob name="cap" label="Cap font" attr="cap" default="sans">
      <option value="mono">Mono</option><option value="sans">Sans</option></plan-knob>
      <plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    await expect.element(group('Cap font').getByRole('button', { name: 'Sans' })).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('plan-stage').getAttribute('cap')).toBe('sans');
  });

  it('a multiple choice holds a set: a space-separated attribute and a comma-separated URL value', async () => {
    mount(`<plan-bench><plan-knob name="on" label="Set in it" multiple attr="on" default="brand unit">
      <option value="brand">the brand</option><option value="unit">the title</option><option value="ask">an ask</option></plan-knob>
      <plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    const stage = document.querySelector('plan-stage');
    const pillsOf = bench().shadowRoot.querySelector('[data-group="knob-on"] .pills');
    expect(pillsOf).not.toBeNull();
    expect(bench().shadowRoot.querySelector('[data-group="knob-on"] .seg')).toBeNull();
    const [p1, p2] = [...pillsOf.children].map((p) => p.getBoundingClientRect());
    expect(p2.left - p1.right).toBeGreaterThan(0);
    await expect.element(group('Set in it').getByRole('button', { name: 'the brand', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(stage.getAttribute('on')).toBe('brand unit');
    await group('Set in it').getByRole('button', { name: 'an ask' }).click();
    expect(stage.getAttribute('on')).toBe('brand unit ask');
    expect(query().get('on')).toBe('brand,unit,ask');
    await group('Set in it').getByRole('button', { name: 'the brand' }).click();
    await group('Set in it').getByRole('button', { name: 'the title' }).click();
    await group('Set in it').getByRole('button', { name: 'an ask' }).click();
    expect(stage.getAttribute('on')).toBe('');
    expect(query().get('on')).toBe('');
  });

  it('a range sets its custom property from a slider, and steps with its key', async () => {
    mount(`<plan-bench><plan-knob name="gap" label="Gap" type="range" min="0" max="8" step="4" default="4" prop="--gap" unit="px" key="g"></plan-knob>
      <plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    const stage = document.querySelector('plan-stage');
    expect(stage.style.getPropertyValue('--gap')).toBe('4px');
    await press('g');
    expect(stage.style.getPropertyValue('--gap')).toBe('8px');
    await press('g');
    expect(stage.style.getPropertyValue('--gap')).toBe('0px');
    const slider = page.getByRole('slider', { name: 'Gap' });
    await slider.fill('8');
    expect(stage.style.getPropertyValue('--gap')).toBe('8px');
    expect(query().get('gap')).toBe('8');
  });

  it('a range steps on its own grid when the step is finer than a tenth', async () => {
    mount(`<plan-bench><plan-knob name="mix" label="Mix" type="range" min="0" max="1" step="0.05" default="0" prop="--mix" key="x"></plan-knob>
      <plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    await press('x');
    expect(query().get('mix')).toBe('0.05');
    await press('x');
    expect(query().get('mix')).toBe('0.1');
  });

  it('a toggle sets a boolean attribute, and flips with its key', async () => {
    mount(`<plan-bench><plan-knob name="trim" label="Trim caps" type="toggle" attr="trim" key="t"></plan-knob>
      <plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    const stage = document.querySelector('plan-stage');
    expect(stage.hasAttribute('trim')).toBe(false);
    await page.getByRole('button', { name: 'Trim caps' }).click();
    expect(stage.getAttribute('trim')).toBe('');
    expect(query().get('trim')).toBe('1');
    await press('t');
    expect(stage.hasAttribute('trim')).toBe(false);
  });

  it('a knob with a target sets its attribute on every matching element in every frame, the compared copy too', async () => {
    mount(`<plan-bench>${TWO}<plan-knob name="opt" label="Option" options="a b" attr="option" target="i"></plan-knob>
      <plan-stage label="One"><i>x</i><i>y</i></plan-stage></plan-bench>`);
    await group('Option').getByRole('button', { name: 'b' }).click();
    await press('c');
    const marks = [...document.querySelectorAll('plan-stage i')].map((i) => i.getAttribute('option'));
    expect(marks).toEqual(['b', 'b', 'b', 'b']);
    expect(document.querySelector('plan-stage').hasAttribute('option')).toBe(false);
  });

  it('a fixture sets the dataset picked as a property on every target, a fresh copy each, the compared copy too', async () => {
    customElements.define('list-fixture', class extends HTMLElement {
      set items(v) { this._items = v; this.textContent = `${v.length} items`; }
      get items() { return this._items; }
    });
    mount(`<plan-bench>${TWO}<plan-knob name="items" label="Items" type="fixture" property="items" target="list-fixture">
      <script type="application/json" data-value="none" data-label="Empty">[]</script>
      <script type="application/json" data-value="few" data-label="A few">["Checkout flow", "Billing retries"]</script></plan-knob>
      <plan-stage label="One"><list-fixture></list-fixture></plan-stage></plan-bench>`);
    expect(document.querySelector('list-fixture').items).toEqual([]);
    await group('Items').getByRole('button', { name: 'A few' }).click();
    await press('c');
    const lists = [...document.querySelectorAll('list-fixture')];
    expect(lists.map((l) => l.items)).toEqual([['Checkout flow', 'Billing retries'], ['Checkout flow', 'Billing retries']]);
    expect(lists[0].items).not.toBe(lists[1].items);
    expect(query().get('items')).toBe('few');
  });

  it('hides a knob\'s control, and its key, unless a variant it names is on show', async () => {
    mount(`<plan-bench>${TWO}<plan-knob name="pipe" label="Pipe weight" options="thin thick" attr="pipe" key="p" when="cool"></plan-knob>
      <plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    const hidden = () => bench().shadowRoot.querySelector('[data-group="knob-pipe"]').hidden;
    expect(hidden()).toBe(true);
    await press('p');
    expect(document.querySelector('plan-stage').getAttribute('pipe')).toBe('thin');
    await press('c');
    expect(hidden()).toBe(false);
    await press('c');
    await press('2');
    expect(hidden()).toBe(false);
    await press('p');
    expect(document.querySelector('plan-stage').getAttribute('pipe')).toBe('thick');
  });

  it('reads knobs from the URL', () => {
    history.replaceState(null, '', '?size=17&trim=1');
    mount(`<plan-bench><plan-knob name="size" options="16 17 18" attr="size"></plan-knob>
      <plan-knob name="trim" type="toggle" attr="trim"></plan-knob><plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    const stage = document.querySelector('plan-stage');
    expect(stage.getAttribute('size')).toBe('17');
    expect(stage.hasAttribute('trim')).toBe(true);
  });

  it('refuses a knob named for a setting the bench keeps in the URL, or one that sets a stage attribute', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    mount(`<plan-bench><plan-knob name="theme" options="a b" attr="x"></plan-knob><plan-knob name="h" options="1 2" attr="height"></plan-knob>
      <plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    await expect.element(group('theme')).not.toBeInTheDocument();
    await expect.element(group('h')).not.toBeInTheDocument();
    expect(error.mock.calls.map((c) => c[0])).toEqual([
      'plan-bench: a knob may not be named "theme", which the bench keeps in the URL',
      'plan-bench: knob "h" may not set "height", an attribute the stage owns',
    ]);
  });
});

describe('plan-bench: isolate', () => {
  it('shows one stage alone at the full viewport, and hides the bar, the head and the rest', async () => {
    history.replaceState(null, '', '?state=warm-tone');
    mount(`<plan-bench><h1 slot="head">The page</h1>
      <plan-stage label="Default"><span>plain</span></plan-stage><plan-stage label="Warm tone"><span>warm</span></plan-stage></plan-bench>`);
    await expect.element(page.getByText('warm')).toBeVisible();
    await expect.element(page.getByText('plain')).not.toBeVisible();
    expect(document.querySelector('h1').checkVisibility()).toBe(false);
    expect(bench().shadowRoot.querySelector('.bar').checkVisibility()).toBe(false);
    expect(frames(document.getElementById('warm-tone'))[0].getBoundingClientRect().width).toBe(document.documentElement.clientWidth);
  });

  /* A real vertical scrollbar narrows the page by its width. The test browser hides scrollbars, so a gutter on the
     root's right stands in for one: the isolated frames must stay inside it, which they did not at 100vw. */
  it('never scrolls sideways beside a vertical scrollbar: the frames take the page\'s width, not the viewport\'s', async () => {
    history.replaceState(null, '', '?state=tall');
    const root = document.documentElement;
    root.style.paddingRight = '15px';
    document.body.style.margin = '0';
    try {
      mount('<plan-bench><plan-stage label="Tall"><div style="height: 2000px">tall</div></plan-stage></plan-bench>');
      await expect.element(page.getByText('tall')).toBeVisible();
      expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
      expect(Math.round(frames(document.getElementById('tall'))[0].getBoundingClientRect().right))
        .toBeLessThanOrEqual(root.clientWidth - 15);
    } finally {
      root.style.paddingRight = '';
      document.body.style.margin = '';
    }
  });

  it('makes the page no taller than the isolated stage: the live region stands nowhere below it', async () => {
    history.replaceState(null, '', '?state=short');
    document.body.style.margin = '0';
    try {
      mount('<plan-bench><plan-stage label="Short"><span>short</span></plan-stage></plan-bench>');
      await expect.element(page.getByText('short')).toBeVisible();
      const root = document.documentElement;
      expect(root.scrollHeight).toBeLessThanOrEqual(root.clientHeight);
      expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
    } finally {
      document.body.style.margin = '';
    }
  });

  it('returns from isolate with Escape or the corner link, keeping every other setting', async () => {
    history.replaceState(null, '', '?theme=dark&state=b');
    mount('<plan-bench><plan-stage label="A"><span>first</span></plan-stage><plan-stage label="B"><span>second</span></plan-stage></plan-bench>');
    const back = page.getByRole('link', { name: 'Every state' });
    await expect.element(back).toBeVisible();
    expect(new URL(back.element().href).searchParams.has('state')).toBe(false);
    await press('{Escape}');
    await expect.element(page.getByText('first')).toBeVisible();
    expect(query().has('state')).toBe(false);
    expect(query().get('theme')).toBe('dark');
    expect(bench().shadowRoot.querySelector('.bar').checkVisibility()).toBe(true);
    expect(bench().shadowRoot.querySelector('.back').hidden).toBe(true);
  });

  it('isolates the stage its isolate attribute names', async () => {
    mount('<plan-bench isolate="b"><plan-stage label="A"><span>first</span></plan-stage><plan-stage label="B"><span>second</span></plan-stage></plan-bench>');
    await expect.element(page.getByText('second')).toBeVisible();
    await expect.element(page.getByText('first')).not.toBeVisible();
  });

  it('says so when no stage has that name, with a way back that keeps the scheme', async () => {
    history.replaceState(null, '', '?theme=dark&state=nope');
    mount('<plan-bench><plan-stage label="Default"><span>x</span></plan-stage></plan-bench>');
    await expect.element(page.getByText('No state named "nope".')).toBeVisible();
    const back = new URL(page.getByRole('link', { name: 'Show every state' }).element().href);
    expect(back.searchParams.get('theme')).toBe('dark');
    expect(back.searchParams.has('state')).toBe(false);
  });
});

describe('plan-bench: keys, the URL and the change event', () => {
  it('ignores its keys while text is typed, inside a stage, or with a modifier', async () => {
    mount(`<input id="field"><plan-bench>${TWO}<plan-stage label="One"><button id="inner">in</button></plan-stage></plan-bench>`);
    document.getElementById('field').focus();
    await press('2');
    expect(frames()[0].dataset.variant).toBe('warm');
    document.getElementById('inner').focus();
    await press('2');
    expect(frames()[0].dataset.variant).toBe('warm');
    document.body.focus();
    await press('{Control>}2{/Control}');
    expect(frames()[0].dataset.variant).toBe('warm');
  });

  it('keeps URL parameters it does not own', async () => {
    history.replaceState(null, '', '?mine=1');
    mount('<plan-bench></plan-bench>');
    await press('s');
    expect(query().get('mine')).toBe('1');
    expect(query().get('theme')).toBe('light');
  });

  it('fires plan-bench-change with every setting and what changed', async () => {
    mount(`<plan-bench>${TWO}<plan-knob name="size" options="16 17" attr="size"></plan-knob><plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    const seen = [];
    const record = (e) => seen.push(e.detail);
    document.addEventListener('plan-bench-change', record);
    await press('2');
    document.removeEventListener('plan-bench-change', record);
    expect(seen.at(-1).changed).toEqual(['variant']);
    expect(seen.at(-1).state).toMatchObject({ variant: 'cool', compare: null, theme: 'system', knobs: { size: '16' } });
  });

  it('changes settings from code with set()', () => {
    mount(`<plan-bench>${TWO}<plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    bench().set({ variant: 'cool', theme: 'dark' });
    expect(frames()[0].dataset.variant).toBe('cool');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('finds the stages another element slots into it', async () => {
    customElements.define('slotting-host', class extends HTMLElement {
      connectedCallback() {
        this.attachShadow({ mode: 'open' }).innerHTML = `<plan-bench>${TWO}<section><slot></slot></section></plan-bench>`;
      }
    });
    mount('<slotting-host><plan-stage label="Slotted"><b>x</b></plan-stage></slotting-host>');
    await press('2');
    expect(frames()[0].dataset.variant).toBe('cool');
  });
});

describe('plan-bench: extensions', () => {
  it('registers a knob type and draws its control', async () => {
    window.PlanBench.registerKnobType('stepper', {
      parse: (raw) => (raw === null ? 1 : Number(raw)),
      format: (v) => String(v),
      control: (knob, ctx) => {
        const b = document.createElement('button');
        b.textContent = 'More';
        b.addEventListener('click', () => ctx.set(ctx.value() + 1));
        return b;
      },
      sync: (control, v) => { control.dataset.v = String(v); },
      next: (v) => v + 1,
    });
    mount('<plan-bench><plan-knob name="n" label="Count" type="stepper" attr="n"></plan-knob><plan-stage label="One"><b>x</b></plan-stage></plan-bench>');
    await group('Count').getByRole('button', { name: 'More' }).click();
    expect(document.querySelector('plan-stage').getAttribute('n')).toBe('2');
  });

  it('registers an overlay, offers it when the bench names it, and starts, updates and stops it', async () => {
    const calls = [];
    window.PlanBench.registerOverlay('probe', {
      label: 'Probe', key: 'q',
      start(ctx) {
        calls.push(`start ${ctx.frames().length}`);
        ctx.layer.append(Object.assign(document.createElement('i'), { className: 'probe-mark' }));
        return { update: () => calls.push('update'), stop: () => calls.push('stop') };
      },
    });
    mount('<plan-bench overlays="probe"><plan-stage label="One"><b>x</b></plan-stage></plan-bench>');
    await expect.element(group('Overlays').getByRole('button', { name: 'Rulers' })).not.toBeInTheDocument();
    await press('q');
    expect(calls.slice(0, 2)).toEqual(['start 1', 'update']);
    expect(bench().shadowRoot.querySelector('.probe-mark')).not.toBeNull();
    expect(query().get('overlays')).toBe('probe');
    bench().set({ theme: 'dark' });
    expect(calls.at(-1)).toBe('update');
    await group('Overlays').getByRole('button', { name: 'Probe' }).click();
    expect(calls.at(-1)).toBe('stop');
    expect(bench().shadowRoot.querySelector('.probe-mark')).toBeNull();
  });

  it('lets the page redraw on plan-bench-change before the overlays measure', () => {
    const seen = [];
    window.PlanBench.registerOverlay('reader', { label: 'Reader', start: (ctx) => ({ update: () => seen.push(ctx.frames()[0].textContent) }) });
    mount(`<plan-bench overlays="reader">${TWO}<plan-stage label="One"><b>x</b></plan-stage></plan-bench>`);
    bench().addEventListener('plan-bench-change', (e) => { frames()[0].textContent = e.detail.state.variant; });
    bench().set({ overlays: ['reader'] });
    bench().set({ variant: 'cool' });
    expect(seen.at(-1)).toBe('cool');
  });

  it('redraws a running overlay when a frame\'s content changes', async () => {
    let draws = 0;
    window.PlanBench.registerOverlay('counter', { label: 'Counter', start: () => ({ update: () => { draws += 1; } }) });
    mount('<plan-bench overlays="counter"><plan-stage label="One"><b>x</b></plan-stage></plan-bench>');
    bench().set({ overlays: ['counter'] });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const before = draws;
    frames()[0].innerHTML = '<i>drawn late</i>';
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    expect(draws).toBeGreaterThan(before);
  });

  it('runs an extension queued after it loaded at once', () => {
    const seen = [];
    window.PlanBenchQueue.push((api) => seen.push(typeof api.registerOverlay));
    expect(seen).toEqual(['function']);
  });
});

describe('the rulers overlay', () => {
  const PANEL = `<plan-bench overlays="rulers"><plan-stage label="One">
      <div style="display: flex; gap: 12px; align-items: flex-start">
        <button id="a" style="all: unset; display: block; width: 100px; height: 30px; padding: 4px 8px">Alpha</button>
        <span id="b" style="display: block; width: 40px; height: 20px; margin-top: 7px">Beta</span>
      </div></plan-stage></plan-bench>`;
  const label = (name) => bench().shadowRoot.querySelector(`[data-ruler="${name}"]`);

  it('guides the edges and midlines of the element under the pointer, with its size, padding and offset', async () => {
    mount(PANEL);
    await press('r');
    await userEvent.hover(page.getByRole('button', { name: 'Alpha' }));
    expect(label('hover').textContent).toBe('116 × 38 · padding 4 8 · at 16, 16');
    const layer = bench().shadowRoot.querySelector('[data-overlay="rulers"]');
    expect(layer.querySelectorAll('.g.h')).toHaveLength(3);
    expect(layer.querySelectorAll('.g.v')).toHaveLength(3);
    expect(layer.querySelectorAll('.g.mid')).toHaveLength(2);
  });

  it('pins two elements on click, measures the gap and the offset between their centers, and does not click through', async () => {
    mount(PANEL);
    let clicked = 0;
    document.getElementById('a').addEventListener('click', () => { clicked += 1; });
    await press('r');
    await userEvent.click(page.getByRole('button', { name: 'Alpha' }));
    // Beside the word, not on it: a click on its glyphs pins the text run instead of the span.
    await page.getByText('Beta').click({ position: { x: 38, y: 10 } });
    expect(clicked).toBe(0);
    const d = label('distance').dataset;
    expect([d.gapX, d.gapY, d.midX, d.midY]).toEqual(['12', '0', '90', '-2']);
    expect(label('distance').textContent).toBe('A to B · gap 12 across, 0 down · centers 90 across, -2 down');
    await press('{Escape}');
    expect(label('distance')).toBeNull();
  });

  it('works from the keyboard: it follows focus, p pins, and Shift with an arrow walks the tree', async () => {
    mount(PANEL);
    await press('r');
    document.getElementById('a').focus();
    expect(label('hover').textContent).toMatch(/^116 × 38/);
    await press('p');
    expect(label('A').textContent).toMatch(/^A · 116 × 38/);
    await press('{Shift>}{ArrowRight}{/Shift}');
    expect(label('hover').textContent).toMatch(/^40 × 20/);
    await press('p');
    expect(label('distance')).not.toBeNull();
    await press('{Shift>}{ArrowUp}{/Shift}');
    expect(label('hover').textContent).toMatch(/· at 16, 16$/);
    await press('{Escape}');
    expect(label('A')).toBeNull();
  });

  it('announces pins, walks and Escape, never a hover', async () => {
    mount(PANEL);
    const live = () => bench().shadowRoot.querySelector('[aria-live]').textContent;
    await press('r');
    await userEvent.hover(page.getByRole('button', { name: 'Alpha' }));
    document.getElementById('a').focus();
    expect(live()).toBe('');
    await press('p');
    expect(live()).toBe('A · 116 × 38 · padding 4 8 · at 16, 16');
    await press('{Shift>}{ArrowRight}{/Shift}');
    expect(live()).toMatch(/^40 × 20/);
    await press('{Escape}');
    expect(live()).toBe('Pins cleared');
  });

  it('clicks through on Alt+click, without pinning', async () => {
    mount(PANEL);
    let clicked = 0;
    document.getElementById('a').addEventListener('click', () => { clicked += 1; });
    await press('r');
    await page.getByRole('button', { name: 'Alpha' }).click({ modifiers: ['Alt'] });
    expect(clicked).toBe(1);
    expect(label('A')).toBeNull();
  });

  it('stacks its tags so none overlaps another', async () => {
    mount(PANEL);
    await press('r');
    await page.getByRole('button', { name: 'Alpha' }).click();
    await page.getByText('Beta').click({ position: { x: 38, y: 10 } });
    const tags = [...bench().shadowRoot.querySelectorAll('[data-overlay="rulers"] .tag')].map((t) => t.getBoundingClientRect());
    expect(tags.length).toBe(3);
    for (const [i, r] of tags.entries()) {
      for (const q of tags.slice(i + 1)) expect(r.bottom <= q.top || q.bottom <= r.top || r.right <= q.left || q.right <= r.left).toBe(true);
    }
  });

  const overlaps = (r, q) => r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top;
  const layerRects = (sel) => [...bench().shadowRoot.querySelectorAll(`[data-overlay="rulers"] ${sel}`)].map((n) => n.getBoundingClientRect());

  it('keeps every tag off the boxes it measures: two pins in one row, tags stacked above them', async () => {
    mount(`<plan-bench overlays="rulers"><plan-stage label="One">
      <div style="padding-top: 80px"><button id="ctl" style="display: inline-flex; gap: 8px; padding: 6px 10px">
        <span id="lab">Open beside the graph</span><kbd id="cap" style="border: 1px solid; padding: 0 4px">Enter</kbd></button></div>
      </plan-stage></plan-bench>`);
    await press('r');
    await page.elementLocator(document.getElementById('lab')).click();
    await page.elementLocator(document.getElementById('cap')).click({ position: { x: 3, y: 3 } });
    const boxes = layerRects('.box');
    const tags = layerRects('.tag');
    expect(boxes.length).toBe(2);
    expect(tags.length).toBe(3);
    for (const t of tags) for (const b of boxes) expect(overlaps(t, b), 'a tag covers a pinned box').toBe(false);
    const top = Math.min(...boxes.map((b) => b.top));
    for (const t of tags) expect(t.bottom).toBeLessThanOrEqual(top + 0.5);
  });

  it('puts the tags below the lowest box when there is no room above', async () => {
    mount(`<plan-bench overlays="rulers"><plan-stage label="One" style="margin-bottom: 3000px">
      <div id="row" style="display: flex; gap: 12px"><span id="x" style="display: block; width: 90px; height: 24px">Left</span>
        <span id="y" style="display: block; width: 90px; height: 24px">Right</span></div></plan-stage></plan-bench>`);
    await press('r');
    document.getElementById('row').scrollIntoView({ block: 'start' });
    await page.elementLocator(document.getElementById('x')).click();
    await page.elementLocator(document.getElementById('y')).click();
    const boxes = layerRects('.box');
    const tags = layerRects('.tag');
    expect(boxes.length).toBe(2);
    for (const t of tags) for (const b of boxes) expect(overlaps(t, b), 'a tag covers a pinned box').toBe(false);
    const bottom = Math.max(...boxes.map((b) => b.bottom));
    for (const t of tags) expect(t.top).toBeGreaterThanOrEqual(bottom - 0.5);
  });

  it('reports how far an element\'s content overflows it', async () => {
    mount(`<plan-bench overlays="rulers"><plan-stage label="One">
      <div id="clip" style="width: 60px; height: 40px; overflow: hidden; white-space: nowrap">a line far too long for its box</div>
      </plan-stage></plan-bench>`);
    await press('r');
    document.getElementById('clip').tabIndex = 0;
    document.getElementById('clip').focus();
    expect(label('hover').textContent).toMatch(/ · overflows \d+(\.\d)? across$/);
  });

  it('reports the insets of a pin inside another, and how far off center it sits', async () => {
    mount(`<plan-bench overlays="rulers"><plan-stage label="One">
      <div id="outer" style="position: relative; width: 100px; height: 40px"><i id="inner" style="position: absolute; left: 4px; top: 4px; width: 20px; height: 10px"></i></div>
      </plan-stage></plan-bench>`);
    await press('r');
    await page.elementLocator(document.getElementById('outer')).click({ position: { x: 80, y: 30 } });
    await page.elementLocator(document.getElementById('inner')).click();
    const d = label('distance').dataset;
    expect([d.insetLeft, d.insetRight, d.insetTop, d.insetBottom, d.offX, d.offY]).toEqual(['4', '76', '4', '26', '-36', '-11']);
    expect(label('distance').textContent).toBe('B inside A · insets 4 left, 76 right, 4 top, 26 bottom · off center -36 across, -11 down');
  });

  it('guides a text run: its baseline, cap height and x-height, from its ink', async () => {
    mount(`<plan-bench overlays="rulers"><plan-stage label="One">
      <p style="margin: 0; font: 20px Arial, sans-serif"><span id="label">Label</span></p>
      </plan-stage></plan-bench>`);
    await press('r');
    await userEvent.hover(page.getByText('Label'));
    expect(label('hover').textContent).toMatch(/^text · Arial 20px · cap \d+(\.\d)? · x \d+(\.\d)? · baseline at /);
    const [baseline, capTop, xTop] = [...bench().shadowRoot.querySelectorAll('[data-overlay="rulers"] .hover .g.h')].map((g) => g.getBoundingClientRect().top);
    const probe = document.createElement('span');
    probe.style.cssText = 'display: inline-block; width: 0; height: 0';
    document.getElementById('label').append(probe);
    const truth = probe.getBoundingClientRect().bottom;
    probe.remove();
    expect(Math.abs(baseline - truth)).toBeLessThan(1);
    expect(capTop).toBeLessThan(xTop);
    expect(xTop).toBeLessThan(baseline);
  });

  it('pins text runs, and reports the offset between their cap-height centers beside their box centers', async () => {
    mount(`<plan-bench overlays="rulers"><plan-stage label="One">
      <p style="margin: 0; font: 20px Arial, sans-serif"><span>Label</span> <span style="position: relative; top: 3px">Cap</span></p>
      </plan-stage></plan-bench>`);
    await press('r');
    await page.getByText('Label').click();
    await page.getByText('Cap', { exact: true }).click();
    const d = label('distance').dataset;
    expect([d.midY, d.capY]).toEqual(['3', '3']);
    expect(label('distance').textContent).toMatch(/^A to B · gap [\d.]+ across, 0 down · centers [\d.]+ across, 3 down · cap centers 3 down$/);
    expect(label('A').textContent).toMatch(/^A · text · Arial 20px/);
  });

  it('measures inside a same-origin iframe, where it sits on the page', async () => {
    mount(`<plan-bench overlays="rulers"><plan-stage label="One"></plan-stage></plan-bench>`);
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'display: block; width: 200px; height: 80px; border: 0';
    iframe.srcdoc = '<body style="margin: 0"><b id="in" style="display: block; width: 40px; height: 20px; margin: 10px"></b></body>';
    const loaded = new Promise((done) => iframe.addEventListener('load', done, { once: true }));
    frames()[0].append(iframe);
    await loaded;
    await press('r');
    bench().set({ theme: 'light' });
    const inner = iframe.contentDocument.getElementById('in');
    inner.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, composed: true, clientX: 20, clientY: 20 }));
    expect(label('hover').textContent).toBe('40 × 20 · padding 0 · at 26, 26');
    const box = bench().shadowRoot.querySelector('[data-overlay="rulers"] .hover .box').getBoundingClientRect();
    const at = iframe.getBoundingClientRect();
    expect([Math.round(box.left - at.left), Math.round(box.top - at.top)]).toEqual([10, 10]);
  });
});

describe('the outline overlay', () => {
  it('outlines inside a same-origin iframe too, and takes it back', async () => {
    mount('<plan-bench><plan-stage label="One"></plan-stage></plan-bench>');
    const iframe = document.createElement('iframe');
    iframe.srcdoc = '<b id="in">x</b>';
    const loaded = new Promise((done) => iframe.addEventListener('load', done, { once: true }));
    frames()[0].append(iframe);
    await loaded;
    await press('o');
    const inner = iframe.contentDocument.getElementById('in');
    expect(iframe.contentWindow.getComputedStyle(inner).outlineStyle).toBe('solid');
    await press('o');
    expect(iframe.contentWindow.getComputedStyle(inner).outlineStyle).toBe('none');
  });

  it('outlines every element inside every stage, and stops', async () => {
    mount('<plan-bench><plan-stage label="One"><p><b id="inner">x</b></p></plan-stage></plan-bench>');
    await group('Overlays').getByRole('button', { name: 'Outline' }).click();
    expect(getComputedStyle(document.getElementById('inner')).outlineStyle).toBe('solid');
    await press('o');
    expect(getComputedStyle(document.getElementById('inner')).outlineStyle).toBe('none');
  });
});
