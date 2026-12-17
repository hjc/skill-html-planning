// browser.mjs --script for examples/sample-plan.html, run by verify-runtime.mjs
// after verify-theme.mjs. At every width, neither floating button ever covers
// the plan, and the contents panel never takes the page over: a column when
// wide, closed until asked for when narrow. Every field in `pass` must be true.
const WIDTHS = [1440, 1024, 901, 900, 640, 360];

const ready = (page) => page.waitForFunction(
  () => document.querySelector('.plan-settings-gear') && document.querySelector('.plan-tree a.active'), null, { timeout: 30000 });

// What is drawn where. `main` is the plan's text column, padding left out.
const boxes = (page) => page.evaluate(() => {
  const box = (sel) => {
    const el = document.querySelector(sel);
    if (!el || !el.getClientRects().length) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width };
  };
  const main = document.querySelector('main');
  const s = getComputedStyle(main);
  const m = main.getBoundingClientRect();
  return {
    gear: box('.plan-settings-gear'), opener: box('.tree-opener'), tree: box('.plan-tree'),
    nav: box('plan-nav'), settings: box('.plan-settings-panel'), last: box('plan-nav > :last-child'),
    main: { left: m.left + parseFloat(s.paddingLeft), right: m.right - parseFloat(s.paddingRight) },
    view: { width: innerWidth, height: innerHeight },
  };
});
const click = (page, sel) => page.click(sel);
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('plan-view-settings') || '{}'));

export default async (page) => {
  const pass = {};
  const size = async (width) => {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  };
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await ready(page);

  for (const width of WIDTHS) {
    await size(width);
    await page.evaluate(() => scrollTo(0, 1500));
    const b = await boxes(page);
    pass[`clear${width}`] = [b.gear, b.opener, b.tree].every((x) => !x || x.right <= b.main.left);
    pass[`panel${width}`] = width > 900 ? b.tree !== null && b.tree.width <= 220 : b.tree === null && b.opener !== null;
  }

  // Narrow: opens over part of the page, and each way out closes it. Nothing is stored.
  await size(640);
  const isOpen = async () => (await boxes(page)).tree !== null;
  await click(page, '.tree-opener');
  let b = await boxes(page);
  pass.narrowOpensPartly = b.tree !== null && b.tree.width <= b.view.width / 2;
  await page.keyboard.press('Escape');
  pass.escapeCloses = !await isOpen()
    && await page.evaluate(() => document.activeElement.classList.contains('tree-opener'));
  await click(page, '.tree-opener');
  await page.mouse.click(600, 400);
  pass.outsideCloses = !await isOpen();
  await click(page, '.tree-opener');
  await click(page, '.plan-tree a');
  pass.pickingCloses = !await isOpen();
  await click(page, '.tree-opener');
  await click(page, '.tree-toggle');
  pass.toggleCloses = !await isOpen();
  pass.narrowStoresNothing = !('treeCollapsed' in await stored(page));
  await click(page, '.tree-opener');
  await size(1440);
  await size(640);
  pass.crossingCloses = !await isOpen();

  // The settings panel stays on screen from the rail, at the smallest width too.
  await size(360);
  await click(page, '.plan-settings-gear');
  b = await boxes(page);
  pass.settingsOnScreen = b.settings !== null && b.settings.left >= 0 && b.settings.top >= 0
    && b.settings.right <= b.view.width && b.settings.bottom <= b.gear.top;
  await page.keyboard.press('Escape');

  // Wide: collapsing leaves the rail, and is kept.
  await size(1440);
  await click(page, '.tree-toggle');
  await page.reload();
  await ready(page);
  b = await boxes(page);
  pass.collapseKept = b.tree === null && b.opener !== null && b.opener.right <= b.main.left && b.gear.right <= b.main.left;
  await click(page, '.tree-opener');
  pass.wideReopens = await isOpen();

  // The top nav instead: the gear is inside the bar, clear of its links.
  await page.evaluate(() => document.querySelector('[data-setting="sidebar"]').click());
  await size(1024);
  b = await boxes(page);
  pass.gearInNav = b.nav !== null && b.opener === null && b.gear.top >= b.nav.top && b.gear.bottom <= b.nav.bottom
    && b.last.right <= b.gear.left;

  await page.evaluate(() => localStorage.clear());
  return { pass };
};
