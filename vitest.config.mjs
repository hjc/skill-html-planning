// Two Vitest projects:
//   unit     plain Vitest in Node: tests/**/*.test.js (planr's engine, CLI, loader, theme, and the bench's static rules)
//   browser  Vitest browser mode on the installed Chromium-based browser: tests/**/*.browser.test.js (the design bench)
// The browser is the installed Edge by default, never Playwright's own download; set PLANR_TEST_BROWSER=chrome to use
// the installed Chrome instead. Vite serves the repository root, so a browser test imports the skill's files from
// skills/html-planning/ as they ship.
import { defineConfig, configDefaults } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';

const channel = process.env.PLANR_TEST_BROWSER || 'msedge';

/**
 * A browser command: emulate a media feature (prefers-color-scheme, prefers-reduced-motion) for the page the test
 * runs in. Called from a test as `commands.emulateMedia({ colorScheme: 'dark' })`.
 * @param {import('vitest/node').BrowserCommandContext} ctx
 * @param {{ colorScheme?: 'light' | 'dark' | null, reducedMotion?: 'reduce' | 'no-preference' | null }} media
 */
async function emulateMedia(ctx, media) {
  await ctx.page.emulateMedia(media);
}

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'node',
          include: ['tests/**/*.test.js'],
          exclude: [...configDefaults.exclude, 'tests/**/*.browser.test.js'],
        },
      },
      {
        test: {
          name: 'browser',
          include: ['tests/**/*.browser.test.js'],
          exclude: [...configDefaults.exclude],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({ launchOptions: { channel } }),
            instances: [{ browser: 'chromium' }],
            commands: { emulateMedia },
          },
        },
      },
    ],
  },
});
