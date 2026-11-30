// Keeps the agent setup consistent across Claude Code, Cursor and GitHub Copilot:
// skills follow the Agent Skills format, Copilot agent mirrors match their
// Claude sources, every hook points at a script that exists, and every repo
// path a skill or agent cites is real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const list = rel => fs.existsSync(path.join(root, rel)) ? fs.readdirSync(path.join(root, rel)) : [];

function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  assert.ok(m, 'file starts with YAML frontmatter');
  const fields = Object.fromEntries(m[1].split('\n').filter(l => /^[a-z-]+:/.test(l)).map(l => {
    const i = l.indexOf(':');
    return [l.slice(0, i), l.slice(i + 1).trim()];
  }));
  return { fields, body: m[2] };
}

function citedPaths(text) {
  return [...text.matchAll(/`((?:src|scripts|docs|\.claude|\.github)\/[^`*\s<>]+|[A-Z_]+\.md)`/g)].map(m => m[1]);
}

const skills = list('.claude/skills').filter(d => fs.statSync(path.join(root, '.claude/skills', d)).isDirectory());
const agents = list('.claude/agents').filter(f => f.endsWith('.md'));

test('skills follow the Agent Skills format', () => {
  assert.ok(skills.length >= 3, 'repo skills exist');
  for (const dir of skills) {
    const { fields, body } = frontmatter(read(`.claude/skills/${dir}/SKILL.md`));
    assert.equal(fields.name, dir, `${dir}: name matches folder`);
    assert.match(fields.name, /^[a-z0-9]+(-[a-z0-9]+)*$/, `${dir}: name is lowercase-hyphenated`);
    assert.ok(fields.name.length <= 64);
    assert.ok(fields.description && fields.description.length <= 1024, `${dir}: description present and at most 1024 chars`);
    assert.ok(body.trim().length > 200, `${dir}: has instructions`);
  }
});

test('every Claude agent has a matching GitHub Copilot agent', () => {
  assert.ok(agents.length >= 3, 'review agents exist');
  for (const file of agents) {
    const name = file.replace(/\.md$/, '');
    const claude = frontmatter(read(`.claude/agents/${file}`));
    const mirror = `.github/agents/${name}.agent.md`;
    assert.ok(fs.existsSync(path.join(root, mirror)), `${mirror} exists`);
    const copilot = frontmatter(read(mirror));
    assert.equal(claude.fields.name, name);
    assert.equal(copilot.fields.name, name);
    assert.equal(copilot.fields.description, claude.fields.description, `${name}: descriptions match`);
    assert.equal(copilot.body, claude.body, `${name}: instructions match`);
  }
});

test('repo paths cited by skills and agents exist', () => {
  const files = [
    ...skills.map(d => `.claude/skills/${d}/SKILL.md`),
    ...agents.map(f => `.claude/agents/${f}`),
  ];
  for (const file of files) {
    for (const cited of citedPaths(read(file))) {
      assert.ok(fs.existsSync(path.join(root, cited)), `${file} cites missing path ${cited}`);
    }
  }
});

test('each agent tool runs the shared guard with its own output format', () => {
  const claude = JSON.parse(read('.claude/settings.json'));
  const claudeCmds = claude.hooks.PreToolUse.flatMap(h => h.hooks.map(x => x.command));
  assert.ok(claudeCmds.some(c => c.includes('scripts/agent-guard.mjs') && c.includes('--format=claude')));
  assert.match(claude.hooks.PreToolUse[0].matcher, /Bash/);
  assert.match(claude.hooks.PreToolUse[0].matcher, /Edit/);

  const cursor = JSON.parse(read('.cursor/hooks.json'));
  assert.ok(cursor.hooks.preToolUse.some(h => h.command.includes('scripts/agent-guard.mjs') && h.command.includes('--format=cursor')));

  const copilot = JSON.parse(read('.github/hooks/guardrails.json'));
  assert.ok(copilot.hooks.preToolUse.some(h => h.bash.includes('scripts/agent-guard.mjs') && h.bash.includes('--format=copilot')));
});

test('hook commands only reference scripts that exist', () => {
  const commands = [
    ...JSON.parse(read('.cursor/hooks.json')).hooks.postToolUse.map(h => h.command),
    ...list('.github/hooks').filter(f => f.endsWith('.json')).flatMap(f => Object.values(JSON.parse(read(`.github/hooks/${f}`)).hooks).flat().map(h => h.bash)),
  ];
  for (const cmd of commands) {
    for (const m of cmd.matchAll(/((?:\.cursor|\.github|\.claude|scripts)\/[\w./-]+)/g)) {
      assert.ok(fs.existsSync(path.join(root, m[1])), `hook references missing ${m[1]}`);
    }
  }
});
