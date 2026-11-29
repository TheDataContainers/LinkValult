import { strToU8, zipSync } from 'fflate';
import { EXTENSION_FONT_ASSETS, FFLATE_UMD_SOURCE } from './bundledAssets';
import { ExtensionConfig, ExtensionFile } from './types';
import packageJson from '../../package.json';
import { EXTENSION_LICENSES } from './licenses';
import { SHARED_UI_RUNTIME_SOURCE } from './uiRuntime';
import { EXTENSION_THEME_CSS } from './theme';

function scanErrorHtml(): string {
  return `<section id="scanErrorPanel" class="scan-error hidden" role="alert">
    <strong>Scan needs attention</strong>
    <p id="scanErrorText"></p>
    <button id="retryScanBtn" type="button" class="btn btn-secondary">Retry</button>
    <a href="https://github.com/TheDataContainers/LinkValult/issues/new?template=dom-selector-broken.md" target="_blank" rel="noreferrer">Report a layout change</a>
  </section>`;
}

function sharedExtensionUtilsJs(): string {
  return `
  function safeDecodeUri(raw) {
    var cur = String(raw || '');
    for (var i = 0; i < 3; i += 1) {
      if (!/%[0-9A-Fa-f]{2}/.test(cur)) break;
      try {
        var next = decodeURIComponent(cur);
        if (next === cur) break;
        cur = next;
      } catch (_err) {
        break;
      }
    }
    return cur;
  }

  function unwrapLinkedInUrn(raw) {
    if (!raw) return '';
    var decoded = safeDecodeUri(raw);
    var fsd = decoded.match(/urn:li:fsd_update:\\(\\s*(urn:li:(?:activity|ugcPost|share):\\d+)/i);
    if (fsd) return fsd[1];
    var inner = decoded.match(/urn:li:(?:activity|ugcPost|share):\\d+/i);
    if (inner) return inner[0];
    var slug = decoded.match(/(?:activity|ugcPost|share)[-:\/](\\d{10,})/i);
    if (slug) return 'urn:li:activity:' + slug[1];
    return '';
  }

  function extractActivityNumericId(raw) {
    if (!raw) return '';
    var decoded = safeDecodeUri(raw);
    var urnMatch = decoded.match(/urn:li:(?:activity|ugcPost|share):(\\d{10,})/i);
    if (urnMatch) return urnMatch[1];
    var slugMatch = decoded.match(/-activity-(\\d{10,})/i);
    if (slugMatch) return slugMatch[1];
    return '';
  }

  function computeContentHash(authorName, content) {
    var norm = String(authorName || '').toLowerCase().trim() + '::' +
      String(content || '').toLowerCase().replace(/\\s+/g, ' ').trim().slice(0, 180);
    var hash = 0x811c9dc5;
    for (var i = 0; i < norm.length; i += 1) {
      hash ^= norm.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return 'hash:' + (hash >>> 0).toString(16).padStart(8, '0');
  }

  function normalizeCanonicalUrl(rawHref) {
    if (!rawHref) return '';
    try {
      var trimmed = String(rawHref).trim();
      if (!trimmed || /^javascript:/i.test(trimmed) || trimmed === '#') return '';
      var url = trimmed.startsWith('http')
        ? new URL(trimmed)
        : new URL(trimmed, 'https://www.linkedin.com');
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
      var decodedFull = safeDecodeUri(url.toString());
      var unwrappedUrn = unwrapLinkedInUrn(decodedFull);
      if (
        url.hostname.indexOf('linkedin.com') !== -1 &&
        (url.pathname.indexOf('/feed/update/') !== -1 ||
          url.pathname.indexOf('/analytics/post-summary/') !== -1 ||
          url.pathname.indexOf('/my-items/') !== -1) &&
        unwrappedUrn
      ) {
        return 'https://www.linkedin.com/feed/update/' + unwrappedUrn;
      }
      url.search = '';
      url.hash = '';
      url.pathname = safeDecodeUri(url.pathname).replace(/\\/+$/, '') || '/';
      return url.toString();
    } catch (_err) {
      return '';
    }
  }

  function getPostActivityId(post) {
    return extractActivityNumericId((post && post.postUrl) || '') || extractActivityNumericId((post && post.urn) || '');
  }

  function getCanonicalKey(post) {
    var actId = getPostActivityId(post);
    if (actId) return 'activity:' + actId;
    var normUrl = normalizeCanonicalUrl((post && post.postUrl) || '');
    if (normUrl) return normUrl;
    var unwrapped = unwrapLinkedInUrn((post && post.urn) || '');
    if (unwrapped) return unwrapped;
    return (post && post.contentHash) || computeContentHash(post && post.authorName, post && post.content);
  }

  // Established activity IDs or canonical URLs prove two records are different posts.
  function identitiesConflict(a, b) {
    var actA = getPostActivityId(a);
    var actB = getPostActivityId(b);
    if (actA && actB) return actA !== actB;
    var urlA = normalizeCanonicalUrl((a && a.postUrl) || '');
    var urlB = normalizeCanonicalUrl((b && b.postUrl) || '');
    return Boolean(urlA && urlB && urlA !== urlB);
  }

  // Attachment links keep their query and fragment; only post/profile URLs are canonicalized.
  function normalizeAttachmentUrl(rawHref) {
    if (!rawHref) return '';
    try {
      var trimmed = String(rawHref).trim();
      if (!trimmed || trimmed === '#') return '';
      var url = new URL(trimmed, 'https://www.linkedin.com');
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : '';
    } catch (_err) {
      return '';
    }
  }

  // Returns a real calendar date as YYYY-MM-DD, or today's date for anything else.
  function canonicalDatePart(raw) {
    var text = typeof raw === 'string' ? raw.trim() : '';
    var match = text.match(/^(\\d{4})-(\\d{2})-(\\d{2})(?:$|[T\\s])/);
    if (match) {
      var date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
      var iso = isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : '';
      if (iso === match[1] + '-' + match[2] + '-' + match[3]) return iso;
    }
    return new Date().toISOString().slice(0, 10);
  }

  // Rejects ZIP entry names that could escape the archive root when extracted.
  function assertSafeZipEntryName(entry) {
    var segments = String(entry).split('/');
    if (
      !entry ||
      String(entry).charAt(0) === '/' ||
      /[\\\\:\\u0000-\\u001f\\u007f]/.test(entry) ||
      segments.some(function (segment) { return !segment || segment === '.' || segment === '..'; })
    ) {
      throw new Error('Unsafe ZIP entry name: ' + JSON.stringify(entry));
    }
    return entry;
  }

  var LV_MEDIA_TYPES = ['Text', 'Article', 'Document', 'Video', 'Image'];
  var LV_POST_INTENTS = ['Playbook', 'Benchmark', 'Case Study', 'Tooling', 'Opinion', 'Update'];
  var LV_READING_STATUSES = ['unread', 'reading', 'archived'];

  function toBoundedText(value, max) {
    if (typeof value === 'string') return value.slice(0, max);
    if (typeof value === 'number' && isFinite(value)) return String(value).slice(0, max);
    return '';
  }

  function toBoundedTextList(value, maxItems, maxLen) {
    if (!Array.isArray(value)) return [];
    return value.map(function (item) { return toBoundedText(item, maxLen).trim(); }).filter(Boolean).slice(0, maxItems);
  }

  // Mirrors sanitizeSavedPost in the web studio: every import and storage read passes through here.
  function sanitizeStoredPost(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var content = toBoundedText(raw.content, 50000);
    var postUrl = normalizeCanonicalUrl(toBoundedText(raw.postUrl, 2048));
    var urn = toBoundedText(raw.urn, 300);
    if (!content.trim() && !postUrl && !unwrapLinkedInUrn(urn)) return null;
    var mediaType = toBoundedText(raw.mediaType, 20);
    var intent = toBoundedText(raw.intent, 20);
    var status = toBoundedText(raw.readingStatus, 20).toLowerCase();
    var topics = toBoundedTextList(raw.topics, 10, 60);
    var minutes = typeof raw.readingMinutes === 'number' ? Math.round(raw.readingMinutes) : 0;
    var extractedText = toBoundedText(raw.extractedAt, 64).trim();
    var extractedTime = extractedText ? Date.parse(extractedText) : NaN;
    var mediaUrls = [];
    toBoundedTextList(raw.mediaUrls, 50, 2048).forEach(function (u) {
      var safe = normalizeAttachmentUrl(u);
      if (safe && mediaUrls.indexOf(safe) === -1) mediaUrls.push(safe);
    });
    return enrichPostIntelligence({
      id: '',
      urn: urn,
      contentHash: toBoundedText(raw.contentHash, 80) || undefined,
      authorName: toBoundedText(raw.authorName, 300).trim() || 'LinkedIn Member',
      authorHeadline: toBoundedText(raw.authorHeadline, 500),
      authorUrl: normalizeCanonicalUrl(toBoundedText(raw.authorUrl, 2048)),
      postUrl: postUrl,
      content: content,
      savedAtLabel: toBoundedText(raw.savedAtLabel, 60) || 'Recently',
      mediaType: LV_MEDIA_TYPES.indexOf(mediaType) !== -1 ? mediaType : 'Text',
      mediaUrls: mediaUrls,
      hashtags: toBoundedTextList(raw.hashtags, 50, 100),
      extractedAt: isFinite(extractedTime) ? new Date(extractedTime).toISOString() : new Date().toISOString(),
      topics: topics.length ? topics : undefined,
      intent: LV_POST_INTENTS.indexOf(intent) !== -1 ? intent : undefined,
      readingStatus: LV_READING_STATUSES.indexOf(status) !== -1 ? status : 'unread',
      notes: toBoundedText(raw.notes, 20000),
      readingMinutes: minutes > 0 && minutes <= 1000 ? minutes : undefined
    });
  }

  function sanitizePostList(list) {
    return (Array.isArray(list) ? list : []).map(sanitizeStoredPost).filter(Boolean);
  }

  var TOPIC_RULES = [
    { topic: 'AI & LLMs', pattern: /\\b(?:ai|llm|llms|genai|rag|agentic|agents?|gpt|claude|gemini|openai|anthropic|embeddings?|vector\\s*db|fine-?tuning|prompt(?:ing|s)?|inference|transformers?|evals?|information\\s+retrieval|bm25|reranking)\\b/i },
    { topic: 'Engineering', pattern: /\\b(?:engineering|distributed|backend|frontend|typescript|javascript|python|postgres(?:ql)?|database|sql|latency|p99|cache|redis|kafka|kubernetes|docker|api|architecture|chrome\\s+extension|manifest\\s+v3|browser|security|reliability|outbox)\\b/i },
    { topic: 'Product & Strategy', pattern: /\\b(?:product|pm|roadmap|activation|retention|onboarding|churn|pmf|pricing|metrics|kpi|kpis|strategy|north\\s+star|prd|experimentation|a\\/b\\s+test|workflow)\\b/i },
    { topic: 'Design & UX', pattern: /\\b(?:design|ux|ui|figma|typography|accessibility|a11y|tokens?|css|tailwind|layout|wireframe|prototype|checklist)\\b/i },
    { topic: 'Growth & GTM', pattern: /\\b(?:growth|gtm|b2b|saas|funnel|conversion|seo|distribution|marketing|pipeline|revenue|arr)\\b/i },
    { topic: 'Career & Leadership', pattern: /\\b(?:career|hiring|interview|leadership|management|staff\\s+engineer|principal|mentor(?:ing)?|founder)\\b/i }
  ];

  function classifyPostTopics(content, hashtags) {
    var hay = String(content || '') + ' ' + ((hashtags || []).join(' '));
    var matched = [];
    for (var i = 0; i < TOPIC_RULES.length; i += 1) {
      if (TOPIC_RULES[i].pattern.test(hay)) matched.push(TOPIC_RULES[i].topic);
    }
    return matched.length ? matched.slice(0, 3) : ['General'];
  }

  function classifyPostIntent(content, mediaUrls) {
    var text = String(content || '');
    if (/\\b(?:benchmark|recall@\\d+|p99|latency|vs\\.|outperformed|\\+\\d+(?:\\.\\d+)?%|\\d+ms|\\d+x)\\b/i.test(text)) return 'Benchmark';
    if (/\\b(?:checklist|how\\s+to|playbook|step-by-step|framework|three\\s+changes|guide|template)\\b/i.test(text) || /(?:^|\\n)\\s*1\\.\\s+/m.test(text)) return 'Playbook';
    if (/\\b(?:we\\s+cut|how\\s+we|postmortem|case\\s+study|lessons\\s+learned)\\b/i.test(text)) return 'Case Study';
    if (/\\b(?:open-source|github|mit\\s+license|manifest\\s+v3|extension|cli|sdk|library|repository)\\b/i.test(text) || (mediaUrls || []).some(function (u) { return /github\\.com|npmjs\\.com/i.test(u); })) return 'Tooling';
    if (/\\b(?:unpopular\\s+take|hot\\s+take|stop\\s+putting|stop\\s+doing|contrarian)\\b/i.test(text)) return 'Opinion';
    return 'Update';
  }

  function estimateReadingMinutes(content) {
    var words = String(content || '').trim().split(/\\s+/).filter(Boolean).length;
    return Math.max(1, Math.ceil(words / 220));
  }

  function enrichPostIntelligence(raw) {
    var p = Object.assign({}, raw || {});
    var unwrapped = unwrapLinkedInUrn(p.urn || '') || unwrapLinkedInUrn(p.postUrl || '');
    var normUrl = normalizeCanonicalUrl(p.postUrl || '') || (unwrapped ? 'https://www.linkedin.com/feed/update/' + unwrapped : '');
    var normAuthorUrl = normalizeCanonicalUrl(p.authorUrl || '');
    var hash = p.contentHash || computeContentHash(p.authorName || 'LinkedIn Member', p.content || '');
    var finalUrn = unwrapped || (p.urn && !String(p.urn).startsWith('urn:li:saved:') ? p.urn : hash);
    var topics = Array.isArray(p.topics) && p.topics.length ? p.topics : classifyPostTopics(p.content, p.hashtags);
    var intent = p.intent || classifyPostIntent(p.content, p.mediaUrls);
    var status = p.readingStatus === 'reading' || p.readingStatus === 'archived' ? p.readingStatus : 'unread';
    p.urn = finalUrn;
    p.contentHash = hash;
    p.postUrl = normUrl;
    p.authorUrl = normAuthorUrl;
    p.topics = topics;
    p.intent = intent;
    p.readingStatus = status;
    p.notes = p.notes || '';
    p.readingMinutes = p.readingMinutes || estimateReadingMinutes(p.content);
    p.id = getCanonicalKey(p);
    return p;
  }

  // LinkedIn's activity ID is the stable post ID; every vault post is known to the scanner.
  function getVaultKnownIds() {
    return new Promise(function (resolve) {
      chrome.storage.local.get(['linkvault_workbench_posts'], function (res) {
        var ids = [];
        (Array.isArray(res && res.linkvault_workbench_posts) ? res.linkvault_workbench_posts : []).forEach(function (post) {
          var actId = getPostActivityId(post);
          if (actId) ids.push('activity:' + actId);
        });
        resolve(ids);
      });
    });
  }
`;
}

function localFontFacesCss(): string {
  return `
@font-face {
  font-family: 'Bricolage Grotesque';
  font-style: normal;
  font-weight: 600;
  font-display: swap;
  src: url('fonts/bricolage-grotesque-600.woff2') format('woff2');
}
@font-face {
  font-family: 'Bricolage Grotesque';
  font-style: normal;
  font-weight: 700;
  font-display: swap;
  src: url('fonts/bricolage-grotesque-700.woff2') format('woff2');
}
@font-face {
  font-family: 'Plus Jakarta Sans';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url('fonts/plus-jakarta-sans-400.woff2') format('woff2');
}
@font-face {
  font-family: 'Plus Jakarta Sans';
  font-style: normal;
  font-weight: 500;
  font-display: swap;
  src: url('fonts/plus-jakarta-sans-500.woff2') format('woff2');
}
@font-face {
  font-family: 'Plus Jakarta Sans';
  font-style: normal;
  font-weight: 600;
  font-display: swap;
  src: url('fonts/plus-jakarta-sans-600.woff2') format('woff2');
}
@font-face {
  font-family: 'Plus Jakarta Sans';
  font-style: normal;
  font-weight: 700;
  font-display: swap;
  src: url('fonts/plus-jakarta-sans-700.woff2') format('woff2');
}
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url('fonts/jetbrains-mono-400.woff2') format('woff2');
}
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 500;
  font-display: swap;
  src: url('fonts/jetbrains-mono-500.woff2') format('woff2');
}
`;
}

export function generateManifestJson(): string {
  const manifest = {
    manifest_version: 3,
    name: 'LinkVault — Saved Posts Exporter',
    version: packageJson.version,
    description:
      'Local-first vault to export and deduplicate your own LinkedIn Saved Posts. No servers. Not affiliated with LinkedIn.',
    permissions: ['scripting', 'storage', 'downloads'],
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'self'; base-uri 'self'; connect-src 'self';",
    },
    host_permissions: ['https://www.linkedin.com/my-items/*'],
    icons: {
      '16': 'icons/icon16.png',
      '48': 'icons/icon48.png',
      '128': 'icons/icon128.png',
    },
    action: {
      default_popup: 'popup.html',
      default_title: 'LinkVault — Export LinkedIn Saved Posts',
      default_icon: {
        '16': 'icons/icon16.png',
        '48': 'icons/icon48.png',
        '128': 'icons/icon128.png',
      },
    },
    options_page: 'dashboard.html',
    background: {
      service_worker: 'background.js',
    },
    content_scripts: [
      {
        matches: [
          'https://www.linkedin.com/my-items/*',
        ],
        js: ['content.js'],
        run_at: 'document_idle',
      },
    ],
  };

  return JSON.stringify(manifest, null, 2);
}

export function generateBackgroundJs(config: ExtensionConfig): string {
  return `// LinkVault Background Service Worker (Manifest V3, Pure JS + fflate)
importScripts('vendor/fflate.umd.js');

const DEFAULT_SETTINGS = ${JSON.stringify(
    {
      defaultFormat: config.defaultFormat,
      scrollDelayMs: config.scrollDelayMs,
      maxPosts: config.maxPosts,
      autoExpandSeeMore: config.autoExpandSeeMore,
      deduplicateByUrl: config.deduplicateByUrl,
      incrementalSync: config.incrementalSync,
      earlyExitThreshold: config.earlyExitThreshold,
      filenamePrefix: config.filenamePrefix,
      includeMetadata: config.includeMetadata,
    },
    null,
    2,
  )};

${sharedExtensionUtilsJs()}

chrome.runtime.onInstalled.addListener(function (details) {
  chrome.storage.local.get(['linkvault_settings', 'linkvault_known_ids', 'linkvault_workbench_posts'], function (res) {
    if (!res.linkvault_settings) {
      chrome.storage.local.set({ linkvault_settings: DEFAULT_SETTINGS });
    }
    if (!Array.isArray(res.linkvault_known_ids)) {
      chrome.storage.local.set({ linkvault_known_ids: [] });
    }
    if (!Array.isArray(res.linkvault_workbench_posts)) {
      chrome.storage.local.set({ linkvault_workbench_posts: [] });
    }
    if (details.reason === 'install') {
      chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
    }
  });
});

// Single-writer batched promise queue: guarantees scan writes and Dashboard edits never race
var writeChain = Promise.resolve();
var pendingBatches = [];
var flushTimer = null;
// Clear/Wipe rotate this token; scan writes tagged with an older token are rejected.
var WRITE_EPOCH_KEY = 'linkvault_write_epoch';
var VAULT_CLEARED_MESSAGE = 'The vault was cleared during the scan.';
var SAVE_FAILED_MESSAGE = 'Posts could not be saved to local storage. Free up space or export and clear old posts, then retry.';

function getStorage(keys) {
  return new Promise(function (resolve) {
    chrome.storage.local.get(keys, function (res) {
      resolve(res || {});
    });
  });
}

function setStorage(payload) {
  return Promise.resolve()
    .then(function () { return chrome.storage.local.set(payload); })
    .then(function () { return true; }, function (err) {
      var message = String((err && err.message) || err || 'Write failed');
      console.warn('LinkVault: local save failed', message);
      chrome.action.setBadgeText({ text: '!' });
      chrome.action.setBadgeBackgroundColor({ color: '#DC2626' });
      Promise.resolve()
        .then(function () { return chrome.storage.local.set({ linkvault_last_write_error: { message: message, at: Date.now() } }); })
        .catch(function () {});
      return false;
    });
}

function readWriteEpoch() {
  return getStorage([WRITE_EPOCH_KEY]).then(function (res) { return String(res[WRITE_EPOCH_KEY] || '0'); });
}

function nextWriteEpoch() {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

function discardPendingBatches() {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  pendingBatches.splice(0, pendingBatches.length).forEach(function (batch) {
    batch.resolve({ ok: false, stale: true, error: VAULT_CLEARED_MESSAGE });
  });
}

function stopActiveScans() {
  Promise.resolve()
    .then(function () { return chrome.tabs.query({ url: 'https://www.linkedin.com/my-items/*' }); })
    .then(function (tabs) {
      (tabs || []).forEach(function (tab) {
        if (!tab.id) return;
        Promise.resolve()
          .then(function () { return chrome.tabs.sendMessage(tab.id, { type: 'STOP_SCAN', reason: 'vault-cleared' }); })
          .catch(function () {});
      });
    })
    .catch(function () {});
}

// Called synchronously on receipt so batches queued before the Clear are dropped, not replayed.
function resetVaultWrites() {
  discardPendingBatches();
  stopActiveScans();
}

function mergePosts4Layer(existingList, incomingList, replaceAll) {
  var base = replaceAll ? [] : sanitizePostList(existingList);
  var byKey = new Map();
  var actToKey = new Map();
  var urlToKey = new Map();
  var urnToKey = new Map();
  var hashToKeys = new Map();

  function register(k, post) {
    var actId = getPostActivityId(post);
    if (actId) actToKey.set(actId, k);
    if (post.postUrl) urlToKey.set(post.postUrl, k);
    var unwrapped = unwrapLinkedInUrn(post.urn || '');
    if (unwrapped) urnToKey.set(unwrapped, k);
    var hash = post.contentHash || computeContentHash(post.authorName, post.content);
    var keys = hashToKeys.get(hash) || [];
    if (keys.indexOf(k) === -1) keys.push(k);
    hashToKeys.set(hash, keys);
  }

  // A content hash only reconciles a record with one that lacks a conflicting identity.
  function findHashMatch(hash, post) {
    var keys = hashToKeys.get(hash) || [];
    for (var i = 0; i < keys.length; i += 1) {
      var candidate = byKey.get(keys[i]);
      if (candidate && !identitiesConflict(candidate, post)) return keys[i];
    }
    return null;
  }

  base.forEach(function (p) {
    var k = getCanonicalKey(p);
    byKey.set(k, p);
    register(k, p);
  });

  var rawIncoming = Array.isArray(incomingList) ? incomingList : [];
  var sanitizedIncoming = sanitizePostList(rawIncoming);
  var rejectedCount = rawIncoming.length - sanitizedIncoming.length;
  sanitizedIncoming.forEach(function (p) {
    var k = getCanonicalKey(p);
    var actId = getPostActivityId(p);
    var unwrapped = unwrapLinkedInUrn(p.urn || '');
    var hash = p.contentHash || computeContentHash(p.authorName, p.content);

    var matchKey =
      (byKey.has(k) ? k : null) ||
      (actId ? actToKey.get(actId) : null) ||
      (p.postUrl ? urlToKey.get(p.postUrl) : null) ||
      (unwrapped ? urnToKey.get(unwrapped) : null) ||
      findHashMatch(hash, p);

    if (matchKey) {
      var prev = byKey.get(matchKey);
      var merged = enrichPostIntelligence(Object.assign({}, prev, p, {
        postUrl: p.postUrl || prev.postUrl,
        urn: p.urn && !String(p.urn).startsWith('hash:') ? p.urn : prev.urn,
        authorHeadline: p.authorHeadline || prev.authorHeadline,
        authorUrl: p.authorUrl || prev.authorUrl,
        mediaUrls: p.mediaUrls && p.mediaUrls.length ? p.mediaUrls : prev.mediaUrls,
        hashtags: p.hashtags && p.hashtags.length ? p.hashtags : prev.hashtags,
        notes: prev.notes || p.notes || '',
        readingStatus: prev.readingStatus || p.readingStatus || 'unread',
        topics: prev.topics && prev.topics.length ? prev.topics : p.topics
      }));
      var newKey = getCanonicalKey(merged);
      if (newKey !== matchKey) byKey.delete(matchKey);
      byKey.set(newKey, merged);
      register(newKey, merged);
    } else {
      byKey.set(k, p);
      register(k, p);
    }
  });

  return { posts: Array.from(byKey.values()), rejected: rejectedCount };
}

function enqueueWrite(taskFn) {
  var next = writeChain.then(taskFn, taskFn).catch(function (err) {
    console.warn('LinkVault: write task failed', err);
    return { ok: false, error: String((err && err.message) || err || 'Write failed') };
  });
  writeChain = next.then(function () {}, function () {});
  return next;
}

function scheduleBatchFlush(immediate) {
  if (immediate && flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (!immediate && flushTimer) return;

  var run = function () {
    flushTimer = null;
    var batches = pendingBatches.splice(0, pendingBatches.length);
    if (!batches.length) return;
    enqueueWrite(async function () {
      try {
        var currentEpoch = await readWriteEpoch();
        var res = await getStorage(['linkvault_workbench_posts']);
        var working = res.linkvault_workbench_posts;
        for (var i = 0; i < batches.length; i += 1) {
          var batch = batches[i];
          if (batch.epoch && batch.epoch !== currentEpoch) {
            batch.resolve({ ok: false, stale: true, error: VAULT_CLEARED_MESSAGE });
            continue;
          }
          var merged = mergePosts4Layer(working, batch.posts, false);
          working = merged.posts;
          var ok = await setStorage({ linkvault_workbench_posts: working });
          if (ok) {
            batch.resolve({ ok: true, count: working.length, rejected: merged.rejected });
          } else {
            batch.resolve({ ok: false, error: SAVE_FAILED_MESSAGE });
          }
        }
      } catch (err) {
        var message = String((err && err.message) || err || 'Write failed');
        batches.forEach(function (batch) {
          batch.resolve({ ok: false, error: message });
        });
      }
    });
  };

  if (immediate) run();
  else flushTimer = setTimeout(run, 180);
}

function enqueueBatchPosts(posts, immediate, epoch) {
  if (!Array.isArray(posts) || !posts.length) return Promise.resolve({ ok: true, count: 0, rejected: 0 });
  return new Promise(function (resolve) {
    var batch = {
      posts: posts,
      epoch: typeof epoch === 'string' ? epoch : '',
      settled: false,
      resolve: function (value) {
        if (batch.settled) return;
        batch.settled = true;
        resolve(value);
      }
    };
    pendingBatches.push(batch);
    scheduleBatchFlush(Boolean(immediate));
  });
}

function deriveObsidianTitle(post) {
  var firstLine = String(post.content || '').split(/\\r?\\n/).map(function (l) { return l.trim(); }).find(function (l) { return l.length > 0; });
  if (firstLine) {
    var clean = firstLine.replace(/\\s+/g, ' ').trim();
    return clean.length > 72 ? clean.slice(0, 69).trimEnd() + '...' : clean;
  }
  return (post.authorName || 'LinkedIn Member') + ' — ' + (post.mediaType || 'Text');
}

function escapeYaml(val) {
  return '"' + String(val || '').replace(/\\\\/g, '\\\\\\\\').replace(/"/g, '\\\\"').replace(/\\r?\\n/g, ' ') + '"';
}

function buildObsidianMarkdownNote(rawPost, cfg) {
  var post = enrichPostIntelligence(rawPost);
  var meta = (cfg && cfg.includeMetadata) || {};
  var title = deriveObsidianTitle(post);
  var cleanTags = meta.hashtags !== false
    ? (post.hashtags || []).map(function (t) { return String(t).replace(/^#/, '').trim(); }).filter(Boolean)
    : [];
  var lines = [
    '---',
    'title: ' + escapeYaml(title),
    'author: ' + escapeYaml('[[' + (post.authorName || 'LinkedIn Member') + ']]')
  ];
  if (meta.authorHeadline !== false && post.authorHeadline) lines.push('author_headline: ' + escapeYaml(post.authorHeadline));
  if (meta.authorUrl !== false && post.authorUrl) lines.push('author_url: ' + escapeYaml(post.authorUrl));
  if (post.postUrl) lines.push('source_url: ' + escapeYaml(post.postUrl));
  if (post.urn) lines.push('activity_urn: ' + escapeYaml(post.urn));
  lines.push('media_type: ' + escapeYaml(post.mediaType || 'Text'));
  lines.push('intent: ' + escapeYaml(post.intent || 'Update'));
  lines.push('reading_status: ' + escapeYaml(post.readingStatus || 'unread'));
  if (meta.savedAge !== false && post.savedAtLabel) lines.push('saved_age: ' + escapeYaml(post.savedAtLabel));
  lines.push('extracted_at: ' + escapeYaml(post.extractedAt || new Date().toISOString()));
  if (post.topics && post.topics.length) {
    lines.push('topics:');
    post.topics.forEach(function (topic) { lines.push('  - ' + escapeYaml(topic)); });
  }
  if (cleanTags.length) {
    lines.push('tags:');
    cleanTags.forEach(function (tag) { lines.push('  - ' + tag); });
  }
  lines.push('---', '', '# ' + title, '');
  lines.push('**Author:** [[' + (post.authorName || 'LinkedIn Member') + ']]' + (meta.authorHeadline !== false && post.authorHeadline ? ' — ' + post.authorHeadline : ''));
  if (post.topics && post.topics.length) {
    lines.push('**Topics:** ' + post.topics.map(function (t) { return '[[' + t + ']]'; }).join(' · '));
  }
  lines.push('', post.content || '', '');
  if (post.notes) {
    lines.push('## Notes', '', post.notes, '');
  }
  var links = [];
  if (post.postUrl) links.push('- [Original LinkedIn Post](' + post.postUrl + ')');
  if (meta.authorUrl !== false && post.authorUrl) links.push('- [Author Profile](' + post.authorUrl + ')');
  if (meta.mediaLinks !== false && post.mediaUrls && post.mediaUrls.length) {
    post.mediaUrls.forEach(function (u, i) { links.push('- [Attachment ' + (i + 1) + '](' + u + ')'); });
  }
  if (links.length) lines.push('## Links', links.join('\\n'), '');
  return lines.join('\\n');
}

function uint8ToBase64(bytes) {
  var binary = '';
  var chunk = 0x8000;
  for (var i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function obsidianNoteFilename(post, idx) {
  var datePart = canonicalDatePart(post.extractedAt);
  var slug = String(post.authorName || 'member').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'post';
  var actId = getPostActivityId(post);
  var hashHex = String(post.contentHash || '').replace(/^hash:/, '').replace(/[^0-9a-z]/gi, '').slice(0, 16);
  var suffix = actId || hashHex || String(idx + 1).padStart(3, '0');
  return datePart + '-' + slug + '-' + suffix + '.md';
}

function exportObsidianZipInBackground(posts, cfg) {
  if (!Array.isArray(posts) || !posts.length || !self.fflate) return false;
  var files = {};
  var indexLines = [
    '# LinkVault Obsidian Knowledge Base',
    '',
    'Exported ' + posts.length + ' deduplicated LinkedIn saved posts on ' + new Date().toISOString().slice(0, 10) + '.',
    '',
    '## Notes',
    ''
  ];

  var usedNames = {};
  posts.forEach(function (raw, idx) {
    var post = enrichPostIntelligence(raw);
    var base = obsidianNoteFilename(post, idx).replace(/\\.md$/, '');
    var filename = base + '.md';
    for (var n = 2; usedNames[filename.toLowerCase()]; n += 1) filename = base + '-' + n + '.md';
    usedNames[filename.toLowerCase()] = true;
    files[assertSafeZipEntryName('linkvault-obsidian-vault/posts/' + filename)] = self.fflate.strToU8(buildObsidianMarkdownNote(post, cfg));
    indexLines.push('- [[posts/' + filename.replace(/\\.md$/, '') + '|' + deriveObsidianTitle(post) + ']] — [[' + (post.authorName || 'LinkedIn Member') + ']] (' + (post.mediaType || 'Text') + ')');
  });

  files[assertSafeZipEntryName('linkvault-obsidian-vault/README.md')] = self.fflate.strToU8(indexLines.join('\\n'));
  var zipped = self.fflate.zipSync(files, { level: 6 });
  var base64 = uint8ToBase64(zipped);
  var prefix = (cfg && cfg.filenamePrefix) ? String(cfg.filenamePrefix).trim() : 'linkedin-saved-posts';
  var filename = (prefix || 'linkedin-saved-posts') + '-obsidian-vault.zip';
  chrome.downloads.download({
    url: 'data:application/zip;base64,' + base64,
    filename: filename,
    saveAs: true
  });
  return true;
}

chrome.runtime.onMessage.addListener(function (message, _sender, sendResponse) {
  if (!message || !message.type) return false;

  if (message.type === 'UPDATE_BADGE') {
    var count = Number(message.count || 0);
    chrome.action.setBadgeText({ text: count > 0 ? String(count) : '' });
    chrome.action.setBadgeBackgroundColor({ color: '#2563EB' });
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'UPSERT_WORKBENCH_POSTS') {
    enqueueBatchPosts(message.posts, Boolean(message.immediate), message.epoch).then(function (res) {
      sendResponse(res);
    });
    return true;
  }

  if (message.type === 'REPLACE_WORKBENCH_POSTS') {
    resetVaultWrites();
    enqueueWrite(async function () {
      var merged = mergePosts4Layer([], message.posts || [], true);
      var payload = { linkvault_workbench_posts: merged.posts };
      payload[WRITE_EPOCH_KEY] = nextWriteEpoch();
      var ok = await setStorage(payload);
      sendResponse(ok
        ? { ok: true, count: merged.posts.length, rejected: merged.rejected }
        : { ok: false, error: SAVE_FAILED_MESSAGE });
    });
    return true;
  }

  if (message.type === 'UPDATE_POST_META') {
    enqueueWrite(async function () {
      var res = await getStorage(['linkvault_workbench_posts']);
      var existing = sanitizePostList(res.linkvault_workbench_posts);
      var targetKey = toBoundedText(message.key, 2048);
      var patch = message.patch || {};
      var hasStatus = LV_READING_STATUSES.indexOf(String(patch.readingStatus || '')) !== -1;
      var hasNotes = typeof patch.notes === 'string' || typeof patch.notes === 'number';
      var updatedList = existing.map(function (p) {
        if (getCanonicalKey(p) === targetKey || p.id === targetKey) {
          return enrichPostIntelligence(Object.assign({}, p, {
            readingStatus: hasStatus ? patch.readingStatus : p.readingStatus,
            notes: hasNotes ? toBoundedText(patch.notes, 20000) : p.notes,
            topics: Array.isArray(patch.topics) && patch.topics.length ? toBoundedTextList(patch.topics, 10, 60) : p.topics
          }));
        }
        return p;
      });
      var ok = await setStorage({ linkvault_workbench_posts: updatedList });
      sendResponse(ok ? { ok: true } : { ok: false, error: SAVE_FAILED_MESSAGE });
    });
    return true;
  }

  if (message.type === 'WIPE_LOCAL_DATA') {
    resetVaultWrites();
    enqueueWrite(async function () {
      var payload = {
        linkvault_workbench_posts: [],
        linkvault_known_ids: []
      };
      if (message.resetSettings) payload.linkvault_settings = DEFAULT_SETTINGS;
      payload[WRITE_EPOCH_KEY] = nextWriteEpoch();
      var ok = await setStorage(payload);
      await new Promise(function (resolve) { chrome.storage.local.remove('linkvault_last_write_error', resolve); });
      sendResponse(ok ? { ok: true } : { ok: false, error: SAVE_FAILED_MESSAGE });
    });
    return true;
  }

  if (message.type === 'EXPORT_OBSIDIAN_ZIP') {
    var ok = false;
    try {
      ok = exportObsidianZipInBackground(message.posts || [], message.config || DEFAULT_SETTINGS);
    } catch (zipErr) {
      console.warn('LinkVault: Obsidian export failed', zipErr);
    }
    sendResponse({ ok: ok });
    return false;
  }

  return false;
});
`;
}

export function generateContentJs(config: ExtensionConfig): string {
  return `// LinkVault Content Script — Pure JS Extractor (WeakSet Guard, Zero Reflow)
(() => {
  if (window.__LINKVAULT_INITIALIZED__) return;
  window.__LINKVAULT_INITIALIZED__ = true;

  var isScanning = false;
  var shouldStop = false;
  var collectedPosts = [];
  var scanStats = {
    skippedDuplicates: 0,
    stoppedEarlyOnKnownPost: false,
    stoppedAtUrl: '',
    cycle: 0,
    resolvedUrls: 0,
    mediaBreakdown: { Text: 0, Article: 0, Document: 0, Video: 0, Image: 0 }
  };

  var sleep = function (ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  };

${sharedExtensionUtilsJs()}

  function cleanText(raw) {
    if (!raw) return '';
    return raw
      .replace(/\\u200B/g, '')
      .replace(/[ \\t]+/g, ' ')
      .replace(/ *\\n */g, '\\n')
      .replace(/\\n{3,}/g, '\\n\\n')
      .trim();
  }

  function extractVisibleText(el, preserveNewlines) {
    if (!el) return '';
    var clone = el.cloneNode(true);
    clone
      .querySelectorAll(
        '.visually-hidden, [aria-hidden="false"].visually-hidden, button.reusable-search__see-more-link, button.feed-shared-inline-show-more-text__see-more-less-toggle, button[aria-label*="see more" i]'
      )
      .forEach(function (node) { node.remove(); });

    if (preserveNewlines) {
      clone.querySelectorAll('br').forEach(function (br) { br.replaceWith('\\n'); });
      clone.querySelectorAll('p, div, li').forEach(function (block) {
        if (block.childNodes.length > 0) {
          block.appendChild(document.createTextNode('\\n'));
        }
      });
    }

    return cleanText(clone.textContent || '');
  }

  function isIgnoredUiLabel(raw) {
    var t = cleanText(raw);
    if (!t) return true;
    return (
      /^(?:Feed post|Promoted|Suggested|Sponsored|Reposted|Follow|Following|Connect|Message|See more|(?:…|\\.\\.\\.)\\s*see more|Like|Comment|Repost|Send|Save|Saved|More|Dismiss|Anyone on or off LinkedIn|Visible to anyone.*)$/i.test(t) ||
      /^[•·\\s]*(?:1st|2nd|3rd\\+?)$/i.test(t) ||
      /^\\d+\\s*(?:m|min|h|hr|d|w|wk|mo|yr|y)\\b(?:\\s*[•·].*)?$/i.test(t) ||
      /^\\d[\\d,.]*\\s+followers?$/i.test(t) ||
      /\\balso follow these people\\b/i.test(t)
    );
  }

  function cleanAuthorName(raw) {
    var lines = cleanText(raw)
      .split('\\n')
      .map(function (line) {
        return line
          .replace(/\\s*[•·]\\s*(?:1st|2nd|3rd\\+?|Following|You).*$/i, '')
          .replace(/\\s+View\\s+.+?profile$/i, '')
          .replace(/\\s+(?:Follow|Following|Connect)$/i, '')
          .trim();
      })
      .filter(function (line) { return line && !isIgnoredUiLabel(line); });
    return lines[0] || '';
  }

  function parseAriaOrAltName(raw) {
    if (!raw) return '';
    var cleaned = cleanText(raw)
      .replace(/^View\\s+/i, '')
      .replace(/['’]s\\s+profile$/i, '')
      .replace(/^Photo\\s+of\\s+/i, '')
      .replace(/\\s+graphic\\s+link$/i, '')
      .replace(/\\s+profile$/i, '')
      .trim();
    return cleanAuthorName(cleaned);
  }

  function extractAuthorTextFromElement(el) {
    if (!el) return '';
    var clone = el.cloneNode(true);
    clone
      .querySelectorAll(
        '.visually-hidden, button, .update-components-actor__description, .update-components-actor__subtitle, .update-components-actor__sub-description, .update-components-actor__supplementary-actor-info, [class*="supplementary"], [class*="sub-description"]'
      )
      .forEach(function (node) { node.remove(); });

    var hiddenAriaSpan = Array.from(clone.querySelectorAll('span[aria-hidden="true"]'))
      .map(function (node) { return cleanAuthorName(extractVisibleText(node, true)); })
      .find(function (txt) { return Boolean(txt); });
    if (hiddenAriaSpan) return hiddenAriaSpan;

    return cleanAuthorName(extractVisibleText(clone, true));
  }

  function isPlayerControlText(raw) {
    var t = cleanText(raw);
    if (!t) return false;
    return /Play\\s*Skip Backward|Skip Backward\\s*Skip Forward|Current Time\\s*\\d|Remaining Time\\s*-?\\d|Playback Speed\\s*1x|Loaded:\\s*\\d+%|Stream Type\\s*LIVE/i.test(t);
  }

  function extractHashtags(card, text) {
    var fromText = text.match(/#[A-Za-z0-9_]+/g) || [];
    var fromLinks = Array.from(card.querySelectorAll('a[href*="/feed/hashtag/"]'))
      .map(function (a) { return cleanText(a.textContent || ''); })
      .filter(function (t) { return t.startsWith('#'); });
    return Array.from(new Set([].concat(fromText, fromLinks)));
  }

  function extractActivityUrn(card) {
    var urnAttrs = [
      'data-chameleon-result-urn',
      'data-urn',
      'data-entity-urn',
      'data-id',
      'data-view-tracking-scope',
      'componentkey'
    ];
    for (var i = 0; i < urnAttrs.length; i += 1) {
      var attr = urnAttrs[i];
      var direct = card.getAttribute(attr);
      if (direct) {
        var unwrapped = unwrapLinkedInUrn(direct);
        if (unwrapped) return unwrapped;
      }
      var nested = card.querySelector('[' + attr + ']');
      var nestedVal = nested ? nested.getAttribute(attr) : '';
      if (nestedVal) {
        var unwrappedNested = unwrapLinkedInUrn(nestedVal);
        if (unwrappedNested) return unwrappedNested;
      }
    }

    var links = Array.from(card.querySelectorAll('a[href]'));
    for (var j = 0; j < links.length; j += 1) {
      var href = links[j].getAttribute('href') || '';
      var unwrappedHref = unwrapLinkedInUrn(href);
      if (unwrappedHref) return unwrappedHref;
    }

    return unwrapLinkedInUrn(card.innerHTML || '');
  }

  function isLikelyPostPermalink(href) {
    if (!href) return false;
    var decoded = safeDecodeUri(href);
    if (
      /linkedin\\.com\\/(?:in|company|school|showcase|jobs|learning)\\//i.test(decoded) ||
      /\\/feed\\/hashtag\\//i.test(decoded) ||
      /\\/my-items\\//i.test(decoded) ||
      /\\/preload\\//i.test(decoded) ||
      /^javascript:/i.test(decoded) ||
      decoded === '#'
    ) {
      return false;
    }
    return (
      /\\/feed\\/update\\//i.test(decoded) ||
      /\\/posts\\//i.test(decoded) ||
      /\\/pulse\\//i.test(decoded) ||
      /\\/analytics\\/post-summary\\//i.test(decoded) ||
      /urn:li:(?:activity|ugcPost|share|fsd_update)/i.test(decoded)
    );
  }

  // Zero-reflow media detector: inspects container classes, attributes, and naturalWidth (no getBoundingClientRect)
  function detectMediaType(card) {
    if (
      card.querySelector(
        'video, .vjs-tech, .vjs-poster, [data-test-video-player], .update-components-linkedin-video, .feed-shared-linkedin-video, .feed-shared-external-video, .update-components-video, .entity-result__embedded-object-image--video, [data-view-name*="video" i], [data-urn*="video" i], a[href*="/video/"], button[aria-label*="play" i], [aria-label*="video" i], [class*="video-duration"]'
      )
    ) {
      return 'Video';
    }

    if (
      card.querySelector(
        '.ssplayer-carousel, .ssplayer-presentation, iframe[src*="slideshare"], iframe[src*="document"], [data-test-document-container], .document-s-container, .update-components-document, .feed-shared-document, [data-view-name*="document" i], a[href*="/document/"], [aria-label*="document" i]'
      )
    ) {
      return 'Document';
    }

    if (
      card.querySelector(
        '.entity-result__embedded-object-title, .update-components-article, .feed-shared-article, .update-components-entity, .entity-result__content-embedded-object, [data-view-name*="article" i], [data-view-name*="external" i], a[href*="/pulse/"]'
      )
    ) {
      return 'Article';
    }

    var commentarySelector = '.entity-result__content-summary, .update-components-text, .update-components-update-v2__commentary, .feed-shared-update-v2__commentary, .feed-shared-update-v2__description, .feed-shared-text';
    var previewSelector = '.update-components-article, .feed-shared-article, .update-components-entity, .entity-result__content-embedded-object, .entity-result__embedded-object, [data-view-name*="article" i], [data-view-name*="external" i], [class*="embedded-object"]';
    var previewLinks = Array.from(
      card.querySelectorAll('a[href*="lnkd.in/"], a[href^="http"]:not([href*="linkedin.com"])')
    ).filter(function (a) {
      return Boolean(a.closest(previewSelector)) && !a.closest(commentarySelector);
    });
    if (previewLinks.length > 0) return 'Article';

    var mediaContainerSelector = '.entity-result__embedded-object-image, .update-components-image, .feed-shared-image, [data-view-name*="image" i]';
    var contentImages = Array.from(card.querySelectorAll('img')).filter(function (img) {
      if (
        img.closest(
          '.entity-result__content-actor, .update-components-actor__container, .update-components-actor, .presence-entity, [data-view-name*="actor" i], a[href*="/in/"], a[href*="/company/"], .feed-shared-social-action-bar, .social-details-social-counts, .social-details-social-activity, button, nav'
        )
      ) {
        return false;
      }
      var cls = img.className || '';
      if (/EntityPhoto-circle|avatar|presence-entity__image|reactions|emoji|icon/i.test(cls)) return false;
      var src = img.getAttribute('src') || img.getAttribute('data-delayed-url') || '';
      if (/profile-displayphoto|company-logo|reactions|aero-v1\\/sc\\/h\\/|\\.svg(?:\\?|$)|emoji|16x16|24x24|48x48/i.test(src)) return false;

      var attrW = Number(img.getAttribute('width') || 0);
      var natW = Number(img.naturalWidth || 0);
      var inMediaContainer = Boolean(img.closest(mediaContainerSelector));
      if (inMediaContainer) {
        return (attrW === 0 && natW === 0) || attrW > 64 || natW > 64;
      }
      return attrW > 96 || natW > 96;
    });

    if (contentImages.length > 0) return 'Image';
    return 'Text';
  }

  async function expandTruncatedPosts(processedNodes) {
    var seeMoreSelectors = [
      'button.reusable-search__see-more-link',
      'button.feed-shared-inline-show-more-text__see-more-less-toggle',
      'button[aria-label*="see more" i]',
      'main button',
      'main [role="button"]'
    ];
    var buttons = document.querySelectorAll(seeMoreSelectors.join(','));
    for (var i = 0; i < buttons.length; i += 1) {
      var btn = buttons[i];
      if (shouldStop) break;
      if (btn.tagName === 'A') continue;
      var card = btn.closest('li, [role="listitem"], [data-chameleon-result-urn], .entity-result, .feed-shared-update-v2');
      if (card && processedNodes.has(card)) continue;

      var label = cleanText(btn.textContent || '').toLowerCase();
      var aria = (btn.getAttribute('aria-label') || '').toLowerCase();
      var isSeeMore = /^(?:…|\\.\\.\\.)?\\s*see more$/.test(label) || aria.indexOf('see more') !== -1;
      if (isSeeMore) {
        try {
          btn.click();
          await sleep(80);
        } catch (_err) {
          // Ignore non-interactive nodes
        }
      }
    }
  }

  function isRecommendationCard(el) {
    var text = cleanText(el.textContent || '');
    var hasCommentary = Boolean(
      el.querySelector(
        '.entity-result__content-summary, .update-components-text, .update-components-update-v2__commentary, .feed-shared-update-v2__commentary, .feed-shared-update-v2__description'
      )
    );
    var hasPostPermalink = Boolean(
      el.querySelector('a[href*="/feed/update/"], a[href*="/posts/"], a[href*="/pulse/"]')
    );
    if (/\\balso follow these people\\b|\\badd to your feed\\b|\\bpeople you may know\\b|\\bpages people also viewed\\b/i.test(text) && !hasCommentary) {
      return true;
    }
    if (el.querySelector('.feed-shared-carousel, .artdeco-carousel, [data-view-name*="follow" i]') && !hasCommentary && !hasPostPermalink) {
      return true;
    }
    return false;
  }

  function isRendered(el) {
    if (!el || !el.getClientRects || el.getClientRects().length === 0) return false;
    return !el.closest('[hidden], [aria-hidden="true"], [inert]');
  }

  function getActionButtons(root) {
    return Array.from(root.querySelectorAll('button[aria-label]')).filter(function (btn) {
      return /more actions on .+ post/i.test(btn.getAttribute('aria-label') || '') && isRendered(btn);
    });
  }

  function getScanRoot() {
    var mains = Array.from(document.querySelectorAll('main')).filter(isRendered);
    if (!mains.length) return document.body;
    mains.sort(function (a, b) { return getActionButtons(b).length - getActionButtons(a).length; });
    return mains[0];
  }

  // LinkedIn keeps previously visited routes (feed, My Network) mounted but hidden,
  // so cards are anchored on each saved post's rendered "more actions" button.
  function getCardsFromActionButtons(root) {
    var cards = [];
    var buttons = getActionButtons(root);
    var holdsOtherButton = function (el, own) {
      return buttons.some(function (b) { return b !== own && el.contains(b); });
    };
    buttons.forEach(function (btn) {
      var card = btn;
      while (card.parentElement && card.parentElement !== root && !holdsOtherButton(card.parentElement, btn)) {
        card = card.parentElement;
      }
      if (cards.indexOf(card) === -1) cards.push(card);
    });
    return cards;
  }

  function getPostCards() {
    var root = getScanRoot();
    var anchored = getCardsFromActionButtons(root).filter(function (el) {
      return !el.closest('aside, [role="complementary"], .scaffold-layout__aside, .scaffold-layout__sidebar, nav, header, footer') && !isRecommendationCard(el);
    });
    if (anchored.length) return anchored;
    var selectorGroups = [
      'li.reusable-search__result-container',
      '.scaffold-finite-scroll__content ul > li',
      'div[data-view-name="search-entity-result-universal-template"]',
      '[data-chameleon-result-urn]',
      '.entity-result',
      '.feed-shared-update-v2',
      'div[role="listitem"]'
    ];

    var candidates = new Set();
    selectorGroups.forEach(function (selector) {
      var nodes = Array.from(root.querySelectorAll(selector));
      if (nodes.length > 0) {
        nodes.forEach(function (node) {
          var outerLi = node.closest('li.reusable-search__result-container, .scaffold-finite-scroll__content ul > li, div[role="listitem"]');
          candidates.add(outerLi || node);
        });
      }
    });

    if (candidates.size === 0) {
      var postLinks = Array.from(root.querySelectorAll('a[href*="/feed/update/"], a[href*="/posts/"], a[href*="/pulse/"], a[href*="urn:li:"], a[href*="urn%3Ali%3A"]'));
      postLinks.forEach(function (link) {
        var container =
          link.closest('li, [role="listitem"]') ||
          link.closest('[data-urn], [data-chameleon-result-urn], [data-view-name], article') ||
          link.closest('div.mb4, div.p4');
        if (container && container !== root) candidates.add(container);
      });
    }

    if (candidates.size === 0) {
      var actorLinks = Array.from(root.querySelectorAll('a[href*="/in/"], a[href*="/company/"]'));
      actorLinks.forEach(function (link) {
        if (link.closest('aside, [role="complementary"], .scaffold-layout__aside, .scaffold-layout__sidebar, nav, header, footer')) return;
        var container =
          link.closest('li, [role="listitem"], article') ||
          link.closest('div[componentkey]') ||
          link.closest('div.artdeco-card > div > div');
        if (container && container !== root && (container.textContent || '').trim().length > 40) {
          candidates.add(container);
        }
      });
    }

    var list = Array.from(candidates).filter(function (el) {
      if (el.closest('aside, [role="complementary"], .scaffold-layout__aside, .scaffold-layout__sidebar, nav, header, footer')) return false;
      if (isRecommendationCard(el)) return false;
      return Boolean(
        el.querySelector(
          'a[href*="/feed/update/"], a[href*="/posts/"], a[href*="/pulse/"], a[href*="urn:li:"], a[href*="urn%3Ali%3A"], a[href*="/in/"], a[href*="/company/"], .entity-result__content-summary, .update-components-text, .update-components-update-v2__commentary, .feed-shared-update-v2__commentary, [data-chameleon-result-urn], [data-urn]'
        ) ||
          el.hasAttribute('data-chameleon-result-urn') ||
          el.hasAttribute('data-urn')
      );
    });

    return list.filter(function (el) {
      return !list.some(function (other) { return other !== el && other.contains(el); });
    });
  }

  function extractCardData(card) {
    if (isRecommendationCard(card)) return null;

    var urn = extractActivityUrn(card);

    var commentaryExclusionSelector =
      '.entity-result__content-summary, .update-components-text, .update-components-update-v2__commentary, .feed-shared-update-v2__commentary, .feed-shared-update-v2__description, .feed-shared-inline-show-more-text, .feed-shared-text, .attributed-text-segment-list__content';
    var embeddedExclusionSelector =
      '.feed-shared-update-v2__update-content-wrapper, .update-components-mini-update-v2, .update-components-article, .feed-shared-article, .comments-comments-list, .social-details-social-activity, .artdeco-carousel, .feed-shared-carousel';

    var bodyEl =
      card.querySelector('.entity-result__content-summary') ||
      card.querySelector('.update-components-update-v2__commentary') ||
      card.querySelector('.feed-shared-update-v2__commentary') ||
      card.querySelector('.update-components-text') ||
      card.querySelector('.feed-shared-text') ||
      card.querySelector('.feed-shared-inline-show-more-text') ||
      card.querySelector('.feed-shared-update-v2__description') ||
      card.querySelector('.attributed-text-segment-list__content') ||
      card.querySelector('.entity-result__content-inner-container p');

    var actorScope = card.querySelector(
      '.entity-result__content-actor, .update-components-actor__container, .update-components-actor, [data-view-name*="actor" i]'
    );
    var linkSearchRoot = actorScope || card;

    var allProfileLinks = Array.from(linkSearchRoot.querySelectorAll('a[href*="/in/"], a[href*="/company/"]')).filter(
      function (a) {
        if (a.closest(commentaryExclusionSelector) || a.closest(embeddedExclusionSelector)) return false;
        if (bodyEl && bodyEl.contains(a)) return false;
        return true;
      }
    );

    var preferredProfileLink =
      card.querySelector('.entity-result__title-text a') ||
      card.querySelector('.update-components-actor__meta-link') ||
      card.querySelector('.update-components-actor__meta a[href*="/in/"], .update-components-actor__meta a[href*="/company/"]') ||
      card.querySelector('.update-components-actor__title a');

    var textBearingProfileLink = allProfileLinks.find(function (a) { return Boolean(extractAuthorTextFromElement(a)); });
    var authorLinkEl =
      (preferredProfileLink && extractAuthorTextFromElement(preferredProfileLink) ? preferredProfileLink : null) ||
      textBearingProfileLink ||
      preferredProfileLink ||
      allProfileLinks[0] ||
      null;

    var explicitNameNodes = [
      card.querySelector('.entity-result__title-text span[aria-hidden="true"]'),
      card.querySelector('.update-components-actor__name span[aria-hidden="true"]'),
      card.querySelector('.update-components-actor__title span[aria-hidden="true"]'),
      card.querySelector('.entity-result__title-text'),
      card.querySelector('.update-components-actor__name'),
      card.querySelector('.update-components-actor__title')
    ].filter(Boolean);

    var authorName = '';
    for (var i = 0; i < explicitNameNodes.length; i += 1) {
      var cand = extractAuthorTextFromElement(explicitNameNodes[i]);
      if (cand) { authorName = cand; break; }
    }
    if (!authorName && authorLinkEl) authorName = extractAuthorTextFromElement(authorLinkEl);

    if (!authorName) {
      for (var j = 0; j < allProfileLinks.length; j += 1) {
        var link = allProfileLinks[j];
        var fromAria = parseAriaOrAltName(link.getAttribute('aria-label') || '');
        if (fromAria) { authorName = fromAria; break; }
        var imgAlt = link.querySelector('img[alt]') ? link.querySelector('img[alt]').getAttribute('alt') : '';
        var fromImg = parseAriaOrAltName(imgAlt || '');
        if (fromImg) { authorName = fromImg; break; }
      }
    }

    if (!authorName) {
      var headerImg = Array.from((actorScope || card).querySelectorAll('img[alt]')).find(function (img) {
        if (img.closest('.entity-result__embedded-object-image, .update-components-image, .video-js, .update-components-article, .feed-shared-article')) {
          return false;
        }
        return Boolean(parseAriaOrAltName(img.getAttribute('alt') || ''));
      });
      if (headerImg) authorName = parseAriaOrAltName(headerImg.getAttribute('alt') || '');
    }

    if (!authorName) {
      var headerRoot = actorScope || (authorLinkEl && authorLinkEl.parentElement && authorLinkEl.parentElement.parentElement) || card;
      var candidateEl = Array.from(headerRoot.querySelectorAll('span[aria-hidden="true"], strong, a, p, span')).find(function (el) {
        if (el.closest('button, nav, .visually-hidden, .video-js, .vjs-control-bar')) return false;
        if (el.closest(commentaryExclusionSelector) || el.closest(embeddedExclusionSelector)) return false;
        if (bodyEl && (bodyEl.contains(el) || el.contains(bodyEl))) return false;
        var txt = cleanAuthorName(extractVisibleText(el, true));
        return txt.length >= 2 && txt.length <= 70 && !isIgnoredUiLabel(txt);
      });
      if (candidateEl) authorName = cleanAuthorName(extractVisibleText(candidateEl, true));
    }

    authorName = authorName || 'LinkedIn Member';

    var authorHeadline = extractVisibleText(
      card.querySelector('.entity-result__primary-subtitle') ||
        card.querySelector('.update-components-actor__description') ||
        card.querySelector('.update-components-actor__subtitle') ||
        card.querySelector('.entity-result__content-actor .t-12.t-normal:not(.t-black--light)')
    );

    if (!authorHeadline) {
      var headlineScope = actorScope;
      if (!headlineScope && authorLinkEl) {
        var cur = authorLinkEl.parentElement;
        for (var step = 0; step < 3 && cur && cur !== card; step += 1) {
          if (bodyEl && cur.contains(bodyEl)) break;
          headlineScope = cur;
          if (cur.querySelectorAll('p, div, span').length >= 2) break;
          cur = cur.parentElement;
        }
      }
      if (headlineScope && headlineScope !== card) {
        var subtitleFallback = Array.from(headlineScope.querySelectorAll('p, div, span')).find(function (el) {
          if (el.closest('button, nav, .visually-hidden, .video-js, .vjs-control-bar')) return false;
          if (el.closest(commentaryExclusionSelector) || el.closest(embeddedExclusionSelector)) return false;
          if (authorLinkEl && (el.contains(authorLinkEl) || authorLinkEl.contains(el))) return false;
          if (bodyEl && (el.contains(bodyEl) || bodyEl.contains(el))) return false;
          var txt = extractVisibleText(el);
          return txt.length > 6 && txt.length < 180 && txt !== authorName && !txt.startsWith(authorName + ' ') && !isIgnoredUiLabel(txt) && !isPlayerControlText(txt);
        });
        if (subtitleFallback) authorHeadline = extractVisibleText(subtitleFallback);
      }
    }

    // Some layouts nest the post age ("2w •") on a later line of the headline block.
    authorHeadline = (authorHeadline || '').split('\\n')[0].trim();
    if (isIgnoredUiLabel(authorHeadline)) authorHeadline = '';

    var authorHref = authorLinkEl ? authorLinkEl.getAttribute('href') || '' : '';
    var authorUrl = authorHref ? normalizeCanonicalUrl(authorHref) : '';

    if (!bodyEl) {
      var textBlocks = Array.from(card.querySelectorAll('p, .break-words, span[dir="ltr"], div[dir="ltr"]')).filter(function (el) {
        if (
          el.closest(
            'button, nav, video, audio, .video-js, .vjs-control-bar, .vjs-poster, [data-test-video-player], .media-player, .media-controls, .feed-shared-social-action-bar, .social-details-social-counts, .social-details-social-activity, .update-components-actor, .update-components-actor__container, .entity-result__content-actor, .artdeco-dropdown, .artdeco-carousel, .feed-shared-carousel'
          )
        ) {
          return false;
        }
        if (actorScope && actorScope.contains(el)) return false;
        if (authorLinkEl && (el.contains(authorLinkEl) || authorLinkEl.contains(el))) return false;
        var txt = extractVisibleText(el);
        if (txt.length <= 20 || txt === authorName || txt === authorHeadline) return false;
        if (isIgnoredUiLabel(txt) || isPlayerControlText(txt)) return false;
        return true;
      });
      textBlocks.sort(function (a, b) { return extractVisibleText(b).length - extractVisibleText(a).length; });
      bodyEl = textBlocks[0] || null;
    }

    var candidateLinks = Array.from(card.querySelectorAll('a[href]')).filter(function (a) {
      return isLikelyPostPermalink(a.getAttribute('href') || '');
    });
    var postLinkEl =
      candidateLinks.find(function (a) { return /\\/feed\\/update\\//i.test(safeDecodeUri(a.getAttribute('href') || '')); }) ||
      candidateLinks.find(function (a) { return /\\/posts\\//i.test(safeDecodeUri(a.getAttribute('href') || '')); }) ||
      candidateLinks.find(function (a) { return /\\/pulse\\//i.test(safeDecodeUri(a.getAttribute('href') || '')); }) ||
      candidateLinks[0] ||
      null;

    var rawPostHref = postLinkEl ? postLinkEl.getAttribute('href') || '' : '';
    var postUrl = rawPostHref ? normalizeCanonicalUrl(rawPostHref) : '';
    if (!postUrl && urn) {
      postUrl = 'https://www.linkedin.com/feed/update/' + urn;
    }

    var content = extractVisibleText(bodyEl, true)
      .replace(/(?:…|\\.\\.\\.)?\\s*see more$/i, '')
      .trim();

    if (isPlayerControlText(content)) content = '';

    var embeddedTitle = extractVisibleText(
      card.querySelector(
        '.entity-result__embedded-object-title, .update-components-article__title, .feed-shared-article__title, .update-components-linkedin-video__title, .update-components-document__title'
      )
    );
    var embeddedDomain = extractVisibleText(
      card.querySelector(
        '.update-components-article__subtitle, .feed-shared-article__subtitle, .entity-result__embedded-object-sub-title'
      )
    );
    if (!content) {
      content = [embeddedTitle, embeddedDomain].filter(Boolean).join(' — ');
    }

    if (!content && !postUrl) return null;

    var savedAtRaw = extractVisibleText(
      card.querySelector('.entity-result__content-actor span.t-black--light span[aria-hidden="true"]') ||
        card.querySelector('.entity-result__content-actor span.t-black--light') ||
        card.querySelector('.update-components-actor__sub-description span[aria-hidden="true"]') ||
        card.querySelector('time')
    );
    // The new saved-posts layout puts the connection degree ("3rd+") where the age used to be.
    if (!/\\b(\\d+\\s*(?:m|min|h|hr|d|w|wk|mo|yr|y))\\b/i.test(savedAtRaw)) {
      var ageEl = Array.from(card.querySelectorAll('span, time')).find(function (el) {
        if (bodyEl && bodyEl.contains(el)) return false;
        if (el.closest('.video-js, .vjs-control-bar')) return false;
        var t = cleanText(el.textContent || '');
        return t.length > 0 && t.length <= 16 && /^\\d+\\s*(?:m|min|h|hr|d|w|wk|mo|yr|y)\\b/i.test(t);
      });
      if (ageEl) savedAtRaw = cleanText(ageEl.textContent || '');
    }
    var savedAgeMatch = savedAtRaw.match(/\\b(\\d+\\s*(?:m|min|h|hr|d|w|wk|mo|yr|y))\\b/i);
    var savedAtLabel = savedAgeMatch
      ? savedAgeMatch[1]
      : savedAtRaw.replace(/[•·]/g, '').trim() || 'Recently';

    var mediaUrls = Array.from(card.querySelectorAll('a[href]'))
      .filter(function (a) { return !a.closest('.video-js, .vjs-control-bar, .update-components-actor, .entity-result__content-actor'); })
      .map(function (a) {
        var href = a.getAttribute('href') || '';
        return { full: normalizeAttachmentUrl(href), canonical: normalizeCanonicalUrl(href) };
      })
      .filter(function (pair) {
        return (
          pair.full &&
          pair.canonical &&
          pair.canonical.startsWith('http') &&
          !pair.canonical.includes('linkedin.com/in/') &&
          !pair.canonical.includes('linkedin.com/company/') &&
          !pair.canonical.includes('/feed/update/') &&
          !pair.canonical.includes('/feed/hashtag/') &&
          !pair.canonical.includes('/my-items/') &&
          pair.canonical !== postUrl
        );
      })
      .map(function (pair) { return pair.full; });

    return enrichPostIntelligence({
      id: '',
      urn: urn,
      contentHash: computeContentHash(authorName, content),
      authorName: authorName,
      authorHeadline: authorHeadline,
      authorUrl: authorUrl,
      postUrl: postUrl,
      content: content || '(Media or link-only post)',
      savedAtLabel: savedAtLabel,
      mediaType: detectMediaType(card),
      mediaUrls: Array.from(new Set(mediaUrls)),
      hashtags: extractHashtags(card, content),
      extractedAt: new Date().toISOString()
    });
  }

  function clickShowMoreButton() {
    var loadBtn = document.querySelector('button.scaffold-finite-scroll__load-button');
    if (loadBtn && !loadBtn.disabled) {
      loadBtn.click();
      return true;
    }
    var buttons = Array.from(document.querySelectorAll('main button'));
    for (var i = 0; i < buttons.length; i += 1) {
      var text = (buttons[i].textContent || '').trim().toLowerCase();
      if (text === 'show more results' || text === 'load more' || text === 'show more') {
        buttons[i].click();
        return true;
      }
    }
    return false;
  }

  async function runExtraction(options) {
    if (isScanning) return;
    isScanning = true;
    shouldStop = false;
    collectedPosts = [];

    var scanEpoch = '';
    try {
      scanEpoch = await new Promise(function (resolve) {
        chrome.storage.local.get(['linkvault_write_epoch'], function (res) {
          resolve(String((res && res.linkvault_write_epoch) || '0'));
        });
      });
    } catch (_epochErr) {
      scanEpoch = '';
    }

    var scrollDelayMs = Number(options.scrollDelayMs || ${config.scrollDelayMs});
    var maxPosts = Number(options.maxPosts || ${config.maxPosts});
    var autoExpand = options.autoExpandSeeMore !== undefined ? Boolean(options.autoExpandSeeMore) : ${config.autoExpandSeeMore};
    var deduplicate = options.deduplicateByUrl !== undefined ? Boolean(options.deduplicateByUrl) : ${config.deduplicateByUrl};
    var incrementalSync = options.incrementalSync !== undefined ? Boolean(options.incrementalSync) : ${config.incrementalSync};
    var earlyExitThreshold = Math.max(1, Number(options.earlyExitThreshold || ${config.earlyExitThreshold}));

    var seenKeys = new Set();
    var seenHashPosts = {};
    var processedNodes = new WeakSet();
    var knownIdSet = new Set();
    (Array.isArray(options.knownIds) ? options.knownIds : []).forEach(function (rawId) {
      if (!rawId) return;
      knownIdSet.add(rawId);
      var actId = extractActivityNumericId(rawId);
      if (actId) knownIdSet.add('activity:' + actId);
      var norm = normalizeCanonicalUrl(rawId);
      if (norm) knownIdSet.add(norm);
      var unwrapped = unwrapLinkedInUrn(rawId);
      if (unwrapped) knownIdSet.add(unwrapped);
    });

    var idleCycles = 0;
    var lastScrollHeight = 0;
    var cycle = 0;
    var knownStreak = 0;
    var skippedDuplicates = 0;
    var resolvedUrls = 0;
    var mediaBreakdown = { Text: 0, Article: 0, Document: 0, Video: 0, Image: 0 };
    var stoppedEarlyOnKnownPost = false;
    var stoppedAtUrl = '';
    var extractionError = '';

    try {
      while (!shouldStop && !stoppedEarlyOnKnownPost && idleCycles < 3) {
        cycle += 1;
        if (autoExpand) await expandTruncatedPosts(processedNodes);

        var cards = getPostCards();
        var prevCount = collectedPosts.length;
        var newObserved = 0;

        for (var idx = 0; idx < cards.length; idx += 1) {
          var card = cards[idx];
          if (processedNodes.has(card)) continue;
          newObserved += 1;
          processedNodes.add(card);

          if (maxPosts > 0 && collectedPosts.length >= maxPosts) break;

          // Read only the activity ID first so already-saved posts are never parsed again.
          var quickActId = extractActivityNumericId(extractActivityUrn(card) || '');
          if (quickActId && knownIdSet.has('activity:' + quickActId)) {
            knownStreak += 1;
            skippedDuplicates += 1;
            if (incrementalSync && knownStreak >= earlyExitThreshold) {
              stoppedEarlyOnKnownPost = true;
              stoppedAtUrl = 'https://www.linkedin.com/feed/update/urn:li:activity:' + quickActId;
              break;
            }
            continue;
          }

          var parsed = extractCardData(card);
          if (!parsed) continue;

          var actId = getPostActivityId(parsed);
          var cKey = getCanonicalKey(parsed);
          var hash = parsed.contentHash;
          var unwrapped = unwrapLinkedInUrn(parsed.urn || '');

          if (deduplicate) {
            var isSessionDup =
              seenKeys.has(cKey) ||
              (actId && seenKeys.has('act:' + actId)) ||
              (parsed.postUrl && seenKeys.has(parsed.postUrl)) ||
              (unwrapped && seenKeys.has(unwrapped)) ||
              (hash && (seenHashPosts[hash] || []).some(function (seen) { return !identitiesConflict(seen, parsed); }));
            if (isSessionDup) {
              skippedDuplicates += 1;
              continue;
            }
          }

          if (knownIdSet.size > 0) {
            var isKnown =
              knownIdSet.has(cKey) ||
              (actId && knownIdSet.has('activity:' + actId)) ||
              (parsed.postUrl && knownIdSet.has(parsed.postUrl)) ||
              (unwrapped && knownIdSet.has(unwrapped));

            if (isKnown) {
              knownStreak += 1;
              skippedDuplicates += 1;
              if (incrementalSync && knownStreak >= earlyExitThreshold) {
                stoppedEarlyOnKnownPost = true;
                stoppedAtUrl = parsed.postUrl || parsed.urn;
                break;
              }
              continue;
            } else {
              knownStreak = 0;
            }
          }

          seenKeys.add(cKey);
          if (actId) seenKeys.add('act:' + actId);
          if (parsed.postUrl) seenKeys.add(parsed.postUrl);
          if (unwrapped) seenKeys.add(unwrapped);
          if (hash) { (seenHashPosts[hash] = seenHashPosts[hash] || []).push(parsed); }

          if (parsed.postUrl) resolvedUrls += 1;
          mediaBreakdown[parsed.mediaType] = (mediaBreakdown[parsed.mediaType] || 0) + 1;
          collectedPosts.push(parsed);
        }

        scanStats = {
          skippedDuplicates: skippedDuplicates,
          stoppedEarlyOnKnownPost: stoppedEarlyOnKnownPost,
          stoppedAtUrl: stoppedAtUrl,
          cycle: cycle,
          resolvedUrls: resolvedUrls,
          mediaBreakdown: mediaBreakdown
        };

        if (collectedPosts.length > prevCount) {
          chrome.runtime.sendMessage({
            type: 'UPSERT_WORKBENCH_POSTS',
            posts: collectedPosts.slice(prevCount),
            immediate: false,
            epoch: scanEpoch
          });
        }

        chrome.runtime.sendMessage({
          type: 'SCAN_PROGRESS',
          cycle: cycle,
          count: collectedPosts.length,
          skippedDuplicates: skippedDuplicates,
          resolvedUrls: resolvedUrls,
          mediaBreakdown: mediaBreakdown,
          stoppedEarlyOnKnownPost: stoppedEarlyOnKnownPost
        });
        chrome.runtime.sendMessage({ type: 'UPDATE_BADGE', count: collectedPosts.length });

        if (stoppedEarlyOnKnownPost || (maxPosts > 0 && collectedPosts.length >= maxPosts)) break;

        var scrollHeightNow = document.body ? document.body.scrollHeight : 0;
        var madeProgress = newObserved > 0 || scrollHeightNow !== lastScrollHeight || collectedPosts.length > prevCount;
        lastScrollHeight = scrollHeightNow;
        if (!madeProgress && cycle > 1) idleCycles += 1;
        else idleCycles = 0;

        window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
        clickShowMoreButton();
        await sleep(scrollDelayMs);
      }
    } catch (error) {
      extractionError = String(error && error.message || 'LinkedIn could not be read. Reload Saved Posts and retry.');
    } finally {
      scanStats.error = extractionError;
      isScanning = false;
      var writeError = '';
      if (collectedPosts.length > 0) {
        try {
          var finalUpsert = await chrome.runtime.sendMessage({
            type: 'UPSERT_WORKBENCH_POSTS',
            posts: collectedPosts,
            immediate: true,
            epoch: scanEpoch
          });
          if (finalUpsert && finalUpsert.ok === false && !finalUpsert.stale) {
            writeError = String(finalUpsert.error || 'Posts could not be saved to local storage.');
          }
        } catch (_flushErr) {
          // A closed receiver already surfaces through the write-error banner.
        }
      }
      chrome.runtime.sendMessage({
        type: 'SCAN_COMPLETE',
        error: extractionError,
        writeError: writeError,
        stoppedByUser: shouldStop,
        stoppedEarlyOnKnownPost: stoppedEarlyOnKnownPost,
        stoppedAtUrl: stoppedAtUrl,
        skippedDuplicates: skippedDuplicates,
        resolvedUrls: resolvedUrls,
        mediaBreakdown: mediaBreakdown,
        count: collectedPosts.length
      });
    }
  }

  chrome.runtime.onMessage.addListener(function (message, _sender, sendResponse) {
    if (message.type === 'PING') {
      sendResponse({
        ok: true,
        url: window.location.href,
        isSavedPostsPage: window.location.pathname.includes('/my-items/saved-posts'),
        isScanning: isScanning,
        count: collectedPosts.length,
        skippedDuplicates: scanStats.skippedDuplicates,
        resolvedUrls: scanStats.resolvedUrls,
        mediaBreakdown: scanStats.mediaBreakdown,
        stoppedByUser: shouldStop
      });
      return true;
    }

    if (message.type === 'START_SCAN') {
      runExtraction(message.options || {});
      sendResponse({ started: true });
      return true;
    }

    if (message.type === 'STOP_SCAN') {
      shouldStop = true;
      sendResponse({ stopping: true });
      return true;
    }

    if (message.type === 'GET_RESULTS') {
      sendResponse({
        posts: collectedPosts,
        isScanning: isScanning,
        stats: scanStats
      });
      return true;
    }

    return false;
  });
})();
`;
}

export function generatePopupHtml(config: ExtensionConfig): string {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>LinkVault Exporter</title>
    <link rel="stylesheet" href="popup.css" />
  </head>
  <body>
    <div class="shell">
      <header class="topbar">
        <div class="brand">LinkVault</div>
        <div class="topbar-actions">
          <div id="pageState" class="state-label" role="status" aria-live="polite">Checking tab...</div>
          <button id="openWorkbenchHeaderBtn" type="button" class="btn btn-secondary btn-compact">Full UI</button>
        </div>
      </header>

      <main class="main">
        <section id="offPageNotice" class="panel notice hidden">
          <h2 class="notice-title">Start your saved-post vault</h2>
          <ol class="first-run-steps">
            <li>Open your LinkedIn Saved Posts page.</li>
            <li>Click the LinkVault icon, then Scan Saved Posts.</li>
            <li>Open your vault to search, add notes, and export.</li>
          </ol>
          <div class="action-row">
            <button id="openSavedBtn" class="btn btn-primary flex-1">
              Open LinkedIn Saved Posts
            </button>
          </div>
        </section>

        <section id="scannerPanel" class="panel">
          <div class="metrics-row hidden">
            <div class="metric">
              <span class="metric-label">Extracted</span>
              <span id="postCount" class="metric-value tabular">0</span>
            </div>
            <div class="metric">
              <span class="metric-label">Already saved</span>
              <span id="dupesCount" class="metric-value tabular">0</span>
            </div>
            <div class="metric">
              <span class="metric-label">URL Resolved</span>
              <span id="urlRateDisplay" class="metric-value tabular">--</span>
            </div>
          </div>

          <div id="mediaMixLine" class="media-mix-line tabular hidden"></div>

          <div class="controls-grid">
            <label class="field">
              <span>Export Format</span>
              <select id="formatSelect">
                <option value="csv" ${config.defaultFormat === 'csv' ? 'selected' : ''}>CSV (.csv)</option>
                <option value="json" ${config.defaultFormat === 'json' ? 'selected' : ''}>JSON (.json)</option>
                <option value="markdown" ${config.defaultFormat === 'markdown' ? 'selected' : ''}>Markdown (.md)</option>
                <option value="notion-csv">Notion (.csv)</option>
                <option value="obsidian">Obsidian (.zip)</option>
              </select>
            </label>

            <label class="field">
              <span>Post Limit</span>
              <select id="limitSelect">
                <option value="0" ${config.maxPosts === 0 ? 'selected' : ''}>All Saved Posts</option>
                <option value="50" ${config.maxPosts === 50 ? 'selected' : ''}>Latest 50</option>
                <option value="100" ${config.maxPosts === 100 ? 'selected' : ''}>Latest 100</option>
                <option value="250" ${config.maxPosts === 250 ? 'selected' : ''}>Latest 250</option>
              </select>
            </label>
          </div>

          <div class="sync-row">
            <label class="checkbox-row">
              <input type="checkbox" id="incrementalToggle" ${config.incrementalSync ? 'checked' : ''} />
              <span>Stop when posts are already saved</span>
            </label>
            <div class="checkpoint-meta">
              <span id="knownHistoryLabel" class="tabular">0 posts in vault</span>
              <button id="clearHistoryBtn" type="button" class="link-btn">Reset</button>
            </div>
          </div>

          <div class="action-row">
            <button id="scanBtn" class="btn btn-primary flex-1">
              Scan Saved Posts
            </button>
            <button id="stopBtn" class="btn btn-secondary hidden">
              Stop
            </button>
          </div>
        </section>

        ${scanErrorHtml()}
        <section id="exportPanel" class="panel hidden">
          <div class="export-header">
            <span id="exportReadyText">Ready to export</span>
          </div>
          <div id="previewList" class="preview-list"></div>
          <div class="action-row">
            <button id="downloadBtn" class="btn btn-primary flex-1">
              Download Export
            </button>
            <button id="copyBtn" class="btn btn-secondary">
              Copy
            </button>
          </div>
        </section>
      </main>

      <footer class="footer">
        <button id="openPrivacyBtn" type="button" class="link-btn">0 Outbound Requests · Privacy</button>
        <button id="openWorkbenchBtn" type="button" class="link-btn link-btn-strong">Open Saved Vault →</button>
      </footer>
    </div>
    <script src="popup.js"></script>
  </body>
</html>
`;
}

export function generatePopupCss(): string {
  return `${localFontFacesCss()}\n${EXTENSION_THEME_CSS}

* {
  box-sizing: border-box;
}

:root {
  color-scheme: dark;
  --font-display: 'Bricolage Grotesque', sans-serif;
  --font-sans: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
  --font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
}

body {
  margin: 0;
  width: 380px;
  font-family: var(--font-sans);
  background-color: var(--color-canvas);
  color: var(--color-text);
  font-size: 13px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}

.shell {
  display: flex;
  flex-direction: column;
  min-height: 360px;
  background: radial-gradient(420px 140px at 50% 0%, var(--color-accent-wash), transparent 70%), var(--color-canvas);
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  background: var(--color-header);
  border-bottom: 1px solid var(--color-border);
}

.brand {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 15px;
  letter-spacing: -0.02em;
  color: var(--color-text);
}

.state-label {
  font-size: 11px;
  color: var(--color-muted);
  font-weight: 500;
}

.main {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 1;
}

.panel {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  padding: 14px;
}

.notice-title {
  margin: 0 0 4px;
  font-family: var(--font-display);
  font-weight: 600;
  font-size: 14px;
  color: var(--color-text);
  letter-spacing: -0.01em;
}

.notice-copy {
  margin: 0 0 12px;
  font-size: 12px;
  color: var(--color-muted);
  line-height: 1.5;
}

.metrics-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  padding-bottom: 10px;
  margin-bottom: 10px;
  border-bottom: 1px solid var(--color-border-soft);
}

.metric {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.metric-label {
  font-size: 11px;
  color: var(--color-muted);
}

.metric-value {
  font-family: var(--font-mono);
  font-size: 16px;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--color-text);
}

.media-mix-line {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--color-muted);
  padding: 6px 8px;
  margin-bottom: 10px;
  background: var(--color-input);
  border: 1px solid var(--color-border-subtle);
  border-radius: 6px;
}

.tabular {
  font-variant-numeric: tabular-nums;
}

.controls-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 10px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.field span {
  font-size: 11px;
  font-weight: 500;
  color: var(--color-muted);
}

.field select {
  width: 100%;
  padding: 7px 9px;
  border: 1px solid var(--color-border-strong);
  border-radius: 8px;
  background: var(--color-input);
  font-family: var(--font-sans);
  font-size: 12px;
  color: var(--color-text);
  outline: none;
}

.field select:focus {
  border-color: var(--color-primary);
}

.sync-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 0 10px;
  margin-bottom: 10px;
  border-top: 1px solid var(--color-border-subtle);
  border-bottom: 1px solid var(--color-border-subtle);
  font-size: 11px;
  color: var(--color-muted);
}

.checkbox-row {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}

.checkbox-row input {
  accent-color: var(--color-primary);
}

.checkpoint-meta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--color-muted);
}

.link-btn {
  border: none;
  background: none;
  padding: 0;
  font-family: var(--font-sans);
  font-size: 11px;
  color: var(--color-link);
  cursor: pointer;
}

.link-btn:hover {
  text-decoration: underline;
}

.action-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid transparent;
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}

.btn-primary {
  background: var(--color-primary);
  color: var(--color-white);
}

.btn-primary:hover:not(:disabled) {
  background: var(--color-primary-hover);
}

.btn-primary:disabled {
  background: var(--color-input);
  color: var(--color-muted);
  cursor: not-allowed;
}

.btn-secondary {
  background: var(--color-input);
  color: var(--color-secondary);
  border-color: var(--color-border-strong);
}

.btn-secondary:hover:not(:disabled) {
  background: var(--color-hover);
}

.flex-1 {
  flex: 1;
}

.export-header {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-success);
  margin-bottom: 8px;
}

.preview-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 170px;
  overflow-y: auto;
  margin-bottom: 10px;
}

.preview-item {
  padding: 7px 9px;
  background: var(--color-input);
  border: 1px solid var(--color-border-soft);
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.preview-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.preview-author {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-meta {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--color-muted);
  white-space: nowrap;
}

.preview-url-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.preview-url-link {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--color-link);
  text-decoration: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}

.preview-url-link:hover {
  text-decoration: underline;
}

.preview-copy-btn {
  border: 1px solid var(--color-border-strong);
  background: var(--color-surface);
  color: var(--color-soft);
  border-radius: 5px;
  padding: 2px 6px;
  font-family: var(--font-mono);
  font-size: 10px;
  cursor: pointer;
}

.preview-copy-btn:hover {
  border-color: var(--color-primary);
  color: var(--color-white);
}

.footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-top: 1px solid var(--color-border);
  background: var(--color-surface);
  font-size: 11px;
  color: var(--color-muted);
}

.topbar-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.btn-compact {
  padding: 4px 9px;
  font-size: 11px;
}

.link-btn-strong {
  font-weight: 600;
}

.hidden {
  display: none;
}
`;
}

export function generatePopupJs(config: ExtensionConfig): string {
  return `// LinkVault Popup Controller (380px, 15-item Preview Cap, Background Obsidian Export)
var SAVED_POSTS_URL = 'https://www.linkedin.com/my-items/saved-posts/';

var DEFAULT_CFG = ${JSON.stringify(
    {
      defaultFormat: config.defaultFormat,
      scrollDelayMs: config.scrollDelayMs,
      maxPosts: config.maxPosts,
      autoExpandSeeMore: config.autoExpandSeeMore,
      deduplicateByUrl: config.deduplicateByUrl,
      incrementalSync: config.incrementalSync,
      earlyExitThreshold: config.earlyExitThreshold,
      filenamePrefix: config.filenamePrefix,
      includeMetadata: config.includeMetadata,
    },
    null,
    2,
  )};

${sharedExtensionUtilsJs()}

var activeTabId = null;
var extractedPosts = [];
var knownIds = [];
var runtimeConfig = Object.assign({}, DEFAULT_CFG);

var els = {
  pageState: document.getElementById('pageState'),
  offPageNotice: document.getElementById('offPageNotice'),
  scannerPanel: document.getElementById('scannerPanel'),
  exportPanel: document.getElementById('exportPanel'),
  openSavedBtn: document.getElementById('openSavedBtn'),
  openWorkbenchBtn: document.getElementById('openWorkbenchBtn'),
  scanBtn: document.getElementById('scanBtn'),
  stopBtn: document.getElementById('stopBtn'),
  downloadBtn: document.getElementById('downloadBtn'),
  copyBtn: document.getElementById('copyBtn'),
  postCount: document.getElementById('postCount'),
  dupesCount: document.getElementById('dupesCount'),
  urlRateDisplay: document.getElementById('urlRateDisplay'),
  mediaMixLine: document.getElementById('mediaMixLine'),
  previewList: document.getElementById('previewList'),
  formatSelect: document.getElementById('formatSelect'),
  limitSelect: document.getElementById('limitSelect'),
  incrementalToggle: document.getElementById('incrementalToggle'),
  knownHistoryLabel: document.getElementById('knownHistoryLabel'),
  clearHistoryBtn: document.getElementById('clearHistoryBtn'),
  exportReadyText: document.getElementById('exportReadyText')
};

${SHARED_UI_RUNTIME_SOURCE}

function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function escapeCsvCell(val) {
  var str = String(val || '').replace(/\\r\\n/g, '\\n').replace(/\\r/g, '\\n');
  if (/^(?:[\\t\\r\\n]|[\\s\\u0000-\\u001f\\u007f]*[=+\\-@])/.test(str)) str = "'" + str;
  return /[",\\n]/.test(str) ? '"' + str.replace(/"/g, '""') + '"' : str;
}

function deriveTitle(p) {
  var first = String(p.content || '').split(/\\r?\\n/).map(function (l) { return l.trim(); }).find(Boolean);
  if (first) {
    var clean = first.replace(/\\s+/g, ' ').trim();
    return clean.length > 72 ? clean.slice(0, 69).trimEnd() + '...' : clean;
  }
  return (p.authorName || 'LinkedIn Member') + ' — ' + (p.mediaType || 'Text');
}

function buildCsv(posts) {
  var meta = runtimeConfig.includeMetadata || {};
  var headers = ['Author Name'];
  if (meta.authorHeadline !== false) headers.push('Author Headline');
  if (meta.authorUrl !== false) headers.push('Author URL');
  headers.push('Post Content', 'Media Type', 'Topics', 'Intent', 'Post URL', 'Activity URN');
  if (meta.savedAge !== false) headers.push('Saved Age');
  if (meta.mediaLinks !== false) headers.push('Attached Links');
  if (meta.hashtags !== false) headers.push('Hashtags');
  headers.push('Extracted At');

  var rows = posts.map(function (raw) {
    var p = enrichPostIntelligence(raw);
    var row = [p.authorName];
    if (meta.authorHeadline !== false) row.push(p.authorHeadline);
    if (meta.authorUrl !== false) row.push(p.authorUrl);
    row.push(p.content, p.mediaType, (p.topics || []).join('; '), p.intent || 'Update', p.postUrl, p.urn);
    if (meta.savedAge !== false) row.push(p.savedAtLabel);
    if (meta.mediaLinks !== false) row.push((p.mediaUrls || []).join(' | '));
    if (meta.hashtags !== false) row.push((p.hashtags || []).join(', '));
    row.push(p.extractedAt);
    return row.map(escapeCsvCell).join(',');
  });

  return '\\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\\r\\n');
}

function buildNotionCsv(posts) {
  var meta = runtimeConfig.includeMetadata || {};
  var headers = ['Title', 'Author', 'Author Headline', 'Author URL', 'Media Type', 'Topics', 'Intent', 'Reading Status', 'Tags', 'Post URL', 'Activity URN', 'Saved Age', 'Attached Links', 'Post Content', 'Extracted At'];
  var rows = posts.map(function (raw) {
    var p = enrichPostIntelligence(raw);
    var cleanTags = meta.hashtags !== false ? (p.hashtags || []).map(function (t) { return String(t).replace(/^#/, '').trim(); }).filter(Boolean).join(', ') : '';
    return [
      deriveTitle(p),
      p.authorName,
      meta.authorHeadline !== false ? p.authorHeadline : '',
      meta.authorUrl !== false ? p.authorUrl : '',
      p.mediaType,
      (p.topics || []).join(', '),
      p.intent || 'Update',
      p.readingStatus || 'unread',
      cleanTags,
      p.postUrl,
      p.urn,
      meta.savedAge !== false ? p.savedAtLabel : '',
      meta.mediaLinks !== false ? (p.mediaUrls || []).join(', ') : '',
      p.content,
      p.extractedAt
    ].map(escapeCsvCell).join(',');
  });
  return '\\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\\r\\n');
}

function buildJson(posts) {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      source: 'linkedin.com/my-items/saved-posts',
      schemaVersion: '2.0',
      totalPosts: posts.length,
      posts: posts.map(enrichPostIntelligence)
    },
    null,
    2
  );
}

function buildMarkdown(posts) {
  var dateStr = new Date().toISOString().slice(0, 10);
  var lines = ['---', 'source: LinkedIn Saved Posts', 'exported_at: ' + dateStr, 'total_posts: ' + posts.length, '---', '', '# LinkedIn Saved Posts (' + posts.length + ')', ''];
  posts.forEach(function (raw, idx) {
    var p = enrichPostIntelligence(raw);
    lines.push('## ' + (idx + 1) + '. ' + p.authorName);
    lines.push('*' + [p.authorHeadline, p.savedAtLabel, p.mediaType, (p.topics || []).join(', ')].filter(Boolean).join(' · ') + '*');
    lines.push('', p.content, '');
    if (p.postUrl) lines.push('[View Post](' + p.postUrl + ')', '');
    lines.push('---', '');
  });
  return lines.join('\\n');
}

function serializeOutput(posts, format) {
  if (format === 'notion-csv') return { content: buildNotionCsv(posts), ext: 'csv', suffix: '-notion', mime: 'text/csv;charset=utf-8' };
  if (format === 'json') return { content: buildJson(posts), ext: 'json', suffix: '', mime: 'application/json' };
  if (format === 'markdown' || format === 'obsidian') return { content: buildMarkdown(posts), ext: 'md', suffix: '', mime: 'text/markdown' };
  return { content: buildCsv(posts), ext: 'csv', suffix: '', mime: 'text/csv;charset=utf-8' };
}

function persistKnownCheckpoints(posts) {
  var merged = new Set(knownIds);
  posts.forEach(function (p) {
    var actId = getPostActivityId(p);
    if (actId) merged.add('activity:' + actId);
    if (p.postUrl) merged.add(p.postUrl);
    var unwrapped = unwrapLinkedInUrn(p.urn || '');
    if (unwrapped) merged.add(unwrapped);
  });
  knownIds = Array.from(merged);
  chrome.storage.local.set({ linkvault_known_ids: knownIds });
}

// Checkpoints hold up to three IDs per post, so the label counts vault posts instead.
function refreshVaultLabel() {
  chrome.storage.local.get(['linkvault_workbench_posts'], function (res) {
    var n = Array.isArray(res.linkvault_workbench_posts) ? res.linkvault_workbench_posts.length : 0;
    els.knownHistoryLabel.textContent = n + (n === 1 ? ' post' : ' posts') + ' in vault';
  });
}

function renderPopupPreviewList(posts) {
  if (!els.previewList) return;
  // Cap strictly to the 15 most recent items for responsive 380px popup rendering
  var recent = (posts || []).slice(0, 15);
  els.previewList.innerHTML = recent.map(function (raw, idx) {
    var p = enrichPostIntelligence(raw);
    var hasUrl = Boolean(p.postUrl && /^https?:\\/\\//i.test(p.postUrl));
    var topicLabel = (p.topics && p.topics[0]) ? p.topics[0] : 'General';
    return (
      '<div class="preview-item">' +
      '<div class="preview-top">' +
      '<span class="preview-author">' + escapeHtml(p.authorName) + '</span>' +
      '<span class="preview-meta">' + escapeHtml(p.mediaType) + ' · ' + escapeHtml(topicLabel) + '</span>' +
      '</div>' +
      '<div class="preview-url-row">' +
      (hasUrl
        ? '<a href="' + escapeHtml(p.postUrl) + '" target="_blank" rel="noreferrer" class="preview-url-link">' + escapeHtml(p.postUrl.replace(/^https:\\/\\/www\\./, '')) + '</a>' +
          '<button type="button" class="preview-copy-btn" data-url-idx="' + idx + '">Copy URL</button>'
        : '<span class="preview-meta">URN fallback · ' + escapeHtml(p.urn || p.id) + '</span>') +
      '</div>' +
      '</div>'
    );
  }).join('');
}

function updateMediaMix(breakdown) {
  if (!els.mediaMixLine || !breakdown) return;
  var parts = ['Video', 'Article', 'Document', 'Image', 'Text']
    .filter(function (k) { return Number(breakdown[k] || 0) > 0; })
    .map(function (k) { return Number(breakdown[k]) + ' ' + k; });
  if (parts.length) {
    els.mediaMixLine.textContent = parts.join(' · ');
    els.mediaMixLine.classList.remove('hidden');
  } else {
    els.mediaMixLine.classList.add('hidden');
  }
}

function updateScanCounts(count, skippedDuplicates, scanning, stoppedEarly, resolvedUrls, breakdown) {
  document.querySelector('.metrics-row').classList.toggle('hidden', !count && !scanning);
  els.postCount.textContent = String(count || 0);
  els.dupesCount.textContent = String(skippedDuplicates || 0);
  if (els.urlRateDisplay) {
    els.urlRateDisplay.textContent = count > 0 ? Math.round(((resolvedUrls || 0) / count) * 100) + '%' : '--';
  }
  updateMediaMix(breakdown);

  if (scanning) {
    els.pageState.textContent = 'Scanning...';
    els.scanBtn.disabled = true;
    els.stopBtn.classList.remove('hidden');
  } else {
    els.scanBtn.disabled = false;
    els.stopBtn.classList.add('hidden');
  }

  if (count > 0 && !scanning) {
    els.exportPanel.classList.remove('hidden');
    els.exportReadyText.textContent = stoppedEarly
      ? count + (count === 1 ? ' new post' : ' new posts') + ' saved (stopped at already-saved posts)'
      : count + ' posts ready (showing latest ' + Math.min(15, count) + ')';
  } else if (count === 0 && !scanning) {
    els.exportPanel.classList.add('hidden');
  }
}

async function ensureContentScript(tabId) {
  try {
    return await chrome.tabs.sendMessage(tabId, { type: 'PING' });
  } catch (_err) {
    await chrome.scripting.executeScript({ target: { tabId: tabId }, files: ['content.js'] });
    return await chrome.tabs.sendMessage(tabId, { type: 'PING' });
  }
}

var popupScan = createScanSession({
  busy: function () {
    document.getElementById('scanErrorPanel').classList.add('hidden');
    updateScanCounts(0, 0, true, false, 0, null);
  },
  error: function (message) {
    els.scanBtn.disabled = false;
    els.stopBtn.classList.add('hidden');
    els.pageState.textContent = 'Scan interrupted';
    document.getElementById('scanErrorText').textContent = message;
    document.getElementById('scanErrorPanel').classList.remove('hidden');
  },
  progress: function (message) {
    updateScanCounts(message.count, message.skippedDuplicates, true, false, message.resolvedUrls, message.mediaBreakdown);
  },
  results: function (res) {
    extractedPosts = res.posts;
    var stats = res.stats || {};
    updateScanCounts(extractedPosts.length, stats.skippedDuplicates, false, stats.stoppedEarlyOnKnownPost,
      extractedPosts.filter(function (p) { return Boolean(p.postUrl); }).length, stats.mediaBreakdown);
    renderPopupPreviewList(extractedPosts);
  },
  complete: function (message) {
    if (message.stoppedEarlyOnKnownPost) els.pageState.textContent = 'Up to date';
    else if (message.stoppedByUser) els.pageState.textContent = 'Stopped';
    else if (!message.count && message.skippedDuplicates) els.pageState.textContent = 'Up to date';
    else if (!message.count) popupScan.fail(new Error('LinkedIn may have changed its layout. Check that you have saved posts, then retry or report a layout change.'));
    else els.pageState.textContent = 'Complete';
  }
});

async function fetchFullResults() {
  if (!activeTabId) return;
  var res = await chrome.tabs.sendMessage(activeTabId, { type: 'GET_RESULTS' });
  if (res && Array.isArray(res.posts)) {
    if (res.isScanning) popupScan.resume(activeTabId);
    if (res.stats && res.stats.error) throw new Error(res.stats.error);
    extractedPosts = res.posts;
    var stats = res.stats || {};
    var resolved = extractedPosts.filter(function (p) { return Boolean(p.postUrl); }).length;
    updateScanCounts(
      extractedPosts.length,
      stats.skippedDuplicates || 0,
      Boolean(res.isScanning),
      Boolean(stats.stoppedEarlyOnKnownPost),
      resolved,
      stats.mediaBreakdown
    );
    renderPopupPreviewList(extractedPosts);
  }
}

async function initPopup() {
  chrome.storage.local.get(['linkvault_settings', 'linkvault_known_ids'], function (res) {
    if (res.linkvault_settings) {
      runtimeConfig = Object.assign({}, DEFAULT_CFG, res.linkvault_settings);
      els.formatSelect.value = runtimeConfig.defaultFormat || 'csv';
      els.limitSelect.value = String(runtimeConfig.maxPosts || 0);
      els.incrementalToggle.checked = Boolean(runtimeConfig.incrementalSync);
    }
    if (Array.isArray(res.linkvault_known_ids)) {
      knownIds = res.linkvault_known_ids;
    }
    refreshVaultLabel();
  });

  var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  var tab = tabs && tabs[0];
  if (!tab || !tab.id) {
    els.pageState.textContent = 'No active tab';
    return;
  }
  activeTabId = tab.id;
  var url = tab.url || '';

  if (!url.includes('linkedin.com/my-items/saved-posts')) {
    els.pageState.textContent = 'Off target page';
    els.offPageNotice.classList.remove('hidden');
    els.scannerPanel.classList.add('hidden');
    return;
  }

  els.pageState.textContent = 'Ready on LinkedIn';
  var ping = await ensureContentScript(activeTabId);
  if (ping && ping.isScanning) {
    popupScan.resume(activeTabId);
    updateScanCounts(ping.count || 0, ping.skippedDuplicates || 0, true, false, ping.resolvedUrls || 0, ping.mediaBreakdown);
  } else {
    await fetchFullResults();
  }
}

if (els.previewList) {
  els.previewList.addEventListener('click', async function (e) {
    var btn = e.target.closest('button[data-url-idx]');
    if (!btn) return;
    var idx = Number(btn.getAttribute('data-url-idx'));
    var post = extractedPosts[idx];
    if (post && post.postUrl) {
      await navigator.clipboard.writeText(post.postUrl);
      btn.textContent = 'Copied';
      setTimeout(function () { btn.textContent = 'Copy URL'; }, 1200);
    }
  });
}

els.openSavedBtn.addEventListener('click', function () {
  if (activeTabId) chrome.tabs.update(activeTabId, { url: SAVED_POSTS_URL });
  else chrome.tabs.create({ url: SAVED_POSTS_URL });
  window.close();
});

var openWorkbenchTopBtn = document.getElementById('openWorkbenchTopBtn');
if (openWorkbenchTopBtn) {
  openWorkbenchTopBtn.addEventListener('click', function () {
    chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
  });
}

var openWorkbenchHeaderBtn = document.getElementById('openWorkbenchHeaderBtn');
if (openWorkbenchHeaderBtn) {
  openWorkbenchHeaderBtn.addEventListener('click', function () {
    chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
  });
}

els.openWorkbenchBtn.addEventListener('click', function () {
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
});

var openPrivacyBtn = document.getElementById('openPrivacyBtn');
if (openPrivacyBtn) {
  openPrivacyBtn.addEventListener('click', function () {
    chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html#privacy') });
  });
}

els.clearHistoryBtn.addEventListener('click', function () {
  if (!confirmDestructive(els.clearHistoryBtn, 'reset', knownIds.length, 'checkpoints')) return;
  knownIds = [];
  chrome.storage.local.set({ linkvault_known_ids: [] });
});

async function startPopupScan() {
  try {
    var tabs = await chrome.tabs.query({ url: 'https://www.linkedin.com/my-items/saved-posts*' });
    var target = tabs.find(function (tab) { return tab.id === activeTabId; }) || tabs[0];
    if (!target || !target.id) throw new Error('Open LinkedIn Saved Posts before retrying the scan.');
    activeTabId = target.id;
    els.scannerPanel.classList.remove('hidden');
    els.offPageNotice.classList.add('hidden');
    var maxPosts = Number(els.limitSelect.value || 0);
    var incrementalSync = Boolean(els.incrementalToggle.checked);
    extractedPosts = [];
    await popupScan.start(activeTabId, {
      scrollDelayMs: runtimeConfig.scrollDelayMs,
      maxPosts: maxPosts,
      autoExpandSeeMore: runtimeConfig.autoExpandSeeMore,
      deduplicateByUrl: runtimeConfig.deduplicateByUrl,
      incrementalSync: incrementalSync,
      earlyExitThreshold: runtimeConfig.earlyExitThreshold,
      knownIds: await getVaultKnownIds()
    });
  } catch (error) { popupScan.fail(error); }
}
els.scanBtn.addEventListener('click', startPopupScan);
document.getElementById('retryScanBtn').addEventListener('click', startPopupScan);

els.stopBtn.addEventListener('click', async function () {
  await popupScan.stop();
});

els.downloadBtn.addEventListener('click', function () {
  if (!extractedPosts.length) return;
  var format = els.formatSelect.value;
  if (format === 'obsidian') {
    // Delegate fflate zip build + download to MV3 background worker so closing popup never aborts
    chrome.runtime.sendMessage({
      type: 'EXPORT_OBSIDIAN_ZIP',
      posts: extractedPosts,
      config: runtimeConfig
    });
    persistKnownCheckpoints(extractedPosts);
    return;
  }
  var out = serializeOutput(extractedPosts, format);
  var dateStamp = new Date().toISOString().slice(0, 10);
  var filename = (runtimeConfig.filenamePrefix || 'linkedin-saved-posts') + out.suffix + '-' + dateStamp + '.' + out.ext;
  var dataUrl = 'data:' + out.mime + ';charset=utf-8,' + encodeURIComponent(out.content);
  chrome.downloads.download({ url: dataUrl, filename: filename, saveAs: true });
  persistKnownCheckpoints(extractedPosts);
});

els.copyBtn.addEventListener('click', async function () {
  if (!extractedPosts.length) return;
  var format = els.formatSelect.value;
  var out = serializeOutput(extractedPosts, format);
  await navigator.clipboard.writeText(out.content);
  persistKnownCheckpoints(extractedPosts);
  els.copyBtn.textContent = 'Copied';
  setTimeout(function () { els.copyBtn.textContent = 'Copy'; }, 1500);
});

chrome.storage.onChanged.addListener(function (changes, area) {
  if (area !== 'local') return;
  if (changes.linkvault_known_ids) {
    disarmDestructive();
    knownIds = Array.isArray(changes.linkvault_known_ids.newValue) ? changes.linkvault_known_ids.newValue : [];
  }
  if (changes.linkvault_workbench_posts) refreshVaultLabel();
});
initPopup().catch(function (error) { popupScan.fail(error); });
`;
}

export function generateReadmeMd(config: ExtensionConfig): string {
  return `# LinkVault — LinkedIn Saved Posts Exporter (v2.0)

Local-first Manifest V3 Chrome Extension for extracting, classifying, deduplicating, and exporting your LinkedIn Saved Posts (\`linkedin.com/my-items/saved-posts/\`) with zero external servers or bundled CDN requests.

## Installation (Chrome Developer Mode)

1. Unzip this folder to a permanent location on your computer.
2. Open Chrome and navigate to \`chrome://extensions\`.
3. Enable **Developer mode** using the toggle in the top-right corner.
4. Click **Load unpacked** and select this unzipped folder.
5. Open \`https://www.linkedin.com/my-items/saved-posts/\`, click the **LinkVault** extension icon, and select **Scan Saved Posts**.

## Active Configuration

- Default Export Format: \`${config.defaultFormat.toUpperCase()}\`
- Scroll Interval: \`${config.scrollDelayMs}ms\`
- Post Limit: \`${config.maxPosts === 0 ? 'Unlimited' : config.maxPosts}\`
- Incremental Sync: \`${config.incrementalSync}\` (early exit threshold: \`${config.earlyExitThreshold}\`)
- Auto-expand truncated posts: \`${config.autoExpandSeeMore}\`
- Deduplicate by Activity ID / URL / Hash: \`${config.deduplicateByUrl}\`

## Privacy & Bundle Integrity

- All DOM extraction, topic/intent tagging, \`fflate\` ZIP compression, and formatting execute locally inside your browser.
- Fonts (\`.woff2\`) and libraries (\`vendor/fflate.umd.js\`) are bundled directly inside the extension package—making **0 outbound network requests**.
`;
}

export function generateDashboardHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>LinkVault — Saved Vault &amp; Extension Settings</title>
    <link rel="stylesheet" href="dashboard.css" />
  </head>
  <body>
    <div class="app-shell">
      <div id="mobileBackdrop" class="mobile-backdrop hidden"></div>
      <aside id="sidebar" class="sidebar">
        <div>
          <div class="sidebar-header">
            <div class="brand-lockup">
              <span class="brand-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                  <path d="M6 3a2 2 0 0 0-2 2v16l8-4 8 4V5a2 2 0 0 0-2-2H6z" />
                </svg>
              </span>
              <span class="brand-text">LinkVault</span>
            </div>
            <button id="closeSidebarBtn" type="button" class="icon-btn mobile-only" aria-label="Close navigation menu">✕</button>
          </div>

          <nav class="nav-list" aria-label="Primary navigation">
            <button type="button" class="nav-item active" data-tab="workbench">
              <span class="nav-label">Saved Vault</span>
              <span id="navPostCount" class="nav-count tabular">0</span>
            </button>
            <button type="button" class="nav-item" data-tab="settings">
              <span class="nav-label">Extension Settings</span>
            </button>
            <button type="button" class="nav-item" data-tab="sync">
              <span class="nav-label">Sync &amp; Schema</span>
            </button>
            <button type="button" class="nav-item" data-tab="privacy">
              <span class="nav-label">Privacy &amp; Data Safety</span>
            </button>
            <button type="button" class="nav-item" data-tab="guide">
              <span class="nav-label">How to Sync</span>
            </button>
          </nav>
        </div>

        <div class="sidebar-footer">
          <div class="sidebar-footer-title">Extension Configuration</div>
          <div id="sidebarConfigLine" class="tabular">Manifest V3 · CSV · 1800ms</div>
          <div id="sidebarLimitLine" class="tabular">Limit: All posts</div>
          <div id="sidebarKnownLine" class="tabular">0 known sync checkpoints</div>
        </div>
      </aside>

      <div class="main-column">
        <header class="topbar">
          <div class="topbar-left">
            <button id="openSidebarBtn" type="button" class="icon-btn mobile-only" aria-label="Open navigation menu">☰</button>
            <div>
              <h1 id="topbarTitle" class="topbar-title">Saved Vault</h1>
              <p id="topbarSubtitle" class="topbar-subtitle">Search, triage, inspect canonical Post URLs, and export your synced LinkedIn archive.</p>
            </div>
          </div>
          <div id="vaultScanActions" class="topbar-actions btn-group">
            <button id="scanLinkedInBtn" type="button" class="btn btn-primary">
              Scan LinkedIn Tab
            </button>
            <a href="https://www.linkedin.com/my-items/saved-posts/" target="_blank" rel="noreferrer" class="btn btn-secondary">
              Open Saved Posts
            </a>
          </div>
        </header>

        <main class="content">
          <!-- TAB 1: SAVED VAULT -->
          <section id="tab-workbench" class="tab-panel">
            <p id="dashboardScanStatus" role="status" aria-live="polite"></p>
            ${scanErrorHtml()}
            <div id="writeErrorBanner" class="write-error-banner hidden" role="alert">
              <strong>Some posts weren't saved.</strong>
              <span id="writeErrorText">Chrome refused the last local save. Export what you have now, then try scanning again.</span>
              <button id="dismissWriteErrorBtn" type="button" class="btn btn-secondary">Dismiss</button>
            </div>
            <!-- Quality Scorecard Strip -->
            <div id="vaultScorecard" class="scorecard-grid hidden">
              <div class="card score-tile">
                <span class="score-label">Unique Posts</span>
                <span id="scoreUniqueCount" class="score-value tabular">0</span>
              </div>
              <div class="card score-tile">
                <span class="score-label">Post URL Resolved</span>
                <span id="scoreUrlRate" class="score-value tabular">0%</span>
              </div>
              <div class="card score-tile">
                <span class="score-label">Media Classification</span>
                <span id="scoreMediaMix" class="score-sub tabular">No posts</span>
              </div>
              <div class="card score-tile">
                <span class="score-label">Unread Queue</span>
                <span id="scoreUnreadCount" class="score-value tabular">0</span>
              </div>
            </div>

            <div class="card toolbar-card">
              <div class="toolbar-top">
                <div>
                  <h2 class="section-heading">Saved Posts Workbench</h2>
                  <p class="section-copy">
                    Each post is saved once, even when you scan or import it again.
                  </p>
                </div>
                <div class="btn-group">
                  <input id="importFileInput" type="file" accept=".json,.csv" class="hidden" />
                  <button id="importFileBtn" type="button" class="btn btn-secondary">Import JSON / CSV</button>
                  <button id="clearStorageBtn" type="button" class="btn btn-secondary hidden">Clear</button>
                </div>
              </div>
              <p id="importFeedback" class="import-feedback hidden" role="status"></p>

              <div id="vaultFilters" class="toolbar-bottom hidden">
                <div class="filter-left">
                  <input id="searchInput" type="text" class="search-input" placeholder="Search author, URL, notes, #tag..." />
                  <div id="filterGroup" class="segmented">
                    <button type="button" class="seg-btn active" data-type="All">All</button>
                    <button type="button" class="seg-btn" data-type="Text">Text</button>
                    <button type="button" class="seg-btn" data-type="Article">Article</button>
                    <button type="button" class="seg-btn" data-type="Document">Document</button>
                    <button type="button" class="seg-btn" data-type="Video">Video</button>
                    <button type="button" class="seg-btn" data-type="Image">Image</button>
                  </div>
                  <select id="topicSelect" class="compact-select" aria-label="Filter by Topic">
                    <option value="All">All Topics</option>
                  </select>
                  <select id="statusSelect" class="compact-select" aria-label="Filter by Reading Status">
                    <option value="All">All Statuses</option>
                    <option value="unread">Unread</option>
                    <option value="reading">Reading</option>
                    <option value="archived">Archived</option>
                    <option value="missing-url">Needs URL Review</option>
                  </select>
                </div>
                <div class="btn-group">
                  <button id="exportCsvBtn" type="button" class="btn btn-primary" disabled>Export CSV (0)</button>
                  <button id="exportNotionBtn" type="button" class="btn btn-secondary" disabled>Notion (.csv)</button>
                  <button id="exportObsidianBtn" type="button" class="btn btn-secondary" disabled>Obsidian (.zip)</button>
                  <button id="exportAiBtn" type="button" class="btn btn-secondary" disabled>AI Context (.md)</button>
                  <button id="exportRagBtn" type="button" class="btn btn-secondary" disabled>RAG (.jsonl)</button>
                  <button id="exportJsonBtn" type="button" class="btn btn-secondary" disabled>JSON</button>
                  <button id="exportMdBtn" type="button" class="btn btn-secondary" disabled>Markdown</button>
                  <button id="copyMdBtn" type="button" class="btn btn-secondary" disabled>Copy MD</button>
                </div>
              </div>
            </div>

            <div id="emptyState" class="card empty-card hidden">
              <h2>Start your saved-post vault</h2>
              <ol class="first-run-steps">
                <li>Open your LinkedIn Saved Posts page.</li>
                <li>Click the LinkVault icon, then Scan Saved Posts.</li>
                <li>Return here to search, add notes, and export.</li>
              </ol>
              <a href="https://www.linkedin.com/my-items/saved-posts/" target="_blank" rel="noreferrer" class="btn btn-primary">Open LinkedIn Saved Posts</a>
            </div>

            <div id="workspaceGrid" class="workbench-grid hidden">
              <div class="card table-card">
                <div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th class="w-check"><input id="selectAllCheckbox" type="checkbox" aria-label="Select all visible posts" /></th>
                        <th>Author</th>
                        <th>Topic &amp; Excerpt</th>
                        <th>Post URL</th>
                        <th>Format</th>
                        <th class="right">Saved</th>
                      </tr>
                    </thead>
                    <tbody id="postsTbody"></tbody>
                  </table>
                </div>
                <div id="tableFooter" class="table-footer tabular">0 posts</div>
              </div>

              <aside id="detailCard" class="card detail-card">
                <div class="detail-empty">Select a post row to inspect full text, Post URL, and local notes.</div>
              </aside>
            </div>
          </section>

          <!-- TAB 2: EXTENSION SETTINGS -->
          <section id="tab-settings" class="tab-panel hidden">
            <div class="card settings-card">
              <div class="settings-header">
                <div>
                  <h2 class="section-heading">Extension Scanner &amp; Export Configuration</h2>
                  <p class="section-copy">
                    Changes save directly to <span class="mono">chrome.storage.local</span> and apply immediately to your next scan.
                  </p>
                </div>
                <span id="settingsSavedNote" class="saved-note hidden">Saved</span>
              </div>

              <div class="settings-section">
                <label class="field-label">Default Export Format</label>
                <div id="formatSegmented" class="segmented segmented-3">
                  <button type="button" class="seg-btn" data-format="csv">CSV Spreadsheet</button>
                  <button type="button" class="seg-btn" data-format="json">Structured JSON</button>
                  <button type="button" class="seg-btn" data-format="markdown">Markdown Notes</button>
                </div>
              </div>

              <div class="settings-grid">
                <div class="settings-section">
                  <div class="field-row">
                    <label for="cfgScrollDelay" class="field-label">Scroll Pagination Pacing</label>
                    <span id="cfgScrollDelayVal" class="mono tabular">1800 ms</span>
                  </div>
                  <input id="cfgScrollDelay" type="range" min="1000" max="3500" step="100" class="range-input" />
                  <p class="help-text">1600–2000ms recommended for multi-year backlogs.</p>
                </div>

                <div class="settings-section">
                  <label for="cfgMaxPosts" class="field-label">Default Post Cap</label>
                  <select id="cfgMaxPosts" class="text-input">
                    <option value="0">Unlimited (Full multi-year backlog)</option>
                    <option value="50">Latest 50 posts</option>
                    <option value="100">Latest 100 posts</option>
                    <option value="250">Latest 250 posts</option>
                    <option value="500">Latest 500 posts</option>
                  </select>
                </div>
              </div>

              <div class="settings-grid border-top">
                <div class="checkbox-stack">
                  <div class="field-label">Deduplication &amp; Incremental Sync</div>
                  <label class="checkbox-item">
                    <input id="cfgDeduplicate" type="checkbox" />
                    <span>4-layer deduplication (Activity ID, URL, URN &amp; Content Hash)</span>
                  </label>
                  <label class="checkbox-item">
                    <input id="cfgIncremental" type="checkbox" />
                    <span>Incremental sync (stop top-down scan on known Post URL)</span>
                  </label>
                  <label class="checkbox-item">
                    <input id="cfgAutoExpand" type="checkbox" />
                    <span>Auto-click <span class="mono">“see more”</span> on truncated posts</span>
                  </label>
                </div>

                <div class="settings-stack">
                  <div>
                    <label for="cfgEarlyExit" class="field-label">Early-Exit Threshold</label>
                    <select id="cfgEarlyExit" class="text-input">
                      <option value="1">Stop on 1st known post (fastest)</option>
                      <option value="2">Stop after 2 consecutive known posts</option>
                      <option value="3">Stop after 3 consecutive known posts</option>
                    </select>
                  </div>
                  <div>
                    <label for="cfgFilenamePrefix" class="field-label">Export Filename Prefix</label>
                    <input id="cfgFilenamePrefix" type="text" class="text-input mono" placeholder="linkedin-saved-posts" />
                  </div>
                </div>
              </div>

              <div class="settings-section border-top">
                <div class="field-row">
                  <span class="field-label">Export Schema Columns</span>
                  <span class="help-text">Canonical Post URL &amp; Activity URN always included</span>
                </div>
                <div class="meta-grid">
                  <label class="checkbox-item disabled"><input type="checkbox" checked disabled /><span>Post URL (Primary Key)</span></label>
                  <label class="checkbox-item"><input id="metaHeadline" type="checkbox" /><span>Author Headline</span></label>
                  <label class="checkbox-item"><input id="metaAuthorUrl" type="checkbox" /><span>Author Profile URL</span></label>
                  <label class="checkbox-item"><input id="metaSavedAge" type="checkbox" /><span>Saved Age</span></label>
                  <label class="checkbox-item"><input id="metaMediaLinks" type="checkbox" /><span>Attached Links</span></label>
                  <label class="checkbox-item"><input id="metaHashtags" type="checkbox" /><span>Hashtags</span></label>
                </div>
              </div>

              <div class="settings-section border-top checkpoint-bar">
                <div>
                  <div class="field-label">Incremental Sync Checkpoints</div>
                  <p id="checkpointStatusText" class="help-text tabular">0 post URLs/URNs recorded as synced</p>
                </div>
                <button id="resetCheckpointsBtn" type="button" class="btn btn-secondary">Reset Sync Checkpoints</button>
              </div>
            </div>
          </section>

          <!-- TAB 3: SYNC & SCHEMA -->
          <section id="tab-sync" class="tab-panel hidden">
            <div class="stack-lg">
              <div class="card">
                <div class="card-head">
                  <div>
                    <h2 class="section-heading">Export Data Specification &amp; Primary Key Constraints</h2>
                    <p class="section-copy">Guaranteed column schema emitted by LinkVault exports.</p>
                  </div>
                </div>
                <div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Field Name</th>
                        <th>Type</th>
                        <th>Constraint</th>
                        <th>Description</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr><td class="mono">Post URL</td><td class="mono">String</td><td class="mono">PRIMARY KEY</td><td>Canonical URL without query params or trailing slashes</td></tr>
                      <tr><td class="mono">Activity URN</td><td class="mono">String</td><td class="mono">UNIQUE</td><td>Unwrapped inner LinkedIn activity/ugcPost URN</td></tr>
                      <tr><td class="mono">Author Name</td><td class="mono">String</td><td class="mono">NOT NULL</td><td>Full name of the post author</td></tr>
                      <tr><td class="mono">Topics &amp; Intent</td><td class="mono">String</td><td class="mono">Local Classifier</td><td>Deterministic word-boundary Topic tags + Intent</td></tr>
                      <tr><td class="mono">Reading Status</td><td class="mono">Enum</td><td class="mono">Local Triage</td><td>unread, reading, or archived (preserved on sync)</td></tr>
                      <tr><td class="mono">Notes</td><td class="mono">Text</td><td class="mono">Nullable</td><td>Personal annotations stored locally</td></tr>
                      <tr><td class="mono">Media Type</td><td class="mono">String</td><td class="mono">Enum</td><td>Text, Image, Video, Document, or Article</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div class="card">
                <div class="card-head">
                  <div>
                    <h3 class="section-heading">PostgreSQL Schema &amp; Idempotent Upsert SQL</h3>
                    <p class="section-copy">Enforces <span class="mono">post_url TEXT PRIMARY KEY</span> and updates existing rows safely on conflict.</p>
                  </div>
                  <button id="copySqlBtn" type="button" class="btn btn-secondary">Copy SQL</button>
                </div>
                <pre id="postgresSqlPre" class="code-block"></pre>
              </div>

              <div class="card">
                <div class="card-head">
                  <div>
                    <h3 class="section-heading">Python / Pandas Incremental Ingestion Script</h3>
                    <p class="section-copy">Deduplicates CSV rows by normalized <span class="mono">Post URL</span> and exits early on known records.</p>
                  </div>
                  <button id="copyPyBtn" type="button" class="btn btn-secondary">Copy Python</button>
                </div>
                <pre id="pythonSyncPre" class="code-block"></pre>
              </div>
            </div>
          </section>

          <!-- TAB 4: PRIVACY & DATA SAFETY -->
          <section id="tab-privacy" class="tab-panel hidden">
            <div class="stack-lg">
              <div class="card privacy-hero-card">
                <div class="privacy-hero-head">
                  <div>
                    <h2 class="section-heading">Verifiable Local-Only Privacy &amp; Data Safety</h2>
                    <p class="section-copy">
                      Every post, note, font file, and ZIP bundler runs locally inside your browser. Zero external network calls or Google Font requests.
                    </p>
                  </div>
                  <span class="verified-label">Verified Local · 0 Outbound Requests</span>
                </div>

                <div class="audit-stat-grid">
                  <div class="audit-stat">
                    <span class="audit-label">Stored Posts</span>
                    <span id="auditPostCount" class="audit-value tabular">0</span>
                  </div>
                  <div class="audit-stat">
                    <span class="audit-label">Sync Checkpoints</span>
                    <span id="auditKnownCount" class="audit-value tabular">0</span>
                  </div>
                  <div class="audit-stat">
                    <span class="audit-label">Disk Footprint</span>
                    <span id="auditBytesUsed" class="audit-value tabular">0.0 KB</span>
                  </div>
                  <div class="audit-stat">
                    <span class="audit-label">Remote Endpoints</span>
                    <span class="audit-value tabular">0</span>
                  </div>
                </div>

                <div id="storageWarning" class="storage-warning hidden" role="status">
                  <strong>Storage notice:</strong> Local storage is above 8 MB. Consider exporting and clearing older posts.
                </div>
              </div>

              <div class="card settings-card">
                <div class="settings-header">
                  <div>
                    <h3 class="section-heading">Inspect &amp; Control Your Local Storage</h3>
                    <p class="section-copy">Inspect raw storage JSON, download a full backup, or wipe everything atomically via the background worker.</p>
                  </div>
                  <span id="privacyActionNote" class="saved-note hidden">Done</span>
                </div>

                <div class="btn-group">
                  <button id="refreshAuditBtn" type="button" class="btn btn-secondary">Refresh Audit</button>
                  <button id="toggleRawStorageBtn" type="button" class="btn btn-secondary">Inspect Raw Storage JSON</button>
                  <button id="backupAllJsonBtn" type="button" class="btn btn-secondary">Download Full Local Backup</button>
                  <button id="wipeAllDataBtn" type="button" class="btn btn-danger">Wipe All Local Data</button>
                </div>

                <pre id="rawStoragePre" class="code-block hidden"></pre>
              </div>
            </div>
          </section>

          <!-- TAB 5: GUIDE -->
          <section id="tab-guide" class="tab-panel hidden">
            <div class="card settings-card">
              <h2 class="section-heading">How LinkVault Syncs Your LinkedIn Saved Posts</h2>
              <ol class="guide-list">
                <li><strong>Open Saved Posts:</strong> Navigate to <a href="https://www.linkedin.com/my-items/saved-posts/" target="_blank" rel="noreferrer">linkedin.com/my-items/saved-posts/</a> in Chrome.</li>
                <li><strong>Scan via Toolbar Popup:</strong> Click the pinned LinkVault icon and press <strong>Scan Saved Posts</strong>. Posts stream through a single-writer background queue.</li>
                <li><strong>Verify URLs &amp; Formats:</strong> Check the Quality Scorecard for <code>Post URL</code> resolution rate and clean <code>Video</code> / <code>Article</code> / <code>Document</code> / <code>Text</code> counts.</li>
                <li><strong>Export to Second Brain or AI:</strong> Export CSV, Notion CSV, Obsidian Vault ZIP, AI Context Pack (.md), or RAG Chunks (.jsonl).</li>
              </ol>
            </div>
          </section>
        </main>
      </div>
    </div>
    <script src="dashboard.js"></script>
  </body>
</html>
`;
}

export function generateDashboardCss(): string {
  return `${localFontFacesCss()}\n${EXTENSION_THEME_CSS}

* {
  box-sizing: border-box;
}

:root {
  color-scheme: dark;
  --font-display: 'Bricolage Grotesque', sans-serif;
  --font-sans: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
  --font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
}

body {
  margin: 0;
  font-family: var(--font-sans);
  background: var(--color-canvas);
  color: var(--color-text);
  font-size: 14px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}

.app-shell {
  min-height: 100vh;
  display: flex;
  background: radial-gradient(960px 320px at 60% 0%, var(--color-accent-subtle), transparent 68%), var(--color-canvas);
}

.mobile-backdrop {
  position: fixed;
  inset: 0;
  background: var(--color-backdrop);
  backdrop-filter: blur(4px);
  z-index: 40;
}

.sidebar {
  width: 260px;
  flex-shrink: 0;
  background: var(--color-surface);
  border-right: 1px solid var(--color-border);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  position: sticky;
  top: 0;
  height: 100vh;
  z-index: 50;
}

.sidebar-header {
  height: 64px;
  padding: 0 20px;
  border-bottom: 1px solid var(--color-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.brand-lockup {
  display: flex;
  align-items: center;
  gap: 10px;
}

.brand-icon {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--color-primary);
  color: var(--color-white);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.brand-text {
  font-family: var(--font-display);
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--color-text);
}

.nav-list {
  padding: 14px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.nav-item {
  width: 100%;
  border: 1px solid transparent;
  background: transparent;
  padding: 9px 12px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 500;
  color: var(--color-muted);
  cursor: pointer;
  text-align: left;
}

.nav-item:hover {
  background: var(--color-wash);
  color: var(--color-text);
}

.nav-item.active {
  background: var(--color-input);
  border-color: var(--color-border);
  color: var(--color-text);
  font-weight: 600;
}

.nav-count {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--color-muted);
}

.sidebar-footer {
  padding: 16px 20px;
  border-top: 1px solid var(--color-border);
  font-size: 12px;
  color: var(--color-muted);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sidebar-footer-title {
  font-weight: 600;
  color: var(--color-secondary);
}

.main-column {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  min-height: 64px;
  background: var(--color-topbar);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--color-border);
  padding: 10px 28px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.topbar-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.topbar-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--color-text);
}

.topbar-subtitle {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--color-muted);
}

.content {
  max-width: 1360px;
  width: 100%;
  margin: 0 auto;
  padding: 24px 28px;
}

.card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  overflow: hidden;
}

.scorecard-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
  margin-bottom: 16px;
}

.score-tile {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.score-label {
  font-size: 11px;
  color: var(--color-muted);
}

.score-value {
  font-family: var(--font-mono);
  font-size: 20px;
  font-weight: 700;
  color: var(--color-text);
}

.score-sub {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--color-soft);
}

.toolbar-card {
  padding: 18px 20px;
  margin-bottom: 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.toolbar-top,
.toolbar-bottom {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.toolbar-bottom {
  padding-top: 14px;
  border-top: 1px solid var(--color-border-soft);
}

.filter-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  flex: 1;
}

.section-heading {
  margin: 0;
  font-family: var(--font-display);
  font-size: 16px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--color-text);
}

.section-copy {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--color-muted);
}

.search-input,
.compact-select {
  padding: 7px 10px;
  border: 1px solid var(--color-border-strong);
  border-radius: 8px;
  background: var(--color-input);
  color: var(--color-text);
  font-family: var(--font-sans);
  font-size: 12px;
  outline: none;
}

.search-input {
  min-width: 200px;
  max-width: 280px;
  flex: 1;
}

.search-input::placeholder {
  color: var(--color-muted);
}

.search-input:focus,
.compact-select:focus {
  border-color: var(--color-primary);
}

.segmented {
  display: inline-flex;
  gap: 3px;
  background: var(--color-input);
  border: 1px solid var(--color-border);
  padding: 3px;
  border-radius: 9px;
}

.segmented-3 {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
}

.seg-btn {
  border: none;
  background: transparent;
  padding: 5px 10px;
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 500;
  color: var(--color-muted);
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
}

.seg-btn:hover {
  color: var(--color-text);
}

.seg-btn.active {
  background: var(--color-hover);
  color: var(--color-text);
}

.btn-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 7px 12px;
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 600;
  border-radius: 8px;
  border: 1px solid transparent;
  cursor: pointer;
  white-space: nowrap;
  text-decoration: none;
}

.btn-primary {
  background: var(--color-primary);
  color: var(--color-white);
}

.btn-primary:hover:not(:disabled) {
  background: var(--color-primary-hover);
}

.btn-primary:disabled {
  background: var(--color-input);
  color: var(--color-muted);
  cursor: not-allowed;
}

.btn-secondary {
  background: var(--color-input);
  color: var(--color-secondary);
  border-color: var(--color-border-strong);
}

.btn-secondary:hover:not(:disabled) {
  background: var(--color-hover);
}

.btn-secondary:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.btn-danger {
  background: var(--color-danger-bg);
  color: var(--color-danger);
  border-color: var(--color-danger-border);
}

.icon-btn {
  border: 1px solid var(--color-border-strong);
  background: var(--color-input);
  color: var(--color-text);
  border-radius: 8px;
  padding: 6px 10px;
  font-size: 14px;
  cursor: pointer;
}

.mobile-only {
  display: none;
}

.empty-card {
  padding: 56px 24px;
  text-align: center;
}

.empty-card h2 {
  margin: 0 0 8px;
  font-family: var(--font-display);
  font-size: 17px;
  color: var(--color-text);
}

.empty-card p {
  margin: 0 auto;
  max-width: 520px;
  color: var(--color-muted);
  font-size: 13px;
}

.empty-card a:not(.btn) {
  color: var(--color-link);
}

.workbench-grid {
  display: grid;
  grid-template-columns: 7fr 5fr;
  gap: 20px;
  align-items: start;
}

.table-wrap {
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

th {
  background: var(--color-input);
  border-bottom: 1px solid var(--color-border);
  padding: 10px 12px;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-weight: 600;
  color: var(--color-muted);
}

td {
  padding: 10px 12px;
  border-bottom: 1px solid var(--color-border-subtle);
  font-size: 13px;
  color: var(--color-secondary);
  vertical-align: middle;
}

.w-check {
  width: 36px;
}

input[type="checkbox"] {
  accent-color: var(--color-primary);
}

tbody tr {
  cursor: pointer;
}

tbody tr:hover {
  background: var(--color-wash-subtle);
}

tbody tr.active {
  background: var(--color-accent-wash);
}

.excerpt {
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-muted);
}

.topic-sub {
  display: block;
  font-size: 11px;
  color: var(--color-link);
  margin-bottom: 2px;
}

.url-cell {
  display: flex;
  align-items: center;
  gap: 6px;
  max-width: 220px;
}

.url-link {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--color-link);
  text-decoration: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.url-link:hover {
  text-decoration: underline;
}

.copy-url-mini {
  border: 1px solid var(--color-border-strong);
  background: var(--color-input);
  color: var(--color-soft);
  border-radius: 5px;
  padding: 2px 6px;
  font-family: var(--font-mono);
  font-size: 10px;
  cursor: pointer;
  flex-shrink: 0;
}

.copy-url-mini:hover {
  border-color: var(--color-primary);
  color: var(--color-white);
}

.right {
  text-align: right;
}

.table-footer {
  padding: 10px 16px;
  border-top: 1px solid var(--color-border);
  background: var(--color-input);
  font-size: 12px;
  color: var(--color-muted);
  display: flex;
  justify-content: space-between;
}

.detail-card {
  padding: 20px;
}

.detail-empty {
  padding: 40px 12px;
  text-align: center;
  color: var(--color-muted);
  font-size: 13px;
}

.detail-header {
  padding-bottom: 14px;
  border-bottom: 1px solid var(--color-border);
  margin-bottom: 14px;
}

.detail-top-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.detail-author {
  margin: 0;
  font-family: var(--font-display);
  font-size: 16px;
  font-weight: 600;
  color: var(--color-text);
}

.detail-open-link {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-link);
  text-decoration: none;
  white-space: nowrap;
}

.detail-headline {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--color-muted);
}

.detail-meta {
  margin-top: 8px;
  font-size: 12px;
  color: var(--color-muted);
}

.detail-body {
  white-space: pre-line;
  font-size: 13px;
  line-height: 1.65;
  color: var(--color-secondary);
  max-height: 260px;
  overflow-y: auto;
  margin-bottom: 14px;
}

.curation-box {
  padding: 12px 0;
  border-top: 1px solid var(--color-border);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.curation-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.notes-textarea {
  width: 100%;
  min-height: 68px;
  padding: 8px 10px;
  border: 1px solid var(--color-border-strong);
  border-radius: 8px;
  background: var(--color-input);
  color: var(--color-text);
  font-family: var(--font-sans);
  font-size: 12px;
  resize: vertical;
  outline: none;
}

.notes-textarea:focus {
  border-color: var(--color-primary);
}

.detail-links {
  padding-top: 12px;
  border-top: 1px solid var(--color-border);
  font-size: 12px;
  color: var(--color-muted);
  word-break: break-all;
}

.detail-links a {
  color: var(--color-link);
  text-decoration: none;
}

.settings-card {
  padding: 24px;
  max-width: 960px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.settings-header,
.card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.card-head {
  padding: 18px 20px;
  border-bottom: 1px solid var(--color-border);
}

.saved-note {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-success);
}

.settings-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.border-top {
  padding-top: 18px;
  border-top: 1px solid var(--color-border);
}

.settings-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}

.checkbox-stack,
.settings-stack,
.stack-lg {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.stack-lg {
  gap: 20px;
  max-width: 980px;
}

.meta-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.field-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-secondary);
}

.field-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.help-text {
  margin: 0;
  font-size: 12px;
  color: var(--color-muted);
  line-height: 1.5;
}

.text-input {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--color-border-strong);
  border-radius: 8px;
  background: var(--color-input);
  color: var(--color-text);
  font-size: 13px;
  outline: none;
}

.range-input {
  width: 100%;
  accent-color: var(--color-primary);
}

.checkbox-item {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--color-soft);
  cursor: pointer;
}

.checkbox-item.disabled {
  color: var(--color-muted);
}

.checkpoint-bar {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}

.privacy-hero-card {
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.privacy-hero-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.verified-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-success);
}

.storage-warning {
  padding: 10px 12px;
  background: var(--color-warning-bg);
  border: 1px solid var(--color-warning-border);
  border-radius: 8px;
  color: var(--color-warning);
  font-size: 12px;
  line-height: 1.5;
}

.audit-stat-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
}

.audit-stat {
  padding: 12px 14px;
  background: var(--color-input);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.audit-label {
  font-size: 11px;
  color: var(--color-muted);
}

.audit-value {
  font-family: var(--font-mono);
  font-size: 17px;
  font-weight: 700;
  color: var(--color-text);
}

.code-block {
  margin: 0;
  padding: 18px 20px;
  background: var(--color-canvas);
  color: var(--color-secondary);
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.6;
  overflow-x: auto;
  max-height: 380px;
}

.guide-list {
  margin: 0;
  padding-left: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: 13px;
  color: var(--color-soft);
}

.guide-list a {
  color: var(--color-link);
}

.mono {
  font-family: var(--font-mono);
}

.tabular {
  font-variant-numeric: tabular-nums;
}

.write-error-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-bottom: 16px;
  padding: 12px 16px;
  border: 1px solid var(--color-error-border);
  border-radius: 12px;
  background: var(--color-error-bg);
  color: var(--color-error-text);
  font-size: 13px;
}

.write-error-banner span {
  flex: 1 1 240px;
}

.import-feedback {
  margin: 10px 0 0;
  font-size: 13px;
  color: var(--color-muted);
}

.import-feedback.import-feedback-error {
  color: var(--color-danger);
}

.hidden {
  display: none !important;
}

@media (max-width: 1024px) {
  .mobile-only {
    display: inline-flex;
  }
  .sidebar {
    position: fixed;
    left: -264px;
    transition: left 0.18s ease;
  }
  .sidebar.open {
    left: 0;
  }
  .workbench-grid,
  .settings-grid,
  .meta-grid,
  .audit-stat-grid,
  .scorecard-grid {
    grid-template-columns: 1fr;
  }
}
`;
}

export function generateDashboardJs(config: ExtensionConfig): string {
  return `// LinkVault Extension Full-Tab Saved Vault & Settings Controller
var DEFAULT_SETTINGS = ${JSON.stringify(
    {
      defaultFormat: config.defaultFormat,
      scrollDelayMs: config.scrollDelayMs,
      maxPosts: config.maxPosts,
      autoExpandSeeMore: config.autoExpandSeeMore,
      deduplicateByUrl: config.deduplicateByUrl,
      incrementalSync: config.incrementalSync,
      earlyExitThreshold: config.earlyExitThreshold,
      filenamePrefix: config.filenamePrefix,
      includeMetadata: config.includeMetadata,
    },
    null,
    2,
  )};

${sharedExtensionUtilsJs()}

${SHARED_UI_RUNTIME_SOURCE}

var POSTGRES_SQL_TEXT = [
  '-- PostgreSQL Schema & Idempotent Upsert Routine for LinkVault Exports',
  'CREATE TABLE IF NOT EXISTS saved_posts (',
  '  post_url        TEXT PRIMARY KEY,',
  '  activity_urn    TEXT UNIQUE,',
  '  author_name     TEXT NOT NULL,',
  '  post_content    TEXT NOT NULL,',
  "  media_type      TEXT NOT NULL CHECK (media_type IN ('Text', 'Image', 'Video', 'Document', 'Article')),",
  '  topics          TEXT,',
  '  intent          TEXT,',
  "  reading_status  TEXT DEFAULT 'unread',",
  '  notes           TEXT,',
  '  extracted_at    TIMESTAMPTZ NOT NULL,',
  '  synced_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()',
  ');'
].join('\\n');

var PYTHON_SYNC_TEXT = [
  'import pandas as pd',
  '',
  'def normalize_url(url: str) -> str:',
  '    return url.split("?")[0].split("#")[0].rstrip("/") if isinstance(url, str) else ""',
  '',
  'def load_deduplicated_csv(csv_path: str) -> pd.DataFrame:',
  '    df = pd.read_csv(csv_path, dtype=str).fillna("")',
  '    df["Post URL"] = df["Post URL"].map(normalize_url)',
  '    return df[df["Post URL"] != ""].drop_duplicates(subset=["Post URL"], keep="first")'
].join('\\n');

var allPosts = [];
var filteredPosts = [];
var selectedKeys = new Set();
var knownIds = [];
var activeTab = 'workbench';
var activeFilter = 'All';
var activeTopic = 'All';
var activeStatus = 'All';
var activePostKey = null;
var runtimeConfig = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));

var TAB_META = {
  workbench: { title: 'Saved Vault', subtitle: 'Search, triage, inspect canonical Post URLs, and export your synced LinkedIn archive.' },
  settings: { title: 'Extension Settings', subtitle: 'Configure scroll pacing, incremental sync, and export schema columns.' },
  sync: { title: 'Sync & Schema', subtitle: 'Canonical Post URL uniqueness, PostgreSQL DDL, and ingestion helpers.' },
  privacy: { title: 'Privacy & Data Safety', subtitle: 'Verify 0 outbound calls, inspect disk footprint, and manage local storage.' },
  guide: { title: 'How to Sync', subtitle: 'Workflow for extracting and incrementally syncing multi-year saved feeds.' }
};

var els = {
  sidebar: document.getElementById('sidebar'),
  mobileBackdrop: document.getElementById('mobileBackdrop'),
  openSidebarBtn: document.getElementById('openSidebarBtn'),
  closeSidebarBtn: document.getElementById('closeSidebarBtn'),
  navItems: Array.from(document.querySelectorAll('.nav-item')),
  navPostCount: document.getElementById('navPostCount'),
  sidebarConfigLine: document.getElementById('sidebarConfigLine'),
  sidebarLimitLine: document.getElementById('sidebarLimitLine'),
  sidebarKnownLine: document.getElementById('sidebarKnownLine'),
  topbarTitle: document.getElementById('topbarTitle'),
  topbarSubtitle: document.getElementById('topbarSubtitle'),
  scanLinkedInBtn: document.getElementById('scanLinkedInBtn'),
  scoreUniqueCount: document.getElementById('scoreUniqueCount'),
  scoreUrlRate: document.getElementById('scoreUrlRate'),
  scoreMediaMix: document.getElementById('scoreMediaMix'),
  scoreUnreadCount: document.getElementById('scoreUnreadCount'),
  searchInput: document.getElementById('searchInput'),
  filterGroup: document.getElementById('filterGroup'),
  topicSelect: document.getElementById('topicSelect'),
  statusSelect: document.getElementById('statusSelect'),
  selectAllCheckbox: document.getElementById('selectAllCheckbox'),
  emptyState: document.getElementById('emptyState'),
  workspaceGrid: document.getElementById('workspaceGrid'),
  postsTbody: document.getElementById('postsTbody'),
  tableFooter: document.getElementById('tableFooter'),
  detailCard: document.getElementById('detailCard'),
  exportCsvBtn: document.getElementById('exportCsvBtn'),
  exportNotionBtn: document.getElementById('exportNotionBtn'),
  exportObsidianBtn: document.getElementById('exportObsidianBtn'),
  exportAiBtn: document.getElementById('exportAiBtn'),
  exportRagBtn: document.getElementById('exportRagBtn'),
  exportJsonBtn: document.getElementById('exportJsonBtn'),
  exportMdBtn: document.getElementById('exportMdBtn'),
  copyMdBtn: document.getElementById('copyMdBtn'),
  clearStorageBtn: document.getElementById('clearStorageBtn'),
  importFileBtn: document.getElementById('importFileBtn'),
  importFileInput: document.getElementById('importFileInput'),
  importFeedback: document.getElementById('importFeedback'),
  formatSegmented: document.getElementById('formatSegmented'),
  cfgScrollDelay: document.getElementById('cfgScrollDelay'),
  cfgScrollDelayVal: document.getElementById('cfgScrollDelayVal'),
  cfgMaxPosts: document.getElementById('cfgMaxPosts'),
  cfgDeduplicate: document.getElementById('cfgDeduplicate'),
  cfgIncremental: document.getElementById('cfgIncremental'),
  cfgAutoExpand: document.getElementById('cfgAutoExpand'),
  cfgEarlyExit: document.getElementById('cfgEarlyExit'),
  cfgFilenamePrefix: document.getElementById('cfgFilenamePrefix'),
  metaHeadline: document.getElementById('metaHeadline'),
  metaAuthorUrl: document.getElementById('metaAuthorUrl'),
  metaSavedAge: document.getElementById('metaSavedAge'),
  metaMediaLinks: document.getElementById('metaMediaLinks'),
  metaHashtags: document.getElementById('metaHashtags'),
  settingsSavedNote: document.getElementById('settingsSavedNote'),
  checkpointStatusText: document.getElementById('checkpointStatusText'),
  resetCheckpointsBtn: document.getElementById('resetCheckpointsBtn'),
  postgresSqlPre: document.getElementById('postgresSqlPre'),
  pythonSyncPre: document.getElementById('pythonSyncPre'),
  copySqlBtn: document.getElementById('copySqlBtn'),
  copyPyBtn: document.getElementById('copyPyBtn'),
  auditPostCount: document.getElementById('auditPostCount'),
  auditKnownCount: document.getElementById('auditKnownCount'),
  auditBytesUsed: document.getElementById('auditBytesUsed'),
  storageWarning: document.getElementById('storageWarning'),
  privacyActionNote: document.getElementById('privacyActionNote'),
  writeErrorBanner: document.getElementById('writeErrorBanner'),
  dismissWriteErrorBtn: document.getElementById('dismissWriteErrorBtn'),
  refreshAuditBtn: document.getElementById('refreshAuditBtn'),
  toggleRawStorageBtn: document.getElementById('toggleRawStorageBtn'),
  backupAllJsonBtn: document.getElementById('backupAllJsonBtn'),
  wipeAllDataBtn: document.getElementById('wipeAllDataBtn'),
  rawStoragePre: document.getElementById('rawStoragePre')
};

els.postgresSqlPre.textContent = POSTGRES_SQL_TEXT;
els.pythonSyncPre.textContent = PYTHON_SYNC_TEXT;

function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function safeHref(raw) {
  var val = String(raw || '').trim();
  if (!val) return '';
  try {
    var parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '';
  } catch (_err) {
    return '';
  }
}

function escapeCsvCell(val) {
  var str = String(val || '').replace(/\\r\\n/g, '\\n').replace(/\\r/g, '\\n');
  if (/^(?:[\\t\\r\\n]|[\\s\\u0000-\\u001f\\u007f]*[=+\\-@])/.test(str)) str = "'" + str;
  return /[",\\n]/.test(str) ? '"' + str.replace(/"/g, '""') + '"' : str;
}

function derivePostTitle(post) {
  var firstLine = String(post.content || '').split(/\\r?\\n/).map(function (l) { return l.trim(); }).find(Boolean);
  if (firstLine) {
    var clean = firstLine.replace(/\\s+/g, ' ').trim();
    return clean.length > 72 ? clean.slice(0, 69).trimEnd() + '...' : clean;
  }
  return (post.authorName || 'LinkedIn Member') + ' — ' + (post.mediaType || 'Text');
}

function buildCsv(posts) {
  var meta = runtimeConfig.includeMetadata || {};
  var headers = ['Author Name'];
  if (meta.authorHeadline !== false) headers.push('Author Headline');
  if (meta.authorUrl !== false) headers.push('Author URL');
  headers.push('Post Content', 'Media Type', 'Topics', 'Intent', 'Reading Status', 'Notes', 'Post URL', 'Activity URN');
  if (meta.savedAge !== false) headers.push('Saved Age');
  if (meta.mediaLinks !== false) headers.push('Attached Links');
  if (meta.hashtags !== false) headers.push('Hashtags');
  headers.push('Extracted At');

  var rows = posts.map(function (raw) {
    var p = enrichPostIntelligence(raw);
    var row = [p.authorName];
    if (meta.authorHeadline !== false) row.push(p.authorHeadline);
    if (meta.authorUrl !== false) row.push(p.authorUrl);
    row.push(p.content, p.mediaType, (p.topics || []).join('; '), p.intent || 'Update', p.readingStatus || 'unread', p.notes || '', p.postUrl, p.urn);
    if (meta.savedAge !== false) row.push(p.savedAtLabel);
    if (meta.mediaLinks !== false) row.push((p.mediaUrls || []).join(' | '));
    if (meta.hashtags !== false) row.push((p.hashtags || []).join(', '));
    row.push(p.extractedAt);
    return row.map(escapeCsvCell).join(',');
  });
  return '\\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\\r\\n');
}

function buildNotionCsv(posts) {
  var meta = runtimeConfig.includeMetadata || {};
  var headers = ['Title', 'Author', 'Author Headline', 'Author URL', 'Media Type', 'Topics', 'Intent', 'Reading Status', 'Tags', 'Post URL', 'Activity URN', 'Saved Age', 'Attached Links', 'Notes', 'Post Content', 'Extracted At'];
  var rows = posts.map(function (raw) {
    var p = enrichPostIntelligence(raw);
    var cleanTags = meta.hashtags !== false ? (p.hashtags || []).map(function (t) { return String(t).replace(/^#/, '').trim(); }).filter(Boolean).join(', ') : '';
    return [
      derivePostTitle(p), p.authorName || '', meta.authorHeadline !== false ? p.authorHeadline || '' : '',
      meta.authorUrl !== false ? p.authorUrl || '' : '', p.mediaType || 'Text',
      (p.topics || []).join(', '), p.intent || 'Update', p.readingStatus || 'unread',
      cleanTags, p.postUrl || '', p.urn || '', meta.savedAge !== false ? p.savedAtLabel || '' : '',
      meta.mediaLinks !== false ? (p.mediaUrls || []).join(', ') : '', p.notes || '', p.content || '', p.extractedAt || ''
    ].map(escapeCsvCell).join(',');
  });
  return '\\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\\r\\n');
}

function buildMarkdown(posts) {
  var dateStr = new Date().toISOString().slice(0, 10);
  var lines = ['---', 'source: LinkedIn Saved Posts', 'exported_at: ' + dateStr, 'total_posts: ' + posts.length, '---', '', '# LinkedIn Saved Posts (' + posts.length + ')', ''];
  posts.forEach(function (raw, idx) {
    var p = enrichPostIntelligence(raw);
    lines.push('## ' + (idx + 1) + '. ' + p.authorName);
    lines.push('*' + [p.authorHeadline, p.savedAtLabel, p.mediaType, (p.topics || []).join(', ')].filter(Boolean).join(' · ') + '*');
    lines.push('', p.content, '');
    if (p.notes) lines.push('> **Notes:** ' + p.notes, '');
    if (p.postUrl) lines.push('[View Post](' + p.postUrl + ')', '');
    lines.push('---', '');
  });
  return lines.join('\\n');
}

function buildAiContextPack(posts) {
  var enriched = posts.map(enrichPostIntelligence);
  var byTopic = new Map();
  enriched.forEach(function (p) {
    var top = (p.topics && p.topics[0]) || 'General';
    var arr = byTopic.get(top) || [];
    arr.push(p);
    byTopic.set(top, arr);
  });
  var lines = ['# LinkVault AI Knowledge Pack', '', '> Generated locally · ' + enriched.length + ' deduplicated posts', ''];
  byTopic.forEach(function (arr, topic) {
    lines.push('## ' + topic, '');
    arr.forEach(function (p, i) {
      lines.push('### ' + (i + 1) + '. ' + derivePostTitle(p) + ' — ' + p.authorName);
      if (p.postUrl) lines.push('Source URL: ' + p.postUrl);
      lines.push('', p.content, '');
      if (p.notes) lines.push('Reader Notes: ' + p.notes, '');
    });
  });
  return lines.join('\\n');
}

function buildRagJsonl(posts) {
  return posts.map(function (raw) {
    var p = enrichPostIntelligence(raw);
    return JSON.stringify({
      id: getCanonicalKey(p),
      text: derivePostTitle(p) + '\\nBy ' + p.authorName + '\\n\\n' + p.content + (p.notes ? '\\n\\nNotes: ' + p.notes : ''),
      metadata: {
        post_url: p.postUrl,
        activity_urn: p.urn,
        author_name: p.authorName,
        media_type: p.mediaType,
        topics: p.topics,
        intent: p.intent,
        reading_status: p.readingStatus
      }
    });
  }).join('\\n');
}

function getExportSelection() {
  var subset = filteredPosts.filter(function (p) { return selectedKeys.has(getCanonicalKey(p)); });
  return subset.length ? subset : filteredPosts;
}

function downloadOutput(format) {
  var list = getExportSelection();
  if (!list.length) return;
  if (format === 'obsidian') {
    // Route fflate zip build + download through MV3 background worker
    chrome.runtime.sendMessage({ type: 'EXPORT_OBSIDIAN_ZIP', posts: list, config: runtimeConfig });
    return;
  }
  var content = '';
  var ext = 'csv';
  var mime = 'text/csv;charset=utf-8';
  var suffix = '';
  if (format === 'notion-csv') { content = buildNotionCsv(list); suffix = '-notion'; }
  else if (format === 'ai-context') { content = buildAiContextPack(list); ext = 'md'; suffix = '-ai-context'; mime = 'text/markdown'; }
  else if (format === 'rag-jsonl') { content = buildRagJsonl(list); ext = 'jsonl'; suffix = '-rag-chunks'; mime = 'application/x-ndjson'; }
  else if (format === 'json') { content = JSON.stringify({ exportedAt: new Date().toISOString(), schemaVersion: '2.0', totalPosts: list.length, posts: list }, null, 2); ext = 'json'; mime = 'application/json'; }
  else if (format === 'markdown') { content = buildMarkdown(list); ext = 'md'; mime = 'text/markdown'; }
  else { content = buildCsv(list); }
  var dateStamp = new Date().toISOString().slice(0, 10);
  var filename = (runtimeConfig.filenamePrefix || 'linkedin-saved-posts') + suffix + '-' + dateStamp + '.' + ext;
  var dataUrl = 'data:' + mime + ';charset=utf-8,' + encodeURIComponent(content);
  chrome.downloads.download({ url: dataUrl, filename: filename, saveAs: true });
}

function refreshTopicFilterOptions() {
  if (!els.topicSelect) return;
  var prev = els.topicSelect.value || 'All';
  var topicsSet = new Set();
  allPosts.forEach(function (p) {
    (p.topics || ['General']).forEach(function (t) { topicsSet.add(t); });
  });
  var options = ['<option value="All">All Topics</option>'];
  Array.from(topicsSet).sort().forEach(function (t) {
    options.push('<option value="' + escapeHtml(t) + '">' + escapeHtml(t) + '</option>');
  });
  els.topicSelect.innerHTML = options.join('');
  if (topicsSet.has(prev)) els.topicSelect.value = prev;
  else activeTopic = 'All';
}

function updateScorecard() {
  var total = allPosts.length;
  var resolved = allPosts.filter(function (p) { return Boolean(p.postUrl); }).length;
  var unread = allPosts.filter(function (p) { return (p.readingStatus || 'unread') === 'unread'; }).length;
  var counts = { Video: 0, Article: 0, Document: 0, Image: 0, Text: 0 };
  allPosts.forEach(function (p) { counts[p.mediaType] = (counts[p.mediaType] || 0) + 1; });
  var mixParts = ['Video', 'Article', 'Document', 'Image', 'Text']
    .filter(function (k) { return counts[k] > 0; })
    .map(function (k) { return counts[k] + ' ' + k; });
  if (els.scoreUniqueCount) els.scoreUniqueCount.textContent = String(total);
  if (els.scoreUrlRate) els.scoreUrlRate.textContent = total > 0 ? Math.round((resolved / total) * 100) + '%' : '0%';
  if (els.scoreMediaMix) els.scoreMediaMix.textContent = mixParts.length ? mixParts.join(' · ') : 'No posts';
  if (els.scoreUnreadCount) els.scoreUnreadCount.textContent = String(unread);
}

function renderDetail(post) {
  if (!post) {
    els.detailCard.innerHTML = '<div class="detail-empty">Select a post row to inspect full text, Post URL, and local notes.</div>';
    return;
  }
  var pKey = getCanonicalKey(post);
  var safePostUrl = safeHref(post.postUrl);
  var safeAuthorUrl = safeHref(post.authorUrl);
  var openBtn = safePostUrl ? '<a href="' + escapeHtml(safePostUrl) + '" target="_blank" rel="noreferrer" class="detail-open-link">Open Post ↗</a>' : '';
  var authorLine = safeAuthorUrl ? '<p><strong>Author URL:</strong> <a href="' + escapeHtml(safeAuthorUrl) + '" target="_blank" rel="noreferrer">' + escapeHtml(safeAuthorUrl) + '</a></p>' : '';
  var postLink = safePostUrl ? '<p><strong>Canonical Post URL:</strong> <a href="' + escapeHtml(safePostUrl) + '" target="_blank" rel="noreferrer">' + escapeHtml(safePostUrl) + '</a></p>' : '<p><strong>Post URL:</strong> Unresolved (matched by ' + escapeHtml(post.urn || post.contentHash) + ')</p>';
  var urnLine = post.urn ? '<p><strong>Activity URN / Hash:</strong> ' + escapeHtml(post.urn) + '</p>' : '';

  els.detailCard.innerHTML =
    '<div class="detail-header">' +
    '<div class="detail-top-row"><h2 class="detail-author">' + escapeHtml(post.authorName) + '</h2>' + openBtn + '</div>' +
    (post.authorHeadline ? '<p class="detail-headline">' + escapeHtml(post.authorHeadline) + '</p>' : '') +
    '<div class="detail-meta tabular">' + escapeHtml(post.mediaType) + ' · ' + escapeHtml(post.intent || 'Update') + ' · ' + escapeHtml((post.topics || []).join(', ')) + ' · Saved ' + escapeHtml(post.savedAtLabel) + '</div>' +
    '</div>' +
    '<div class="detail-body">' + escapeHtml(post.content) + '</div>' +
    '<div class="curation-box">' +
    '<div class="curation-row">' +
    '<label for="detailStatusSelect" class="field-label">Reading Status</label>' +
    '<select id="detailStatusSelect" class="compact-select" data-post-key="' + escapeHtml(pKey) + '">' +
    '<option value="unread"' + (post.readingStatus === 'unread' ? ' selected' : '') + '>Unread</option>' +
    '<option value="reading"' + (post.readingStatus === 'reading' ? ' selected' : '') + '>Reading</option>' +
    '<option value="archived"' + (post.readingStatus === 'archived' ? ' selected' : '') + '>Archived</option>' +
    '</select>' +
    '</div>' +
    '<div>' +
    '<label for="detailNotesInput" class="field-label">Personal Notes (Saved via Background Queue)</label>' +
    '<textarea id="detailNotesInput" class="notes-textarea" data-post-key="' + escapeHtml(pKey) + '" placeholder="Add takeaways or follow-up actions...">' + escapeHtml(post.notes || '') + '</textarea>' +
    '</div>' +
    '</div>' +
    '<div class="detail-links">' + authorLine + postLink + urnLine + '</div>';
}

function applyFilterAndRender() {
  var q = (els.searchInput.value || '').trim().toLowerCase();
  filteredPosts = allPosts.filter(function (p) {
    if (activeFilter !== 'All' && p.mediaType !== activeFilter) return false;
    if (activeTopic !== 'All' && !(p.topics || ['General']).includes(activeTopic)) return false;
    if (activeStatus === 'missing-url' && Boolean(p.postUrl)) return false;
    if (activeStatus !== 'All' && activeStatus !== 'missing-url' && (p.readingStatus || 'unread') !== activeStatus) return false;
    if (!q) return true;
    return (
      (p.authorName || '').toLowerCase().includes(q) ||
      (p.content || '').toLowerCase().includes(q) ||
      (p.notes || '').toLowerCase().includes(q) ||
      (p.postUrl || '').toLowerCase().includes(q) ||
      (p.urn || '').toLowerCase().includes(q) ||
      (p.hashtags || []).some(function (t) { return t.toLowerCase().includes(q); })
    );
  });

  updateScorecard();
  var hasAny = allPosts.length > 0;
  document.getElementById('vaultScorecard').classList.toggle('hidden', !hasAny);
  document.getElementById('vaultFilters').classList.toggle('hidden', !hasAny);
  document.getElementById('vaultScanActions').classList.toggle('hidden', !hasAny);
  els.clearStorageBtn.classList.toggle('hidden', !hasAny);
  els.emptyState.classList.toggle('hidden', hasAny);
  els.workspaceGrid.classList.toggle('hidden', !hasAny);

  var exportSet = getExportSelection();
  [els.exportCsvBtn, els.exportNotionBtn, els.exportObsidianBtn, els.exportAiBtn, els.exportRagBtn, els.exportJsonBtn, els.exportMdBtn, els.copyMdBtn].forEach(function (btn) {
    if (btn) btn.disabled = !exportSet.length;
  });
  els.exportCsvBtn.textContent = 'Export CSV (' + exportSet.length + ')';
  updateSidebarSummary();

  if (!hasAny) {
    els.postsTbody.textContent = '';
    els.detailCard.textContent = '';
    activePostKey = null;
    return;
  }

  if (!activePostKey || !filteredPosts.some(function (p) { return getCanonicalKey(p) === activePostKey; })) {
    activePostKey = filteredPosts[0] ? getCanonicalKey(filteredPosts[0]) : null;
  }

  els.selectAllCheckbox.checked = filteredPosts.length > 0 && filteredPosts.every(function (p) { return selectedKeys.has(getCanonicalKey(p)); });

  els.postsTbody.innerHTML = filteredPosts.map(function (p) {
    var key = getCanonicalKey(p);
    var isSelected = key === activePostKey;
    var isChecked = selectedKeys.has(key);
    var safePostUrl = safeHref(p.postUrl);
    var primaryTopic = (p.topics && p.topics[0]) || 'General';
    return (
      '<tr data-key="' + escapeHtml(key) + '" class="' + (isSelected ? 'active' : '') + '">' +
      '<td class="w-check"><input type="checkbox" class="row-check" data-key="' + escapeHtml(key) + '" ' + (isChecked ? 'checked' : '') + ' /></td>' +
      '<td><strong>' + escapeHtml(p.authorName) + '</strong></td>' +
      '<td class="excerpt"><span class="topic-sub">' + escapeHtml(primaryTopic + ' · ' + (p.intent || 'Update')) + '</span>' + escapeHtml((p.content || '').replace(/\\n+/g, ' ')) + '</td>' +
      '<td>' +
      (safePostUrl
        ? '<div class="url-cell"><a href="' + escapeHtml(safePostUrl) + '" target="_blank" rel="noreferrer" class="url-link">' + escapeHtml(safePostUrl.replace(/^https:\\/\\/www\\./, '')) + '</a><button type="button" class="copy-url-mini" data-copy-url="' + escapeHtml(safePostUrl) + '">Copy</button></div>'
        : '<span class="url-link" style="color:#f59e0b">Missing URL</span>') +
      '</td>' +
      '<td>' + escapeHtml(p.mediaType) + '</td>' +
      '<td class="right tabular">' + escapeHtml(p.savedAtLabel) + '</td>' +
      '</tr>'
    );
  }).join('');

  els.tableFooter.innerHTML = '<span>Showing ' + filteredPosts.length + ' of ' + allPosts.length + ' unique posts</span><span>' + exportSet.length + ' queued for export</span>';
  var activePost = filteredPosts.find(function (p) { return getCanonicalKey(p) === activePostKey; }) || null;
  renderDetail(activePost);
}

// Route Dashboard status & notes edits through background.js single-writer queue
function patchLocalPostMeta(key, patch) {
  allPosts = allPosts.map(function (p) {
    if (getCanonicalKey(p) !== key) return p;
    return Object.assign({}, p, patch);
  });
}

els.detailCard.addEventListener('change', function (e) {
  if (e.target.id === 'detailStatusSelect') {
    var key = e.target.getAttribute('data-post-key');
    var nextStatus = e.target.value;
    patchLocalPostMeta(key, { readingStatus: nextStatus });
    updateScorecard();
    chrome.runtime.sendMessage({
      type: 'UPDATE_POST_META',
      key: key,
      patch: { readingStatus: nextStatus }
    });
  }
});

var notesTimers = {};
var pendingNotes = {};
function flushPendingNote(key) {
  if (notesTimers[key]) {
    clearTimeout(notesTimers[key]);
    delete notesTimers[key];
  }
  if (!Object.prototype.hasOwnProperty.call(pendingNotes, key)) return;
  var value = pendingNotes[key];
  delete pendingNotes[key];
  chrome.runtime.sendMessage({
    type: 'UPDATE_POST_META',
    key: key,
    patch: { notes: value }
  });
}
function flushAllPendingNotes() {
  Object.keys(pendingNotes).forEach(flushPendingNote);
}
els.detailCard.addEventListener('input', function (e) {
  if (e.target.id === 'detailNotesInput') {
    var key = e.target.getAttribute('data-post-key');
    var notesVal = e.target.value;
    patchLocalPostMeta(key, { notes: notesVal });
    pendingNotes[key] = notesVal;
    if (notesTimers[key]) clearTimeout(notesTimers[key]);
    notesTimers[key] = setTimeout(function () { flushPendingNote(key); }, 280);
  }
});

function updateStorageFootprint(bytes) {
  var safeBytes = Number(bytes) || 0;
  if (els.auditBytesUsed) {
    els.auditBytesUsed.textContent = safeBytes >= 1024 * 1024
      ? (safeBytes / (1024 * 1024)).toFixed(1) + ' MB'
      : (safeBytes / 1024).toFixed(1) + ' KB';
  }
  if (els.storageWarning) {
    els.storageWarning.classList.toggle('hidden', safeBytes <= 8 * 1024 * 1024);
  }
}

function refreshPrivacyAudit() {
  chrome.storage.local.get(null, function (allData) {
    var postsArr = Array.isArray(allData.linkvault_workbench_posts) ? allData.linkvault_workbench_posts : [];
    var knownArr = Array.isArray(allData.linkvault_known_ids) ? allData.linkvault_known_ids : [];
    if (els.auditPostCount) els.auditPostCount.textContent = String(postsArr.length);
    if (els.auditKnownCount) els.auditKnownCount.textContent = String(knownArr.length);
    if (els.rawStoragePre && !els.rawStoragePre.classList.contains('hidden')) {
      els.rawStoragePre.textContent = JSON.stringify(allData, null, 2);
    }
    var serializedBytes = new Blob([JSON.stringify(allData)]).size;
    if (typeof chrome.storage.local.getBytesInUse === 'function') {
      chrome.storage.local.getBytesInUse(null, updateStorageFootprint);
    } else if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      navigator.storage.estimate().then(function (estimate) {
        updateStorageFootprint(typeof estimate.usage === 'number' ? estimate.usage : serializedBytes);
      }).catch(function () {
        updateStorageFootprint(serializedBytes);
      });
    } else {
      updateStorageFootprint(serializedBytes);
    }
  });
}

function setActiveTab(tab) {
  activeTab = tab;
  els.navItems.forEach(function (btn) { btn.classList.toggle('active', btn.getAttribute('data-tab') === tab); });
  ['workbench', 'settings', 'sync', 'privacy', 'guide'].forEach(function (id) {
    var el = document.getElementById('tab-' + id);
    if (el) el.classList.toggle('hidden', id !== tab);
  });
  var meta = TAB_META[tab] || TAB_META.workbench;
  els.topbarTitle.textContent = meta.title;
  els.topbarSubtitle.textContent = meta.subtitle;
  if (tab === 'privacy') refreshPrivacyAudit();
  els.sidebar.classList.remove('open');
  els.mobileBackdrop.classList.add('hidden');
}

function updateSidebarSummary() {
  els.navPostCount.textContent = String(allPosts.length);
  els.sidebarConfigLine.textContent = 'Manifest V3 · ' + String(runtimeConfig.defaultFormat || 'csv').toUpperCase() + ' · ' + (runtimeConfig.scrollDelayMs || 1800) + 'ms';
  els.sidebarLimitLine.textContent = 'Limit: ' + (!runtimeConfig.maxPosts ? 'All posts' : runtimeConfig.maxPosts + ' posts');
  els.sidebarKnownLine.textContent = knownIds.length + ' known sync checkpoints';
  els.checkpointStatusText.textContent = knownIds.length + ' post URLs/URNs recorded as synced';
}

function syncSettingsForm() {
  els.formatSegmented.querySelectorAll('.seg-btn').forEach(function (btn) {
    btn.classList.toggle('active', btn.getAttribute('data-format') === runtimeConfig.defaultFormat);
  });
  els.cfgScrollDelay.value = String(runtimeConfig.scrollDelayMs || 1800);
  els.cfgScrollDelayVal.textContent = String(runtimeConfig.scrollDelayMs || 1800) + ' ms';
  els.cfgMaxPosts.value = String(runtimeConfig.maxPosts || 0);
  els.cfgDeduplicate.checked = Boolean(runtimeConfig.deduplicateByUrl);
  els.cfgIncremental.checked = Boolean(runtimeConfig.incrementalSync);
  els.cfgAutoExpand.checked = Boolean(runtimeConfig.autoExpandSeeMore);
  els.cfgEarlyExit.value = String(runtimeConfig.earlyExitThreshold || 2);
  els.cfgEarlyExit.disabled = !runtimeConfig.incrementalSync;
  els.cfgFilenamePrefix.value = runtimeConfig.filenamePrefix || 'linkedin-saved-posts';
  var meta = runtimeConfig.includeMetadata || {};
  els.metaHeadline.checked = meta.authorHeadline !== false;
  els.metaAuthorUrl.checked = meta.authorUrl !== false;
  els.metaSavedAge.checked = meta.savedAge !== false;
  els.metaMediaLinks.checked = meta.mediaLinks !== false;
  els.metaHashtags.checked = meta.hashtags !== false;
  updateSidebarSummary();
}

function saveSettings() {
  chrome.storage.local.set({ linkvault_settings: runtimeConfig }, function () {
    els.settingsSavedNote.classList.remove('hidden');
    setTimeout(function () { els.settingsSavedNote.classList.add('hidden'); }, 1200);
  });
  updateSidebarSummary();
}

els.navItems.forEach(function (btn) {
  btn.addEventListener('click', function () { setActiveTab(btn.getAttribute('data-tab') || 'workbench'); });
});
els.openSidebarBtn.addEventListener('click', function () {
  els.sidebar.classList.add('open');
  els.mobileBackdrop.classList.remove('hidden');
});
var closeDrawer = function () {
  els.sidebar.classList.remove('open');
  els.mobileBackdrop.classList.add('hidden');
};
els.closeSidebarBtn.addEventListener('click', closeDrawer);
els.mobileBackdrop.addEventListener('click', closeDrawer);

els.postsTbody.addEventListener('click', async function (e) {
  if (e.target.classList.contains('copy-url-mini')) {
    e.stopPropagation();
    var copyVal = e.target.getAttribute('data-copy-url');
    if (copyVal) {
      await navigator.clipboard.writeText(copyVal);
      e.target.textContent = 'Copied';
      setTimeout(function () { e.target.textContent = 'Copy'; }, 1200);
    }
    return;
  }
  if (e.target.closest('a.url-link')) {
    e.stopPropagation();
    return;
  }
  if (e.target.classList.contains('row-check')) {
    var k = e.target.getAttribute('data-key');
    if (e.target.checked) selectedKeys.add(k);
    else selectedKeys.delete(k);
    applyFilterAndRender();
    return;
  }
  var row = e.target.closest('tr[data-key]');
  if (!row) return;
  flushAllPendingNotes();
  activePostKey = row.getAttribute('data-key');
  applyFilterAndRender();
});

els.selectAllCheckbox.addEventListener('change', function () {
  if (els.selectAllCheckbox.checked) filteredPosts.forEach(function (p) { selectedKeys.add(getCanonicalKey(p)); });
  else filteredPosts.forEach(function (p) { selectedKeys.delete(getCanonicalKey(p)); });
  applyFilterAndRender();
});

els.searchInput.addEventListener('input', applyFilterAndRender);
if (els.topicSelect) {
  els.topicSelect.addEventListener('change', function () {
    activeTopic = els.topicSelect.value || 'All';
    applyFilterAndRender();
  });
}
if (els.statusSelect) {
  els.statusSelect.addEventListener('change', function () {
    activeStatus = els.statusSelect.value || 'All';
    applyFilterAndRender();
  });
}
els.filterGroup.addEventListener('click', function (e) {
  var btn = e.target.closest('.seg-btn');
  if (!btn) return;
  activeFilter = btn.getAttribute('data-type') || 'All';
  els.filterGroup.querySelectorAll('.seg-btn').forEach(function (b) { b.classList.remove('active'); });
  btn.classList.add('active');
  applyFilterAndRender();
});

els.exportCsvBtn.addEventListener('click', function () { downloadOutput('csv'); });
els.exportNotionBtn.addEventListener('click', function () { downloadOutput('notion-csv'); });
els.exportObsidianBtn.addEventListener('click', function () { downloadOutput('obsidian'); });
els.exportAiBtn.addEventListener('click', function () { downloadOutput('ai-context'); });
els.exportRagBtn.addEventListener('click', function () { downloadOutput('rag-jsonl'); });
els.exportJsonBtn.addEventListener('click', function () { downloadOutput('json'); });
els.exportMdBtn.addEventListener('click', function () { downloadOutput('markdown'); });
els.copyMdBtn.addEventListener('click', async function () {
  var list = getExportSelection();
  if (!list.length) return;
  await navigator.clipboard.writeText(buildMarkdown(list));
  els.copyMdBtn.textContent = 'Copied';
  setTimeout(function () { els.copyMdBtn.textContent = 'Copy MD'; }, 1400);
});

els.clearStorageBtn.addEventListener('click', function () {
  if (!confirmDestructive(els.clearStorageBtn, 'clear', allPosts.length, 'posts')) return;
  chrome.runtime.sendMessage({ type: 'REPLACE_WORKBENCH_POSTS', posts: [] });
});

function parseCsvRows(text) {
  var clean = String(text || '').replace(/^\\uFEFF/, '');
  var rows = [];
  var row = [];
  var cell = '';
  var inQuotes = false;
  for (var i = 0; i < clean.length; i += 1) {
    var ch = clean[i];
    var next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cell += '"'; i += 1; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\\r' && next === '\\n') { row.push(cell); rows.push(row); row = []; cell = ''; i += 1; }
    else if (ch === '\\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell.length > 0 || row.length > 0) { row.push(cell); rows.push(row); }
  return rows;
}

function parseCsvToPosts(csvText) {
  var rows = parseCsvRows(csvText);
  if (rows.length < 2) return [];
  var headers = rows[0].map(function (h) { return h.trim().toLowerCase(); });
  var idxOfAny = function () {
    for (var i = 0; i < arguments.length; i += 1) {
      var found = headers.indexOf(String(arguments[i]).toLowerCase());
      if (found >= 0) return found;
    }
    return -1;
  };
  var iAuthor = idxOfAny('author name', 'author');
  var iHeadline = idxOfAny('author headline');
  var iAuthorUrl = idxOfAny('author url');
  var iContent = idxOfAny('post content', 'content');
  var iMedia = idxOfAny('media type');
  var iTopics = idxOfAny('topics');
  var iStatus = idxOfAny('reading status', 'status');
  var iNotes = idxOfAny('notes');
  var iPostUrl = idxOfAny('post url', 'url', 'source_url');
  var iUrn = idxOfAny('activity urn', 'urn');
  var iAge = idxOfAny('saved age');
  var iLinks = idxOfAny('attached links');
  var iTags = idxOfAny('hashtags', 'tags');
  var iExt = idxOfAny('extracted at');

  var posts = [];
  for (var r = 1; r < rows.length; r += 1) {
    var cols = rows[r].map(function (c) { return c.replace(/^'(?=[\\t\\r\\n]|[\\s\\u0000-\\u001f\\u007f]*[=+\\-@])/, ''); });
    if (!cols.length || cols.every(function (c) { return !c.trim(); })) continue;
    var rawUrl = iPostUrl >= 0 ? cols[iPostUrl] || '' : '';
    var rawUrn = iUrn >= 0 ? cols[iUrn] || '' : '';
    var content = iContent >= 0 ? cols[iContent] || '' : '';
    if (!content && !rawUrl && !rawUrn) continue;
    posts.push(enrichPostIntelligence({
      urn: rawUrn,
      authorName: (iAuthor >= 0 ? cols[iAuthor] : '') || 'LinkedIn Member',
      authorHeadline: iHeadline >= 0 ? cols[iHeadline] || '' : '',
      authorUrl: iAuthorUrl >= 0 ? cols[iAuthorUrl] || '' : '',
      postUrl: rawUrl,
      content: content,
      savedAtLabel: (iAge >= 0 ? cols[iAge] : '') || 'Recently',
      mediaType: (iMedia >= 0 ? cols[iMedia] : '') || 'Text',
      topics: iTopics >= 0 && cols[iTopics] ? cols[iTopics].split(/[;,]/).map(function (s) { return s.trim(); }).filter(Boolean) : undefined,
      readingStatus: iStatus >= 0 ? (cols[iStatus] || '').toLowerCase() : 'unread',
      notes: iNotes >= 0 ? cols[iNotes] || '' : '',
      mediaUrls: iLinks >= 0 && cols[iLinks] ? cols[iLinks].split(/\\s*\\|\\s*|\\s*,\\s*/).map(function (s) { return s.trim(); }).filter(Boolean) : [],
      hashtags: iTags >= 0 && cols[iTags] ? cols[iTags].split(',').map(function (s) { var t = s.trim(); return t && !t.startsWith('#') ? '#' + t : t; }).filter(Boolean) : [],
      extractedAt: (iExt >= 0 ? cols[iExt] : '') || new Date().toISOString()
    }));
  }
  return posts;
}

function showImportFeedback(message, isError) {
  if (!els.importFeedback) return;
  els.importFeedback.textContent = message;
  els.importFeedback.classList.toggle('hidden', !message);
  els.importFeedback.classList.toggle('import-feedback-error', Boolean(isError));
}

els.importFileBtn.addEventListener('click', function () { els.importFileInput.click(); });
els.importFileInput.addEventListener('change', async function (e) {
  var file = e.target.files && e.target.files[0];
  if (!file) return;
  showImportFeedback('', false);
  try {
    var text = await file.text();
    var rawList = [];
    var unsupported = false;
    if (file.name.toLowerCase().endsWith('.json')) {
      var parsed = JSON.parse(text);
      rawList = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.posts) ? parsed.posts : []);
    } else if (file.name.toLowerCase().endsWith('.csv')) {
      rawList = parseCsvToPosts(text);
    } else {
      unsupported = true;
    }
    if (unsupported) {
      showImportFeedback('Import a LinkVault JSON or CSV export.', true);
    } else {
      var valid = sanitizePostList(rawList);
      var rejected = rawList.length - valid.length;
      if (!valid.length) {
        showImportFeedback(rawList.length
          ? 'No valid posts found. ' + rejected + ' invalid record(s) were rejected.'
          : 'No saved posts found in that file.', true);
      } else {
        chrome.runtime.sendMessage({ type: 'UPSERT_WORKBENCH_POSTS', posts: valid, immediate: true }, function (res) {
          if (res && res.ok) {
            showImportFeedback('Imported ' + valid.length + ' post(s)' + (rejected ? '; rejected ' + rejected + ' invalid record(s).' : '.'), false);
          } else {
            showImportFeedback((res && res.error) || 'Import could not be saved to local storage.', true);
          }
        });
      }
    }
  } catch (_err) {
    showImportFeedback('Could not parse that file. Import a LinkVault JSON or CSV export.', true);
  }
  e.target.value = '';
});

var dashboardScan = createScanSession({
  busy: function () {
    document.getElementById('scanErrorPanel').classList.add('hidden');
    els.scanLinkedInBtn.disabled = true;
    els.scanLinkedInBtn.textContent = 'Scanning...';
    document.getElementById('dashboardScanStatus').textContent = 'Scanning LinkedIn Saved Posts...';
  },
  error: function (message) {
    els.scanLinkedInBtn.disabled = false;
    els.scanLinkedInBtn.textContent = 'Scan LinkedIn Tab';
    document.getElementById('dashboardScanStatus').textContent = 'Scan interrupted';
    document.getElementById('scanErrorText').textContent = message;
    document.getElementById('scanErrorPanel').classList.remove('hidden');
  },
  progress: function (message) {
    document.getElementById('dashboardScanStatus').textContent = 'Scanning: ' + (message.count || 0) + ' posts found';
  },
  results: function (_res) {},
  complete: function (message) {
    els.scanLinkedInBtn.disabled = false;
    els.scanLinkedInBtn.textContent = 'Scan LinkedIn Tab';
    if (message.stoppedEarlyOnKnownPost) document.getElementById('dashboardScanStatus').textContent = 'Up to date';
    else if (message.stoppedByUser) document.getElementById('dashboardScanStatus').textContent = 'Stopped';
    else if (!message.count && message.skippedDuplicates) document.getElementById('dashboardScanStatus').textContent = 'Up to date';
    else if (!message.count) dashboardScan.fail(new Error('LinkedIn may have changed its layout. Check that you have saved posts, then retry or report a layout change.'));
    else document.getElementById('dashboardScanStatus').textContent = message.count + ' posts scanned';
  }
});
async function startDashboardScan() {
  setActiveTab('workbench');
  try {
    var tabs = await chrome.tabs.query({ url: 'https://www.linkedin.com/my-items/saved-posts*' });
    var targetTab = tabs && tabs[0];
    if (!targetTab || !targetTab.id) {
      dashboardScan.fail(new Error('Open LinkedIn Saved Posts before retrying the scan.'));
      return;
    }
    await dashboardScan.start(targetTab.id, {
      scrollDelayMs: runtimeConfig.scrollDelayMs,
      maxPosts: runtimeConfig.maxPosts,
      autoExpandSeeMore: runtimeConfig.autoExpandSeeMore,
      deduplicateByUrl: runtimeConfig.deduplicateByUrl,
      incrementalSync: runtimeConfig.incrementalSync,
      earlyExitThreshold: runtimeConfig.earlyExitThreshold,
      knownIds: await getVaultKnownIds()
    });
  } catch (error) { dashboardScan.fail(error); }
}
els.scanLinkedInBtn.addEventListener('click', startDashboardScan);
document.getElementById('retryScanBtn').addEventListener('click', startDashboardScan);

els.formatSegmented.addEventListener('click', function (e) {
  var btn = e.target.closest('.seg-btn');
  if (!btn) return;
  runtimeConfig.defaultFormat = btn.getAttribute('data-format') || 'csv';
  syncSettingsForm();
  saveSettings();
});
els.cfgScrollDelay.addEventListener('input', function () {
  runtimeConfig.scrollDelayMs = Number(els.cfgScrollDelay.value);
  els.cfgScrollDelayVal.textContent = runtimeConfig.scrollDelayMs + ' ms';
});
els.cfgScrollDelay.addEventListener('change', saveSettings);
els.cfgMaxPosts.addEventListener('change', function () { runtimeConfig.maxPosts = Number(els.cfgMaxPosts.value); saveSettings(); });
els.cfgDeduplicate.addEventListener('change', function () { runtimeConfig.deduplicateByUrl = Boolean(els.cfgDeduplicate.checked); saveSettings(); });
els.cfgIncremental.addEventListener('change', function () { runtimeConfig.incrementalSync = Boolean(els.cfgIncremental.checked); els.cfgEarlyExit.disabled = !runtimeConfig.incrementalSync; saveSettings(); });
els.cfgAutoExpand.addEventListener('change', function () { runtimeConfig.autoExpandSeeMore = Boolean(els.cfgAutoExpand.checked); saveSettings(); });
els.cfgEarlyExit.addEventListener('change', function () { runtimeConfig.earlyExitThreshold = Number(els.cfgEarlyExit.value); saveSettings(); });
els.cfgFilenamePrefix.addEventListener('change', function () { runtimeConfig.filenamePrefix = els.cfgFilenamePrefix.value.trim() || 'linkedin-saved-posts'; saveSettings(); });

[
  ['metaHeadline', 'authorHeadline'],
  ['metaAuthorUrl', 'authorUrl'],
  ['metaSavedAge', 'savedAge'],
  ['metaMediaLinks', 'mediaLinks'],
  ['metaHashtags', 'hashtags']
].forEach(function (pair) {
  els[pair[0]].addEventListener('change', function () {
    runtimeConfig.includeMetadata = runtimeConfig.includeMetadata || {};
    runtimeConfig.includeMetadata[pair[1]] = Boolean(els[pair[0]].checked);
    saveSettings();
  });
});

els.resetCheckpointsBtn.addEventListener('click', function () {
  if (!confirmDestructive(els.resetCheckpointsBtn, 'reset', knownIds.length, 'checkpoints')) return;
  chrome.storage.local.set({ linkvault_known_ids: [] }, function () {
    knownIds = [];
    updateSidebarSummary();
  });
});

els.copySqlBtn.addEventListener('click', async function () {
  await navigator.clipboard.writeText(POSTGRES_SQL_TEXT);
  els.copySqlBtn.textContent = 'Copied';
  setTimeout(function () { els.copySqlBtn.textContent = 'Copy SQL'; }, 1400);
});
els.copyPyBtn.addEventListener('click', async function () {
  await navigator.clipboard.writeText(PYTHON_SYNC_TEXT);
  els.copyPyBtn.textContent = 'Copied';
  setTimeout(function () { els.copyPyBtn.textContent = 'Copy Python'; }, 1400);
});

if (els.refreshAuditBtn) {
  els.refreshAuditBtn.addEventListener('click', function () {
    refreshPrivacyAudit();
    if (els.privacyActionNote) {
      els.privacyActionNote.textContent = 'Audit refreshed';
      els.privacyActionNote.classList.remove('hidden');
      setTimeout(function () { els.privacyActionNote.classList.add('hidden'); }, 1200);
    }
  });
}

if (els.toggleRawStorageBtn) {
  els.toggleRawStorageBtn.addEventListener('click', function () {
    var isHidden = els.rawStoragePre.classList.contains('hidden');
    if (isHidden) {
      els.rawStoragePre.classList.remove('hidden');
      els.toggleRawStorageBtn.textContent = 'Hide Raw Storage JSON';
      refreshPrivacyAudit();
    } else {
      els.rawStoragePre.classList.add('hidden');
      els.toggleRawStorageBtn.textContent = 'Inspect Raw Storage JSON';
    }
  });
}

if (els.backupAllJsonBtn) {
  els.backupAllJsonBtn.addEventListener('click', function () {
    chrome.storage.local.get(null, function (allData) {
      var payload = JSON.stringify({ backedUpAt: new Date().toISOString(), storage: allData }, null, 2);
      var dateStamp = new Date().toISOString().slice(0, 10);
      var dataUrl = 'data:application/json;charset=utf-8,' + encodeURIComponent(payload);
      chrome.downloads.download({ url: dataUrl, filename: 'linkvault-local-backup-' + dateStamp + '.json', saveAs: true });
    });
  });
}

if (els.wipeAllDataBtn) {
  els.wipeAllDataBtn.addEventListener('click', function () {
    if (!confirmDestructive(els.wipeAllDataBtn, 'wipe', allPosts.length, 'posts')) return;
    chrome.runtime.sendMessage({ type: 'WIPE_LOCAL_DATA', resetSettings: true }, function () {
      if (els.privacyActionNote) {
        els.privacyActionNote.textContent = 'All local data wiped';
        els.privacyActionNote.classList.remove('hidden');
        setTimeout(function () { els.privacyActionNote.classList.add('hidden'); }, 2000);
      }
    });
  });
}

function renderWriteError(errorRecord) {
  if (!els.writeErrorBanner) return;
  els.writeErrorBanner.classList.toggle('hidden', !errorRecord);
}

if (els.dismissWriteErrorBtn) {
  els.dismissWriteErrorBtn.addEventListener('click', function () {
    chrome.storage.local.remove('linkvault_last_write_error');
    chrome.action.setBadgeText({ text: '' });
    renderWriteError(null);
  });
}

chrome.storage.local.get(['linkvault_last_write_error'], function (res) {
  renderWriteError(res && res.linkvault_last_write_error);
});

chrome.storage.onChanged.addListener(function (changes, area) {
  if (area !== 'local') return;
  if (changes.linkvault_workbench_posts || changes.linkvault_known_ids) disarmDestructive();
  if (changes.linkvault_last_write_error) {
    renderWriteError(changes.linkvault_last_write_error.newValue);
  }
  if (changes.linkvault_workbench_posts) {
    allPosts = sanitizePostList(changes.linkvault_workbench_posts.newValue);
    Object.keys(pendingNotes).forEach(function (k) { patchLocalPostMeta(k, { notes: pendingNotes[k] }); });
    selectedKeys = new Set(allPosts.map(getCanonicalKey));
    refreshTopicFilterOptions();
    applyFilterAndRender();
  }
  if (changes.linkvault_known_ids) {
    knownIds = Array.isArray(changes.linkvault_known_ids.newValue) ? changes.linkvault_known_ids.newValue : [];
    updateSidebarSummary();
  }
  if (changes.linkvault_settings && changes.linkvault_settings.newValue) {
    runtimeConfig = Object.assign({}, DEFAULT_SETTINGS, changes.linkvault_settings.newValue);
    syncSettingsForm();
  }
  if (activeTab === 'privacy') refreshPrivacyAudit();
});

chrome.storage.local.get(['linkvault_workbench_posts', 'linkvault_settings', 'linkvault_known_ids'], function (res) {
  if (res.linkvault_settings) runtimeConfig = Object.assign({}, DEFAULT_SETTINGS, res.linkvault_settings);
  if (Array.isArray(res.linkvault_known_ids)) knownIds = res.linkvault_known_ids;
  allPosts = sanitizePostList(res.linkvault_workbench_posts);
  selectedKeys = new Set(allPosts.map(getCanonicalKey));
  syncSettingsForm();
  refreshTopicFilterOptions();
  applyFilterAndRender();
  var initialHash = (window.location.hash || '').replace(/^#/, '');
  if (TAB_META[initialHash]) setActiveTab(initialHash);
});
`;
}

export function getAllExtensionFiles(config: ExtensionConfig): ExtensionFile[] {
  return [
    {
      path: 'manifest.json',
      name: 'manifest.json',
      language: 'json',
      description: 'Manifest V3 declaration with scoped LinkedIn permissions, local storage, and an MV3 background worker.',
      content: generateManifestJson(),
    },
    {
      path: 'background.js',
      name: 'background.js',
      language: 'javascript',
      description: 'Pure JS MV3 worker with batched single-writer storage queue and fflate Obsidian ZIP downloads.',
      content: generateBackgroundJs(config),
    },
    {
      path: 'content.js',
      name: 'content.js',
      language: 'javascript',
      description: 'Pure JS DOM extractor with WeakSet node guard, zero-reflow media detection, and fsd_update URN unwrapping.',
      content: generateContentJs(config),
    },
    {
      path: 'popup.html',
      name: 'popup.html',
      language: 'html',
      description: '380px popup with 5-format selector, URL resolution readout, and 15-item URL preview.',
      content: generatePopupHtml(config),
    },
    {
      path: 'popup.js',
      name: 'popup.js',
      language: 'javascript',
      description: 'Popup controller delegating Obsidian ZIP builds to background.js and capping preview at 15 items.',
      content: generatePopupJs(config),
    },
    {
      path: 'popup.css',
      name: 'popup.css',
      language: 'css',
      description: 'Obsidian popup stylesheet using locally bundled .woff2 font subsets (0 outbound calls).',
      content: generatePopupCss(),
    },
    {
      path: 'dashboard.html',
      name: 'dashboard.html',
      language: 'html',
      description: 'Full-tab Saved Vault with Quality Scorecard, Topic/Status filters, Notes, and Privacy Audit.',
      content: generateDashboardHtml(),
    },
    {
      path: 'dashboard.js',
      name: 'dashboard.js',
      language: 'javascript',
      description: 'Saved Vault controller routing status/notes edits and ZIP exports through background.js.',
      content: generateDashboardJs(config),
    },
    {
      path: 'dashboard.css',
      name: 'dashboard.css',
      language: 'css',
      description: 'Obsidian full-tab stylesheet using locally bundled .woff2 fonts.',
      content: generateDashboardCss(),
    },
    {
      path: 'vendor/fflate.umd.js',
      name: 'vendor/fflate.umd.js',
      language: 'javascript',
      description: 'Bundled synchronous ZIP utility for persistent background Obsidian Vault exports.',
      content: FFLATE_UMD_SOURCE,
    },
    {
      path: 'README.md',
      name: 'README.md',
      language: 'markdown',
      description: 'Installation guide and active bundle configuration summary.',
      content: generateReadmeMd(config),
    },
    ...Object.entries(EXTENSION_LICENSES).map(([path, content]): ExtensionFile => ({
      path,
      name: path,
      language: 'markdown',
      description: 'Third-party license notice for bundled assets.',
      content,
    })),
  ];
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function generateExtensionIconBytes(size: number): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Uint8Array(0);

  const radius = Math.round(size * 0.22);
  ctx.fillStyle = '#2563EB';
  ctx.beginPath();
  ctx.moveTo(radius, 0);
  ctx.lineTo(size - radius, 0);
  ctx.quadraticCurveTo(size, 0, size, radius);
  ctx.lineTo(size, size - radius);
  ctx.quadraticCurveTo(size, size, size - radius, size);
  ctx.lineTo(radius, size);
  ctx.quadraticCurveTo(0, size, 0, size - radius);
  ctx.lineTo(0, radius);
  ctx.quadraticCurveTo(0, 0, radius, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  const left = size * 0.28;
  const right = size * 0.72;
  const top = size * 0.22;
  const bottom = size * 0.78;
  const midX = size * 0.5;
  const notchY = size * 0.63;

  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(right, top);
  ctx.lineTo(right, bottom);
  ctx.lineTo(midX, notchY);
  ctx.lineTo(left, bottom);
  ctx.closePath();
  ctx.fill();

  const blob = await new Promise<Blob>((resolve) => {
    canvas.toBlob((b) => resolve(b || new Blob([])), 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

export async function downloadExtensionZip(config: ExtensionConfig): Promise<void> {
  const zipEntries: Record<string, Uint8Array> = {};
  const prefix = 'linkvault-linkedin-exporter/';

  const files = getAllExtensionFiles(config);
  for (const file of files) {
    zipEntries[prefix + file.path] = strToU8(file.content);
  }

  for (const font of EXTENSION_FONT_ASSETS) {
    zipEntries[prefix + font.path] = base64ToUint8(font.base64);
  }

  const [icon16, icon48, icon128] = await Promise.all([
    generateExtensionIconBytes(16),
    generateExtensionIconBytes(48),
    generateExtensionIconBytes(128),
  ]);
  zipEntries[prefix + 'icons/icon16.png'] = icon16;
  zipEntries[prefix + 'icons/icon48.png'] = icon48;
  zipEntries[prefix + 'icons/icon128.png'] = icon128;

  const zipped = zipSync(zipEntries, { level: 6 });
  const blob = new Blob([zipped.slice().buffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'linkvault-linkedin-exporter.zip';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
