import { strToU8, zipSync } from 'fflate';
import {
  ExtensionConfig,
  ExtractionDiagnostics,
  MediaType,
  PostIntent,
  ReadingStatus,
  SavedPost,
  UpsertSummary,
} from './types';

// Spreadsheet apps skip leading whitespace/control characters before evaluating a formula.
export const CSV_FORMULA_PREFIX = /^(?:[\t\r\n]|[\s\u0000-\u001f\u007f]*[=+\-@])/;
const CSV_FORMULA_GUARD = /^'(?=[\t\r\n]|[\s\u0000-\u001f\u007f]*[=+\-@])/;

export function escapeCsvCell(value: string): string {
  let normalized = String(value || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (CSV_FORMULA_PREFIX.test(normalized)) {
    normalized = `'${normalized}`;
  }
  if (/[",\n]/.test(normalized)) {
    return `"${normalized.replace(/"/g, '""')}"`;
  }
  return normalized;
}

export function safeHttpUrl(rawHref: string): string {
  if (!rawHref) return '';
  try {
    const parsed = new URL(String(rawHref).trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

export function safeDecodeUri(raw: string): string {
  let current = String(raw || '');
  for (let i = 0; i < 3; i += 1) {
    if (!/%[0-9A-Fa-f]{2}/.test(current)) break;
    try {
      const next = decodeURIComponent(current);
      if (next === current) break;
      current = next;
    } catch {
      break;
    }
  }
  return current;
}

/**
 * Unwraps urn:li:fsd_update:(urn:li:activity:123,...) and URL-encoded URNs
 * down to the inner canonical urn:li:(activity|ugcPost|share):<digits>.
 */
export function unwrapLinkedInUrn(raw: string): string {
  if (!raw) return '';
  const decoded = safeDecodeUri(raw);
  const fsdMatch = decoded.match(
    /urn:li:fsd_update:\(\s*(urn:li:(?:activity|ugcPost|share):\d+)/i,
  );
  if (fsdMatch) return fsdMatch[1];

  const innerMatch = decoded.match(/urn:li:(?:activity|ugcPost|share):\d+/i);
  if (innerMatch) return innerMatch[0];

  const slugMatch = decoded.match(/(?:activity|ugcPost|share)[-:\/](\d{10,})/i);
  if (slugMatch) return `urn:li:activity:${slugMatch[1]}`;

  return '';
}

export function extractActivityNumericId(raw: string): string {
  if (!raw) return '';
  const decoded = safeDecodeUri(raw);
  const urnMatch = decoded.match(/urn:li:(?:activity|ugcPost|share):(\d{10,})/i);
  if (urnMatch) return urnMatch[1];
  const slugMatch = decoded.match(/-activity-(\d{10,})/i);
  if (slugMatch) return slugMatch[1];
  return '';
}

/**
 * Resolves an attachment link to an absolute http(s) URL while keeping its query and
 * fragment, which often carry the actual document or file identity.
 */
export function normalizeAttachmentUrl(rawHref: string): string {
  if (!rawHref) return '';
  try {
    const trimmed = String(rawHref).trim();
    if (!trimmed || trimmed === '#') return '';
    const url = new URL(trimmed, 'https://www.linkedin.com');
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : '';
  } catch {
    return '';
  }
}

export function computeContentHash(authorName: string, content: string): string {
  const norm = `${(authorName || '').toLowerCase().trim()}::${(content || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180)}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < norm.length; i += 1) {
    hash ^= norm.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `hash:${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function normalizeCanonicalUrl(rawHref: string): string {
  if (!rawHref) return '';
  try {
    const trimmed = String(rawHref).trim();
    if (!trimmed || /^javascript:/i.test(trimmed) || trimmed === '#') return '';
    const url = trimmed.startsWith('http')
      ? new URL(trimmed)
      : new URL(trimmed, 'https://www.linkedin.com');
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';

    const decodedFull = safeDecodeUri(url.toString());
    const unwrappedUrn = unwrapLinkedInUrn(decodedFull);
    if (
      url.hostname.includes('linkedin.com') &&
      (url.pathname.includes('/feed/update/') ||
        url.pathname.includes('/analytics/post-summary/') ||
        url.pathname.includes('/my-items/')) &&
      unwrappedUrn
    ) {
      return `https://www.linkedin.com/feed/update/${unwrappedUrn}`;
    }

    url.search = '';
    url.hash = '';
    url.pathname = safeDecodeUri(url.pathname).replace(/\/+$/, '') || '/';
    return url.toString();
  } catch {
    return '';
  }
}

export function getPostActivityId(
  post: Pick<SavedPost, 'urn' | 'postUrl'>,
): string {
  return (
    extractActivityNumericId(post.postUrl || '') ||
    extractActivityNumericId(post.urn || '')
  );
}

/**
 * True when two records carry established identities (activity ID or canonical URL)
 * that prove they are different posts. Content-hash matching must never merge these.
 */
export function identitiesConflict(
  a: Pick<SavedPost, 'urn' | 'postUrl'>,
  b: Pick<SavedPost, 'urn' | 'postUrl'>,
): boolean {
  const actA = getPostActivityId(a);
  const actB = getPostActivityId(b);
  if (actA && actB) return actA !== actB;
  const urlA = normalizeCanonicalUrl(a.postUrl || '');
  const urlB = normalizeCanonicalUrl(b.postUrl || '');
  return Boolean(urlA && urlB && urlA !== urlB);
}

const MEDIA_TYPES: MediaType[] = ['Text', 'Article', 'Document', 'Video', 'Image'];
const POST_INTENTS: PostIntent[] = ['Playbook', 'Benchmark', 'Case Study', 'Tooling', 'Opinion', 'Update'];
const READING_STATUSES: ReadingStatus[] = ['unread', 'reading', 'archived'];

function toBoundedText(value: unknown, max: number): string {
  if (typeof value === 'string') return value.slice(0, max);
  if (typeof value === 'number' && Number.isFinite(value)) return String(value).slice(0, max);
  return '';
}

function toBoundedTextList(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => toBoundedText(item, maxLen).trim())
    .filter(Boolean)
    .slice(0, maxItems);
}

function toIsoDate(value: unknown): string {
  const text = toBoundedText(value, 64).trim();
  const time = text ? Date.parse(text) : NaN;
  return Number.isFinite(time) ? new Date(time).toISOString() : new Date().toISOString();
}

/**
 * Validates an untrusted record (import file, storage) into a well-typed SavedPost.
 * Returns null when the record has no usable content or identity.
 */
export function sanitizeSavedPost(raw: unknown): SavedPost | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const content = toBoundedText(r.content, 50000);
  const postUrl = normalizeCanonicalUrl(toBoundedText(r.postUrl, 2048));
  const urn = toBoundedText(r.urn, 300);
  if (!content.trim() && !postUrl && !unwrapLinkedInUrn(urn)) return null;
  const mediaType = toBoundedText(r.mediaType, 20) as MediaType;
  const intent = toBoundedText(r.intent, 20) as PostIntent;
  const readingStatus = toBoundedText(r.readingStatus, 20).toLowerCase() as ReadingStatus;
  const topics = toBoundedTextList(r.topics, 10, 60);
  const minutes = typeof r.readingMinutes === 'number' ? Math.round(r.readingMinutes) : 0;
  const contentHash = toBoundedText(r.contentHash, 80);
  return enrichPostIntelligence({
    id: '',
    urn,
    contentHash: contentHash || undefined,
    authorName: toBoundedText(r.authorName, 300).trim() || 'LinkedIn Member',
    authorHeadline: toBoundedText(r.authorHeadline, 500),
    authorUrl: normalizeCanonicalUrl(toBoundedText(r.authorUrl, 2048)),
    postUrl,
    content,
    savedAtLabel: toBoundedText(r.savedAtLabel, 60) || 'Recently',
    mediaType: MEDIA_TYPES.includes(mediaType) ? mediaType : 'Text',
    mediaUrls: Array.from(
      new Set(toBoundedTextList(r.mediaUrls, 50, 2048).map(normalizeAttachmentUrl).filter(Boolean)),
    ),
    hashtags: toBoundedTextList(r.hashtags, 50, 100),
    extractedAt: toIsoDate(r.extractedAt),
    topics: topics.length ? topics : undefined,
    intent: POST_INTENTS.includes(intent) ? intent : undefined,
    readingStatus: READING_STATUSES.includes(readingStatus) ? readingStatus : 'unread',
    notes: toBoundedText(r.notes, 20000),
    readingMinutes: minutes > 0 && minutes <= 1000 ? minutes : undefined,
  });
}

export function getCanonicalKey(
  post: Pick<SavedPost, 'urn' | 'postUrl' | 'authorName' | 'content' | 'contentHash'>,
): string {
  const activityId = getPostActivityId(post);
  if (activityId) return `activity:${activityId}`;

  const normalizedUrl = normalizeCanonicalUrl(post.postUrl);
  if (normalizedUrl) return normalizedUrl;

  const unwrapped = unwrapLinkedInUrn(post.urn || '');
  if (unwrapped) return unwrapped;

  return post.contentHash || computeContentHash(post.authorName, post.content);
}

const TOPIC_RULES: Array<{ topic: string; pattern: RegExp }> = [
  {
    topic: 'AI & LLMs',
    pattern:
      /\b(?:ai|llm|llms|genai|rag|agentic|agents?|gpt|claude|gemini|openai|anthropic|embeddings?|vector\s*db|fine-?tuning|prompt(?:ing|s)?|inference|transformers?|evals?|information\s+retrieval|bm25|reranking)\b/i,
  },
  {
    topic: 'Engineering',
    pattern:
      /\b(?:engineering|distributed|backend|frontend|typescript|javascript|python|postgres(?:ql)?|database|sql|latency|p99|cache|redis|kafka|kubernetes|docker|api|architecture|chrome\s+extension|manifest\s+v3|browser|security|reliability|outbox)\b/i,
  },
  {
    topic: 'Product & Strategy',
    pattern:
      /\b(?:product|pm|roadmap|activation|retention|onboarding|churn|pmf|pricing|metrics|kpi|kpis|strategy|north\s+star|prd|experimentation|a\/b\s+test|workflow)\b/i,
  },
  {
    topic: 'Design & UX',
    pattern:
      /\b(?:design|ux|ui|figma|typography|accessibility|a11y|tokens?|css|tailwind|layout|wireframe|prototype|checklist)\b/i,
  },
  {
    topic: 'Growth & GTM',
    pattern:
      /\b(?:growth|gtm|b2b|saas|funnel|conversion|seo|distribution|marketing|pipeline|revenue|arr)\b/i,
  },
  {
    topic: 'Career & Leadership',
    pattern:
      /\b(?:career|hiring|interview|leadership|management|staff\s+engineer|principal|mentor(?:ing)?|founder)\b/i,
  },
];

export function classifyPostTopics(content: string, hashtags: string[] = []): string[] {
  const haystack = `${content || ''} ${(hashtags || []).join(' ')}`;
  const matched: string[] = [];
  for (const rule of TOPIC_RULES) {
    if (rule.pattern.test(haystack)) {
      matched.push(rule.topic);
    }
  }
  return matched.length > 0 ? matched.slice(0, 3) : ['General'];
}

export function classifyPostIntent(content: string, mediaUrls: string[] = []): PostIntent {
  const text = content || '';
  if (
    /\b(?:benchmark|recall@\d+|p99|latency|vs\.|outperformed|\+\d+(?:\.\d+)?%|\d+ms|\d+x)\b/i.test(
      text,
    )
  ) {
    return 'Benchmark';
  }
  if (
    /\b(?:checklist|how\s+to|playbook|step-by-step|framework|three\s+changes|guide|template)\b/i.test(
      text,
    ) ||
    /(?:^|\n)\s*1\.\s+/m.test(text)
  ) {
    return 'Playbook';
  }
  if (/\b(?:we\s+cut|how\s+we|postmortem|case\s+study|lessons\s+learned)\b/i.test(text)) {
    return 'Case Study';
  }
  if (
    /\b(?:open-source|github|mit\s+license|manifest\s+v3|extension|cli|sdk|library|repository)\b/i.test(
      text,
    ) ||
    mediaUrls.some((u) => /github\.com|npmjs\.com/i.test(u))
  ) {
    return 'Tooling';
  }
  if (/\b(?:unpopular\s+take|hot\s+take|stop\s+putting|stop\s+doing|contrarian)\b/i.test(text)) {
    return 'Opinion';
  }
  return 'Update';
}

export function estimateReadingMinutes(content: string): number {
  const words = (content || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 220));
}

export function enrichPostIntelligence(post: SavedPost): SavedPost {
  const unwrapped = unwrapLinkedInUrn(post.urn || '') || unwrapLinkedInUrn(post.postUrl || '');
  const normalizedUrl =
    normalizeCanonicalUrl(post.postUrl) ||
    (unwrapped ? `https://www.linkedin.com/feed/update/${unwrapped}` : '');
  const normalizedAuthorUrl = normalizeCanonicalUrl(post.authorUrl);
  const finalUrn = unwrapped || (post.urn && !post.urn.startsWith('urn:li:saved:') ? post.urn : '');
  const contentHash = post.contentHash || computeContentHash(post.authorName, post.content);
  const topics =
    post.topics && post.topics.length > 0
      ? post.topics
      : classifyPostTopics(post.content, post.hashtags);
  const intent = post.intent || classifyPostIntent(post.content, post.mediaUrls);
  const readingStatus: ReadingStatus = post.readingStatus || 'unread';
  const readingMinutes = post.readingMinutes || estimateReadingMinutes(post.content);

  const enriched: SavedPost = {
    ...post,
    urn: finalUrn || contentHash,
    contentHash,
    postUrl: normalizedUrl,
    authorUrl: normalizedAuthorUrl,
    topics,
    intent,
    readingStatus,
    notes: post.notes || '',
    readingMinutes,
  };
  enriched.id = getCanonicalKey(enriched);
  return enriched;
}

export function derivePostTitle(post: SavedPost): string {
  const firstLine = (post.content || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (firstLine) {
    const clean = firstLine.replace(/\s+/g, ' ').trim();
    return clean.length > 72 ? `${clean.slice(0, 69).trimEnd()}...` : clean;
  }
  return `${post.authorName} — ${post.mediaType}`;
}

export function formatPostsAsCsv(posts: SavedPost[], config: ExtensionConfig): string {
  const headers: string[] = ['Author Name'];
  if (config.includeMetadata.authorHeadline) headers.push('Author Headline');
  if (config.includeMetadata.authorUrl) headers.push('Author URL');
  headers.push('Post Content', 'Media Type', 'Topics', 'Intent', 'Reading Status', 'Notes', 'Post URL', 'Activity URN');
  if (config.includeMetadata.savedAge) headers.push('Saved Age');
  if (config.includeMetadata.mediaLinks) headers.push('Attached Links');
  if (config.includeMetadata.hashtags) headers.push('Hashtags');
  headers.push('Extracted At');

  const rows = posts.map((raw) => {
    const post = enrichPostIntelligence(raw);
    const cells: string[] = [post.authorName];
    if (config.includeMetadata.authorHeadline) cells.push(post.authorHeadline);
    if (config.includeMetadata.authorUrl) cells.push(post.authorUrl);
    cells.push(
      post.content,
      post.mediaType,
      (post.topics || []).join('; '),
      post.intent || 'Update',
      post.readingStatus || 'unread',
      post.notes || '',
      post.postUrl,
      post.urn,
    );
    if (config.includeMetadata.savedAge) cells.push(post.savedAtLabel);
    if (config.includeMetadata.mediaLinks) cells.push(post.mediaUrls.join(' | '));
    if (config.includeMetadata.hashtags) cells.push(post.hashtags.join(', '));
    cells.push(post.extractedAt);
    return cells.map(escapeCsvCell).join(',');
  });

  return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function formatPostsAsNotionCsv(posts: SavedPost[], config: ExtensionConfig): string {
  const headers = [
    'Title',
    'Author',
    'Author Headline',
    'Author URL',
    'Media Type',
    'Topics',
    'Intent',
    'Reading Status',
    'Tags',
    'Post URL',
    'Activity URN',
    'Saved Age',
    'Attached Links',
    'Notes',
    'Post Content',
    'Extracted At',
  ];

  const rows = posts.map((raw) => {
    const post = enrichPostIntelligence(raw);
    const cleanTags = config.includeMetadata.hashtags
      ? post.hashtags.map((t) => t.replace(/^#/, '').trim()).filter(Boolean).join(', ')
      : '';
    const cells = [
      derivePostTitle(post),
      post.authorName,
      config.includeMetadata.authorHeadline ? post.authorHeadline : '',
      config.includeMetadata.authorUrl ? post.authorUrl : '',
      post.mediaType,
      (post.topics || []).join(', '),
      post.intent || 'Update',
      post.readingStatus || 'unread',
      cleanTags,
      post.postUrl,
      post.urn,
      config.includeMetadata.savedAge ? post.savedAtLabel : '',
      config.includeMetadata.mediaLinks ? post.mediaUrls.join(', ') : '',
      post.notes || '',
      post.content,
      post.extractedAt,
    ];
    return cells.map(escapeCsvCell).join(',');
  });

  return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function formatPostsAsJson(posts: SavedPost[], config: ExtensionConfig): string {
  const mapped = posts.map((raw) => {
    const post = enrichPostIntelligence(raw);
    const item: Record<string, unknown> = {
      id: getCanonicalKey(post),
      urn: post.urn,
      contentHash: post.contentHash,
      authorName: post.authorName,
      postUrl: post.postUrl,
      content: post.content,
      mediaType: post.mediaType,
      topics: post.topics,
      intent: post.intent,
      readingStatus: post.readingStatus,
      notes: post.notes || '',
      readingMinutes: post.readingMinutes,
      extractedAt: post.extractedAt,
    };
    if (config.includeMetadata.authorHeadline) item.authorHeadline = post.authorHeadline;
    if (config.includeMetadata.authorUrl) item.authorUrl = post.authorUrl;
    if (config.includeMetadata.savedAge) item.savedAtLabel = post.savedAtLabel;
    if (config.includeMetadata.mediaLinks) item.mediaUrls = post.mediaUrls;
    if (config.includeMetadata.hashtags) item.hashtags = post.hashtags;
    return item;
  });

  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      source: 'linkedin.com/my-items/saved-posts',
      schemaVersion: '2.0',
      totalPosts: mapped.length,
      posts: mapped,
    },
    null,
    2,
  );
}

export function formatPostsAsMarkdown(posts: SavedPost[], config: ExtensionConfig): string {
  const exportedDate = new Date().toISOString().split('T')[0];
  const lines: string[] = [
    '---',
    'source: LinkedIn Saved Posts',
    `exported_at: ${exportedDate}`,
    `total_posts: ${posts.length}`,
    '---',
    '',
    `# LinkedIn Saved Posts (${posts.length})`,
    '',
  ];

  posts.forEach((raw, index) => {
    const post = enrichPostIntelligence(raw);
    lines.push(`## ${index + 1}. ${post.authorName}`);
    const metaParts: string[] = [];
    if (config.includeMetadata.authorHeadline && post.authorHeadline) {
      metaParts.push(post.authorHeadline);
    }
    if (config.includeMetadata.savedAge && post.savedAtLabel) {
      metaParts.push(`Saved ${post.savedAtLabel}`);
    }
    metaParts.push(post.mediaType);
    if (post.topics?.length) metaParts.push(post.topics.join(', '));
    if (post.intent) metaParts.push(post.intent);
    lines.push(`*${metaParts.join(' · ')}*`);
    lines.push('');

    lines.push(post.content);
    lines.push('');

    if (post.notes) {
      lines.push(`> **Notes:** ${post.notes}`);
      lines.push('');
    }

    const links: string[] = [];
    if (post.postUrl) links.push(`[View Post](${post.postUrl})`);
    if (config.includeMetadata.authorUrl && post.authorUrl) {
      links.push(`[Author Profile](${post.authorUrl})`);
    }
    if (config.includeMetadata.mediaLinks && post.mediaUrls.length > 0) {
      post.mediaUrls.forEach((url, i) => {
        links.push(`[Attachment ${i + 1}](${url})`);
      });
    }
    if (links.length > 0) {
      lines.push(links.join(' · '));
      lines.push('');
    }

    if (config.includeMetadata.hashtags && post.hashtags.length > 0) {
      lines.push(`Tags: ${post.hashtags.join(' ')}`);
      lines.push('');
    }

    lines.push('---');
    lines.push('');
  });

  return lines.join('\n');
}

export function formatPostsAsAiContextPack(posts: SavedPost[]): string {
  const enriched = posts.map(enrichPostIntelligence);
  const byTopic = new Map<string, SavedPost[]>();
  enriched.forEach((post) => {
    const primaryTopic = (post.topics && post.topics[0]) || 'General';
    const list = byTopic.get(primaryTopic) || [];
    list.push(post);
    byTopic.set(primaryTopic, list);
  });

  const lines: string[] = [
    '# LinkVault AI Knowledge Pack (NotebookLM / Claude / ChatGPT Ready)',
    '',
    `> Generated locally on ${new Date().toISOString().slice(0, 10)} · ${enriched.length} deduplicated source posts`,
    '',
    '## Topic Index',
    '',
  ];

  Array.from(byTopic.entries()).forEach(([topic, group]) => {
    lines.push(`- **${topic}** (${group.length} posts)`);
  });
  lines.push('');

  Array.from(byTopic.entries()).forEach(([topic, group]) => {
    lines.push(`---`, '', `## ${topic}`, '');
    group.forEach((post, idx) => {
      lines.push(
        `### ${idx + 1}. ${derivePostTitle(post)} — ${post.authorName} (${post.mediaType} · ${post.intent})`,
      );
      if (post.postUrl) lines.push(`Source URL: ${post.postUrl}`);
      if (post.authorHeadline) lines.push(`Author Context: ${post.authorHeadline}`);
      lines.push('');
      lines.push(post.content);
      lines.push('');
      if (post.notes) {
        lines.push(`Reader Notes: ${post.notes}`, '');
      }
      if (post.mediaUrls.length > 0) {
        lines.push(`Referenced Links: ${post.mediaUrls.join(' | ')}`, '');
      }
    });
  });

  return lines.join('\n');
}

export function formatPostsAsRagJsonl(posts: SavedPost[]): string {
  return posts
    .map((raw) => {
      const post = enrichPostIntelligence(raw);
      return JSON.stringify({
        id: getCanonicalKey(post),
        text: `${derivePostTitle(post)}\nBy ${post.authorName}${post.authorHeadline ? ` (${post.authorHeadline})` : ''}\n\n${post.content}${post.notes ? `\n\nNotes: ${post.notes}` : ''}`,
        metadata: {
          post_url: post.postUrl,
          activity_urn: post.urn,
          author_name: post.authorName,
          author_url: post.authorUrl,
          media_type: post.mediaType,
          topics: post.topics,
          intent: post.intent,
          reading_status: post.readingStatus,
          hashtags: post.hashtags,
          media_urls: post.mediaUrls,
          extracted_at: post.extractedAt,
        },
      });
    })
    .join('\n');
}

function escapeYamlString(value: string): string {
  return `"${String(value || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ')}"`;
}

export function formatPostAsObsidianMarkdown(postInput: SavedPost, config: ExtensionConfig): string {
  const post = enrichPostIntelligence(postInput);
  const title = derivePostTitle(post);
  const cleanTags = config.includeMetadata.hashtags
    ? post.hashtags.map((t) => t.replace(/^#/, '').trim()).filter(Boolean)
    : [];

  const lines: string[] = [
    '---',
    `title: ${escapeYamlString(title)}`,
    `author: ${escapeYamlString(`[[${post.authorName}]]`)}`,
    ...(config.includeMetadata.authorHeadline && post.authorHeadline
      ? [`author_headline: ${escapeYamlString(post.authorHeadline)}`]
      : []),
    ...(config.includeMetadata.authorUrl && post.authorUrl
      ? [`author_url: ${escapeYamlString(post.authorUrl)}`]
      : []),
    ...(post.postUrl ? [`source_url: ${escapeYamlString(post.postUrl)}`] : []),
    ...(post.urn ? [`activity_urn: ${escapeYamlString(post.urn)}`] : []),
    `media_type: ${escapeYamlString(post.mediaType)}`,
    `intent: ${escapeYamlString(post.intent || 'Update')}`,
    `reading_status: ${escapeYamlString(post.readingStatus || 'unread')}`,
    ...(config.includeMetadata.savedAge && post.savedAtLabel
      ? [`saved_age: ${escapeYamlString(post.savedAtLabel)}`]
      : []),
    `extracted_at: ${escapeYamlString(post.extractedAt)}`,
  ];

  if (post.topics && post.topics.length > 0) {
    lines.push('topics:');
    post.topics.forEach((topic) => lines.push(`  - ${escapeYamlString(topic)}`));
  }

  if (cleanTags.length > 0) {
    lines.push('tags:');
    cleanTags.forEach((tag) => lines.push(`  - ${tag}`));
  }
  lines.push('---', '');

  lines.push(`# ${title}`, '');
  lines.push(
    `**Author:** [[${post.authorName}]]${config.includeMetadata.authorHeadline && post.authorHeadline ? ` — ${post.authorHeadline}` : ''}`,
  );
  if (post.topics && post.topics.length > 0) {
    lines.push(`**Topics:** ${post.topics.map((t) => `[[${t}]]`).join(' · ')}`);
  }
  lines.push('');
  lines.push(post.content);
  lines.push('');

  if (post.notes) {
    lines.push('## Notes', '', post.notes, '');
  }

  const links: string[] = [];
  if (post.postUrl) links.push(`- [Original LinkedIn Post](${post.postUrl})`);
  if (config.includeMetadata.authorUrl && post.authorUrl) {
    links.push(`- [Author Profile](${post.authorUrl})`);
  }
  if (config.includeMetadata.mediaLinks && post.mediaUrls.length > 0) {
    post.mediaUrls.forEach((url, idx) => links.push(`- [Attachment ${idx + 1}](${url})`));
  }
  if (links.length > 0) {
    lines.push('## Links', ...links, '');
  }

  return lines.join('\n');
}

/** Returns a real calendar date as YYYY-MM-DD, or today's date for anything else. */
export function canonicalDatePart(raw: unknown, now: Date = new Date()): string {
  const text = typeof raw === 'string' ? raw.trim() : '';
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/);
  if (match) {
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    const iso = Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : '';
    if (iso === `${match[1]}-${match[2]}-${match[3]}`) return iso;
  }
  return now.toISOString().slice(0, 10);
}

/** Rejects ZIP entry names that could escape the archive root when extracted. */
export function assertSafeZipEntryName(entry: string): string {
  const segments = entry.split('/');
  if (
    !entry ||
    entry.startsWith('/') ||
    /[\\:\u0000-\u001f\u007f]/.test(entry) ||
    segments.some((segment) => !segment || segment === '.' || segment === '..')
  ) {
    throw new Error(`Unsafe ZIP entry name: ${JSON.stringify(entry)}`);
  }
  return entry;
}

export function createObsidianNoteFilename(post: SavedPost, index: number): string {
  const datePart = canonicalDatePart(post.extractedAt);
  const authorSlug = String(post.authorName || 'linkedin-member')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const activityId = getPostActivityId(post);
  const hashHex = String(post.contentHash || '').replace(/^hash:/, '').replace(/[^0-9a-z]/gi, '').slice(0, 16);
  const suffix = activityId || hashHex || String(index + 1).padStart(3, '0');
  return `${datePart}-${authorSlug || 'post'}-${suffix}.md`;
}

/** Builds every Obsidian vault entry; duplicate filenames get an explicit -2, -3 suffix. */
export function buildObsidianVaultEntries(
  posts: SavedPost[],
  config: ExtensionConfig,
): Record<string, string> {
  const entries: Record<string, string> = {};
  const used = new Set<string>();
  const indexLines = [
    '# LinkVault Obsidian Knowledge Base',
    '',
    `Exported ${posts.length} deduplicated LinkedIn saved posts on ${new Date().toISOString().slice(0, 10)}.`,
    '',
    '## Notes',
    '',
  ];

  posts.forEach((raw, index) => {
    const post = enrichPostIntelligence(raw);
    const base = createObsidianNoteFilename(post, index).replace(/\.md$/, '');
    let filename = `${base}.md`;
    for (let n = 2; used.has(filename.toLowerCase()); n += 1) filename = `${base}-${n}.md`;
    used.add(filename.toLowerCase());
    entries[assertSafeZipEntryName(`linkvault-obsidian-vault/posts/${filename}`)] =
      formatPostAsObsidianMarkdown(post, config);
    indexLines.push(
      `- [[posts/${filename.replace(/\.md$/, '')}|${derivePostTitle(post)}]] — [[${post.authorName}]] (${post.mediaType})`,
    );
  });

  entries[assertSafeZipEntryName('linkvault-obsidian-vault/README.md')] = indexLines.join('\n');
  return entries;
}

export async function downloadObsidianVaultZip(
  posts: SavedPost[],
  config: ExtensionConfig,
): Promise<void> {
  if (!posts.length) return;
  const files: Record<string, Uint8Array> = {};
  Object.entries(buildObsidianVaultEntries(posts, config)).forEach(([name, body]) => {
    files[name] = strToU8(body);
  });
  const zipped = zipSync(files, { level: 6 });
  const blob = new Blob([zipped.slice().buffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${config.filenamePrefix.trim() || 'linkedin-saved-posts'}-obsidian-vault.zip`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function downloadTextFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export type ExtendedExportFormat =
  | 'csv'
  | 'json'
  | 'markdown'
  | 'notion-csv'
  | 'ai-context'
  | 'rag-jsonl';

export function exportPostsWithConfig(
  posts: SavedPost[],
  config: ExtensionConfig,
  overrideFormat?: ExtendedExportFormat,
) {
  const format = overrideFormat ?? config.defaultFormat;
  const dateStamp = new Date().toISOString().slice(0, 10);
  const prefix = config.filenamePrefix.trim() || 'linkedin-saved-posts';

  if (format === 'notion-csv') {
    downloadTextFile(
      formatPostsAsNotionCsv(posts, config),
      `${prefix}-notion-${dateStamp}.csv`,
      'text/csv;charset=utf-8;',
    );
  } else if (format === 'ai-context') {
    downloadTextFile(
      formatPostsAsAiContextPack(posts),
      `${prefix}-ai-context-${dateStamp}.md`,
      'text/markdown;charset=utf-8;',
    );
  } else if (format === 'rag-jsonl') {
    downloadTextFile(
      formatPostsAsRagJsonl(posts),
      `${prefix}-rag-chunks-${dateStamp}.jsonl`,
      'application/x-ndjson;charset=utf-8;',
    );
  } else if (format === 'csv') {
    downloadTextFile(
      formatPostsAsCsv(posts, config),
      `${prefix}-${dateStamp}.csv`,
      'text/csv;charset=utf-8;',
    );
  } else if (format === 'json') {
    downloadTextFile(
      formatPostsAsJson(posts, config),
      `${prefix}-${dateStamp}.json`,
      'application/json;charset=utf-8;',
    );
  } else {
    downloadTextFile(
      formatPostsAsMarkdown(posts, config),
      `${prefix}-${dateStamp}.md`,
      'text/markdown;charset=utf-8;',
    );
  }
}

/**
 * 4-layer idempotent upsert:
 * 1) Cross-indexes numeric Activity ID, normalized Post URL, unwrapped URN, and deterministic contentHash.
 * 2) Upgrades previously URL-less records when a later scan/import resolves their canonical Post URL.
 * 3) Preserves user curation metadata (notes, readingStatus, custom topics).
 */
export function upsertPosts(
  existing: SavedPost[],
  incoming: SavedPost[],
  options: { earlyExitOnKnown?: boolean } = {},
): { merged: SavedPost[]; summary: UpsertSummary } {
  const byKey = new Map<string, SavedPost>();
  const activityToKey = new Map<string, string>();
  const urlToKey = new Map<string, string>();
  const urnToKey = new Map<string, string>();
  const hashToKeys = new Map<string, string[]>();

  const registerIndices = (key: string, post: SavedPost) => {
    const actId = getPostActivityId(post);
    if (actId) activityToKey.set(actId, key);
    if (post.postUrl) urlToKey.set(post.postUrl, key);
    const unwrapped = unwrapLinkedInUrn(post.urn || '');
    if (unwrapped) urnToKey.set(unwrapped, key);
    const hash = post.contentHash || computeContentHash(post.authorName, post.content);
    const keys = hashToKeys.get(hash) || [];
    if (!keys.includes(key)) keys.push(key);
    hashToKeys.set(hash, keys);
  };

  // A content hash only reconciles a record with one that lacks a conflicting identity.
  const findHashMatch = (hash: string, post: SavedPost) =>
    (hashToKeys.get(hash) || []).find((k) => {
      const candidate = byKey.get(k);
      return Boolean(candidate) && !identitiesConflict(candidate!, post);
    });

  let rejected = 0;
  const sanitizedExisting = existing
    .map((raw) => sanitizeSavedPost(raw))
    .filter((post): post is SavedPost => Boolean(post));
  const sanitizedIncoming: SavedPost[] = [];
  incoming.forEach((raw) => {
    const post = sanitizeSavedPost(raw);
    if (post) sanitizedIncoming.push(post);
    else rejected += 1;
  });

  sanitizedExisting.forEach((post) => {
    const key = getCanonicalKey(post);
    byKey.set(key, post);
    registerIndices(key, post);
  });

  let inserted = 0;
  let updated = 0;
  let skippedDuplicates = 0;
  let upgradedUrlLess = 0;
  let stoppedEarly = false;
  let stoppedAtUrl: string | undefined;

  const incomingSeen = new Set<string>();
  const incomingByHash = new Map<string, SavedPost[]>();

  for (const normalizedPost of sanitizedIncoming) {
    const actId = getPostActivityId(normalizedPost);
    const key = getCanonicalKey(normalizedPost);
    const hash =
      normalizedPost.contentHash ||
      computeContentHash(normalizedPost.authorName, normalizedPost.content);
    const unwrapped = unwrapLinkedInUrn(normalizedPost.urn || '');

    const batchDup =
      incomingSeen.has(key) ||
      (actId && incomingSeen.has(`act:${actId}`)) ||
      (normalizedPost.postUrl && incomingSeen.has(normalizedPost.postUrl)) ||
      (unwrapped && incomingSeen.has(unwrapped)) ||
      (incomingByHash.get(hash) || []).some((seen) => !identitiesConflict(seen, normalizedPost));

    if (batchDup) {
      skippedDuplicates += 1;
      continue;
    }

    incomingSeen.add(key);
    if (actId) incomingSeen.add(`act:${actId}`);
    if (normalizedPost.postUrl) incomingSeen.add(normalizedPost.postUrl);
    if (unwrapped) incomingSeen.add(unwrapped);
    incomingByHash.set(hash, [...(incomingByHash.get(hash) || []), normalizedPost]);

    const existingKey =
      (byKey.has(key) ? key : undefined) ||
      (actId ? activityToKey.get(actId) : undefined) ||
      (normalizedPost.postUrl ? urlToKey.get(normalizedPost.postUrl) : undefined) ||
      (unwrapped ? urnToKey.get(unwrapped) : undefined) ||
      findHashMatch(hash, normalizedPost);

    if (existingKey) {
      if (options.earlyExitOnKnown) {
        stoppedEarly = true;
        stoppedAtUrl = normalizedPost.postUrl || normalizedPost.urn;
        break;
      }
      const prev = byKey.get(existingKey)!;
      const wasUrlLessUpgrade = !prev.postUrl && Boolean(normalizedPost.postUrl);
      if (wasUrlLessUpgrade) upgradedUrlLess += 1;

      const mergedPost = enrichPostIntelligence({
        ...prev,
        ...normalizedPost,
        postUrl: normalizedPost.postUrl || prev.postUrl,
        urn:
          normalizedPost.urn && !normalizedPost.urn.startsWith('hash:')
            ? normalizedPost.urn
            : prev.urn,
        authorHeadline: normalizedPost.authorHeadline || prev.authorHeadline,
        authorUrl: normalizedPost.authorUrl || prev.authorUrl,
        mediaUrls:
          normalizedPost.mediaUrls.length > 0 ? normalizedPost.mediaUrls : prev.mediaUrls,
        hashtags: normalizedPost.hashtags.length > 0 ? normalizedPost.hashtags : prev.hashtags,
        notes: prev.notes || normalizedPost.notes || '',
        readingStatus: prev.readingStatus || normalizedPost.readingStatus || 'unread',
        topics: prev.topics?.length ? prev.topics : normalizedPost.topics,
      });

      const finalKey = getCanonicalKey(mergedPost);
      if (finalKey !== existingKey) {
        byKey.delete(existingKey);
      }
      byKey.set(finalKey, mergedPost);
      registerIndices(finalKey, mergedPost);
      updated += 1;
    } else {
      byKey.set(key, normalizedPost);
      registerIndices(key, normalizedPost);
      inserted += 1;
    }
  }

  return {
    merged: Array.from(byKey.values()),
    summary: {
      totalIncoming: incoming.length,
      inserted,
      updated,
      skippedDuplicates,
      upgradedUrlLess,
      stoppedEarly,
      stoppedAtUrl,
      rejected,
    },
  };
}

/**
 * Restores the persisted web-studio vault. A valid empty array is the user's choice and
 * stays empty; the fallback is used only when nothing valid is stored.
 */
export function restorePersistedPosts(saved: string | null, fallback: SavedPost[]): SavedPost[] {
  if (saved === null) return fallback;
  try {
    const parsed: unknown = JSON.parse(saved);
    if (!Array.isArray(parsed)) return fallback;
    if (parsed.length === 0) return [];
    const { merged } = upsertPosts([], parsed as SavedPost[], { earlyExitOnKnown: false });
    return merged.length ? merged : fallback;
  } catch {
    return fallback;
  }
}

function parseCsvRows(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function parseCsvToPosts(csvText: string): SavedPost[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const idxOfAny = (...names: string[]) => {
    for (const name of names) {
      const idx = headers.indexOf(name.toLowerCase());
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const iAuthor = idxOfAny('author name', 'author');
  const iHeadline = idxOfAny('author headline');
  const iAuthorUrl = idxOfAny('author url');
  const iContent = idxOfAny('post content', 'content');
  const iMedia = idxOfAny('media type');
  const iTopics = idxOfAny('topics');
  const iIntent = idxOfAny('intent');
  const iStatus = idxOfAny('reading status', 'status');
  const iNotes = idxOfAny('notes');
  const iPostUrl = idxOfAny('post url', 'url', 'source_url');
  const iUrn = idxOfAny('activity urn', 'urn');
  const iAge = idxOfAny('saved age');
  const iLinks = idxOfAny('attached links');
  const iTags = idxOfAny('hashtags', 'tags');
  const iExtractedAt = idxOfAny('extracted at');

  const posts: SavedPost[] = [];
  for (let r = 1; r < rows.length; r += 1) {
    const cols = rows[r].map((c) => c.replace(CSV_FORMULA_GUARD, ''));
    if (!cols.length || cols.every((c) => !c.trim())) continue;

    const rawPostUrl = iPostUrl >= 0 ? cols[iPostUrl] || '' : '';
    const rawUrn = iUrn >= 0 ? cols[iUrn] || '' : '';
    const content = iContent >= 0 ? cols[iContent] || '' : '';
    if (!content && !rawPostUrl && !rawUrn) continue;

    const unwrappedUrn = unwrapLinkedInUrn(rawUrn) || unwrapLinkedInUrn(rawPostUrl);
    const postUrl =
      normalizeCanonicalUrl(rawPostUrl) ||
      (unwrappedUrn ? `https://www.linkedin.com/feed/update/${unwrappedUrn}` : '');
    const authorName = (iAuthor >= 0 ? cols[iAuthor] : '') || 'LinkedIn Member';
    const mediaRaw = ((iMedia >= 0 ? cols[iMedia] : '') || 'Text') as MediaType;
    const validMedia: MediaType = ['Text', 'Image', 'Video', 'Document', 'Article'].includes(
      mediaRaw,
    )
      ? mediaRaw
      : 'Text';
    const rawLinks = iLinks >= 0 ? cols[iLinks] || '' : '';
    const rawTags = iTags >= 0 ? cols[iTags] || '' : '';
    const rawTopics = iTopics >= 0 ? cols[iTopics] || '' : '';
    const rawStatus = ((iStatus >= 0 ? cols[iStatus] : '') || '').toLowerCase();
    const readingStatus: ReadingStatus =
      rawStatus === 'reading' || rawStatus === 'archived' ? rawStatus : 'unread';

    posts.push(
      enrichPostIntelligence({
        id: postUrl || unwrappedUrn || computeContentHash(authorName, content),
        urn: unwrappedUrn || rawUrn,
        authorName,
        authorHeadline: iHeadline >= 0 ? cols[iHeadline] || '' : '',
        authorUrl: normalizeCanonicalUrl(iAuthorUrl >= 0 ? cols[iAuthorUrl] || '' : ''),
        postUrl,
        content,
        savedAtLabel: (iAge >= 0 ? cols[iAge] : '') || 'Recently',
        mediaType: validMedia,
        mediaUrls: rawLinks
          ? rawLinks
              .split(/\s*\|\s*|\s*,\s*/)
              .map((s) => s.trim())
              .filter(Boolean)
          : [],
        hashtags: rawTags
          ? rawTags
              .split(',')
              .map((s) => {
                const t = s.trim();
                return t && !t.startsWith('#') ? `#${t}` : t;
              })
              .filter(Boolean)
          : [],
        topics: rawTopics
          ? rawTopics
              .split(/[;,]/)
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined,
        intent: iIntent >= 0 && cols[iIntent] ? (cols[iIntent] as PostIntent) : undefined,
        readingStatus,
        notes: iNotes >= 0 ? cols[iNotes] || '' : '',
        extractedAt: (iExtractedAt >= 0 ? cols[iExtractedAt] : '') || new Date().toISOString(),
      }),
    );
  }
  return posts;
}

function cleanText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\u200B/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractVisibleText(el: Element | null, preserveNewlines = false): string {
  if (!el) return '';
  const clone = el.cloneNode(true) as Element;
  clone
    .querySelectorAll(
      '.visually-hidden, [aria-hidden="false"].visually-hidden, button.reusable-search__see-more-link, button.feed-shared-inline-show-more-text__see-more-less-toggle, button[aria-label*="see more" i]',
    )
    .forEach((node) => node.remove());

  if (preserveNewlines) {
    clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    clone.querySelectorAll('p, div, li').forEach((block) => {
      if (block.childNodes.length > 0) {
        block.appendChild(document.createTextNode('\n'));
      }
    });
  }

  return cleanText(clone.textContent || '');
}

function isIgnoredUiLabel(raw: string): boolean {
  const t = cleanText(raw);
  if (!t) return true;
  return (
    /^(?:Feed post|Promoted|Suggested|Sponsored|Reposted|Follow|Following|Connect|Message|See more|(?:…|\.\.\.)\s*see more|Like|Comment|Repost|Send|Save|Saved|More|Dismiss|Anyone on or off LinkedIn|Visible to anyone.*)$/i.test(
      t,
    ) ||
    /^[•·\s]*(?:1st|2nd|3rd\+?)$/i.test(t) ||
    /^\d+\s*(?:m|min|h|hr|d|w|wk|mo|yr|y)\b(?:\s*[•·].*)?$/i.test(t) ||
    /^\d[\d,.]*\s+followers?$/i.test(t) ||
    /\balso follow these people\b/i.test(t)
  );
}

function cleanAuthorName(raw: string): string {
  const lines = cleanText(raw)
    .split('\n')
    .map((line) =>
      line
        .replace(/\s*[•·]\s*(?:1st|2nd|3rd\+?|Following|You).*$/i, '')
        .replace(/\s+View\s+.+?profile$/i, '')
        .replace(/\s+(?:Follow|Following|Connect)$/i, '')
        .trim(),
    )
    .filter((line) => line && !isIgnoredUiLabel(line));
  return lines[0] || '';
}

function parseAriaOrAltName(raw: string): string {
  if (!raw) return '';
  const cleaned = cleanText(raw)
    .replace(/^View\s+/i, '')
    .replace(/['’]s\s+profile$/i, '')
    .replace(/^Photo\s+of\s+/i, '')
    .replace(/\s+graphic\s+link$/i, '')
    .replace(/\s+profile$/i, '')
    .trim();
  return cleanAuthorName(cleaned);
}

function extractAuthorTextFromElement(el: Element | null): string {
  if (!el) return '';
  const clone = el.cloneNode(true) as Element;
  clone
    .querySelectorAll(
      '.visually-hidden, button, .update-components-actor__description, .update-components-actor__subtitle, .update-components-actor__sub-description, .update-components-actor__supplementary-actor-info, [class*="supplementary"], [class*="sub-description"]',
    )
    .forEach((node) => node.remove());

  const hiddenAriaSpan = Array.from(clone.querySelectorAll('span[aria-hidden="true"]'))
    .map((node) => cleanAuthorName(extractVisibleText(node, true)))
    .find((txt) => Boolean(txt));
  if (hiddenAriaSpan) return hiddenAriaSpan;

  return cleanAuthorName(extractVisibleText(clone, true));
}

function isPlayerControlText(raw: string): boolean {
  const t = cleanText(raw);
  if (!t) return false;
  return /Play\s*Skip Backward|Skip Backward\s*Skip Forward|Current Time\s*\d|Remaining Time\s*-?\d|Playback Speed\s*1x|Loaded:\s*\d+%|Stream Type\s*LIVE/i.test(
    t,
  );
}

function isRecommendationCard(el: Element): boolean {
  const text = cleanText(el.textContent || '');
  const hasCommentary = Boolean(
    el.querySelector(
      '.entity-result__content-summary, .update-components-text, .update-components-update-v2__commentary, .feed-shared-update-v2__commentary, .feed-shared-update-v2__description',
    ),
  );
  const hasPostPermalink = Boolean(
    el.querySelector('a[href*="/feed/update/"], a[href*="/posts/"], a[href*="/pulse/"]'),
  );
  if (
    /\balso follow these people\b|\badd to your feed\b|\bpeople you may know\b|\bpages people also viewed\b/i.test(
      text,
    ) &&
    !hasCommentary
  ) {
    return true;
  }
  if (
    el.querySelector('.feed-shared-carousel, .artdeco-carousel, [data-view-name*="follow" i]') &&
    !hasCommentary &&
    !hasPostPermalink
  ) {
    return true;
  }
  return false;
}

function extractActivityUrn(card: Element): { urn: string; wasDecoded: boolean } {
  const urnAttrs = [
    'data-chameleon-result-urn',
    'data-urn',
    'data-entity-urn',
    'data-id',
    'data-view-tracking-scope',
    'componentkey',
  ];
  for (const attr of urnAttrs) {
    const direct = card.getAttribute(attr);
    if (direct) {
      const unwrapped = unwrapLinkedInUrn(direct);
      if (unwrapped) return { urn: unwrapped, wasDecoded: /%3A|fsd_update/i.test(direct) };
    }
    const nested = card.querySelector(`[${attr}]`);
    const nestedVal = nested?.getAttribute(attr) || '';
    if (nestedVal) {
      const unwrapped = unwrapLinkedInUrn(nestedVal);
      if (unwrapped) return { urn: unwrapped, wasDecoded: /%3A|fsd_update/i.test(nestedVal) };
    }
  }

  const links = Array.from(card.querySelectorAll('a[href]'));
  for (const link of links) {
    const href = link.getAttribute('href') || '';
    const unwrapped = unwrapLinkedInUrn(href);
    if (unwrapped) return { urn: unwrapped, wasDecoded: /%3A|fsd_update/i.test(href) };
  }

  const html = card.innerHTML || '';
  const unwrappedHtml = unwrapLinkedInUrn(html);
  if (unwrappedHtml) {
    return { urn: unwrappedHtml, wasDecoded: /%3A|fsd_update/i.test(html) };
  }
  return { urn: '', wasDecoded: false };
}

function isLikelyPostPermalink(href: string): boolean {
  if (!href) return false;
  const decoded = safeDecodeUri(href);
  if (
    /linkedin\.com\/(?:in|company|school|showcase|jobs|learning)\//i.test(decoded) ||
    /\/feed\/hashtag\//i.test(decoded) ||
    /\/my-items\//i.test(decoded) ||
    /\/preload\//i.test(decoded) ||
    /^javascript:/i.test(decoded) ||
    decoded === '#'
  ) {
    return false;
  }
  return (
    /\/feed\/update\//i.test(decoded) ||
    /\/posts\//i.test(decoded) ||
    /\/pulse\//i.test(decoded) ||
    /\/analytics\/post-summary\//i.test(decoded) ||
    /urn:li:(?:activity|ugcPost|share|fsd_update)/i.test(decoded)
  );
}

function extractHashtags(card: Element, text: string): string[] {
  const fromText = text.match(/#[A-Za-z0-9_]+/g) || [];
  const fromLinks = Array.from(card.querySelectorAll('a[href*="/feed/hashtag/"]'))
    .map((a) => cleanText(a.textContent || ''))
    .filter((t) => t.startsWith('#'));
  return Array.from(new Set([...fromText, ...fromLinks]));
}

/**
 * Zero-reflow media detector (no getBoundingClientRect).
 * Strict priority: Video -> Document -> Article (preview-card scoped) -> Post Image -> Text.
 */
function detectMediaType(card: Element): MediaType {
  // 1. Video (includes lazy-hydrated posters, wrappers, play overlays, and duration badges)
  if (
    card.querySelector(
      'video, .vjs-tech, .vjs-poster, [data-test-video-player], .update-components-linkedin-video, .feed-shared-linkedin-video, .feed-shared-external-video, .update-components-video, .entity-result__embedded-object-image--video, [data-view-name*="video" i], [data-urn*="video" i], a[href*="/video/"], button[aria-label*="play" i], [aria-label*="video" i], [class*="video-duration"]',
    )
  ) {
    return 'Video';
  }

  // 2. Document / Carousel / PDF
  if (
    card.querySelector(
      '.ssplayer-carousel, .ssplayer-presentation, iframe[src*="slideshare"], iframe[src*="document"], [data-test-document-container], .document-s-container, .update-components-document, .feed-shared-document, [data-view-name*="document" i], a[href*="/document/"], [aria-label*="document" i]',
    )
  ) {
    return 'Document';
  }

  // 3. Article (strictly scoped to article/embedded preview containers — never inline body lnkd.in links)
  if (
    card.querySelector(
      '.entity-result__embedded-object-title, .update-components-article, .feed-shared-article, .update-components-entity, .entity-result__content-embedded-object, [data-view-name*="article" i], [data-view-name*="external" i], a[href*="/pulse/"]',
    )
  ) {
    return 'Article';
  }

  const commentarySelector =
    '.entity-result__content-summary, .update-components-text, .update-components-update-v2__commentary, .feed-shared-update-v2__commentary, .feed-shared-update-v2__description, .feed-shared-text';
  const previewContainerSelector =
    '.update-components-article, .feed-shared-article, .update-components-entity, .entity-result__content-embedded-object, .entity-result__embedded-object, [data-view-name*="article" i], [data-view-name*="external" i], [class*="embedded-object"]';

  const previewLinks = Array.from(
    card.querySelectorAll('a[href*="lnkd.in/"], a[href^="http"]:not([href*="linkedin.com"])'),
  ).filter((a) => Boolean(a.closest(previewContainerSelector)) && !a.closest(commentarySelector));
  if (previewLinks.length > 0) {
    return 'Article';
  }

  // 4. Image (strict post-media container or explicit large non-avatar image attributes/naturalWidth)
  const explicitMediaContainerSelector =
    '.entity-result__embedded-object-image, .update-components-image, .feed-shared-image, [data-view-name*="image" i]';

  const candidateImages = Array.from(card.querySelectorAll('img')).filter((img) => {
    if (
      img.closest(
        '.entity-result__content-actor, .update-components-actor__container, .update-components-actor, .presence-entity, [data-view-name*="actor" i], a[href*="/in/"], a[href*="/company/"], .feed-shared-social-action-bar, .social-details-social-counts, .social-details-social-activity, button, nav',
      )
    ) {
      return false;
    }

    const cls = img.getAttribute('class') || '';
    if (/EntityPhoto-circle|avatar|presence-entity__image|reactions|emoji|icon/i.test(cls)) {
      return false;
    }

    const src = img.getAttribute('src') || img.getAttribute('data-delayed-url') || '';
    if (/profile-displayphoto|company-logo|reactions|aero-v1\/sc\/h\/|\.svg(?:\?|$)|emoji|16x16|24x24|48x48/i.test(src)) {
      return false;
    }

    const attrW = Number(img.getAttribute('width') || 0);
    const natW = (img as HTMLImageElement).naturalWidth || 0;
    const inMediaContainer = Boolean(img.closest(explicitMediaContainerSelector));

    if (inMediaContainer) {
      return (attrW === 0 && natW === 0) || attrW > 64 || natW > 64;
    }
    return attrW > 96 || natW > 96;
  });

  if (candidateImages.length > 0) return 'Image';
  return 'Text';
}

export function parseLinkedInSavedPostsHtmlWithDiagnostics(html: string): {
  posts: SavedPost[];
  diagnostics: ExtractionDiagnostics;
} {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const root = doc.querySelector('main') || doc.body;

  const cardSelectors = [
    'li.reusable-search__result-container',
    '.scaffold-finite-scroll__content ul > li',
    'div[data-view-name="search-entity-result-universal-template"]',
    '[data-chameleon-result-urn]',
    '.entity-result',
    '.feed-shared-update-v2',
    'div[role="listitem"]',
  ];

  const candidates = new Set<Element>();
  for (const selector of cardSelectors) {
    const found = Array.from(root.querySelectorAll(selector));
    if (found.length > 0) {
      found.forEach((node) => {
        const outerLi = node.closest(
          'li.reusable-search__result-container, .scaffold-finite-scroll__content ul > li, div[role="listitem"]',
        );
        candidates.add(outerLi || node);
      });
    }
  }

  if (candidates.size === 0) {
    const postLinks = Array.from(
      root.querySelectorAll(
        'a[href*="/feed/update/"], a[href*="/posts/"], a[href*="/pulse/"], a[href*="urn:li:"], a[href*="urn%3Ali%3A"]',
      ),
    );
    postLinks.forEach((link) => {
      const container =
        link.closest('li, [role="listitem"]') ||
        link.closest('[data-urn], [data-chameleon-result-urn], [data-view-name], article') ||
        link.closest('div.mb4, div.p4');
      if (container && container !== root) {
        candidates.add(container);
      }
    });
  }

  if (candidates.size === 0) {
    const actorLinks = Array.from(root.querySelectorAll('a[href*="/in/"], a[href*="/company/"]'));
    actorLinks.forEach((link) => {
      if (
        link.closest(
          'aside, [role="complementary"], .scaffold-layout__aside, .scaffold-layout__sidebar, nav, header, footer',
        )
      ) {
        return;
      }
      const container =
        link.closest('li, [role="listitem"], article') ||
        link.closest('div[componentkey]') ||
        link.closest('div.artdeco-card > div > div');
      if (container && container !== root && (container.textContent || '').trim().length > 40) {
        candidates.add(container);
      }
    });
  }

  const list = Array.from(candidates).filter((el) => {
    if (
      el.closest(
        'aside, [role="complementary"], .scaffold-layout__aside, .scaffold-layout__sidebar, nav, header, footer',
      )
    ) {
      return false;
    }
    if (isRecommendationCard(el)) return false;
    return Boolean(
      el.querySelector(
        'a[href*="/feed/update/"], a[href*="/posts/"], a[href*="/pulse/"], a[href*="urn:li:"], a[href*="urn%3Ali%3A"], a[href*="/in/"], a[href*="/company/"], .entity-result__content-summary, .update-components-text, .update-components-update-v2__commentary, .feed-shared-update-v2__commentary, [data-chameleon-result-urn], [data-urn]',
      ) ||
        el.hasAttribute('data-chameleon-result-urn') ||
        el.hasAttribute('data-urn'),
    );
  });

  const cards = list.filter((el) => !list.some((other) => other !== el && other.contains(el)));

  const now = new Date().toISOString();
  const seenKeys = new Set<string>();
  const results: SavedPost[] = [];
  let decodedUrns = 0;
  let duplicatesSkipped = 0;
  let fallbackKeys = 0;
  const mediaBreakdown: Record<MediaType, number> = {
    Text: 0,
    Article: 0,
    Document: 0,
    Video: 0,
    Image: 0,
  };

  cards.forEach((card) => {
    if (isRecommendationCard(card)) return;

    const { urn, wasDecoded } = extractActivityUrn(card);
    if (wasDecoded) decodedUrns += 1;

    const commentaryExclusionSelector =
      '.entity-result__content-summary, .update-components-text, .update-components-update-v2__commentary, .feed-shared-update-v2__commentary, .feed-shared-update-v2__description, .feed-shared-inline-show-more-text, .feed-shared-text, .attributed-text-segment-list__content';
    const embeddedExclusionSelector =
      '.feed-shared-update-v2__update-content-wrapper, .update-components-mini-update-v2, .update-components-article, .feed-shared-article, .comments-comments-list, .social-details-social-activity, .artdeco-carousel, .feed-shared-carousel';

    let bodyEl =
      card.querySelector('.entity-result__content-summary') ||
      card.querySelector('.update-components-update-v2__commentary') ||
      card.querySelector('.feed-shared-update-v2__commentary') ||
      card.querySelector('.update-components-text') ||
      card.querySelector('.feed-shared-text') ||
      card.querySelector('.feed-shared-inline-show-more-text') ||
      card.querySelector('.feed-shared-update-v2__description') ||
      card.querySelector('.attributed-text-segment-list__content') ||
      card.querySelector('.entity-result__content-inner-container p');

    const actorScope = card.querySelector(
      '.entity-result__content-actor, .update-components-actor__container, .update-components-actor, [data-view-name*="actor" i]',
    );
    const linkSearchRoot = actorScope || card;

    const allProfileLinks = Array.from(
      linkSearchRoot.querySelectorAll('a[href*="/in/"], a[href*="/company/"]'),
    ).filter((a) => {
      if (a.closest(commentaryExclusionSelector) || a.closest(embeddedExclusionSelector)) return false;
      if (bodyEl && bodyEl.contains(a)) return false;
      return true;
    });

    const preferredProfileLink =
      card.querySelector('.entity-result__title-text a') ||
      card.querySelector('.update-components-actor__meta-link') ||
      card.querySelector(
        '.update-components-actor__meta a[href*="/in/"], .update-components-actor__meta a[href*="/company/"]',
      ) ||
      card.querySelector('.update-components-actor__title a');

    const textBearingProfileLink = allProfileLinks.find((a) =>
      Boolean(extractAuthorTextFromElement(a)),
    );
    const authorLinkEl =
      (preferredProfileLink && extractAuthorTextFromElement(preferredProfileLink)
        ? preferredProfileLink
        : null) ||
      textBearingProfileLink ||
      preferredProfileLink ||
      allProfileLinks[0] ||
      null;

    const explicitNameNodes = [
      card.querySelector('.entity-result__title-text span[aria-hidden="true"]'),
      card.querySelector('.update-components-actor__name span[aria-hidden="true"]'),
      card.querySelector('.update-components-actor__title span[aria-hidden="true"]'),
      card.querySelector('.entity-result__title-text'),
      card.querySelector('.update-components-actor__name'),
      card.querySelector('.update-components-actor__title'),
    ].filter(Boolean);

    let authorName = '';
    for (const node of explicitNameNodes) {
      const candidate = extractAuthorTextFromElement(node);
      if (candidate) {
        authorName = candidate;
        break;
      }
    }

    if (!authorName && authorLinkEl) {
      authorName = extractAuthorTextFromElement(authorLinkEl);
    }

    if (!authorName) {
      for (const link of allProfileLinks) {
        const fromAria = parseAriaOrAltName(link.getAttribute('aria-label') || '');
        if (fromAria) {
          authorName = fromAria;
          break;
        }
        const imgAlt = link.querySelector('img[alt]')?.getAttribute('alt') || '';
        const fromImg = parseAriaOrAltName(imgAlt);
        if (fromImg) {
          authorName = fromImg;
          break;
        }
      }
    }

    if (!authorName) {
      const headerImg = Array.from((actorScope || card).querySelectorAll('img[alt]')).find((img) => {
        if (
          img.closest(
            '.entity-result__embedded-object-image, .update-components-image, .video-js, .update-components-article, .feed-shared-article',
          )
        ) {
          return false;
        }
        return Boolean(parseAriaOrAltName(img.getAttribute('alt') || ''));
      });
      if (headerImg) {
        authorName = parseAriaOrAltName(headerImg.getAttribute('alt') || '');
      }
    }

    if (!authorName) {
      const headerRoot = actorScope || authorLinkEl?.parentElement?.parentElement || card;
      const candidateEl = Array.from(
        headerRoot.querySelectorAll('span[aria-hidden="true"], strong, a, p, span'),
      ).find((el) => {
        if (el.closest('button, nav, .visually-hidden, .video-js, .vjs-control-bar')) return false;
        if (el.closest(commentaryExclusionSelector) || el.closest(embeddedExclusionSelector)) return false;
        if (bodyEl && (bodyEl.contains(el) || el.contains(bodyEl))) return false;
        const txt = cleanAuthorName(extractVisibleText(el, true));
        return txt.length >= 2 && txt.length <= 70 && !isIgnoredUiLabel(txt);
      });
      if (candidateEl) {
        authorName = cleanAuthorName(extractVisibleText(candidateEl, true));
      }
    }

    authorName = authorName || 'LinkedIn Member';

    let authorHeadline = extractVisibleText(
      card.querySelector('.entity-result__primary-subtitle') ||
        card.querySelector('.update-components-actor__description') ||
        card.querySelector('.update-components-actor__subtitle') ||
        card.querySelector('.entity-result__content-actor .t-12.t-normal:not(.t-black--light)'),
    );

    if (!authorHeadline) {
      let headlineScope = actorScope;
      if (!headlineScope && authorLinkEl) {
        let cur = authorLinkEl.parentElement;
        for (let step = 0; step < 3 && cur && cur !== card; step += 1) {
          if (bodyEl && cur.contains(bodyEl)) break;
          headlineScope = cur;
          if (cur.querySelectorAll('p, div, span').length >= 2) break;
          cur = cur.parentElement;
        }
      }
      if (headlineScope && headlineScope !== card) {
        const subtitleFallback = Array.from(headlineScope.querySelectorAll('p, div, span')).find((el) => {
          if (el.closest('button, nav, .visually-hidden, .video-js, .vjs-control-bar')) return false;
          if (el.closest(commentaryExclusionSelector) || el.closest(embeddedExclusionSelector)) return false;
          if (authorLinkEl && (el.contains(authorLinkEl) || authorLinkEl.contains(el))) return false;
          if (bodyEl && (el.contains(bodyEl) || bodyEl.contains(el))) return false;
          const txt = extractVisibleText(el);
          return (
            txt.length > 6 &&
            txt.length < 180 &&
            txt !== authorName &&
            !txt.startsWith(authorName + ' ') &&
            !isIgnoredUiLabel(txt) &&
            !isPlayerControlText(txt)
          );
        });
        if (subtitleFallback) authorHeadline = extractVisibleText(subtitleFallback);
      }
    }

    if (isIgnoredUiLabel(authorHeadline)) authorHeadline = '';

    const authorHref = authorLinkEl?.getAttribute('href') || '';
    const authorUrl = authorHref ? normalizeCanonicalUrl(authorHref) : '';

    if (!bodyEl) {
      const textBlocks = Array.from(
        card.querySelectorAll('p, .break-words, span[dir="ltr"], div[dir="ltr"]'),
      ).filter((el) => {
        if (
          el.closest(
            'button, nav, video, audio, .video-js, .vjs-control-bar, .vjs-poster, [data-test-video-player], .media-player, .media-controls, .feed-shared-social-action-bar, .social-details-social-counts, .social-details-social-activity, .update-components-actor, .update-components-actor__container, .entity-result__content-actor, .artdeco-dropdown, .artdeco-carousel, .feed-shared-carousel',
          )
        ) {
          return false;
        }
        if (actorScope && actorScope.contains(el)) return false;
        if (authorLinkEl && (el.contains(authorLinkEl) || authorLinkEl.contains(el))) return false;
        const txt = extractVisibleText(el);
        if (txt.length <= 20 || txt === authorName || txt === authorHeadline) return false;
        if (isIgnoredUiLabel(txt) || isPlayerControlText(txt)) return false;
        return true;
      });
      textBlocks.sort((a, b) => extractVisibleText(b).length - extractVisibleText(a).length);
      bodyEl = textBlocks[0] || null;
    }

    // Strict post-permalink finder: exclude /in/, /company/, /hashtag/, /my-items/
    const candidateLinks = Array.from(card.querySelectorAll('a[href]')).filter((a) =>
      isLikelyPostPermalink(a.getAttribute('href') || ''),
    );
    const postLinkEl =
      candidateLinks.find((a) => /\/feed\/update\//i.test(safeDecodeUri(a.getAttribute('href') || ''))) ||
      candidateLinks.find((a) => /\/posts\//i.test(safeDecodeUri(a.getAttribute('href') || ''))) ||
      candidateLinks.find((a) => /\/pulse\//i.test(safeDecodeUri(a.getAttribute('href') || ''))) ||
      candidateLinks[0] ||
      null;

    const rawPostHref = postLinkEl?.getAttribute('href') || '';
    let postUrl = rawPostHref ? normalizeCanonicalUrl(rawPostHref) : '';
    if (!postUrl && urn) {
      postUrl = `https://www.linkedin.com/feed/update/${urn}`;
    }

    let content = extractVisibleText(bodyEl, true)
      .replace(/(?:…|\.\.\.)?\s*see more$/i, '')
      .trim();

    if (isPlayerControlText(content)) content = '';

    const embeddedTitle = extractVisibleText(
      card.querySelector(
        '.entity-result__embedded-object-title, .update-components-article__title, .feed-shared-article__title, .update-components-linkedin-video__title, .update-components-document__title',
      ),
    );
    const embeddedDomain = extractVisibleText(
      card.querySelector(
        '.update-components-article__subtitle, .feed-shared-article__subtitle, .entity-result__embedded-object-sub-title',
      ),
    );

    if (!content) {
      content = [embeddedTitle, embeddedDomain].filter(Boolean).join(' — ');
    }

    if (!content && !postUrl) return;

    const mediaType = detectMediaType(card);

    let savedAtRaw = extractVisibleText(
      card.querySelector('.entity-result__content-actor span.t-black--light span[aria-hidden="true"]') ||
        card.querySelector('.entity-result__content-actor span.t-black--light') ||
        card.querySelector('.update-components-actor__sub-description span[aria-hidden="true"]') ||
        card.querySelector('time'),
    );
    if (!savedAtRaw) {
      const ageEl = Array.from(card.querySelectorAll('span, time')).find((el) => {
        if (bodyEl && bodyEl.contains(el)) return false;
        if (el.closest('.video-js, .vjs-control-bar')) return false;
        const t = cleanText(el.textContent || '');
        return t.length > 0 && t.length <= 16 && /^\d+\s*(?:m|min|h|hr|d|w|wk|mo|yr|y)\b/i.test(t);
      });
      if (ageEl) savedAtRaw = cleanText(ageEl.textContent || '');
    }
    const savedAgeMatch = savedAtRaw.match(/\b(\d+\s*(?:m|min|h|hr|d|w|wk|mo|yr|y))\b/i);
    const savedAtLabel = savedAgeMatch
      ? savedAgeMatch[1]
      : savedAtRaw.replace(/[•·]/g, '').trim() || 'Recently';

    const mediaUrls = Array.from(card.querySelectorAll('a[href]'))
      .filter(
        (a) =>
          !a.closest(
            '.video-js, .vjs-control-bar, .update-components-actor, .entity-result__content-actor',
          ),
      )
      .map((a) => {
        const href = a.getAttribute('href') || '';
        return { full: normalizeAttachmentUrl(href), canonical: normalizeCanonicalUrl(href) };
      })
      .filter(
        ({ full, canonical }) =>
          full &&
          canonical &&
          canonical.startsWith('http') &&
          !canonical.includes('linkedin.com/in/') &&
          !canonical.includes('linkedin.com/company/') &&
          !canonical.includes('/feed/update/') &&
          !canonical.includes('/feed/hashtag/') &&
          !canonical.includes('/my-items/') &&
          canonical !== postUrl,
      )
      .map(({ full }) => full);

    const post = enrichPostIntelligence({
      id: '',
      urn,
      contentHash: computeContentHash(authorName, content),
      authorName,
      authorHeadline,
      authorUrl,
      postUrl,
      content: content || '(Media or link-only post)',
      savedAtLabel,
      mediaType,
      mediaUrls: Array.from(new Set(mediaUrls)),
      hashtags: extractHashtags(card, content),
      extractedAt: now,
    });

    const canonicalKey = getCanonicalKey(post);
    const actId = getPostActivityId(post);
    const isDup =
      seenKeys.has(canonicalKey) ||
      (actId && seenKeys.has(`act:${actId}`)) ||
      (post.postUrl && seenKeys.has(post.postUrl));

    if (isDup) {
      duplicatesSkipped += 1;
      return;
    }

    seenKeys.add(canonicalKey);
    if (actId) seenKeys.add(`act:${actId}`);
    if (post.postUrl) seenKeys.add(post.postUrl);
    if (!post.postUrl) fallbackKeys += 1;
    mediaBreakdown[post.mediaType] += 1;

    results.push(post);
  });

  const resolvedUrls = results.filter((p) => Boolean(p.postUrl)).length;
  const totalCards = results.length;
  return {
    posts: results,
    diagnostics: {
      totalCards,
      resolvedUrls,
      decodedUrns,
      fallbackKeys,
      duplicatesSkipped,
      urlResolutionRate: totalCards > 0 ? Math.round((resolvedUrls / totalCards) * 100) : 0,
      mediaBreakdown,
    },
  };
}

export function parseLinkedInSavedPostsHtml(html: string): SavedPost[] {
  return parseLinkedInSavedPostsHtmlWithDiagnostics(html).posts;
}

export interface DomFixturePreset {
  id: 'encoded-sdui' | 'video-poster' | 'external-article' | 'text-inline-link';
  label: string;
  description: string;
  html: string;
}

export const LINKEDIN_DOM_FIXTURES: DomFixturePreset[] = [
  {
    id: 'encoded-sdui',
    label: 'Encoded fsd_update + SDUI',
    description: 'Tests URL-encoded urn%3Ali%3Afsd_update unwrapping + avatar exclusion (Text).',
    html: `<li class="reusable-search__result-container" data-view-tracking-scope="urn%3Ali%3Afsd_update%3A(urn%3Ali%3Aactivity%3A7271001122334455667%2CSAVED_POST)">
  <div class="entity-result">
    <img class="EntityPhoto-circle-3" src="https://media.licdn.com/dms/image/profile-displayphoto-shrink_100_100/avatar.jpg" alt="Nikhil Patel" />
    <div class="entity-result__content-actor">
      <span class="entity-result__title-text"><a href="/in/nikhil-patel-ai">Nikhil Patel</a></span>
      <div class="entity-result__primary-subtitle">Staff AI Product Manager · Search & Agents</div>
      <span class="t-black--light">2d</span>
    </div>
    <p class="entity-result__content-summary">Our 4-step eval rubric for LLM extraction pipelines: 1. Canonical URL precision &gt;98%. 2. Zero duplicate keys across incremental re-runs. #AI #Product #Evals</p>
  </div>
</li>`,
  },
  {
    id: 'video-poster',
    label: 'Lazy Video (Poster)',
    description: 'Tests Video detection via .vjs-poster & play overlay before video element mounts.',
    html: `<li class="reusable-search__result-container" data-chameleon-result-urn="urn:li:activity:7272002233445566778">
  <div class="entity-result">
    <div class="entity-result__content-actor">
      <span class="entity-result__title-text"><a href="https://www.linkedin.com/in/sara-chen-ml">Sara Chen</a></span>
      <div class="entity-result__primary-subtitle">Principal ML Systems Engineer</div>
      <span class="t-black--light">4d</span>
    </div>
    <a href="/feed/update/urn:li:activity:7272002233445566778/">View post</a>
    <p class="entity-result__content-summary">Live profiling walkthrough of zero-reflow Chrome extension content scripts handling 2,500+ infinite-scroll DOM nodes. #Engineering #ChromeExtension</p>
    <div class="update-components-linkedin-video">
      <div class="vjs-poster"><img src="https://media.licdn.com/dms/image/video-thumb.jpg" alt="Video preview" /></div>
      <button aria-label="Play video">Play</button>
    </div>
  </div>
</li>`,
  },
  {
    id: 'external-article',
    label: 'External Article Card',
    description: 'Tests Article detection on preview-scoped lnkd.in link card with thumbnail.',
    html: `<li class="reusable-search__result-container" data-urn="urn:li:activity:7273003344556677889">
  <div class="feed-shared-update-v2">
    <div class="update-components-actor__container">
      <div class="update-components-actor__title"><a href="https://www.linkedin.com/in/maya-kapoor">Maya Kapoor</a></div>
      <div class="update-components-actor__description">VP Product · Knowledge Tools</div>
      <div class="update-components-actor__sub-description"><span aria-hidden="true">1w</span></div>
    </div>
    <a href="https://www.linkedin.com/posts/maya-kapoor_rag-chunking-activity-7273003344556677889-xK2p?utm_source=share">Timestamp</a>
    <div class="feed-shared-article">
      <img src="https://media.licdn.com/dms/image/article-cover.jpg" alt="Article preview" />
      <a href="https://lnkd.in/d9xArticleBench">
        <span class="feed-shared-article__title">Hybrid Chunking Benchmarks for Enterprise RAG</span>
        <span class="feed-shared-article__subtitle">engineering-blog.example.com</span>
      </a>
    </div>
  </div>
</li>`,
  },
  {
    id: 'text-inline-link',
    label: 'Text + Inline lnkd.in',
    description: 'Tests that bare lnkd.in inside body commentary classifies as Text, not Article.',
    html: `<li class="reusable-search__result-container" data-urn="urn:li:activity:7274004455667788990">
  <div class="feed-shared-update-v2">
    <div class="update-components-actor__container">
      <div class="update-components-actor__title"><a href="https://www.linkedin.com/in/alex-rivera-pm">Alex Rivera</a></div>
      <div class="update-components-actor__description">Director of Product Management</div>
      <div class="update-components-actor__sub-description"><span aria-hidden="true">5d</span></div>
    </div>
    <a href="https://www.linkedin.com/feed/update/urn%3Ali%3Aactivity%3A7274004455667788990">Post link</a>
    <div class="update-components-text">
      Quick note on maintaining high retention in developer tools: ship clear docs at <a href="https://lnkd.in/docs-note">https://lnkd.in/docs-note</a> and obsess over onboarding time-to-value. #Product #Growth
    </div>
  </div>
</li>`,
  },
];

export const SAMPLE_SAVED_POSTS: SavedPost[] = ([
  {
    id: 'activity:7261490123841028096',
    urn: 'urn:li:activity:7261490123841028096',
    contentHash: 'hash:elena-webhook-p99',
    authorName: 'Elena Rostova',
    authorHeadline: 'Staff Distributed Systems Engineer at LinearScale',
    authorUrl: 'https://www.linkedin.com/in/elena-rostova',
    postUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7261490123841028096',
    content:
      'We cut our p99 webhook delivery latency from 1.8s down to 94ms without adding more workers.\n\nThree changes that actually moved the needle:\n1. Partitioned outbox tables by tenant hash instead of polling a single global queue.\n2. Replaced per-message JSON schema compilation with pre-compiled validators.\n3. Enforced per-destination circuit breakers so slow downstream webhooks never starve healthy tenants.\n\n#DistributedSystems #BackendEngineering #Reliability',
    savedAtLabel: '3d',
    mediaType: 'Text',
    mediaUrls: [],
    hashtags: ['#DistributedSystems', '#BackendEngineering', '#Reliability'],
    topics: ['Engineering'],
    intent: 'Case Study',
    readingStatus: 'unread',
    notes: 'Revisit partitioned outbox pattern before Q3 queue refactor.',
    readingMinutes: 1,
    extractedAt: '2026-11-12T10:15:00.000Z',
  },
  {
    id: 'activity:7260821940120412160',
    urn: 'urn:li:activity:7260821940120412160',
    contentHash: 'hash:marcus-tokens-2026',
    authorName: 'Marcus Vance',
    authorHeadline: 'VP of Product Design · Design Systems & Accessibility',
    authorUrl: 'https://www.linkedin.com/in/marcus-vance-design',
    postUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7260821940120412160',
    content:
      'Our 2026 Token Architecture checklist for multi-brand React + Tailwind codebases. Stop putting raw hex codes inside component variants — map semantic surface, border, and focus rings first so dark mode and high-contrast themes come for free.\n\nFull PDF reference deck attached below. #DesignSystems #Frontend #Accessibility',
    savedAtLabel: '1w',
    mediaType: 'Document',
    mediaUrls: ['https://example.com/2026-token-architecture-checklist.pdf'],
    hashtags: ['#DesignSystems', '#Frontend', '#Accessibility'],
    topics: ['Design & UX', 'Engineering'],
    intent: 'Playbook',
    readingStatus: 'reading',
    notes: '',
    readingMinutes: 1,
    extractedAt: '2026-11-12T10:15:00.000Z',
  },
  {
    id: 'activity:7259104431880220672',
    urn: 'urn:li:activity:7259104431880220672',
    contentHash: 'hash:priya-bm25-rrf',
    authorName: 'Priya Nair',
    authorHeadline: 'Principal Applied Scientist · Search & Retrieval',
    authorUrl: 'https://www.linkedin.com/in/priya-nair-search',
    postUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7259104431880220672',
    content:
      'Benchmarking hybrid BM25 + dense vector reranking across 4M internal technical docs: Reciprocal Rank Fusion outperformed pure semantic search by +19.4% Recall@10 on exact error codes and SKU identifiers.\n\nRead the full engineering write-up on our blog. #InformationRetrieval #SearchEngineering',
    savedAtLabel: '2w',
    mediaType: 'Article',
    mediaUrls: ['https://engineering.example.com/hybrid-bm25-rrf-benchmarks'],
    hashtags: ['#InformationRetrieval', '#SearchEngineering'],
    topics: ['AI & LLMs', 'Engineering'],
    intent: 'Benchmark',
    readingStatus: 'unread',
    notes: 'Strong reference for hybrid retrieval precision evals.',
    readingMinutes: 1,
    extractedAt: '2026-11-12T10:15:00.000Z',
  },
  {
    id: 'activity:7257310948120313856',
    urn: 'urn:li:activity:7257310948120313856',
    contentHash: 'hash:david-kim-ttv',
    authorName: 'David Kim',
    authorHeadline: 'Founder at TelemetryKit · Ex-Stripe',
    authorUrl: 'https://www.linkedin.com/in/davidkim-eng',
    postUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7257310948120313856',
    content:
      'Unpopular take on B2B SaaS onboarding: your best activation metric is not "completed checklist", it is time-to-first-exported-artifact. If a user can leave with real data in under 90 seconds, retention doubles.\n\n#ProductStrategy #B2BSaaS',
    savedAtLabel: '3w',
    mediaType: 'Text',
    mediaUrls: [],
    hashtags: ['#ProductStrategy', '#B2BSaaS'],
    topics: ['Product & Strategy', 'Growth & GTM'],
    intent: 'Opinion',
    readingStatus: 'archived',
    notes: '',
    readingMinutes: 1,
    extractedAt: '2026-11-12T10:15:00.000Z',
  },
  {
    id: 'activity:7255012938471022592',
    urn: 'urn:li:activity:7255012938471022592',
    contentHash: 'hash:hannah-mv3-sec',
    authorName: 'Hannah Lindqvist',
    authorHeadline: 'Lead Browser Security Engineer · WebExtensions WG',
    authorUrl: 'https://www.linkedin.com/in/hannah-lindqvist-sec',
    postUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7255012938471022592',
    content:
      'Quick walkthrough on Manifest V3 Chrome Extensions: always scope host_permissions strictly to the exact domain you parse, never ship remote-hosted executable code, and process DOM extraction locally in content scripts without third-party telemetry.\n\n#ChromeExtensions #BrowserSecurity #WebPlatform',
    savedAtLabel: '1mo',
    mediaType: 'Video',
    mediaUrls: ['https://example.com/mv3-security-walkthrough'],
    hashtags: ['#ChromeExtensions', '#BrowserSecurity', '#WebPlatform'],
    topics: ['Engineering'],
    intent: 'Tooling',
    readingStatus: 'unread',
    notes: '',
    readingMinutes: 1,
    extractedAt: '2026-11-12T10:15:00.000Z',
  },
  {
    id: 'activity:7252198374619045888',
    urn: 'urn:li:activity:7252198374619045888',
    contentHash: 'hash:omar-rag-diagram',
    authorName: 'Omar Al-Mansoor',
    authorHeadline: 'AI Infrastructure Architect · Enterprise Knowledge Systems',
    authorUrl: 'https://www.linkedin.com/in/omar-al-mansoor',
    postUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7252198374619045888',
    content:
      'Architecture diagram of how we turn saved bookmarks into an Obsidian + PostgreSQL personal knowledge graph with nightly idempotent upserts on canonical source URLs.\n\nKeep the extraction layer completely decoupled from downstream embeddings so you can re-index anytime. #KnowledgeManagement #AI #Architecture',
    savedAtLabel: '1mo',
    mediaType: 'Image',
    mediaUrls: ['https://example.com/pkm-architecture-diagram'],
    hashtags: ['#KnowledgeManagement', '#AI', '#Architecture'],
    topics: ['AI & LLMs', 'Engineering'],
    intent: 'Playbook',
    readingStatus: 'unread',
    notes: '',
    readingMinutes: 1,
    extractedAt: '2026-11-12T10:15:00.000Z',
  },
] as SavedPost[]).map(enrichPostIntelligence);
