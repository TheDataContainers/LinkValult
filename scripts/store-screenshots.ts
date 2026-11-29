import path from 'node:path';
import { chromium } from 'playwright';

// A temporary profile and invented posts keep real account data out of store assets.
export async function captureStoreScreenshots(extensionDir: string, outputDir: string) {
  const context = await chromium.launchPersistentContext('', {
    headless: false,
    args: ['--headless=new', `--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`],
  });
  const errors: string[] = [];
  try {
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15000 });
    const extensionId = new URL(worker.url()).host;
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
    await page.evaluate(async () => {
      const titles = [
        'Designing a reliable local-first workflow',
        'A checklist for thoughtful code reviews',
        'Keeping knowledge useful with small daily habits',
        'Building accessible interfaces from the start',
        'From saved ideas to a searchable personal archive',
      ];
      const posts = titles.map((title, i) => ({
        id: `store-demo-${i}`,
        urn: `urn:li:activity:${7000000000000000000n + BigInt(i)}`,
        authorName: `Example Author ${i + 1}`,
        authorHeadline: 'Synthetic demonstration data',
        authorUrl: '',
        postUrl: `https://www.linkedin.com/feed/update/urn:li:activity:${7000000000000000000n + BigInt(i)}/`,
        content: `${title}. This fictional post demonstrates LinkVault's local archive, notes, and exports. No real account data is used.`,
        savedAtLabel: '1w', mediaType: 'Text', mediaUrls: [], hashtags: [],
        extractedAt: '2026-11-28T00:00:00Z', topics: ['Knowledge'],
        intent: 'Update', readingStatus: 'unread', notes: '',
      }));
      // Chrome is available inside the extension page, not in the build process.
      await (globalThis as any).chrome.storage.local.set({ linkvault_workbench_posts: posts });
    });
    await page.reload();
    await page.locator('#postsTbody tr').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(outputDir, 'screenshot-1-workbench-1280x800.png') });
    await page.locator('[data-tab="privacy"]').click();
    await page.locator('#tab-privacy').waitFor({ state: 'visible' });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(outputDir, 'screenshot-2-privacy-1280x800.png') });
    if (errors.length) throw new Error(`Store screenshot page errors: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
}
