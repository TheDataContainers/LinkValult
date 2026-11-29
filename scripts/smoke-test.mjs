// LinkVault smoke test: builds the unpacked extension, syntax-checks every
// generated script, validates the manifest, then loads the extension in
// headless Chromium and fails on any console or page error.
//
// The browser step needs Playwright with a Chromium build. If Playwright is
// not installed, that step is skipped with a notice (run `npx playwright
// install chromium` once to enable it locally).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = process.cwd();
const distDir = path.join(root, 'extension-dist');
const shotsDir = path.join(root, 'smoke-output');
const failures = [];
const fail = (msg) => {
  failures.push(msg);
  console.error(`  FAIL ${msg}`);
};
const pass = (msg) => console.log(`  ok   ${msg}`);

console.log('1. Build unpacked extension');
execFileSync(process.execPath, [path.join(root, 'node_modules/tsx/dist/cli.mjs'), 'scripts/export-extension.ts'], {
  stdio: 'inherit',
});

console.log('2. Syntax-check generated scripts');
const jsFiles = fs
  .readdirSync(distDir, { recursive: true })
  .map(String)
  .filter((f) => f.endsWith('.js'));
for (const file of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', path.join(distDir, file)], { stdio: 'pipe' });
    pass(file);
  } catch (err) {
    fail(`${file} has a syntax error:\n${String(err.stderr || err.message).trim()}`);
  }
}

console.log('3. Validate manifest');
const manifest = JSON.parse(fs.readFileSync(path.join(distDir, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
manifest.version === pkg.version
  ? pass(`version ${manifest.version} matches package.json`)
  : fail(`manifest version ${manifest.version} != package.json ${pkg.version}`);
/Not affiliated with LinkedIn/.test(manifest.description)
  ? pass('description carries the non-affiliation line')
  : fail('description is missing "Not affiliated with LinkedIn"');
manifest.description.length <= 132
  ? pass(`description is ${manifest.description.length}/132 chars`)
  : fail(`description is ${manifest.description.length} chars (store limit 132)`);
(manifest.permissions || []).includes('unlimitedStorage')
  ? fail('manifest still requests unlimitedStorage')
  : pass('unlimitedStorage permission removed');
for (const icon of Object.values(manifest.icons || {})) {
  fs.existsSync(path.join(distDir, icon)) ? pass(`icon ${icon} exists`) : fail(`icon ${icon} is missing`);
}

console.log('4. Load extension in headless Chromium');
let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  console.warn('  skip Playwright not installed; browser checks skipped');
}

if (chromium) {
  fs.mkdirSync(shotsDir, { recursive: true });
  const context = await chromium.launchPersistentContext('', {
    headless: false,
    args: ['--headless=new', `--disable-extensions-except=${distDir}`, `--load-extension=${distDir}`],
  });
  try {
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15000 });
    const extensionId = new URL(worker.url()).host;
    pass(`service worker started (${extensionId})`);

    const openPage = async (file, viewport) => {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      await page.setViewportSize(viewport);
      await page.goto(`chrome-extension://${extensionId}/${file}`);
      await page.waitForTimeout(600);
      return { page, errors };
    };

    const popup = await openPage('popup.html', { width: 380, height: 600 });
    await popup.page.screenshot({ path: path.join(shotsDir, 'popup.png'), fullPage: true });
    popup.errors.length ? fail(`popup.html errors: ${popup.errors.join(' | ')}`) : pass('popup.html loads with no errors');

    const dash = await openPage('dashboard.html', { width: 1280, height: 800 });
    await dash.page.screenshot({ path: path.join(shotsDir, 'dashboard-empty.png') });
    dash.errors.length
      ? fail(`dashboard.html errors: ${dash.errors.join(' | ')}`)
      : pass('dashboard.html loads with no errors');

    // A failed local save must surface as a visible banner, not vanish silently.
    await dash.page.evaluate(() =>
      chrome.storage.local.set({ linkvault_last_write_error: { message: 'QUOTA_BYTES quota exceeded', at: Date.now() } }),
    );
    await dash.page.waitForTimeout(300);
    (await dash.page.isVisible('#writeErrorBanner'))
      ? pass('write-error banner appears after a failed save')
      : fail('write-error banner did not appear');
    await dash.page.screenshot({ path: path.join(shotsDir, 'dashboard-write-error.png') });
    await dash.page.click('#dismissWriteErrorBtn');
    await dash.page.waitForTimeout(300);
    (await dash.page.isVisible('#writeErrorBanner'))
      ? fail('write-error banner did not dismiss')
      : pass('write-error banner dismisses');

    // Quota guard: 5,000 posts must save to chrome.storage.local without
    // the unlimitedStorage permission.
    const seeded = await dash.page.evaluate(async () => {
      const posts = [];
      for (let i = 0; i < 5000; i += 1) {
        posts.push({
          id: `smoke-${i}`,
          urn: `urn:li:activity:${7000000000000000000 + i}`,
          authorName: `Smoke Author ${i}`,
          authorHeadline: 'Smoke check persona',
          authorUrl: 'https://www.linkedin.com/in/smoke/',
          postUrl: `https://www.linkedin.com/feed/update/urn:li:activity:${7000000000000000000 + i}/`,
          content: `Smoke post ${i}: validating local storage quota.`,
          savedAtLabel: '1w',
          mediaType: 'Text',
          mediaUrls: [],
          hashtags: [],
          extractedAt: new Date().toISOString(),
          topics: [],
          intent: 'Update',
          readingStatus: 'unread',
          notes: '',
        });
      }
      await chrome.storage.local.set({ linkvault_workbench_posts: posts });
      const res = await chrome.storage.local.get('linkvault_workbench_posts');
      const count = res.linkvault_workbench_posts.length;
      await chrome.storage.local.set({ linkvault_workbench_posts: [] });
      return count;
    });
    seeded === 5000
      ? pass('5,000 posts save to chrome.storage.local')
      : fail(`expected 5,000 seeded posts, got ${seeded}`);

    // The 8 MB soft warning must appear above the threshold and hide below it.
    const warningWorks = await dash.page.evaluate(() => {
      if (typeof updateStorageFootprint !== 'function') return 'missing updateStorageFootprint';
      updateStorageFootprint(9 * 1024 * 1024);
      const shown = !document.getElementById('storageWarning').classList.contains('hidden');
      updateStorageFootprint(1024);
      const hiddenAgain = document.getElementById('storageWarning').classList.contains('hidden');
      return shown && hiddenAgain;
    });
    warningWorks === true
      ? pass('8 MB storage warning toggles on/off')
      : fail(`storage warning check failed: ${warningWorks}`);
  } finally {
    await context.close();
  }
}

console.log(failures.length ? `\n${failures.length} check(s) failed.` : '\nAll smoke checks passed.');
process.exit(failures.length ? 1 : 0);
