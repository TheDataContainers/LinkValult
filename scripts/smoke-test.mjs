// LinkVault smoke test: builds the unpacked extension, syntax-checks every
// generated script, validates the manifest, then loads the extension in
// headless Chromium and fails on any console or page error.
//
// Install Chromium once with `npx playwright install chromium`.
// Missing browser dependencies fail the check rather than silently skipping it.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { unzipSync, strFromU8 } from 'fflate';
import { checkDesign } from './design-smoke.mjs';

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

manifest.permissions.includes('activeTab')
  ? fail('redundant activeTab permission remains')
  : pass('activeTab permission removed');
manifest.content_security_policy?.extension_pages.includes("script-src 'self'")
  ? pass('explicit extension CSP')
  : fail('missing extension CSP');
manifest.content_scripts[0].matches.length === 1
  ? pass('no overlapping content-script matches')
  : fail('overlapping content-script matches remain');

console.log('4. Build and inspect upload ZIP');
execFileSync(process.execPath, [path.join(root, 'node_modules/tsx/dist/cli.mjs'), 'scripts/export-cws-assets.ts'], { stdio: 'inherit' });
const zip = unzipSync(fs.readFileSync(path.join(root, 'cws-assets/linkvault-cws-upload.zip')));
const zipManifest = JSON.parse(strFromU8(zip['manifest.json']));
zipManifest.version === pkg.version ? pass('upload ZIP version matches package.json') : fail('upload ZIP has a stale version');
const packagedFiles = fs.readdirSync(distDir, { recursive: true }).map(String).filter(file => fs.statSync(path.join(distDir, file)).isFile());
packagedFiles.length === Object.keys(zip).length && packagedFiles.every(file =>
  zip[file] && Buffer.from(zip[file]).equals(fs.readFileSync(path.join(distDir, file))))
  ? pass('upload ZIP exactly matches the fresh extension build')
  : fail('upload ZIP differs from extension-dist');
zip.LICENSE && /MIT License/.test(strFromU8(zip.LICENSE)) ? pass('ZIP includes the project MIT license') : fail('ZIP missing project license');
const archive = fs.readFileSync(path.join(root, 'cws-assets/linkvault-cws-upload.zip'));
const checksum = fs.readFileSync(path.join(root, 'cws-assets/linkvault-cws-upload.zip.sha256'), 'utf8').split(/\s+/)[0];
createHash('sha256').update(archive).digest('hex') === checksum ? pass('upload ZIP checksum matches') : fail('upload ZIP checksum mismatch');
for (const [name, width, height, color] of [
  ['store-icon-128.png', 128, 128, 6],
  ['small-promo-440x280.png', 440, 280, 2],
  ['marquee-1400x560.png', 1400, 560, 2],
  ['screenshot-1-workbench-1280x800.png', 1280, 800, 2],
  ['screenshot-2-privacy-1280x800.png', 1280, 800, 2],
]) {
  const png = fs.readFileSync(path.join(root, 'cws-assets', name));
  png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    png.readUInt32BE(16) === width && png.readUInt32BE(20) === height && png[24] === 8 && png[25] === color
    ? pass(`store PNG ${name}: ${width}x${height}, ${color === 2 ? 'RGB' : 'RGBA'}`)
    : fail(`invalid store PNG: ${name}`);
}
JSON.stringify(manifest.permissions.slice().sort()) === JSON.stringify(['downloads', 'scripting', 'storage']) &&
  JSON.stringify(manifest.host_permissions) === JSON.stringify(['https://www.linkedin.com/my-items/*']) &&
  JSON.stringify(manifest.content_scripts[0].matches) === JSON.stringify(['https://www.linkedin.com/my-items/*'])
  ? pass('permissions and host access exactly match the documented boundary')
  : fail('permissions or host access exceed the documented boundary');
for (const name of ['BRICOLAGE-GROTESQUE-OFL.txt', 'JETBRAINS-MONO-OFL.txt', 'PLUS-JAKARTA-SANS-OFL.txt', 'FFLATE-MIT.txt']) {
  const entry = zip['licenses/' + name];
  entry && /Permission is hereby granted|SIL OPEN FONT LICENSE/.test(strFromU8(entry))
    ? pass('ZIP contains full license: ' + name)
    : fail('ZIP missing license: ' + name);
}

console.log('4b. Audit regression unit tests');
try {
  execFileSync(process.execPath, [path.join(root, 'node_modules/tsx/dist/cli.mjs'), 'scripts/audit-regressions.ts'], { stdio: 'inherit' });
  pass('audit regression unit tests');
} catch {
  fail('audit regression unit tests failed');
}

console.log('5. Load extension in headless Chromium');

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
          urn: `urn:li:activity:${7000000000000000000n + BigInt(i)}`,
          authorName: `Smoke Author ${i}`,
          authorHeadline: 'Smoke check persona',
          authorUrl: 'https://www.linkedin.com/in/smoke/',
          postUrl: `https://www.linkedin.com/feed/update/urn:li:activity:${7000000000000000000n + BigInt(i)}/`,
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
      const unique = new Set(res.linkvault_workbench_posts.map(post => post.postUrl)).size;
      await chrome.storage.local.set({ linkvault_workbench_posts: [] });
      return { count, unique };
    });
    seeded.count === 5000 && seeded.unique === 5000
      ? pass('5,000 unique posts save to chrome.storage.local')
      : fail(`expected 5,000 unique seeded posts, got ${JSON.stringify(seeded)}`);

    // The 8 MB soft warning must appear above the threshold and hide below it.
    const warningWorks = await dash.page.evaluate(() => {
      if (typeof updateStorageFootprint !== 'function') return 'missing updateStorageFootprint';
      updateStorageFootprint(8 * 1024 * 1024 + 1);
      const shown = !document.getElementById('storageWarning').classList.contains('hidden');
      updateStorageFootprint(8 * 1024 * 1024);
      const hiddenAgain = document.getElementById('storageWarning').classList.contains('hidden');
      return shown && hiddenAgain;
    });
    warningWorks === true
      ? pass('8 MB storage warning toggles on/off')
      : fail(`storage warning check failed: ${warningWorks}`);
    const malicious = {
      id: 'xss-test', urn: 'urn:li:activity:7252198374619045888',
      authorName: `<img src=x onerror=window.__xss=1> "'`,
      content: `<img src=x onerror=window.__xss=1> "'`,
      authorHeadline: '', authorUrl: '', postUrl: '',
      savedAtLabel: '1w', mediaType: 'Text', mediaUrls: [], hashtags: [],
      extractedAt: '2026-11-27T00:00:00Z', notes: '', readingStatus: 'unread',
    };
    await dash.page.evaluate(post => chrome.storage.local.set({ linkvault_workbench_posts: [post] }), malicious);
    await dash.page.reload();
    await dash.page.waitForSelector('#postsTbody tr');
    await popup.page.evaluate(post => {
      document.getElementById('exportPanel').classList.remove('hidden');
      renderPopupPreviewList([post]);
    }, malicious);
    for (const [name, view, selector] of [
      ['dashboard', dash, '#postsTbody'], ['popup', popup, '#previewList'],
    ]) {
      const safe = await view.page.evaluate(({ selector, text }) =>
        !window.__xss && !document.querySelector('img[src="x"]') &&
        document.querySelector(selector).textContent.includes(text) &&
        escapeHtml("'") === '&#39;', { selector, text: malicious.authorName });
      safe ? pass(name + ' renders hostile HTML and quotes as plain text') : fail(name + ' unsafe HTML render');
      await view.page.screenshot({ path: path.join(shotsDir, name + '-xss.png'), fullPage: true });
    }
    await dash.page.evaluate(() => chrome.storage.local.set({ linkvault_workbench_posts: [] }));
    await checkDesign({ context, extensionId, popup, dash, root, shotsDir, pass });
    for (const [name, view] of [['popup', popup], ['dashboard', dash]]) {
      if (view.errors.length) fail(name + ' console/page errors: ' + view.errors.join(' | '));
    }
  } finally {
    await context.close();
  }
}

console.log(failures.length ? `\n${failures.length} check(s) failed.` : '\nAll smoke checks passed.');
process.exit(failures.length ? 1 : 0);
