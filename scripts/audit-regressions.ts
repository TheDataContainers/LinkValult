// Audit regression unit tests for the web-studio parser/exporters. Browser-level
// regressions for the generated extension live in scripts/design-smoke.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildObsidianVaultEntries,
  canonicalDatePart,
  createObsidianNoteFilename,
  escapeCsvCell,
  formatPostsAsCsv,
  normalizeAttachmentUrl,
  parseCsvToPosts,
  restorePersistedPosts,
  sanitizeSavedPost,
  upsertPosts,
} from '../src/extension/exporters';
import { DEFAULT_EXTENSION_CONFIG, SavedPost } from '../src/extension/types';

const root = process.cwd();
let checks = 0;
const ok = (name: string) => {
  checks += 1;
  console.log(`  ok   ${name}`);
};

function makePost(overrides: Partial<SavedPost>): SavedPost {
  return {
    id: '',
    urn: 'urn:li:activity:7261999999999999999',
    contentHash: '',
    authorName: 'Fixture Author',
    authorHeadline: 'Fixture Headline',
    authorUrl: 'https://www.linkedin.com/in/fixture-author',
    postUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7261999999999999999',
    content: 'Fixture content for regression checks.',
    savedAtLabel: '1w',
    mediaType: 'Text',
    mediaUrls: [],
    hashtags: [],
    extractedAt: '2026-11-12T10:15:00.000Z',
    topics: [],
    intent: 'Update',
    readingStatus: 'unread',
    notes: '',
    readingMinutes: 1,
    ...overrides,
  };
}

// 1. Obsidian ZIP path traversal: hostile extractedAt never reaches an entry name.
const hostileDate = makePost({ extractedAt: '../../../etc/cron.d/x' });
const hostileName = createObsidianNoteFilename(hostileDate, 0);
assert.match(hostileName, /^\d{4}-\d{2}-\d{2}-/);
assert(!hostileName.includes('..') && !hostileName.includes('/') && !hostileName.includes('\\'));
const entries = buildObsidianVaultEntries(
  [hostileDate, makePost({ extractedAt: 'not-a-date' })],
  DEFAULT_EXTENSION_CONFIG,
);
for (const key of Object.keys(entries)) {
  assert(!key.includes('..'), key);
  assert(!key.includes('\\'), key);
  assert(!key.startsWith('/'), key);
  assert(!/[:\u0000-\u001f]/.test(key), key);
}
assert.equal(canonicalDatePart('2026-11-27T10:00:00Z', new Date('2026-01-01T00:00:00Z')), '2026-11-27');
assert.equal(canonicalDatePart('../../../x', new Date('2026-01-02T03:04:05Z')), '2026-01-02');
assert.notEqual(canonicalDatePart('2026-02-30T00:00:00Z', new Date('2026-01-02T00:00:00Z')), '2026-02-30');
ok('Obsidian ZIP entry names reject traversal and canonicalize invalid dates');

// 3. Filename collisions: same author/day, IDs sharing their last 6 digits.
const sameDay = (idDigits: string) =>
  makePost({
    authorName: 'Casey Example',
    extractedAt: '2026-11-12T10:15:00.000Z',
    urn: `urn:li:activity:72610000000${idDigits}`,
    postUrl: `https://www.linkedin.com/feed/update/urn:li:activity:72610000000${idDigits}`,
  });
const twinA = sameDay('001000001');
const twinB = sameDay('002000001'); // same last-6 digits ("000001") as twinA
assert.notEqual(createObsidianNoteFilename(twinA, 0), createObsidianNoteFilename(twinB, 1));
const dupEntries = buildObsidianVaultEntries([twinA, { ...twinA }], DEFAULT_EXTENSION_CONFIG);
const noteNames = Object.keys(dupEntries).filter((k) => k.includes('/posts/'));
assert.equal(noteNames.length, 2);
assert.equal(new Set(noteNames).size, 2);
assert(noteNames.some((n) => /-2\.md$/.test(n)), noteNames.join(', '));
ok('Obsidian filenames disambiguate same-author/day posts and identical IDs');

// 2. Content-hash dedupe never merges records with conflicting identities.
const sharedText = 'Shared opening text for the hash-collision regression fixture post.';
const post1 = makePost({
  authorName: 'Robin Example',
  content: sharedText,
  urn: 'urn:li:activity:7260000000000000001',
  postUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7260000000000000001',
});
const post2 = makePost({
  authorName: 'Robin Example',
  content: sharedText,
  urn: 'urn:li:activity:7260000000000000002',
  postUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7260000000000000002',
});
assert.equal(upsertPosts([post1], [post2]).merged.length, 2);
assert.equal(upsertPosts([], [post1, post2]).merged.length, 2);
// Hash-only reconciliation still merges records that lack any identity.
const noIdCurated = makePost({ urn: '', postUrl: '', authorName: 'Robin Example', content: sharedText, notes: 'curated' });
const noIdFresh = makePost({ urn: '', postUrl: '', authorName: 'Robin Example', content: sharedText });
const hashMerge = upsertPosts([noIdCurated], [noIdFresh]);
assert.equal(hashMerge.merged.length, 1);
assert.equal(hashMerge.merged[0].notes, 'curated');
ok('content-hash dedupe preserves distinct activity IDs but still reconciles ID-less records');

// 6. sanitizeSavedPost coerces wrong types, rejects identity-less records, and upsert counts them.
const coerced = sanitizeSavedPost({
  content: 123,
  authorName: {},
  mediaUrls: 'not-an-array',
  hashtags: 'nope',
  readingStatus: 'weird',
  mediaType: 'GIF',
  topics: 'AI',
  notes: 42,
  extractedAt: 'not a date',
  postUrl: 42,
  urn: null,
});
assert(coerced);
assert.equal(coerced.content, '123');
assert.equal(coerced.authorName, 'LinkedIn Member');
assert.deepEqual(coerced.mediaUrls, []);
assert.deepEqual(coerced.hashtags, []);
assert.equal(coerced.readingStatus, 'unread');
assert.equal(coerced.mediaType, 'Text');
assert.equal(coerced.notes, '42');
assert.match(coerced.extractedAt, /^\d{4}-\d{2}-\d{2}T/);
assert.equal(sanitizeSavedPost({ authorName: 'No identity' }), null);
assert.equal(sanitizeSavedPost('nope'), null);
assert.equal(sanitizeSavedPost([1, 2]), null);
const rejectedUpsert = upsertPosts([], [{ authorName: 'Ghost' } as unknown as SavedPost, post1]);
assert.equal(rejectedUpsert.summary.rejected, 1);
assert.equal(rejectedUpsert.merged.length, 1);
ok('sanitizeSavedPost coerces wrong types; upsert reports a rejected count');

// 9. Attachment URLs keep query and fragment; non-http(s) schemes are dropped.
assert.equal(
  normalizeAttachmentUrl('https://cdn.example.com/doc.pdf?token=abc&x=1#page=3'),
  'https://cdn.example.com/doc.pdf?token=abc&x=1#page=3',
);
assert.equal(normalizeAttachmentUrl('javascript:alert(1)'), '');
assert.equal(normalizeAttachmentUrl('ftp://example.com/file'), '');
ok('attachment URLs preserve query and fragment while rejecting unsafe schemes');

// CSV formula guard: control characters and whitespace before = + - @ are neutralized.
for (const hostile of ['=1+1', '\t+1', '\r-2', '\n@cmd', '  =SUM(A1:A2)', '\u0000=1', '\u007f@cmd']) {
  const cell = escapeCsvCell(hostile);
  const inner = cell.startsWith('"') ? cell.slice(1) : cell;
  assert(inner.startsWith("'"), `${JSON.stringify(hostile)} -> ${JSON.stringify(cell)}`);
}
assert.equal(escapeCsvCell('plain text'), 'plain text');
assert.equal(escapeCsvCell('a=b'), 'a=b');
ok('CSV formula guard covers leading whitespace and control characters');

// Guard round-trip: hostile content survives an export/import cycle intact.
const hostilePost = makePost({
  content: '\r\n=HYPERLINK("https://evil.invalid","x")',
  notes: '\t+1',
});
const roundTrip = parseCsvToPosts(formatPostsAsCsv([hostilePost], DEFAULT_EXTENSION_CONFIG));
assert.equal(roundTrip.length, 1);
assert.equal(roundTrip[0].content, hostilePost.content.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));
assert.equal(roundTrip[0].notes, hostilePost.notes);
ok('CSV guard prefix is stripped symmetrically on import');

// 11. A persisted empty array is honored; samples are a fallback only for invalid state.
assert.deepEqual(restorePersistedPosts('[]', [post1]), []);
assert.equal(restorePersistedPosts('not json', [post1]).length, 1);
assert.equal(restorePersistedPosts(null, [post1]).length, 1);
assert.equal(restorePersistedPosts(JSON.stringify([post1]), []).length, 1);
assert.equal(restorePersistedPosts(JSON.stringify([{ foo: 1 }]), [post1]).length, 1);
ok('vault restore accepts a valid empty array and falls back only when nothing valid is stored');

// 10. Every SQL emitter declares synced_at so the upsert routine matches the DDL.
const landing = fs.readFileSync(path.join(root, 'src/components/LandingPage.tsx'), 'utf8');
assert(/synced_at\s+TIMESTAMPTZ NOT NULL DEFAULT NOW\(\)/.test(landing));
const syncView = fs.readFileSync(path.join(root, 'src/components/SyncSchemaView.tsx'), 'utf8');
assert(/synced_at\s+TIMESTAMPTZ NOT NULL DEFAULT NOW\(\)/.test(syncView));
const generator = fs.readFileSync(path.join(root, 'src/extension/generator.ts'), 'utf8');
assert(generator.includes('synced_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()'));
ok('all SQL emitters declare synced_at used by their upsert routines');

console.log(`audit regressions: ${checks} groups ok`);
