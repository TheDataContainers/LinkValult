/**
 * LinkVault extension theme — Taste "achromatic ledger" adapted for MV3.
 * Light + dark. Color stays off chrome; the primary action is ink (near-black /
 * near-white). Blue is for links and data signals only. Bundled faces only.
 */
export const EXTENSION_THEME_CSS = String.raw`
:root,
[data-theme="light"] {
  color-scheme: light;
  --color-canvas: #f2f4f7;
  --color-text: #0a0c10;
  --color-surface: #ffffff;
  --color-muted: #5c6570;
  --color-input: #eef1f5;
  --color-primary: #12141a;
  --color-link: #1d5fbf;
  --color-white: #ffffff;
  --color-primary-hover: #000000;
  --color-primary-fg: #ffffff;
  --color-secondary: #2a3038;
  --color-hover: #e6eaef;
  --color-success: #1b7a45;
  --color-soft: #3d4652;
  --color-danger: #c4242a;
  --color-warning: #92400e;
  --color-error-text: #831c1e;
  --color-accent-wash: rgba(29, 95, 191, 0.08);
  --color-accent-subtle: rgba(29, 95, 191, 0.05);
  --color-header: #ffffff;
  --color-backdrop: rgba(10, 12, 16, 0.45);
  --color-topbar: #f2f4f7;
  --color-border: #dde2e8;
  --color-border-soft: #e8ecf1;
  --color-border-subtle: #eef1f5;
  --color-border-strong: #c9d1db;
  --color-wash: rgba(10, 12, 16, 0.04);
  --color-wash-subtle: rgba(10, 12, 16, 0.025);
  --color-danger-bg: #ffedea;
  --color-danger-border: #f5c2c0;
  --color-warning-bg: #fffbeb;
  --color-warning-border: #f5e0a8;
  --color-error-border: #f0b4b4;
  --color-error-bg: #ffedea;
  --color-focus: #1d5fbf;
  --color-nav-active: #e8ecf1;
  --shadow-menu: 0 10px 30px rgba(10, 12, 16, 0.12);
  --radius-card: 8px;
  --radius-control: 6px;
}

[data-theme="dark"] {
  color-scheme: dark;
  --color-canvas: #0c0e12;
  --color-text: #f4f6f8;
  --color-surface: #151820;
  --color-muted: #9aa3ad;
  --color-input: #1c2029;
  --color-primary: #f4f6f8;
  --color-link: #6ea8ff;
  --color-white: #ffffff;
  --color-primary-hover: #ffffff;
  --color-primary-fg: #0c0e12;
  --color-secondary: #d5dae0;
  --color-hover: #242833;
  --color-success: #3ecf8e;
  --color-soft: #c2c8d0;
  --color-danger: #ff7b72;
  --color-warning: #f0b429;
  --color-error-text: #ffc9c5;
  --color-accent-wash: rgba(110, 168, 255, 0.10);
  --color-accent-subtle: rgba(110, 168, 255, 0.06);
  --color-header: #151820;
  --color-backdrop: rgba(0, 0, 0, 0.65);
  --color-topbar: #0c0e12;
  --color-border: rgba(255, 255, 255, 0.09);
  --color-border-soft: rgba(255, 255, 255, 0.07);
  --color-border-subtle: rgba(255, 255, 255, 0.05);
  --color-border-strong: rgba(255, 255, 255, 0.14);
  --color-wash: rgba(255, 255, 255, 0.04);
  --color-wash-subtle: rgba(255, 255, 255, 0.03);
  --color-danger-bg: rgba(255, 123, 114, 0.12);
  --color-danger-border: rgba(255, 123, 114, 0.32);
  --color-warning-bg: rgba(240, 180, 41, 0.12);
  --color-warning-border: rgba(240, 180, 41, 0.35);
  --color-error-border: rgba(255, 123, 114, 0.4);
  --color-error-bg: rgba(255, 123, 114, 0.1);
  --color-focus: #6ea8ff;
  --color-nav-active: #1c2029;
  --shadow-menu: 0 12px 32px rgba(0, 0, 0, 0.45);
  --radius-card: 8px;
  --radius-control: 6px;
}

:root :is(button, a, input, select, textarea):focus-visible {
  outline: 3px solid var(--color-focus);
  outline-offset: 3px;
}

.first-run-steps {
  text-align: left;
  padding-left: 22px;
  margin: 14px auto;
  max-width: 440px;
  color: var(--color-muted);
}
.first-run-steps li { padding: 4px 0; }

.scan-error {
  padding: 14px;
  margin-bottom: 14px;
  background: var(--color-error-bg);
  border: 1px solid var(--color-error-border);
  border-radius: var(--radius-card);
  color: var(--color-error-text);
}
.scan-error p { overflow-wrap: anywhere; }
.scan-error a { color: var(--color-link); display: inline-block; margin: 10px 0 0 8px; }

button.armed {
  border-color: var(--color-warning) !important;
  color: var(--color-warning) !important;
}

.theme-toggle {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  background: var(--color-input);
}
.theme-toggle button {
  border: none;
  background: transparent;
  color: var(--color-muted);
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  padding: 4px 9px;
  border-radius: 999px;
  cursor: pointer;
}
.theme-toggle button[aria-pressed="true"] {
  background: var(--color-surface);
  color: var(--color-text);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}
`;

/** Runtime helper injected into popup.js and dashboard.js (string source). */
export const THEME_RUNTIME_JS = String.raw`
var THEME_KEY = 'linkvault_theme';
function resolveTheme(pref) {
  if (pref === 'light' || pref === 'dark') return pref;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function applyTheme(pref) {
  var resolved = resolveTheme(pref || 'system');
  document.documentElement.setAttribute('data-theme', resolved);
  document.querySelectorAll('[data-theme-choice]').forEach(function (btn) {
    var choice = btn.getAttribute('data-theme-choice');
    btn.setAttribute('aria-pressed', choice === (pref || 'system') ? 'true' : 'false');
  });
}
function loadTheme(done) {
  chrome.storage.local.get([THEME_KEY], function (res) {
    var pref = res[THEME_KEY] || 'system';
    applyTheme(pref);
    if (typeof done === 'function') done(pref);
  });
}
function bindThemeToggles() {
  document.querySelectorAll('[data-theme-choice]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var pref = btn.getAttribute('data-theme-choice') || 'system';
      chrome.storage.local.set({ linkvault_theme: pref }, function () { applyTheme(pref); });
    });
  });
  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area === 'local' && changes[THEME_KEY]) applyTheme(changes[THEME_KEY].newValue || 'system');
  });
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
      chrome.storage.local.get([THEME_KEY], function (res) {
        if (!res[THEME_KEY] || res[THEME_KEY] === 'system') applyTheme('system');
      });
    });
  }
}
function themeToggleHtml(compact) {
  return (
    '<div class="theme-toggle' + (compact ? ' theme-toggle-compact' : '') + '" role="group" aria-label="Color theme">' +
    '<button type="button" data-theme-choice="light" aria-pressed="false">Light</button>' +
    '<button type="button" data-theme-choice="dark" aria-pressed="false">Dark</button>' +
    '<button type="button" data-theme-choice="system" aria-pressed="true">Auto</button>' +
    '</div>'
  );
}
`;
