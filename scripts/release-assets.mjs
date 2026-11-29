#!/usr/bin/env node
// Packages the release assets for one tag after `npm run check` has rebuilt
// cws-assets/. Used by .github/workflows/release.yml and runnable locally.
//
// Usage: node scripts/release-assets.mjs v2.2.0
// Writes cws-assets/release/linkvault-v<version>.zip, its .sha256, and notes.md.

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function versionFromTag(tag, packageVersion) {
  const m = /^v(\d+\.\d+\.\d+)$/.exec(String(tag));
  if (!m) throw new Error(`Tag "${tag}" must look like v1.2.3.`);
  if (m[1] !== packageVersion) throw new Error(`Tag ${tag} does not match package.json version ${packageVersion}. Bump the version in a reviewed commit, then tag that commit.`);
  return m[1];
}

export function changelogSection(changelog, version) {
  const escaped = version.replace(/\./g, '\\.');
  const heading = new RegExp(`^## \\[${escaped}\\] - (\\d{4}-\\d{2}-\\d{2})\\s*$`, 'm');
  const match = heading.exec(changelog);
  if (!match) throw new Error(`CHANGELOG.md needs a dated "## [${version}] - YYYY-MM-DD" section.`);
  const rest = changelog.slice(match.index + match[0].length);
  const next = rest.search(/^## \[/m);
  const body = (next === -1 ? rest : rest.slice(0, next)).trim();
  if (!body) throw new Error(`CHANGELOG.md section for ${version} is empty.`);
  return { date: match[1], body };
}

export function inspectZip(buffer) {
  const files = unzipSync(new Uint8Array(buffer));
  const manifest = files['manifest.json'];
  if (!manifest) throw new Error('Store ZIP has no manifest.json.');
  return {
    version: JSON.parse(Buffer.from(manifest).toString('utf8')).version,
    hasLicense: Boolean(files.LICENSE),
    hasThirdPartyLicenses: Object.keys(files).some(name => name.startsWith('licenses/')),
  };
}

export const sha256 = buffer => createHash('sha256').update(buffer).digest('hex');

function main() {
  const tag = process.argv[2];
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const version = versionFromTag(tag, pkg.version);
  const { body } = changelogSection(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'), version);

  const srcZip = path.join(root, 'cws-assets/linkvault-cws-upload.zip');
  if (!fs.existsSync(srcZip)) throw new Error('cws-assets/linkvault-cws-upload.zip is missing. Run `npm run check` or `npm run build:cws-assets` first.');
  const zip = fs.readFileSync(srcZip);
  const recorded = fs.readFileSync(`${srcZip}.sha256`, 'utf8').split(/\s+/)[0];
  const digest = sha256(zip);
  if (recorded !== digest) throw new Error('cws-assets ZIP does not match its .sha256 file. Rebuild with `npm run build:cws-assets`.');
  const info = inspectZip(zip);
  if (info.version !== version) throw new Error(`Store ZIP manifest version ${info.version} does not match ${version}.`);
  if (!info.hasLicense || !info.hasThirdPartyLicenses) throw new Error('Store ZIP must include LICENSE and licenses/.');

  const outDir = path.join(root, 'cws-assets/release');
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const name = `linkvault-v${version}.zip`;
  fs.writeFileSync(path.join(outDir, name), zip);
  fs.writeFileSync(path.join(outDir, `${name}.sha256`), `${digest}  ${name}\n`);
  const notes = [
    body,
    '',
    '## Verify this download',
    '',
    '```sh',
    `shasum -a 256 -c ${name}.sha256`,
    `gh attestation verify ${name} --repo TheDataContainers/LinkValult`,
    '```',
    '',
    'The ZIP is the same file submitted to the Chrome Web Store. It was built by the Release workflow from the tagged commit.',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(outDir, 'notes.md'), notes);
  console.log(`Release assets for ${tag}`);
  console.log(`  ${path.relative(root, path.join(outDir, name))}`);
  console.log(`  sha256 ${digest}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error(`release-assets: ${error.message}`); process.exit(1); }
}
