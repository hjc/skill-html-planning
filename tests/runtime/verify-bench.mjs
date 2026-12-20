// browser.mjs --script for examples/design-bench.html, run by verify-runtime.mjs over file://. The design bench loads
// beside the plan runtime from the skill folder, its tags written in the page's own HTML upgrade, and it drives the
// page: a digit key picks a variant and the address keeps it. Every field in `pass` must be true.
export default async (page) => {
  const pass = {};
  await page.waitForFunction(() => customElements.get('plan-bench') && customElements.get('plan-stage')
    && document.querySelector('plan-section h2'), null, { timeout: 30000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

  pass.registered = await page.evaluate(() => ['plan-bench', 'plan-variant', 'plan-knob', 'plan-stage']
    .every((tag) => !!customElements.get(tag)));
  pass.runtimeToo = await page.evaluate(() => !!customElements.get('plan-section') && !!document.querySelector('plan-section h2'));
  pass.barDrawn = await page.evaluate(() => {
    const bench = document.querySelector('plan-bench');
    return !!bench.shadowRoot && bench.shadowRoot.querySelectorAll('button').length > 2;
  });
  pass.stageFramed = await page.evaluate(() => (document.querySelector('plan-stage').frames || []).length === 1);
  pass.tightFirst = await page.evaluate(() => getComputedStyle(document.querySelector('plan-stage').frames[0]).getPropertyValue('--gap').trim() === '4px');

  await page.click('plan-header');
  await page.keyboard.press('2');
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  pass.keyPicksVariant = await page.evaluate(() => new URLSearchParams(location.search).get('variant') === 'loose'
    && getComputedStyle(document.querySelector('plan-stage').frames[0]).getPropertyValue('--gap').trim() === '16px');
  return { pass };
};
