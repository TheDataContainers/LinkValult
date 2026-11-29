import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zipSync, strToU8 } from 'fflate';
import { versionFromTag, changelogSection, inspectZip, sha256 } from './release-assets.mjs';

test('tags must be semver and match package.json', () => {
  assert.equal(versionFromTag('v2.2.0', '2.2.0'), '2.2.0');
  assert.throws(() => versionFromTag('v2.1.0', '2.2.0'), /does not match/);
  assert.throws(() => versionFromTag('2.2.0', '2.2.0'), /must look like/);
  assert.throws(() => versionFromTag('v2.2.0-rc1', '2.2.0'), /must look like/);
});

test('release notes come from the dated changelog section only', () => {
  const log = '# Changelog\n\n## [Unreleased]\n\n## [2.2.0] - 2026-11-29\n\n### Fixed\n- A fix.\n\n## [2.1.0] - 2026-11-28\n\n- Older.\n';
  const { date, body } = changelogSection(log, '2.2.0');
  assert.equal(date, '2026-11-29');
  assert.equal(body, '### Fixed\n- A fix.');
  assert.throws(() => changelogSection('## [2.2.0]\n- undated\n', '2.2.0'), /dated/);
  assert.throws(() => changelogSection(log, '2.3.0'), /needs a dated/);
  assert.throws(() => changelogSection('## [2.2.0] - 2026-11-29\n\n## [2.1.0] - 2026-11-28\n', '2.2.0'), /empty/);
});

test('store ZIP inspection reads version and license files', () => {
  const zip = Buffer.from(zipSync({ 'manifest.json': strToU8('{"version":"2.2.0"}'), LICENSE: strToU8('MIT'), 'licenses/fflate.txt': strToU8('MIT') }));
  assert.deepEqual(inspectZip(zip), { version: '2.2.0', hasLicense: true, hasThirdPartyLicenses: true });
  const bare = Buffer.from(zipSync({ 'manifest.json': strToU8('{"version":"2.2.0"}') }));
  assert.equal(inspectZip(bare).hasLicense, false);
  assert.match(sha256(zip), /^[0-9a-f]{64}$/);
});
