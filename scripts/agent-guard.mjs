#!/usr/bin/env node
// Pre-tool-use guard shared by Claude Code, Cursor and GitHub Copilot.
// It turns AGENTS.md rules into checks: generated output stays generated, and
// publish, visibility, tag and history-rewriting actions stay with the owner.
// It is a seatbelt for honest mistakes, not a security boundary.
//
// Usage: node scripts/agent-guard.mjs --format=claude|cursor|copilot < payload.json
// Maintainers can disable it for one session by launching the agent with
// LINKVAULT_AGENT_GUARD=off.

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const GENERATED_DIRS = ['extension-dist', 'cws-assets', 'dist', 'smoke-output', 'node_modules'];
const FOREIGN_LOCKFILES = ['yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb', 'npm-shrinkwrap.json'];
const READ_ONLY_TOOL = /^(read|view|grep|glob|ls|list|search|codebase_search|file_search|webfetch|web_fetch|websearch|web_search|notebookread|todowrite|update_todo|ask_?user.*)$/i;
const SHELL_TOOL = /^(bash|shell|powershell|terminal|run_terminal_cmd|execute|run_command)$/i;
const PATH_KEY = /^(file_?path|filepath|path|target_?file|notebook_?path|old_?path|new_?path|destination|filename)$/i;

const OWNER_ONLY = 'This needs explicit owner approval (AGENTS.md). Ask the user to run it themselves.';

// Each rule is checked against every simple command in a shell line.
export const SHELL_RULES = [
  { id: 'force-push', test: c => /^git\s+push\b/.test(c) && /(\s--force(-with-lease)?(=\S+)?\b|\s-[a-z]*f[a-z]*\b|\s\+\S+)/.test(c), reason: 'Force-pushing rewrites published history. ' + OWNER_ONLY },
  { id: 'remote-ref-delete', test: c => /^git\s+push\b/.test(c) && /(\s--delete\b|\s-d\b|\s:\S+)/.test(c), reason: 'Deleting remote branches or tags is irreversible for collaborators. ' + OWNER_ONLY },
  { id: 'tag-push', test: c => /^git\s+push\b/.test(c) && /(\s--tags\b|\s--follow-tags\b|\srefs\/tags\/|\sv\d+\.\d+\.\d+(\S*)?(\s|$))/.test(c), reason: 'Pushing a version tag starts the Release workflow (docs/RELEASE_CHECKLIST.md). ' + OWNER_ONLY },
  { id: 'tag-rewrite', test: c => /^git\s+tag\b/.test(c) && /\s(-f|--force|-d|--delete)\b/.test(c), reason: 'Release tags are never moved or reused (docs/RELEASE_CHECKLIST.md). ' + OWNER_ONLY },
  { id: 'gh-release-write', test: c => /^gh\s+release\s+(create|upload|edit|delete|delete-asset)\b/.test(c), reason: 'Publishing or changing a GitHub release is an owner step (docs/RELEASE_CHECKLIST.md). ' + OWNER_ONLY },
  { id: 'gh-repo-admin', test: c => /^gh\s+repo\s+(delete|rename|archive)\b/.test(c) || (/^gh\s+repo\s+edit\b/.test(c) && /--visibility\b/.test(c)), reason: 'Repository visibility and lifecycle changes are owner decisions. ' + OWNER_ONLY },
  { id: 'gh-api-repo-admin', test: c => /^gh\s+api\b/.test(c) && /(-X|--method)[\s=]*(PATCH|DELETE|PUT)\b/i.test(c) && /repos\/[^/\s]+\/[^/\s'"]+(['"]?(\s|$)|\/releases|\/git\/refs\/tags)/.test(c), reason: 'Changing repository settings, releases or tags through the API is an owner step. ' + OWNER_ONLY },
  { id: 'store-publish', test: c => /\b(chrome-webstore-upload|webstore\s+(upload|publish))\b/.test(c), reason: 'Chrome Web Store upload and submission are owner steps (docs/CHROME_WEB_STORE.md). ' + OWNER_ONLY },
  { id: 'npm-publish', test: c => /^npm\s+publish\b/.test(c), reason: 'LinkVault is not published to npm. ' + OWNER_ONLY },
  { id: 'foreign-package-manager', test: c => /^(yarn|pnpm|bun)(\s|$)/.test(c), reason: 'Use npm; package-lock.json is the only supported lockfile (AGENTS.md).' },
  { id: 'discard-work', test: c => /^git\s+reset\b.*\s--hard\b/.test(c) || /^git\s+clean\b.*\s-[a-z]*f/.test(c) || /^git\s+(checkout|restore)\s+(--\s+)?\.$/.test(c) || /^git\s+stash\s+(drop|clear)\b/.test(c), reason: 'This discards uncommitted or untracked work, which must be preserved (AGENTS.md). Ask the user first.' },
  { id: 'edit-generated-via-shell', test: c => new RegExp(`(^(sed|perl)\\s+.*-[a-z]*i|>>?)\\s*.*\\b(${GENERATED_DIRS.join('|')})/`).test(c), reason: 'Generated output is rebuilt from source. Edit src/ and rerun the build instead (AGENTS.md).' },
];

export function splitCommands(line) {
  return String(line)
    .split(/\n|&&|\|\||;|\|/)
    .map(part => part.trim().replace(/^(\(|\{|sudo\s+|command\s+|exec\s+|env\s+)+/, '').replace(/^([A-Za-z_][A-Za-z0-9_]*=\S*\s+)+/, '').trim())
    .filter(Boolean);
}

function collectPaths(value, out = [], depth = 0) {
  if (!value || depth > 4) return out;
  if (Array.isArray(value)) { value.forEach(v => collectPaths(v, out, depth + 1)); return out; }
  if (typeof value !== 'object') return out;
  for (const [key, v] of Object.entries(value)) {
    if (typeof v === 'string') {
      if (PATH_KEY.test(key)) out.push(v);
      for (const m of v.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$|^\+\+\+ b\/(.+)$/gm)) out.push((m[1] || m[2] || m[3]).trim());
    } else collectPaths(v, out, depth + 1);
  }
  return out;
}

export function checkPath(rawPath, cwd = REPO_ROOT) {
  const abs = path.resolve(cwd, rawPath);
  const rel = path.relative(REPO_ROOT, abs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  const parts = rel.split(path.sep);
  const top = parts[0].toLowerCase();
  const base = parts[parts.length - 1].toLowerCase();
  if (GENERATED_DIRS.includes(top)) return { id: 'generated-output', reason: `${rel} is generated output. Edit the source in src/ or scripts/ and rerun the build (AGENTS.md).` };
  if (parts.length === 1 && FOREIGN_LOCKFILES.includes(base)) return { id: 'foreign-lockfile', reason: `${rel} is not a supported lockfile. Use npm and package-lock.json (AGENTS.md).` };
  if (base.startsWith('.env') && base !== '.env.example') return { id: 'env-file', reason: `${rel} may hold secrets and is gitignored. Keep secrets out of the repository (AGENTS.md).` };
  return null;
}

export function normalize(payload) {
  let input = payload.tool_input ?? payload.toolArgs ?? payload.input ?? {};
  if (typeof input === 'string') { try { input = JSON.parse(input); } catch { input = { command: input }; } }
  return { tool: String(payload.tool_name ?? payload.toolName ?? ''), input: input || {}, cwd: payload.cwd || REPO_ROOT };
}

export function evaluate(payload) {
  const { tool, input, cwd } = normalize(payload);
  const command = typeof input.command === 'string' ? input.command : typeof input.cmd === 'string' ? input.cmd : null;
  if (command !== null && (SHELL_TOOL.test(tool) || !READ_ONLY_TOOL.test(tool))) {
    for (const simple of splitCommands(command)) {
      const rule = SHELL_RULES.find(r => r.test(simple));
      if (rule) return { decision: 'deny', id: rule.id, reason: rule.reason };
    }
  }
  if (READ_ONLY_TOOL.test(tool) || SHELL_TOOL.test(tool)) return { decision: 'allow' };
  for (const p of collectPaths(input)) {
    const hit = checkPath(p, cwd);
    if (hit) return { decision: 'deny', ...hit };
  }
  return { decision: 'allow' };
}

function detectFormat(payload) {
  if (payload.toolName !== undefined) return 'copilot';
  if (payload.cursor_version !== undefined) return 'cursor';
  return 'claude';
}

export function render(result, format) {
  const message = `LinkVault guard (${result.id}): ${result.reason}`;
  if (result.decision !== 'deny') {
    return format === 'cursor' ? { stdout: JSON.stringify({ permission: 'allow' }), code: 0 } : { stdout: '', code: 0 };
  }
  if (format === 'cursor') return { stdout: JSON.stringify({ permission: 'deny', user_message: message, agent_message: message }), code: 0 };
  if (format === 'copilot') return { stdout: JSON.stringify({ permissionDecision: 'deny', permissionDecisionReason: message }), code: 0 };
  return { stdout: '', stderr: message, code: 2 };
}

async function main() {
  const flag = process.argv.find(a => a.startsWith('--format='));
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let payload = {};
  try { payload = raw.trim() ? JSON.parse(raw) : {}; } catch { payload = {}; }
  const format = flag ? flag.slice('--format='.length) : detectFormat(payload);
  let result = { decision: 'allow' };
  if (process.env.LINKVAULT_AGENT_GUARD !== 'off') {
    try { result = evaluate(payload); } catch (error) {
      process.stderr.write(`LinkVault guard skipped: ${error && error.message}\n`);
    }
  }
  const out = render(result, format);
  if (out.stdout) process.stdout.write(out.stdout + '\n');
  if (out.stderr) process.stderr.write(out.stderr + '\n');
  process.exitCode = out.code;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
