// Shared by the generated popup and Workbench controllers.
export const SHARED_UI_RUNTIME_SOURCE = String.raw`
var armedAction = null;
function disarmDestructive() {
  if (!armedAction) return;
  clearTimeout(armedAction.timer);
  armedAction.button.textContent = armedAction.label;
  armedAction.button.classList.remove('armed');
  armedAction = null;
}
function confirmDestructive(button, verb, count, unit) {
  var prompt = 'Click again to ' + verb + ' ' + count.toLocaleString() + ' ' + (count === 1 ? unit.replace(/s$/, '') : unit);
  if (armedAction && armedAction.button === button && armedAction.prompt === prompt && Date.now() < armedAction.until) {
    disarmDestructive();
    return true;
  }
  disarmDestructive();
  armedAction = { button: button, label: button.textContent, prompt: prompt, until: Date.now() + 4000 };
  button.textContent = prompt;
  button.classList.add('armed');
  button.setAttribute('aria-live', 'polite');
  armedAction.timer = setTimeout(disarmDestructive, 4000);
  return false;
}

function createScanSession(ui) {
  var tabId = null;
  var generation = 0;
  var busy = false;
  var completing = false;
  var checking = false;
  var waking = false;
  var timer = null;
  function bounded(promise) {
    var timeout;
    return Promise.race([
      promise,
      new Promise(function (_resolve, reject) {
        timeout = setTimeout(function () { reject(new Error('LinkedIn did not respond. Reload Saved Posts and retry.')); }, 5000);
      })
    ]).finally(function () { clearTimeout(timeout); });
  }
  // Memory Saver keeps a discarded tab's URL, so tabs.query still finds it,
  // but Chrome rejects injection with a misleading host-permission error.
  async function wakeIfDiscarded(id) {
    var tab = await chrome.tabs.get(id);
    if (!tab.discarded && tab.status !== 'unloaded') return;
    waking = true;
    try {
      await new Promise(function (resolve, reject) {
        var timeout = setTimeout(function () { done(new Error('LinkedIn took too long to reload. Reload Saved Posts and retry.')); }, 20000);
        function onUpdated(tid, change) { if (tid === id && change.status === 'complete') done(); }
        function done(error) {
          clearTimeout(timeout);
          chrome.tabs.onUpdated.removeListener(onUpdated);
          if (error) reject(error); else resolve();
        }
        chrome.tabs.onUpdated.addListener(onUpdated);
        chrome.tabs.reload(id).catch(done);
      });
    } finally { waking = false; }
  }
  async function inject(id) {
    try {
      await bounded(chrome.scripting.executeScript({ target: { tabId: id }, files: ['content.js'] }));
    } catch (error) {
      if (/Cannot access contents/i.test(String(error && error.message))) {
        throw new Error('Chrome blocked access to the LinkedIn tab. Reload Saved Posts, check that LinkVault can read linkedin.com, and retry.');
      }
      throw error;
    }
  }
  function reset() {
    busy = false;
    completing = false;
    clearInterval(timer);
    timer = null;
  }
  function fail(error) {
    generation += 1;
    reset();
    ui.error(String(error && error.message || error || 'Could not scan LinkedIn. Reload Saved Posts and retry.'));
  }
  async function complete(message) {
    if (!busy || completing) return;
    completing = true;
    var ticket = generation;
    try {
      if (message.error) throw new Error(message.error);
      if (message.writeError) throw new Error(message.writeError);
      var res = await bounded(chrome.tabs.sendMessage(tabId, { type: 'GET_RESULTS' }));
      if (ticket !== generation) return;
      if (!res || !Array.isArray(res.posts)) throw new Error('Could not read the scan results. Retry the scan.');
      if (res.stats && res.stats.error) throw new Error(res.stats.error);
      reset();
      ui.results(res);
      ui.complete(Object.assign({}, res.stats || {}, message, { count: res.posts.length }));
    } catch (error) {
      if (ticket === generation) fail(error);
    }
  }
  function watch() {
    timer = setInterval(async function () {
      if (!busy || completing || checking) return;
      checking = true;
      var ticket = generation;
      try {
        var ping = await bounded(chrome.tabs.sendMessage(tabId, { type: 'PING' }));
        if (ticket !== generation || !busy) return;
        if (!ping || !ping.ok) throw new Error('Lost connection to LinkedIn. Reload Saved Posts and retry.');
        if (!ping.isScanning) await complete(ping);
      } catch (error) {
        if (ticket === generation && busy) fail(error);
      } finally { checking = false; }
    }, 1500);
  }
  chrome.tabs.onUpdated.addListener(function (id, change) {
    if (busy && !waking && id === tabId && (change.status === 'loading' || change.url)) {
      fail(new Error('The LinkedIn tab changed during the scan. Reload Saved Posts and retry.'));
    }
  });
  chrome.tabs.onRemoved.addListener(function (id) {
    if (busy && id === tabId) fail(new Error('The LinkedIn tab was closed. Open Saved Posts and retry.'));
  });
  chrome.runtime.onMessage.addListener(function (message, sender) {
    if (!busy || !sender.tab || sender.tab.id !== tabId) return false;
    if (message.type === 'SCAN_PROGRESS') ui.progress(message);
    if (message.type === 'SCAN_COMPLETE') void complete(message);
    return false;
  });
  return {
    start: async function (id, options) {
      generation += 1;
      reset();
      var ticket = generation;
      tabId = id;
      busy = true;
      ui.busy();
      try {
        await wakeIfDiscarded(tabId);
        if (ticket !== generation) return;
        try {
          await bounded(chrome.tabs.sendMessage(tabId, { type: 'PING' }));
        } catch (_error) {
          await inject(tabId);
        }
        if (ticket !== generation) return;
        var reply = await bounded(chrome.tabs.sendMessage(tabId, { type: 'START_SCAN', options: options }));
        if (ticket !== generation || !busy) return;
        if (!reply || !reply.started) throw new Error('LinkedIn could not start the scan. Retry.');
        watch();
      } catch (error) {
        if (ticket === generation) fail(error);
      }
    },
    resume: function (id) {
      generation += 1;
      reset();
      tabId = id;
      busy = true;
      ui.busy();
      watch();
    },
    stop: async function () {
      if (!busy) return;
      try { await bounded(chrome.tabs.sendMessage(tabId, { type: 'STOP_SCAN' })); }
      catch (error) { fail(error); }
    },
    fail: fail
  };
}
`;
