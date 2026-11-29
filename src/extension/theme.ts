export const EXTENSION_THEME_CSS = String.raw`
:root {
  --color-canvas: #09090b;
  --color-text: #fafafa;
  --color-surface: #111216;
  --color-muted: #a1a1aa;
  --color-input: #181a20;
  --color-primary: #2563eb;
  --color-link: #60a5fa;
  --color-white: #ffffff;
  --color-primary-hover: #1d4ed8;
  --color-secondary: #e4e4e7;
  --color-hover: #27272a;
  --color-success: #10b981;
  --color-soft: #d4d4d8;
  --color-danger: #f87171;
  --color-warning: #fbbf24;
  --color-error-text: #fecaca;
  --color-accent-wash: rgba(37, 99, 235, 0.14);
  --color-accent-subtle: rgba(37, 99, 235, 0.08);
  --color-header: rgba(17, 18, 22, 0.92);
  --color-backdrop: rgba(0, 0, 0, 0.65);
  --color-topbar: rgba(9, 9, 11, 0.85);
  --color-border: rgba(255, 255, 255, 0.08);
  --color-border-soft: rgba(255, 255, 255, 0.07);
  --color-border-subtle: rgba(255, 255, 255, 0.06);
  --color-border-strong: rgba(255, 255, 255, 0.12);
  --color-wash: rgba(255, 255, 255, 0.04);
  --color-wash-subtle: rgba(255, 255, 255, 0.03);
  --color-danger-bg: rgba(239, 68, 68, 0.14);
  --color-danger-border: rgba(239, 68, 68, 0.3);
  --color-warning-bg: rgba(245, 158, 11, 0.1);
  --color-warning-border: rgba(245, 158, 11, 0.35);
  --color-error-border: rgba(220, 38, 38, 0.45);
  --color-error-bg: rgba(220, 38, 38, 0.1);
  --color-focus: #bfdbfe;
}

:root :is(button, a, input, select, textarea):focus-visible {
  outline: 3px solid var(--color-focus);
  outline-offset: 3px;
}
.first-run-steps {
  text-align: left;
  padding-left: 24px;
  margin: 16px auto;
  max-width: 440px;
  color: var(--color-muted);
}
.first-run-steps li { padding: 5px 0; }
.scan-error {
  padding: 16px;
  margin-bottom: 16px;
  background: var(--color-error-bg);
  border: 1px solid var(--color-error-border);
  border-radius: 12px;
  color: var(--color-error-text);
}
.scan-error p { overflow-wrap: anywhere; }
.scan-error a { color: var(--color-link); display: inline-block; margin: 10px 0 0 8px; }
button.armed { border-color: var(--color-warning); color: var(--color-warning); }`;
