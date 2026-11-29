import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const guard = path.join(root, 'scripts/agent-guard.mjs');

function run(payload, format, env = {}) {
  const res = spawnSync(process.execPath, [guard, ...(format ? [`--format=${format}`] : [])], {
    input: typeof payload === 'string' ? payload : JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, LINKVAULT_AGENT_GUARD: '', ...env },
  });
  return { code: res.status, stdout: res.stdout.trim(), stderr: res.stderr.trim() };
}
const claudeBash = command => ({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: root });
const claudeEdit = (file_path, tool_name = 'Edit') => ({ hook_event_name: 'PreToolUse', tool_name, tool_input: { file_path, old_string: 'a', new_string: 'b' }, cwd: root });
const denied = r => r.code === 2 && /LinkVault guard/.test(r.stderr);
const allowed = r => r.code === 0 && r.stdout === '';

test('Claude: edits to generated output are blocked; source edits pass', () => {
  for (const p of ['extension-dist/popup.js', path.join(root, 'cws-assets/linkvault-cws-upload.zip'), 'dist/index.html', 'smoke-output/a.png', 'node_modules/x/index.js']) {
    assert.ok(denied(run(claudeEdit(p), 'claude')), p);
  }
  assert.ok(denied(run(claudeEdit('extension-dist/manifest.json', 'Write'), 'claude')));
  assert.ok(allowed(run(claudeEdit(path.join(root, 'src/extension/generator.ts')), 'claude')));
  assert.ok(allowed(run(claudeEdit('scripts/export-extension.ts'), 'claude')));
  assert.ok(allowed(run(claudeEdit('/tmp/outside-repo.txt'), 'claude')), 'paths outside the repo are not policed');
});

test('Claude: relative paths resolve against the reported cwd', () => {
  const payload = { ...claudeEdit('../extension-dist/popup.js'), cwd: path.join(root, 'src') };
  assert.ok(denied(run(payload, 'claude')));
});

test('Claude: lockfiles and env files', () => {
  assert.ok(denied(run(claudeEdit('bun.lock', 'Write'), 'claude')));
  assert.ok(denied(run(claudeEdit('yarn.lock', 'Write'), 'claude')));
  assert.ok(allowed(run(claudeEdit('package-lock.json'), 'claude')));
  assert.ok(denied(run(claudeEdit('.env.local', 'Write'), 'claude')));
  assert.ok(allowed(run(claudeEdit('.env.example', 'Write'), 'claude')));
});

test('Claude: reading generated output is fine', () => {
  assert.ok(allowed(run({ tool_name: 'Read', tool_input: { file_path: 'extension-dist/popup.js' }, cwd: root }, 'claude')));
  assert.ok(allowed(run({ tool_name: 'Grep', tool_input: { pattern: 'x', path: 'extension-dist' }, cwd: root }, 'claude')));
});

test('Claude: owner-only and destructive shell commands are blocked', () => {
  const blocked = [
    'git push --force', 'git push -f origin main', 'git push origin +main', 'git push --force-with-lease',
    'npm test && git push --force origin HEAD', 'FOO=1 git push -fu origin x',
    'git push origin :v2.1.0', 'git push origin --delete old-branch', 'git push origin -d v2.1.0',
    'git tag -f v2.1.0', 'git tag -d v2.1.0',
    'git push origin v2.2.0', 'git push --tags', 'git push origin refs/tags/v2.2.0', 'git push --follow-tags origin main',
    'gh release upload v2.1.0 cws-assets/linkvault-cws-upload.zip --clobber', 'gh release create v2.2.0', 'gh release delete v2.1.0',
    'gh repo edit --visibility public --accept-visibility-change-consequences', 'gh repo delete TheDataContainers/LinkValult --yes',
    'gh api -X PATCH repos/TheDataContainers/LinkValult -f private=false', 'gh api --method DELETE repos/o/r/git/refs/tags/v2.1.0',
    'npx chrome-webstore-upload upload --source x.zip', 'npm publish', 'yarn add left-pad', 'pnpm install', 'bun install',
    'git reset --hard HEAD~1', 'git clean -fdx', 'git checkout -- .', 'git restore .', 'git stash drop',
    "sed -i '' 's/a/b/' extension-dist/popup.js", 'echo hi > cws-assets/notes.txt',
  ];
  for (const c of blocked) assert.ok(denied(run(claudeBash(c), 'claude')), c);
});

test('Claude: everyday commands pass', () => {
  const ok = [
    'git status', 'git push', 'git push -u origin shashwatc12/linkvault-launch-handoff', 'git tag v2.2.0-rc1', 'git commit -m "fix: x"',
    'gh pr create --fill', 'gh release view v2.1.0', 'gh release list', 'gh repo view', 'gh api repos/o/r/pulls',
    'gh api -X PATCH repos/o/r/pulls/12 -f title=x', 'npm ci', 'npm run check', 'npm run build:cws-assets', 'npm run clean',
    'git checkout main', 'git restore src/App.tsx', 'git diff > /tmp/x.patch', 'ls extension-dist', 'cat dist/index.html',
    'git log --grep "force"',
  ];
  for (const c of ok) assert.ok(allowed(run(claudeBash(c), 'claude')), c);
});

test('Cursor: JSON permission responses', () => {
  const deny = run({ hook_event_name: 'preToolUse', cursor_version: '3.0', tool_name: 'Shell', tool_input: { command: 'git push -f', working_directory: root }, cwd: root }, 'cursor');
  assert.equal(deny.code, 0);
  assert.equal(JSON.parse(deny.stdout).permission, 'deny');
  assert.match(JSON.parse(deny.stdout).agent_message, /force-push/);
  const write = run({ tool_name: 'Write', tool_input: { file_path: path.join(root, 'extension-dist/popup.js') }, cwd: root }, 'cursor');
  assert.equal(JSON.parse(write.stdout).permission, 'deny');
  const ok = run({ tool_name: 'Shell', tool_input: { command: 'npm run check' }, cwd: root }, 'cursor');
  assert.deepEqual(JSON.parse(ok.stdout), { permission: 'allow' });
});

test('Copilot: camelCase payloads with string toolArgs and apply_patch', () => {
  const rel = run({ sessionId: 's', timestamp: 1, cwd: root, toolName: 'bash', toolArgs: JSON.stringify({ command: 'gh release delete v2.1.0 --yes' }) }, 'copilot');
  assert.equal(rel.code, 0);
  assert.equal(JSON.parse(rel.stdout).permissionDecision, 'deny');
  const patch = '*** Begin Patch\n*** Update File: extension-dist/popup.js\n@@\n-a\n+b\n*** End Patch';
  const ap = run({ cwd: root, toolName: 'apply_patch', toolArgs: { input: patch } }, 'copilot');
  assert.equal(JSON.parse(ap.stdout).permissionDecision, 'deny');
  const ok = run({ cwd: root, toolName: 'edit', toolArgs: { path: path.join(root, 'src/App.tsx') } }, 'copilot');
  assert.deepEqual(ok, { code: 0, stdout: '', stderr: '' });
});

test('Copilot reading .claude/settings.json gets Claude-shaped payloads and exit 2', () => {
  assert.ok(denied(run({ hook_event_name: 'PreToolUse', session_id: 's', cwd: root, tool_name: 'Bash', tool_input: { command: 'git tag -f v2.1.0' } }, 'claude')));
});

test('Format is detected when the flag is missing', () => {
  assert.equal(JSON.parse(run({ toolName: 'bash', toolArgs: { command: 'npm publish' }, cwd: root }).stdout).permissionDecision, 'deny');
  assert.equal(JSON.parse(run({ cursor_version: '3', tool_name: 'Shell', tool_input: { command: 'npm publish' }, cwd: root }).stdout).permission, 'deny');
});

test('Malformed input fails open; the maintainer switch disables the guard', () => {
  assert.ok(allowed(run('not json', 'claude')));
  assert.ok(allowed(run('', 'claude')));
  assert.ok(allowed(run(claudeBash('git push --force'), 'claude', { LINKVAULT_AGENT_GUARD: 'off' })));
});
