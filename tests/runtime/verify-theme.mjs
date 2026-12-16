// browser.mjs --script for examples/sample-plan.html, run by verify-runtime.mjs
// after verify-diagrams.mjs. Which palette the page draws in, and what changes
// it: the system, the gear's Theme setting (stored), a data-theme it was served
// with, and a host page's message, to a sandboxed frame included. Colours are
// read off what was drawn, diagrams too. Every field in `pass` must be true.
const DARK = 'rgb(13, 17, 23)';
const LIGHT = 'rgb(255, 255, 255)';

const settle = (frame) => frame.waitForFunction(
  () => document.querySelectorAll('plan-diagram').length > 0
     && document.querySelectorAll('.diagram-render[aria-busy]').length === 0
     && document.querySelectorAll('.diagram-render svg').length === document.querySelectorAll('plan-diagram').length
     && document.querySelector('.plan-settings select'),
  null, { timeout: 30000 },
);
const bg = (frame) => frame.evaluate(() => getComputedStyle(document.body).backgroundColor);
const waitBg = (frame, want) => frame.waitForFunction((w) => getComputedStyle(document.body).backgroundColor === w, want, { timeout: 5000 })
  .then(() => true, () => false);
// Diagrams redraw after the palette changes; wait for the colour, don't sample it.
const waitNode = (frame) => frame.waitForFunction(() => {
  const p = document.createElement('span');
  p.style.color = 'var(--node)';
  document.body.appendChild(p);
  const want = getComputedStyle(p).color;
  p.remove();
  const shapes = [...document.querySelectorAll('.diagram-render .node rect')];
  return shapes.length > 0 && shapes.every((r) => getComputedStyle(r).fill === want);
}, null, { timeout: 10000 }).then(() => true, () => false);
const choose = (page, value) => page.evaluate((v) => {
  const s = document.querySelector('.plan-settings select[data-setting="theme"]');
  s.value = v;
  s.dispatchEvent(new Event('change', { bubbles: true }));
}, value);
const shown = (page) => page.evaluate(() => document.querySelector('.plan-settings select').value);

export default async (page) => {
  const pass = {};
  await page.evaluate(() => localStorage.clear());

  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await settle(page);
  pass.systemLight = await bg(page) === LIGHT && await waitNode(page);
  pass.codeRecoloured = await page.evaluate(() => {
    const k = document.querySelector('.hljs-keyword');
    const p = document.createElement('span');
    p.style.color = 'var(--hl-keyword)';
    document.body.appendChild(p);
    const same = !!k && getComputedStyle(k).color === getComputedStyle(p).color;
    p.remove();
    return same;
  });

  await page.emulateMedia({ colorScheme: 'dark' });
  pass.followsSystemLive = await waitBg(page, DARK) && await waitNode(page);

  await choose(page, 'light');
  pass.gearForcesLight = await waitBg(page, LIGHT) && await waitNode(page);
  await page.reload();
  await settle(page);
  pass.gearChoiceKept = await bg(page) === LIGHT && await shown(page) === 'light';

  await choose(page, 'system');
  pass.gearBackToSystem = await waitBg(page, DARK) && await waitNode(page);

  // Quick changes must land on the last one, diagrams included.
  await choose(page, 'light');
  await choose(page, 'dark');
  await choose(page, 'light');
  pass.lastChangeWins = await waitBg(page, LIGHT) && await waitNode(page);
  pass.noDiagramErrors = await page.evaluate(() => document.querySelectorAll('.diagram-error').length === 0);

  // A top-level page has no host, so a message to itself is ignored.
  await page.evaluate(() => window.postMessage({ type: 'plan-theme', theme: 'dark' }, '*'));
  await page.waitForTimeout(200);
  pass.strayMessageIgnored = await bg(page) === LIGHT;
  await page.evaluate(() => localStorage.clear());

  // A sandboxed frame: an opaque origin, so no storage and no reach from outside.
  if (page.url().startsWith('http')) {
    await page.evaluate(() => {
      const f = document.createElement('iframe');
      f.id = 'host-probe';
      f.setAttribute('sandbox', 'allow-scripts');
      f.style.cssText = 'width: 1000px; height: 600px';
      f.src = location.href;
      document.body.appendChild(f);
    });
    const frame = await (await page.waitForSelector('#host-probe')).contentFrame();
    await frame.waitForURL(/http/);
    await settle(frame);
    pass.framedFollowsSystem = await bg(frame) === DARK;
    const tell = (theme) => page.evaluate((t) => document.getElementById('host-probe').contentWindow.postMessage({ type: 'plan-theme', theme: t }, '*'), theme);
    await tell('light');
    pass.hostSetsFrame = await waitBg(frame, LIGHT) && await waitNode(frame) && await shown(frame) === 'light';
    await tell('constructor');
    await page.waitForTimeout(200);
    pass.unknownThemeIgnored = await bg(frame) === LIGHT;
    await tell('system');
    pass.hostHandsBack = await waitBg(frame, DARK);
  }
  return { pass };
};
