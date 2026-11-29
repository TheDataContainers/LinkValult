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
  await store({ linkvault_workbench_posts: [], linkvault_known_ids: [], linkvault_theme: 'light' });
  await popup.page.reload();
  await dash.page.reload();
  await popup.page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light');
  await dash.page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light');
  await popup.page.waitForSelector('#offPageNotice', { state: 'visible' });
  await dash.page.waitForSelector('#emptyState', { state: 'visible' });
  assert.equal(await dash.page.locator('[data-theme-choice="light"]').getAttribute('aria-pressed'), 'true');
  for (const id of ['vaultScorecard', 'vaultFilters', 'clearStorageBtn', 'vaultScanActions']) {
    assert.equal(await dash.page.isVisible('#' + id), false, id + ' is hidden in empty vault');
  }
  assert.equal(await dash.page.locator('#emptyState li').count(), 3);
  assert.equal(await dash.page.locator('#emptyState a').count(), 1);
  const ctaContrast = await dash.page.locator('#emptyState a').evaluate(el => ({
    foreground: getComputedStyle(el).color,
    background: getComputedStyle(el).backgroundColor,
  }));
  // Primary is ink (near-black in light / near-white in dark), not brand blue.
  const bg = ctaContrast.background.replace(/\s/g, '');
  const fg = ctaContrast.foreground.replace(/\s/g, '');
  assert.ok(
    (bg === 'rgb(18,20,26)' && fg === 'rgb(255,255,255)') ||
    (bg === 'rgb(244,246,248)' && fg === 'rgb(12,14,18)'),
    'CTA uses ink primary with contrasting label, got fg=' + ctaContrast.foreground + ' bg=' + ctaContrast.background,
  );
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
  assert.match(await dash.page.locator('#vaultSummaryLine').textContent(), /1 post/);
  assert.equal(await dash.page.isVisible('#exportMenuBtn'), true);
  assert.match(await dash.page.locator('#exportMenuBtn').textContent(), /Export/);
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
  assert.match(await scanPopup.locator('#knownHistoryLabel').textContent(), /posts in vault/);
  await screenshot(scanPopup, 'popup-scan-ready');
  pass('popup shows vault count and keeps scan controls primary');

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
  assert.match(await scanPopup.locator('#scanProgress').textContent(), /1 post/);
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
  await store({
    linkvault_known_ids: ['activity:7271001122334455667'],
    linkvault_settings: { scrollDelayMs: 50, autoExpandSeeMore: false, incrementalSync: true, earlyExitThreshold: 2, maxPosts: 0 },
  });
  await scanPopup.waitForFunction(() => runtimeConfig.incrementalSync === true);
  // Default threshold is 2. Repeat a known card so the extractor really early-exits.
  html += fixtures[0].html;
  await saved.reload();
  await scanPopup.click('#retryScanBtn');
  await scanPopup.waitForFunction(() => document.getElementById('pageState').textContent === 'Up to date');
  assert.equal(await scanPopup.isVisible('#scanErrorPanel'), false);
  pass('incremental early exit shows Up to date, not a layout error');

  await store({ linkvault_settings: { scrollDelayMs: 1800, autoExpandSeeMore: false, incrementalSync: false, maxPosts: 0 } });
  await scanPopup.waitForFunction(() => runtimeConfig.incrementalSync === false && runtimeConfig.scrollDelayMs === 1800);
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

  // Regression: Clear during an active scan must stop the scan and reject its stale writes.
  await store({ linkvault_workbench_posts: [], linkvault_known_ids: [] });
  await store({ linkvault_settings: { scrollDelayMs: 3000, autoExpandSeeMore: false, incrementalSync: false, maxPosts: 0 } });
  await dash.page.waitForFunction(() => runtimeConfig.scrollDelayMs === 3000);
  await scanPopup.evaluate(() => { runtimeConfig.scrollDelayMs = 3000; });
  fullPage = '<!doctype html><html><head><meta charset="utf-8"></head><body><main><h1>Saved Posts</h1><ul>' +
    '<li>' + card('Mid Scan One', 'a7600000000000000001', 'First post collected before the vault is cleared mid-scan.') + '</li>' +
    '<li>' + card('Mid Scan Two', 'a7600000000000000002', 'Second post collected before the vault is cleared mid-scan.') + '</li>' +
    '<li>' + card('Mid Scan Three', 'a7600000000000000003', 'Third post collected before the vault is cleared mid-scan.') + '</li>' +
    '</ul></main></body></html>';
  await saved.reload();
  await scanPopup.click('#scanBtn');
  await scanPopup.waitForFunction(() => document.getElementById('pageState').textContent === 'Scanning...');
  await dash.page.waitForFunction(() => allPosts.length === 3, null, { timeout: 10000 });
  await clear.click();
  await clear.click();
  await scanPopup.waitForFunction(() => document.getElementById('pageState').textContent === 'Stopped', null, { timeout: 20000 });
  await scanPopup.waitForTimeout(800);
  assert.deepEqual(await read('linkvault_workbench_posts'), [], 'vault stays empty after Clear mid-scan');
  pass('Clear during an active scan stops the scan and no scanned post is resurrected');

  // Regression: a full (non-incremental) scan must keep scrolling through pages of only-known posts.
  await store({ linkvault_settings: { scrollDelayMs: 50, autoExpandSeeMore: false, incrementalSync: false, maxPosts: 0 } });
  await dash.page.waitForFunction(() => runtimeConfig.scrollDelayMs === 50);
  await scanPopup.evaluate(() => { runtimeConfig.scrollDelayMs = 50; });
  const knownIds = [];
  for (let i = 1; i <= 9; i += 1) knownIds.push('770000000000000000' + i);
  await store({
    linkvault_workbench_posts: knownIds.map(id => ({
      id: 'activity:' + id, urn: 'urn:li:activity:' + id,
      authorName: 'Known Author ' + id.slice(-1), authorHeadline: 'Engineer at Example',
      authorUrl: '', postUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:' + id,
      content: 'Already saved post ' + id, savedAtLabel: '2w', mediaType: 'Text',
      mediaUrls: [], hashtags: [], extractedAt: '2026-11-27T00:00:00Z', notes: '', readingStatus: 'unread',
    })),
  });
  const knownPage = nums => nums.map(n => '<li>' + card('Known Author ' + n, 'a770000000000000000' + n, 'Already saved post body for the full scan regression fixture.') + '</li>').join('');
  const lazyPages = [
    knownPage([4, 5]),
    knownPage([6, 7]),
    knownPage([8, 9]),
    '<li>' + card('Brand New Author', 'a7700000000000000010', 'A brand new post that a full scan must still reach.') + '</li>',
  ];
  fullPage = '<!doctype html><html><head><meta charset="utf-8"></head><body><main><h1>Saved Posts</h1><ul>' + knownPage([1, 2, 3]) + '</ul></main></body></html>';
  await saved.setViewportSize({ width: 400, height: 300 });
  await saved.addInitScript(() => {
    window.__lvAppendQueue = [];
    window.__lvLastAppend = 0;
    window.addEventListener('scroll', () => {
      const now = Date.now();
      if (now - window.__lvLastAppend < 120) return;
      const next = window.__lvAppendQueue.shift();
      const ul = document.querySelector('main ul');
      if (next && ul) {
        window.__lvLastAppend = now;
        ul.insertAdjacentHTML('beforeend', next);
      }
    });
  });
  await saved.reload();
  await saved.evaluate(pages => { window.__lvAppendQueue = pages; }, lazyPages);
  await scanPopup.click('#scanBtn');
  await scanPopup.waitForFunction(() => document.getElementById('pageState').textContent === 'Complete', null, { timeout: 20000 });
  assert.deepEqual(await scanPopup.evaluate(() => extractedPosts.map(p => p.authorName)), ['Brand New Author']);
  await dash.page.waitForFunction(() => allPosts.length === 10, null, { timeout: 10000 });
  pass('full scan scrolls through pages of only-known posts until the feed is truly idle');

  // Regression: a failed storage write must surface as an import error, not a silent ok.
  await store({ linkvault_workbench_posts: [] });
  await dash.page.evaluate(() => chrome.storage.local.set({ linkvault_filler: 'x'.repeat(10300000) }));
  const bigPosts = [];
  for (let i = 1; i <= 20; i += 1) {
    bigPosts.push({
      id: '', urn: 'urn:li:activity:78000000000000000' + (10 + i),
      authorName: 'Quota Author ' + i, authorHeadline: '', authorUrl: '',
      postUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:78000000000000000' + (10 + i),
      content: 'Quota post body ' + 'y'.repeat(50000),
      savedAtLabel: '1w', mediaType: 'Text', mediaUrls: [], hashtags: [],
      extractedAt: '2026-11-27T00:00:00Z', notes: '', readingStatus: 'unread',
    });
  }
  await dash.page.locator('#importFileInput').setInputFiles({
    name: 'quota-posts.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bigPosts)),
  });
  await dash.page.waitForFunction(() => /could not be saved/i.test(document.getElementById('importFeedback').textContent || ''), null, { timeout: 15000 });
  pass('a failed storage write surfaces as an import error instead of a silent ok');
  await dash.page.evaluate(() => chrome.storage.local.remove(['linkvault_filler', 'linkvault_last_write_error']));
  await dash.page.locator('#importFileInput').setInputFiles({
    name: 'quota-posts.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bigPosts)),
  });
  await dash.page.waitForFunction(() => (document.getElementById('importFeedback').textContent || '') === 'Imported 20 post(s).', null, { timeout: 15000 });
  pass('imports succeed again once storage pressure is resolved');

  // Regression: rapid notes edits across different posts must not lose the earlier edit.
  const notePosts = [
    { id: '', urn: 'urn:li:activity:7900000000000000001', authorName: 'Note Author One', authorHeadline: '', authorUrl: '', postUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7900000000000000001', content: 'First post for the notes debounce regression fixture.', savedAtLabel: '1w', mediaType: 'Text', mediaUrls: [], hashtags: [], extractedAt: '2026-11-27T00:00:00Z', notes: '', readingStatus: 'unread' },
    { id: '', urn: 'urn:li:activity:7900000000000000002', authorName: 'Note Author Two', authorHeadline: '', authorUrl: '', postUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7900000000000000002', content: 'Second post for the notes debounce regression fixture.', savedAtLabel: '1w', mediaType: 'Text', mediaUrls: [], hashtags: [], extractedAt: '2026-11-27T00:00:00Z', notes: '', readingStatus: 'unread' },
  ];
  await store({ linkvault_workbench_posts: notePosts });
  await dash.page.waitForFunction(() => allPosts.length === 2 && document.querySelectorAll('#postsTbody tr').length === 2);
  await dash.page.locator('#postsTbody tr').nth(0).locator('td').nth(1).click();
  await dash.page.fill('#detailNotesInput', 'note for the first post');
  await dash.page.locator('#postsTbody tr').nth(1).locator('td').nth(1).click();
  await dash.page.waitForFunction(() => (document.getElementById('detailNotesInput').getAttribute('data-post-key') || '').endsWith('000002'));
  await dash.page.fill('#detailNotesInput', 'note for the second post');
  await dash.page.waitForTimeout(700);
  assert.deepEqual((await read('linkvault_workbench_posts')).map(p => [p.authorName, p.notes]), [
    ['Note Author One', 'note for the first post'],
    ['Note Author Two', 'note for the second post'],
  ]);
  pass('rapid notes edits across different posts are flushed per post, not lost');

  // Regression: wrong-typed import records are coerced or rejected with feedback.
  const hostileImport = [
    { content: 123, authorName: {}, mediaUrls: 'not-an-array', hashtags: 'nope', readingStatus: 'weird', mediaType: 'GIF', topics: 'AI', notes: 42, extractedAt: 'not a date', postUrl: 42, urn: null },
    { authorName: 'No Identity At All' },
    { id: '', urn: 'urn:li:activity:7900000000000000010', authorName: 'Valid Author', authorHeadline: '', authorUrl: '', postUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7900000000000000010', content: 'A valid imported post sits beside invalid records.', savedAtLabel: '1w', mediaType: 'Text', mediaUrls: [], hashtags: [], extractedAt: '2026-11-27T00:00:00Z', notes: '', readingStatus: 'unread' },
  ];
  await store({ linkvault_workbench_posts: [] });
  await dash.page.locator('#importFileInput').setInputFiles({
    name: 'hostile.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(hostileImport)),
  });
  await dash.page.waitForFunction(() => /Imported 2 post\(s\); rejected 1 invalid record\(s\)\./.test(document.getElementById('importFeedback').textContent || ''), null, { timeout: 10000 });
  const hostileStored = await read('linkvault_workbench_posts');
  assert.equal(hostileStored.length, 2);
  const coerced = hostileStored.find(p => p.authorName === 'LinkedIn Member');
  assert(coerced, 'coerced record stored');
  assert.equal(coerced.content, '123');
  assert.deepEqual(coerced.mediaUrls, []);
  assert.deepEqual(coerced.hashtags, []);
  assert.equal(coerced.readingStatus, 'unread');
  assert.equal(coerced.mediaType, 'Text');
  assert.match(coerced.extractedAt, /^\d{4}-\d{2}-\d{2}T/);
  await dash.page.waitForSelector('#postsTbody tr');
  pass('wrong-typed import records are coerced or rejected with feedback; dashboard keeps rendering');

  // Regression: the dashboard survives wrong-typed records already sitting in storage.
  await store({ linkvault_workbench_posts: [{ content: 123, authorName: {}, mediaUrls: 'no', readingStatus: 'weird', mediaType: 'GIF', postUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7900000000000000011', urn: 'urn:li:activity:7900000000000000011', savedAtLabel: '1w', hashtags: [], extractedAt: '2026-11-27T00:00:00Z', notes: '' }] });
  await dash.page.reload();
  await dash.page.waitForSelector('#postsTbody tr', { timeout: 10000 });
  pass('dashboard renders sanitized posts even when storage holds wrong types');

  // Regression: the background merge never collapses posts whose activity IDs differ.
  const dupA = { id: '', urn: 'urn:li:activity:7900000000000000021', authorName: 'Hash Twin', authorHeadline: '', authorUrl: '', postUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7900000000000000021', content: 'Identical opening text for the background merge regression test.', savedAtLabel: '1w', mediaType: 'Text', mediaUrls: [], hashtags: [], extractedAt: '2026-11-27T00:00:00Z', notes: '', readingStatus: 'unread' };
  const dupB = Object.assign({}, dupA, { urn: 'urn:li:activity:7900000000000000022', postUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7900000000000000022' });
  await store({ linkvault_workbench_posts: [] });
  const mergeReply = await dash.page.evaluate(posts => chrome.runtime.sendMessage({ type: 'UPSERT_WORKBENCH_POSTS', posts, immediate: true }), [dupA, dupB]);
  assert.equal(mergeReply.ok, true);
  assert.equal((await read('linkvault_workbench_posts')).length, 2, 'distinct activity IDs survive an identical content hash');
  pass('background merge never collapses posts whose activity IDs differ');

  // Regression: generated CSV exports neutralize formula cells behind control characters.
  const csvGuard = await dash.page.evaluate(() => [
    escapeCsvCell('\r\n=HYPERLINK("https://evil.invalid","x")'),
    escapeCsvCell('\t+1'),
    escapeCsvCell(' @cmd'),
    escapeCsvCell('plain'),
  ]);
  assert(csvGuard[0].startsWith('"\''), csvGuard[0]);
  assert(csvGuard[1].startsWith("'"), csvGuard[1]);
  assert(csvGuard[2].startsWith("'"), csvGuard[2]);
  assert.equal(csvGuard[3], 'plain');
  pass('generated CSV exports guard formula cells behind leading control characters');

  // Regression: Memory Saver can discard the background Saved Posts tab before a Workbench scan.
  await saved.close();
  fullPage = '<!doctype html><html><head><meta charset="utf-8"></head><body><main><h1>Saved Posts</h1><ul>' +
    '<li>' + card('Sleeping Tab Author', 'a7950000000000000001', 'A saved post in a tab that Chrome discarded to save memory.') + '</li></ul></main></body></html>';
  // One unrelated post keeps the Workbench scan action visible.
  await store({ linkvault_workbench_posts: [sample], linkvault_known_ids: [], linkvault_settings: { scrollDelayMs: 50, autoExpandSeeMore: false, incrementalSync: false, maxPosts: 0 } });
  await dash.page.waitForFunction(() => runtimeConfig.scrollDelayMs === 50 && allPosts.length === 1);
  const sleepy = await context.newPage();
  await sleepy.goto('https://www.linkedin.com/my-items/saved-posts/');
  await dash.page.bringToFront();
  const discarded = await dash.page.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://www.linkedin.com/my-items/saved-posts*' });
    return (await chrome.tabs.discard(tab.id)).discarded;
  });
  assert.equal(discarded, true, 'fixture tab is discarded before the scan');
  await dash.page.click('#scanLinkedInBtn');
  await dash.page.waitForFunction(() => document.getElementById('dashboardScanStatus').textContent === '1 posts scanned', null, { timeout: 20000 });
  assert.equal(await dash.page.isVisible('#scanErrorPanel'), false);
  await dash.page.waitForFunction(() => allPosts.length === 2);
  assert.deepEqual((await read('linkvault_workbench_posts')).map(p => p.authorName).sort(), ['Sleeping Tab Author', 'Test Author']);
  pass('Workbench scan reloads a discarded Saved Posts tab and scans it instead of failing on host access');

  fullPage = '';
  assert.deepEqual(errors, [], 'scan popup console and page errors');
  await scanPopup.close();
  await sleepy.close();
  await context.unroute('https://www.linkedin.com/**');
}
