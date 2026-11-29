// Probes how the built extension sees a LinkedIn tab in different lifecycle states.
// Run from the repo root after `npm run build:extension`. Uses only synthetic pages.
import path from 'node:path';
import fs from 'node:fs';
import { chromium } from 'playwright';

const dist = path.resolve('extension-dist');
if (!fs.existsSync(path.join(dist, 'manifest.json'))) {
  console.error('extension-dist/ is missing. Run `npm run build:extension` first.');
  process.exit(1);
}
const SAVED = 'https://www.linkedin.com/my-items/saved-posts/';
const context = await chromium.launchPersistentContext('', {
  headless: false,
  args: ['--headless=new', `--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
});
const watchdog = setTimeout(() => { console.error('Timed out'); process.exit(1); }, 60000);
try {
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker');
  const id = new URL(worker.url()).host;
  await context.route('https://www.linkedin.com/**', route =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><main>Synthetic page</main></body></html>' }));
  const ext = await context.newPage();
  await ext.goto(`chrome-extension://${id}/dashboard.html`);
  console.log('Chromium', context.browser()?.version() ?? '', '| granted', JSON.stringify(await ext.evaluate(() => chrome.permissions.getAll())));

  const probe = () => ext.evaluate(async () => {
    const all = await chrome.tabs.query({ url: 'https://www.linkedin.com/*' });
    const tab = all[all.length - 1];
    const out = { savedPostsQuery: (await chrome.tabs.query({ url: 'https://www.linkedin.com/my-items/saved-posts*' })).length };
    if (!tab) return out;
    Object.assign(out, { url: tab.url, status: tab.status, discarded: tab.discarded });
    try { await chrome.tabs.sendMessage(tab.id, { type: 'PING' }); out.ping = 'ok'; } catch (e) { out.ping = e.message; }
    try { await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] }); out.inject = 'ok'; } catch (e) { out.inject = e.message; }
    return out;
  });
  const closeLinkedInTabs = () => ext.evaluate(async () => {
    for (const t of await chrome.tabs.query({ url: 'https://www.linkedin.com/*' })) await chrome.tabs.remove(t.id);
  });

  const states = {
    'direct load': async page => { await page.goto(SAVED); },
    'in-app navigation into Saved Posts': async page => {
      await page.goto('https://www.linkedin.com/feed/');
      await page.evaluate(() => history.pushState({}, '', '/my-items/saved-posts/'));
    },
    'in-app navigation away from Saved Posts': async page => {
      await page.goto(SAVED);
      await page.evaluate(() => history.pushState({}, '', '/feed/'));
    },
    'discarded by Memory Saver': async page => {
      await page.goto(SAVED);
      await ext.bringToFront();
      await ext.evaluate(async () => {
        const [tab] = await chrome.tabs.query({ url: 'https://www.linkedin.com/my-items/saved-posts*' });
        await chrome.tabs.discard(tab.id);
      });
    },
  };
  for (const [name, setup] of Object.entries(states)) {
    const page = await context.newPage();
    await setup(page);
    console.log(`${name}: ${JSON.stringify(await probe())}`);
    await closeLinkedInTabs();
  }
} finally {
  clearTimeout(watchdog);
  await context.close().catch(() => {});
}
