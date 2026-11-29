import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export async function checkDesign({ context, extensionId, popup, dash, root, shotsDir, pass }) {
  const screenshot = (page, name) => page.screenshot({ path: path.join(shotsDir, name + '.png'), fullPage: true });
  const store = (data) => dash.page.evaluate(data => chrome.storage.local.set(data), data);
  const read = (key) => dash.page.evaluate(async key => (await chrome.storage.local.get(key))[key], key);
  const sample = {
    id: 'design-post', urn: 'urn:li:activity:7271001122334455667',
    authorName: 'Test Author', authorHeadline: '', authorUrl: '',
    content: 'A saved post for browser interaction tests.', postUrl: '',
    mediaType: 'Text', mediaUrls: [], hashtags: [], savedAtLabel: '1w',
    extractedAt: '2026-11-27T00:00:00Z', notes: '', readingStatus: 'unread',
  };
  await store({ linkvault_workbench_posts: [], linkvault_known_ids: [] });
  await popup.page.reload();
  await popup.page.waitForSelector('#offPageNotice', { state: 'visible' });
  await dash.page.waitForSelector('#emptyState', { state: 'visible' });
  for (const id of ['vaultScorecard', 'vaultFilters', 'clearStorageBtn', 'vaultScanActions']) {
    assert.equal(await dash.page.isVisible('#' + id), false, id + ' is hidden in empty vault');
  }
  assert.equal(await dash.page.locator('#emptyState li').count(), 3);
  assert.equal(await dash.page.locator('#emptyState a').count(), 1);
  const ctaContrast = await dash.page.locator('#emptyState a').evaluate(el => ({
    foreground: getComputedStyle(el).color,
    background: getComputedStyle(el).backgroundColor,
  }));
  assert.equal(ctaContrast.foreground, 'rgb(255, 255, 255)', 'CTA text must not inherit the low-contrast link color');
  assert.equal(ctaContrast.background, 'rgb(37, 99, 235)');
  assert.equal(await popup.page.locator('#offPageNotice li').count(), 3);
  await screenshot(dash.page, 'dashboard-empty');
  await screenshot(popup.page, 'popup-empty');
  pass('empty vault hides KPIs, filters, exports, and Clear; shows three steps and one CTA');

  // Use the import UI and the real background writer, not a local render stub.
  await dash.page.locator('#importFileInput').setInputFiles({
    name: 'design-posts.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify([sample])),
  });
  await dash.page.waitForSelector('#postsTbody tr');
  assert.equal(await dash.page.isVisible('#vaultScorecard'), true);
  await dash.page.fill('#searchInput', 'no matching post');
  await dash.page.waitForFunction(() => document.querySelectorAll('#postsTbody tr').length === 0);
  assert.equal(await dash.page.isVisible('#emptyState'), false, 'filtered-empty is not first run');
  await dash.page.fill('#searchInput', '');
  await dash.page.waitForSelector('#postsTbody tr');
  const clear = dash.page.locator('#clearStorageBtn');
  await clear.click();
  assert.match(await clear.textContent(), /Click again to clear 1 post/);
  assert.equal((await read('linkvault_workbench_posts')).length, 1, 'first Clear click preserves posts');
  await dash.page.waitForFunction(() => !document.getElementById('clearStorageBtn').classList.contains('armed'), null, { timeout: 6000 });
  await clear.click();
  assert.equal((await read('linkvault_workbench_posts')).length, 1, 'expired Clear rearms rather than clearing');
  await clear.click();
  await dash.page.waitForSelector('#emptyState', { state: 'visible' });
  assert.equal((await read('linkvault_workbench_posts')).length, 0);
  pass('Clear requires two clicks, expires after four seconds, and restores onboarding');

  await store({ linkvault_workbench_posts: [sample], linkvault_known_ids: ['checkpoint'] });
  await dash.page.waitForFunction(() => knownIds.length === 1 && allPosts.length === 1);
  await clear.click();
  await dash.page.click('[data-tab="settings"]');
  const resetDashboard = dash.page.locator('#resetCheckpointsBtn');
  await resetDashboard.click();
  assert.equal(await clear.textContent(), 'Clear', 'arming another destructive action disarms Clear');
  assert.equal((await read('linkvault_workbench_posts')).length, 1);
  assert.equal((await read('linkvault_known_ids')).length, 1);
  await resetDashboard.click();
  await dash.page.waitForFunction(() => knownIds.length === 0);
  await dash.page.click('[data-tab="privacy"]');
  const wipe = dash.page.locator('#wipeAllDataBtn');
  await wipe.click();
  assert.equal((await read('linkvault_workbench_posts')).length, 1);
  await screenshot(dash.page, 'dashboard-wipe-armed');
  await dash.page.waitForFunction(() => !document.getElementById('wipeAllDataBtn').classList.contains('armed'), null, { timeout: 6000 });
  await wipe.click();
  assert.equal((await read('linkvault_workbench_posts')).length, 1);
  await wipe.click();
  await dash.page.waitForFunction(() => allPosts.length === 0);
  assert.equal((await read('linkvault_workbench_posts')).length, 0);
  pass('Workbench checkpoint Reset and Wipe require confirmation; Wipe expires after four seconds');

  await dash.page.click('[data-tab="workbench"]');
  // Measure token contrast independently using WCAG relative luminance.
  const tokens = await dash.page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return Object.fromEntries(['canvas', 'surface', 'input', 'hover', 'muted', 'white', 'primary', 'primary-hover', 'focus']
      .map(name => [name, style.getPropertyValue('--color-' + name).trim()]));
  });
  function luminance(hex) {
    const values = hex.slice(1).match(/../g).map(v => parseInt(v, 16) / 255)
      .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
  }
  const ratios = [];
  for (const [fg, bg] of [['muted', 'canvas'], ['muted', 'surface'], ['muted', 'input'], ['muted', 'hover'], ['white', 'primary'], ['white', 'primary-hover']]) {
    const a = luminance(tokens[fg]), b = luminance(tokens[bg]);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    assert.ok(ratio >= 4.5, fg + '/' + bg + ': ' + ratio);
    ratios.push(fg + '/' + bg + '=' + ratio.toFixed(2));
  }
  for (const view of [popup, dash]) {
    await view.page.keyboard.press('Tab');
    const outline = await view.page.evaluate(() => {
      const style = getComputedStyle(document.activeElement);
      return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 3;
    });
    assert.equal(outline, true, 'keyboard focus has a visible outline');
  }
  pass('AA token contrast and keyboard focus: ' + ratios.join(', '));

  // Real content.js on a local LinkedIn-shaped response, with no login or network.
  const fixtures = JSON.parse(execFileSync(process.execPath, [
    path.join(root, 'node_modules/tsx/dist/cli.mjs'), '-e',
    "import { LINKEDIN_DOM_FIXTURES } from './src/extension/exporters'; process.stdout.write(JSON.stringify(LINKEDIN_DOM_FIXTURES));",
  ], { cwd: root, encoding: 'utf8' }));
  let html = fixtures[0].html;
  let fullPage = '';
  await context.route('https://www.linkedin.com/**', route =>
    route.fulfill({ contentType: 'text/html', body: fullPage || '<!doctype html><html><body><main>' + html + '</main></body></html>' }));
  const saved = await context.newPage();
  await saved.goto('https://www.linkedin.com/my-items/saved-posts/');
  await store({ linkvault_settings: { scrollDelayMs: 50, autoExpandSeeMore: false, incrementalSync: false, maxPosts: 0 } });
  const scanPopup = await context.newPage();
  await scanPopup.setViewportSize({ width: 380, height: 600 });
  const errors = [];
  scanPopup.on('pageerror', e => errors.push(e.message));
  scanPopup.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  // A real toolbar popup is not itself a browser tab. Reproduce only that query;
  // script injection, scanning, messaging, storage, and rendering remain real.
  await scanPopup.addInitScript(() => {
    const query = chrome.tabs.query.bind(chrome.tabs);
    chrome.tabs.query = q => query(q.active && q.currentWindow ? { url: 'https://www.linkedin.com/my-items/saved-posts*' } : q);
  });
  await scanPopup.goto('chrome-extension://' + extensionId + '/popup.html');
  await scanPopup.waitForFunction(() => document.getElementById('pageState').textContent === 'Ready on LinkedIn' && runtimeConfig.scrollDelayMs === 50);

  await store({ linkvault_known_ids: ['checkpoint-1', 'checkpoint-2'] });
  await scanPopup.waitForFunction(() => knownIds.length === 2);
  const reset = scanPopup.locator('#clearHistoryBtn');
  await reset.click();
  assert.equal((await read('linkvault_known_ids')).length, 2);
  await screenshot(scanPopup, 'popup-reset-armed');
  await scanPopup.waitForFunction(() => !document.getElementById('clearHistoryBtn').classList.contains('armed'), null, { timeout: 6000 });
  await reset.click();
  assert.equal((await read('linkvault_known_ids')).length, 2);
  await reset.click();
  await dash.page.waitForFunction(() => knownIds.length === 0);
  pass('popup Reset preserves checkpoints until confirmed and disarms after four seconds');

  // Force a rejected injection to exercise the asynchronous start catch.
  await scanPopup.evaluate(() => {
    window.realSend = chrome.tabs.sendMessage.bind(chrome.tabs);
    window.realInject = chrome.scripting.executeScript.bind(chrome.scripting);
    chrome.tabs.sendMessage = () => Promise.reject(new Error('Fixture: no receiver'));
    chrome.scripting.executeScript = () => Promise.reject(new Error('Could not connect to LinkedIn. Reload Saved Posts and retry.'));
  });
  await scanPopup.click('#scanBtn');
  await scanPopup.waitForSelector('#scanErrorPanel', { state: 'visible' });
  assert.equal(await scanPopup.isEnabled('#scanBtn'), true);
  assert.equal(await scanPopup.isVisible('#stopBtn'), false);
  await screenshot(scanPopup, 'popup-injection-error');
  await scanPopup.evaluate(() => {
    chrome.tabs.sendMessage = window.realSend;
    chrome.scripting.executeScript = window.realInject;
  });
  await scanPopup.evaluate(() => {
    chrome.tabs.sendMessage = (id, message) => message.type === 'START_SCAN'
      ? new Promise(() => {}) : window.realSend(id, message);
  });
  await scanPopup.click('#retryScanBtn');
  await scanPopup.waitForFunction(() => document.getElementById('scanErrorText').textContent.includes('did not respond'), null, { timeout: 7000 });
  assert.equal(await scanPopup.isEnabled('#scanBtn'), true);
  assert.equal(await scanPopup.isVisible('#stopBtn'), false);
  await scanPopup.evaluate(() => { chrome.tabs.sendMessage = window.realSend; });
  pass('an unresponsive scan request times out and releases the controls');
  await scanPopup.click('#retryScanBtn');
  await scanPopup.waitForFunction(() => document.getElementById('pageState').textContent === 'Complete');
  assert.equal(await scanPopup.locator('#postCount').textContent(), '1');
  assert.equal(await scanPopup.isVisible('#scanErrorPanel'), false);
  await dash.page.waitForFunction(() => allPosts.length === 1);
  pass('popup injection failure releases controls; Retry scans a real DOM fixture and saves its post');

  html = '';
  await saved.reload();
  await scanPopup.click('#scanBtn');
  await scanPopup.waitForSelector('#scanErrorPanel', { state: 'visible' });
  assert.match(await scanPopup.locator('#scanErrorText').textContent(), /LinkedIn may have changed its layout/);
  assert.match(await scanPopup.locator('#scanErrorPanel a').getAttribute('href'), /template=dom-selector-broken.md/);
  await screenshot(scanPopup, 'popup-error');
  pass('zero-post scan shows layout-change guidance and the issue template');

  html = fixtures[0].html;
  await saved.reload();
  await store({ linkvault_known_ids: ['activity:7271001122334455667'] });
  await scanPopup.check('#incrementalToggle');
  // Default threshold is 2. Repeat a known card so the extractor really early-exits.
  html += fixtures[0].html;
  await saved.reload();
  await scanPopup.click('#retryScanBtn');
  await scanPopup.waitForFunction(() => document.getElementById('pageState').textContent === 'Up to date');
  assert.equal(await scanPopup.isVisible('#scanErrorPanel'), false);
  pass('incremental early exit shows Up to date, not a layout error');

  await scanPopup.uncheck('#incrementalToggle');
  await scanPopup.evaluate(() => { runtimeConfig.scrollDelayMs = 1800; });
  await scanPopup.click('#scanBtn');
  await scanPopup.waitForSelector('#stopBtn', { state: 'visible' });
  await saved.reload();
  await scanPopup.waitForSelector('#scanErrorPanel', { state: 'visible' });
  assert.equal(await scanPopup.isEnabled('#scanBtn'), true);
  assert.equal(await scanPopup.isVisible('#stopBtn'), false);
  await screenshot(scanPopup, 'popup-tab-reload-error');
  await scanPopup.click('#retryScanBtn');
  await scanPopup.waitForSelector('#stopBtn', { state: 'visible' });
  await scanPopup.click('#stopBtn');
  await scanPopup.waitForFunction(() => document.getElementById('pageState').textContent === 'Stopped', null, { timeout: 6000 });
  pass('reloading the LinkedIn tab interrupts cleanly; Retry and Stop both work');

  await dash.page.click('#scanLinkedInBtn');
  // The fixture post is already in the vault, so a rescan skips it.
  await dash.page.waitForFunction(() => document.getElementById('dashboardScanStatus').textContent === 'Up to date');
  // Slow the real scan long enough to reload mid-scan.
  await store({ linkvault_settings: { scrollDelayMs: 1800, autoExpandSeeMore: false, incrementalSync: false } });
  await dash.page.waitForFunction(() => runtimeConfig.scrollDelayMs === 1800);
  await dash.page.click('#scanLinkedInBtn');
  await dash.page.waitForFunction(() => document.getElementById('scanLinkedInBtn').disabled);
  await saved.reload();
  await dash.page.waitForSelector('#scanErrorPanel', { state: 'visible' });
  assert.equal(await dash.page.isEnabled('#scanLinkedInBtn'), true);
  await screenshot(dash.page, 'dashboard-error');
  await store({ linkvault_settings: { scrollDelayMs: 50, autoExpandSeeMore: false, incrementalSync: false } });
  await dash.page.waitForFunction(() => runtimeConfig.scrollDelayMs === 50);
  html = '';
  await saved.reload();
  await dash.page.click('#retryScanBtn');
  await dash.page.waitForFunction(() => document.getElementById('scanErrorText').textContent.includes('LinkedIn may have changed its layout'));
  assert.equal(await dash.page.isEnabled('#scanLinkedInBtn'), true);
  pass('Workbench scan, tab-reload error, Retry, and zero-result guidance work');

  // LinkedIn keeps earlier routes mounted but hidden; only rendered saved-post cards count.
  const card = (name, id, text) => '<div><div><a href="https://www.linkedin.com/in/' + id + '/"><img alt="' + name + '"></a>' +
    '<a href="https://www.linkedin.com/in/' + id + '/"><span>' + name + '</span></a><span> • 3rd+</span><p>Engineer at Example</p><span>2w • </span>' +
    '<button aria-label="Click to take more actions on ' + name + '’s post">…</button></div>' +
    '<p>' + text + '</p><a href="https://www.linkedin.com/feed/update/urn:li:activity:' + id.replace(/\D/g, '') + '/">Image preview</a></div>';
  fullPage = '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
    '<main hidden>' + card('Hidden Feed Person', 'hidden-7000000000000000001', 'A feed post from a route the user left.') + '</main>' +
    '<main><h1>Saved Posts</h1><ul><li>' + card('Saved Author One', 'one-7100000000000000001', 'First saved post body with enough words to count as content.') +
    '</li><li>' + card('Saved Author Two', 'two-7100000000000000002', 'Second saved post body with enough words to count as content.') + '</li></ul></main></body></html>';
  await saved.reload();
  await scanPopup.click('#scanBtn');
  await scanPopup.waitForFunction(() => ['Complete', 'Up to date'].includes(document.getElementById('pageState').textContent));
  const scanned = await scanPopup.evaluate(() => extractedPosts.map(p => [p.authorName, p.postUrl, p.savedAtLabel, p.authorHeadline]));
  assert.deepEqual(scanned.map(p => p[0]).sort(), ['Saved Author One', 'Saved Author Two']);
  assert.ok(scanned.every(p => /urn:li:activity:71000000000000000\d\d/.test(p[1])), JSON.stringify(scanned));
  assert.ok(scanned.every(p => p[2] === '2w' && p[3] === 'Engineer at Example'), JSON.stringify(scanned));
  pass('scan reads only rendered saved-post cards, skips hidden routes, and keeps age over connection degree');
  for (let i = 0; i < 3; i += 1) {
    await saved.reload();
    await scanPopup.click('#scanBtn');
    await scanPopup.waitForFunction(() => !document.getElementById('scanBtn').disabled && ['Complete', 'Up to date'].includes(document.getElementById('pageState').textContent));
  }
  await scanPopup.waitForTimeout(500);
  const vault = await read('linkvault_workbench_posts');
  const countOf = name => vault.filter(p => p.authorName === name).length;
  assert.deepEqual([countOf('Saved Author One'), countOf('Saved Author Two'), countOf('Hidden Feed Person')], [1, 1, 0]);
  assert.equal(await scanPopup.locator('#knownHistoryLabel').textContent(), vault.length + ' posts in vault');
  pass('four scans of the same saved posts keep one vault copy each; label counts vault posts');
  fullPage = fullPage.replace('<ul>', '<ul><li>' + card('Saved Author Three', 'three-7100000000000000003', 'A newly saved post that should be the only one parsed.') + '</li>');
  await saved.reload();
  await scanPopup.click('#scanBtn');
  await scanPopup.waitForFunction(() => !document.getElementById('scanBtn').disabled && document.getElementById('pageState').textContent === 'Complete');
  assert.deepEqual(await scanPopup.evaluate(() => extractedPosts.map(p => p.authorName)), ['Saved Author Three']);
  await scanPopup.waitForFunction(() => document.getElementById('knownHistoryLabel').textContent.includes('in vault'));
  const vault2 = await read('linkvault_workbench_posts');
  assert.deepEqual(['Saved Author One', 'Saved Author Two', 'Saved Author Three'].map(n => vault2.filter(p => p.authorName === n).length), [1, 1, 1]);
  pass('a newly saved post is the only one parsed; known posts are skipped by activity ID');

  await store({ linkvault_workbench_posts: [] });
  await saved.reload();
  await scanPopup.click('#scanBtn');
  await scanPopup.waitForFunction(() => !document.getElementById('scanBtn').disabled && document.getElementById('pageState').textContent === 'Complete');
  assert.equal(await scanPopup.evaluate(() => extractedPosts.length), 3);
  pass('after the vault is cleared, a rescan imports the saved posts again');
  fullPage = '';
  assert.deepEqual(errors, [], 'scan popup console and page errors');
  await scanPopup.close();
  await saved.close();
  await context.unroute('https://www.linkedin.com/**');
}
