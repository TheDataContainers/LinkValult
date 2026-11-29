import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Code,
  Copy,
  Download,
  ExternalLink,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  downloadObsidianVaultZip,
  enrichPostIntelligence,
  exportPostsWithConfig,
  formatPostsAsMarkdown,
  getCanonicalKey,
  LINKEDIN_DOM_FIXTURES,
  parseCsvToPosts,
  parseLinkedInSavedPostsHtmlWithDiagnostics,
  safeHttpUrl,
  sanitizeSavedPost,
  SAMPLE_SAVED_POSTS,
  upsertPosts,
} from '../extension/exporters';
import {
  ExtensionConfig,
  ExtractionDiagnostics,
  MediaType,
  PostIntent,
  ReadingStatus,
  SavedPost,
  UpsertSummary,
} from '../extension/types';

interface PostsWorkbenchProps {
  posts: SavedPost[];
  onChangePosts: (posts: SavedPost[]) => void;
  config: ExtensionConfig;
}

const MEDIA_FILTERS: Array<'All' | MediaType> = ['All', 'Text', 'Article', 'Document', 'Video', 'Image'];
const INTENT_FILTERS: Array<'All' | PostIntent> = [
  'All',
  'Benchmark',
  'Playbook',
  'Case Study',
  'Tooling',
  'Opinion',
  'Update',
];

export const PostsWorkbench: React.FC<PostsWorkbenchProps> = ({
  posts,
  onChangePosts,
  config,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [mediaFilter, setMediaFilter] = useState<'All' | MediaType>('All');
  const [topicFilter, setTopicFilter] = useState<string>('All');
  const [intentFilter, setIntentFilter] = useState<'All' | PostIntent>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | ReadingStatus | 'missing-url'>('All');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(posts.map((p) => p.id)));
  const [activePostId, setActivePostId] = useState<string | null>(posts[0]?.id ?? null);
  const [showHtmlImporter, setShowHtmlImporter] = useState(false);
  const [rawHtmlInput, setRawHtmlInput] = useState('');
  const [importMode, setImportMode] = useState<'upsert' | 'replace'>('upsert');
  const [earlyExitOnKnown, setEarlyExitOnKnown] = useState(true);
  const [upsertSummary, setUpsertSummary] = useState<UpsertSummary | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [copiedMd, setCopiedMd] = useState(false);
  const [copiedRowUrl, setCopiedRowUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const availableTopics = useMemo(() => {
    const set = new Set<string>();
    posts.forEach((p) => {
      (p.topics && p.topics.length ? p.topics : ['General']).forEach((t) => set.add(t));
    });
    return Array.from(set).sort();
  }, [posts]);

  const scorecard = useMemo(() => {
    const total = posts.length;
    const resolved = posts.filter((p) => Boolean(safeHttpUrl(p.postUrl))).length;
    const unread = posts.filter((p) => (p.readingStatus || 'unread') === 'unread').length;
    const missingUrl = total - resolved;
    const counts: Record<MediaType, number> = {
      Video: 0,
      Article: 0,
      Document: 0,
      Image: 0,
      Text: 0,
    };
    posts.forEach((p) => {
      counts[p.mediaType] = (counts[p.mediaType] || 0) + 1;
    });
    const mixText = (['Video', 'Article', 'Document', 'Image', 'Text'] as MediaType[])
      .filter((k) => counts[k] > 0)
      .map((k) => `${counts[k]} ${k}`)
      .join(' · ');

    return {
      total,
      resolved,
      missingUrl,
      urlRate: total > 0 ? Math.round((resolved / total) * 100) : 0,
      unread,
      mixText: mixText || 'No posts',
    };
  }, [posts]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      if (mediaFilter !== 'All' && post.mediaType !== mediaFilter) return false;
      if (topicFilter !== 'All' && !(post.topics || ['General']).includes(topicFilter)) return false;
      if (intentFilter !== 'All' && (post.intent || 'Update') !== intentFilter) return false;
      if (statusFilter === 'missing-url' && Boolean(safeHttpUrl(post.postUrl))) return false;
      if (
        statusFilter !== 'All' &&
        statusFilter !== 'missing-url' &&
        (post.readingStatus || 'unread') !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        post.authorName.toLowerCase().includes(q) ||
        post.authorHeadline.toLowerCase().includes(q) ||
        post.content.toLowerCase().includes(q) ||
        (post.notes || '').toLowerCase().includes(q) ||
        post.postUrl.toLowerCase().includes(q) ||
        post.urn.toLowerCase().includes(q) ||
        post.hashtags.some((tag) => tag.toLowerCase().includes(q)) ||
        (post.topics || []).some((topic) => topic.toLowerCase().includes(q))
      );
    });
  }, [posts, searchQuery, mediaFilter, topicFilter, intentFilter, statusFilter]);

  const activePost = useMemo(() => {
    return posts.find((p) => p.id === activePostId) || filteredPosts[0] || null;
  }, [posts, filteredPosts, activePostId]);

  const selectedPosts = useMemo(() => {
    const subset = filteredPosts.filter((p) => selectedIds.has(p.id));
    return subset.length > 0 ? subset : filteredPosts;
  }, [filteredPosts, selectedIds]);

  const allFilteredSelected =
    filteredPosts.length > 0 && filteredPosts.every((p) => selectedIds.has(p.id));

  const toggleAllFiltered = () => {
    const next = new Set(selectedIds);
    if (allFilteredSelected) {
      filteredPosts.forEach((p) => next.delete(p.id));
    } else {
      filteredPosts.forEach((p) => next.add(p.id));
    }
    setSelectedIds(next);
  };

  const toggleRow = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const applyIncomingPosts = (
    incoming: SavedPost[],
    modeOverride?: 'upsert' | 'replace',
    diagnostics?: ExtractionDiagnostics,
  ) => {
    const mode = modeOverride ?? importMode;
    const base = mode === 'replace' ? [] : posts;
    const { merged, summary } = upsertPosts(base, incoming, {
      earlyExitOnKnown: mode === 'replace' ? false : earlyExitOnKnown,
    });
    onChangePosts(merged);
    setSelectedIds(new Set(merged.map((p) => p.id)));
    setActivePostId(merged[0]?.id ?? null);
    setUpsertSummary(diagnostics ? { ...summary, diagnostics } : summary);
    setImportError(null);
  };

  const handleUpdateActiveMeta = (
    postId: string,
    patch: { readingStatus?: ReadingStatus; notes?: string },
  ) => {
    onChangePosts(
      posts.map((p) => {
        if (p.id !== postId && getCanonicalKey(p) !== postId) return p;
        return enrichPostIntelligence({ ...p, ...patch });
      }),
    );
  };

  const handleClearPosts = () => {
    onChangePosts([]);
    setSelectedIds(new Set());
    setActivePostId(null);
    setUpsertSummary(null);
    setImportError(null);
  };

  const handleExtractFromHtml = () => {
    if (!rawHtmlInput.trim()) {
      setImportError('Paste HTML copied from linkedin.com/my-items/saved-posts/ first.');
      return;
    }
    const { posts: parsed, diagnostics } = parseLinkedInSavedPostsHtmlWithDiagnostics(rawHtmlInput);
    if (parsed.length === 0) {
      setImportError(
        'No saved post cards were recognized in that HTML snippet. Try copying the <main> container outerHTML on LinkedIn Saved Posts.',
      );
      return;
    }
    applyIncomingPosts(parsed, undefined, diagnostics);
    setShowHtmlImporter(false);
    setRawHtmlInput('');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);

    const text = await file.text();
    const lowerName = file.name.toLowerCase();

    if (lowerName.endsWith('.json')) {
      try {
        const parsedJson = JSON.parse(text);
        const list: unknown[] = Array.isArray(parsedJson)
          ? parsedJson
          : parsedJson && Array.isArray(parsedJson.posts)
          ? parsedJson.posts
          : [];
        if (!list.length) {
          setImportError('JSON file did not contain a posts array.');
          return;
        }
        if (!list.some((item) => sanitizeSavedPost(item))) {
          setImportError(`No valid posts found. ${list.length} invalid record(s) were rejected.`);
          return;
        }
        applyIncomingPosts(list as SavedPost[]);
      } catch {
        setImportError('Unable to parse JSON file.');
      }
    } else if (lowerName.endsWith('.csv')) {
      const parsedCsv = parseCsvToPosts(text);
      if (!parsedCsv.length) {
        setImportError('No valid saved post rows found in the uploaded CSV file.');
        return;
      }
      applyIncomingPosts(parsedCsv);
    } else {
      const { posts: parsedHtml, diagnostics } = parseLinkedInSavedPostsHtmlWithDiagnostics(text);
      if (!parsedHtml.length) {
        setImportError('No LinkedIn saved post elements found in the uploaded HTML file.');
        return;
      }
      applyIncomingPosts(parsedHtml, undefined, diagnostics);
    }
    e.target.value = '';
  };

  const handleCopyMarkdown = async () => {
    if (!selectedPosts.length) return;
    await navigator.clipboard.writeText(formatPostsAsMarkdown(selectedPosts, config));
    setCopiedMd(true);
    window.setTimeout(() => setCopiedMd(false), 1500);
  };

  const handleCopyPostUrl = async (url: string) => {
    if (!url) return;
    await navigator.clipboard.writeText(url);
    setCopiedRowUrl(url);
    window.setTimeout(() => setCopiedRowUrl(null), 1400);
  };

  const activeSafePostUrl = activePost ? safeHttpUrl(activePost.postUrl) : '';
  const activeSafeAuthorUrl = activePost ? safeHttpUrl(activePost.authorUrl) : '';

  return (
    <div className="space-y-6">
      {/* Quality Scorecard Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#111216] border border-white/[0.08] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08]">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-zinc-400">Unique Posts</div>
          <div className="font-mono text-2xl font-bold text-white tabular-nums mt-1">
            {scorecard.total}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-zinc-400">Post URL Resolved</div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">
              {scorecard.urlRate}%
            </span>
            <span className="font-mono text-xs text-zinc-400 tabular-nums">
              {scorecard.resolved}/{scorecard.total}
            </span>
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-zinc-400">Media Mix</div>
          <div className="text-xs sm:text-sm font-mono font-medium text-zinc-200 tabular-nums mt-2 truncate">
            {scorecard.mixText}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-zinc-400">Unread Queue</div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="font-mono text-2xl font-bold text-blue-400 tabular-nums">
              {scorecard.unread}
            </span>
            {scorecard.missingUrl > 0 && (
              <span className="font-mono text-xs text-amber-400 tabular-nums">
                {scorecard.missingUrl} missing URL
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-[#111216] border border-white/[0.08] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold tracking-tight text-white">
              Vault Controls &amp; Local Ingestion
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Import HTML, CSV, or JSON batches with 4-layer idempotent Post URL &amp; Activity ID upsert deduplication.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#09090B] border border-white/[0.08] rounded-lg mr-1">
              <button
                type="button"
                onClick={() => setImportMode('upsert')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  importMode === 'upsert'
                    ? 'bg-[#181A20] text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Upsert Merge
              </button>
              <button
                type="button"
                onClick={() => setImportMode('replace')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  importMode === 'replace'
                    ? 'bg-[#181A20] text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Replace All
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".html,.htm,.json,.csv"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-200 bg-[#181A20] border border-white/[0.1] hover:border-white/[0.2] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import HTML / CSV / JSON</span>
            </button>
            <button
              type="button"
              onClick={() => setShowHtmlImporter((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-200 bg-[#181A20] border border-white/[0.1] hover:border-white/[0.2] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Code className="w-3.5 h-3.5" />
              <span>{showHtmlImporter ? 'Hide HTML Parser' : 'Paste LinkedIn HTML'}</span>
            </button>
            {posts.length > 0 && (
              <button
                type="button"
                onClick={handleClearPosts}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-400 hover:text-red-400 bg-[#181A20] border border-white/[0.08] hover:border-red-500/40 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {importMode === 'upsert' && (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-400 pt-1">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={earlyExitOnKnown}
                onChange={(e) => setEarlyExitOnKnown(e.target.checked)}
                className="w-3.5 h-3.5 accent-[#2563EB] rounded"
              />
              <span>
                Early exit incremental imports when an existing <span className="font-mono text-zinc-200">Post URL</span> is encountered
              </span>
            </label>
            <span className="text-zinc-500">
              Keys: <span className="font-mono text-zinc-300">Activity ID</span> ·{' '}
              <span className="font-mono text-zinc-300">Post URL</span> ·{' '}
              <span className="font-mono text-zinc-300">ContentHash</span>
            </span>
          </div>
        )}

        {upsertSummary && (
          <div className="px-3.5 py-2.5 text-xs bg-[#09090B] border border-white/[0.08] rounded-lg flex flex-wrap items-center justify-between gap-3 tabular-nums">
            <div className="flex flex-wrap items-center gap-3 text-zinc-300">
              <span className="font-semibold text-white">Sync Diagnostics</span>
              <span aria-hidden="true">·</span>
              <span>Inserted: {upsertSummary.inserted}</span>
              <span aria-hidden="true">·</span>
              <span>Updated: {upsertSummary.updated}</span>
              {Boolean(upsertSummary.upgradedUrlLess) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-blue-400">URL-less Upgraded: {upsertSummary.upgradedUrlLess}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>Dupes Skipped: {upsertSummary.skippedDuplicates}</span>
              {Boolean(upsertSummary.rejected) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-400">Rejected Invalid: {upsertSummary.rejected}</span>
                </>
              )}
              {upsertSummary.diagnostics && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-400">
                    URL Resolved: {upsertSummary.diagnostics.urlResolutionRate}%
                  </span>
                </>
              )}
            </div>
            {upsertSummary.stoppedEarly && (
              <span className="text-emerald-400 font-medium">
                Early exit triggered at known Post URL
              </span>
            )}
          </div>
        )}

        {importError && (
          <div className="p-3 text-xs text-red-300 bg-red-950/40 border border-red-500/30 rounded-lg">
            {importError}
          </div>
        )}

        {showHtmlImporter && (
          <div className="pt-4 border-t border-white/[0.08] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="linkedinHtmlPaste" className="text-xs font-medium text-zinc-300">
                Paste outerHTML from <span className="font-mono text-blue-400">linkedin.com/my-items/saved-posts/</span>
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-zinc-500 mr-1">Load DOM fixture:</span>
                {LINKEDIN_DOM_FIXTURES.map((fixture) => (
                  <button
                    key={fixture.id}
                    type="button"
                    onClick={() => setRawHtmlInput(fixture.html)}
                    className="px-2 py-1 text-[11px] font-medium text-zinc-300 bg-[#181A20] border border-white/[0.08] hover:border-blue-500/50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {fixture.label}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              id="linkedinHtmlPaste"
              rows={5}
              value={rawHtmlInput}
              onChange={(e) => setRawHtmlInput(e.target.value)}
              placeholder='<li class="reusable-search__result-container">...</li>'
              className="w-full p-3 text-xs font-mono bg-[#09090B] border border-white/[0.12] rounded-lg text-zinc-100 focus:outline-none focus:border-[#2563EB]"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowHtmlImporter(false);
                  setImportError(null);
                }}
                className="px-3 py-1.5 text-xs font-medium text-zinc-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExtractFromHtml}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
              >
                Extract &amp; Upsert Posts
              </button>
            </div>
          </div>
        )}

        {/* Filter & Search Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
            <div className="relative flex-1 min-w-[210px] max-w-xs">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search author, URL, notes, #tag..."
                className="w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm bg-[#09090B] border border-white/[0.12] rounded-lg text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#09090B] border border-white/[0.08] rounded-lg overflow-x-auto">
              {MEDIA_FILTERS.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setMediaFilter(type)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mediaFilter === type
                      ? 'bg-[#2563EB] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by topic"
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-[#09090B] border border-white/[0.12] rounded-lg text-zinc-200 focus:outline-none focus:border-[#2563EB]"
            >
              <option value="All">All Topics</option>
              {availableTopics.map((topic) => (
                <option key={topic} value={topic}>
                  {topic}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by intent"
              value={intentFilter}
              onChange={(e) => setIntentFilter(e.target.value as 'All' | PostIntent)}
              className="px-2.5 py-1.5 text-xs bg-[#09090B] border border-white/[0.12] rounded-lg text-zinc-200 focus:outline-none focus:border-[#2563EB]"
            >
              <option value="All">All Intents</option>
              {INTENT_FILTERS.filter((i) => i !== 'All').map((intent) => (
                <option key={intent} value={intent}>
                  {intent}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by reading status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'All' | ReadingStatus | 'missing-url')
              }
              className="px-2.5 py-1.5 text-xs bg-[#09090B] border border-white/[0.12] rounded-lg text-zinc-200 focus:outline-none focus:border-[#2563EB]"
            >
              <option value="All">All Statuses</option>
              <option value="unread">Unread</option>
              <option value="reading">Reading</option>
              <option value="archived">Archived</option>
              <option value="missing-url">Needs URL Review</option>
            </select>
          </div>
        </div>

        {/* 7 Export Pipelines + Copy Markdown */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/[0.06]">
          <button
            type="button"
            disabled={selectedPosts.length === 0}
            onClick={() => exportPostsWithConfig(selectedPosts, config, 'csv')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-zinc-700 disabled:text-zinc-400 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV ({selectedPosts.length})</span>
          </button>
          <button
            type="button"
            disabled={selectedPosts.length === 0}
            onClick={() => exportPostsWithConfig(selectedPosts, config, 'notion-csv')}
            className="px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#181A20] border border-white/[0.1] hover:border-white/[0.22] disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            Notion (.csv)
          </button>
          <button
            type="button"
            disabled={selectedPosts.length === 0}
            onClick={() => downloadObsidianVaultZip(selectedPosts, config)}
            className="px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#181A20] border border-white/[0.1] hover:border-white/[0.22] disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            Obsidian (.zip)
          </button>
          <button
            type="button"
            disabled={selectedPosts.length === 0}
            onClick={() => exportPostsWithConfig(selectedPosts, config, 'ai-context')}
            className="px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#181A20] border border-white/[0.1] hover:border-white/[0.22] disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            AI Context (.md)
          </button>
          <button
            type="button"
            disabled={selectedPosts.length === 0}
            onClick={() => exportPostsWithConfig(selectedPosts, config, 'rag-jsonl')}
            className="px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#181A20] border border-white/[0.1] hover:border-white/[0.22] disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            RAG (.jsonl)
          </button>
          <button
            type="button"
            disabled={selectedPosts.length === 0}
            onClick={() => exportPostsWithConfig(selectedPosts, config, 'json')}
            className="px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#181A20] border border-white/[0.1] hover:border-white/[0.22] disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            JSON
          </button>
          <button
            type="button"
            disabled={selectedPosts.length === 0}
            onClick={() => exportPostsWithConfig(selectedPosts, config, 'markdown')}
            className="px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#181A20] border border-white/[0.1] hover:border-white/[0.22] disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            Markdown
          </button>
          <button
            type="button"
            disabled={selectedPosts.length === 0}
            onClick={handleCopyMarkdown}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#181A20] border border-white/[0.1] hover:border-white/[0.22] disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedMd ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedMd ? 'Copied' : 'Copy MD'}</span>
          </button>
        </div>
      </div>

      {/* Empty State */}
      {posts.length === 0 ? (
        <div className="bg-[#111216] border border-white/[0.08] rounded-xl p-12 text-center space-y-4">
          <div className="font-display text-base font-semibold text-white">
            No saved posts loaded in Saved Vault
          </div>
          <p className="text-sm text-zinc-400 max-w-md mx-auto">
            Import a CSV or JSON export from the LinkVault Chrome extension, paste raw HTML from LinkedIn Saved Posts,
            or load the sample dataset.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => applyIncomingPosts(SAMPLE_SAVED_POSTS, 'replace')}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
            >
              Load Sample Dataset
            </button>
            <button
              type="button"
              onClick={() => setShowHtmlImporter(true)}
              className="px-4 py-2 text-sm font-medium text-zinc-200 bg-[#181A20] border border-white/[0.12] hover:border-white/[0.25] rounded-lg cursor-pointer"
            >
              Paste LinkedIn HTML
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Table with Visible Clickable & Copyable Post URL Column */}
          <div className="xl:col-span-7 bg-[#111216] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-[#14151B] text-xs font-medium text-zinc-400">
                    <th className="py-2.5 pl-4 pr-2 w-10">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleAllFiltered}
                        aria-label="Select all visible posts"
                        className="w-4 h-4 accent-[#2563EB] rounded"
                      />
                    </th>
                    <th className="py-2.5 px-3">Author</th>
                    <th className="py-2.5 px-3">Post &amp; Topic</th>
                    <th className="py-2.5 px-3">Post URL</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Type</th>
                    <th className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">Saved</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-sm">
                  {filteredPosts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-zinc-400">
                        No posts match your current search or filters.
                      </td>
                    </tr>
                  ) : (
                    filteredPosts.map((post) => {
                      const isRowActive = activePost?.id === post.id;
                      const safeUrl = safeHttpUrl(post.postUrl);
                      const primaryTopic = (post.topics && post.topics[0]) || 'General';
                      return (
                        <tr
                          key={post.id}
                          onClick={() => setActivePostId(post.id)}
                          className={`cursor-pointer transition-colors ${
                            isRowActive ? 'bg-blue-500/10' : 'hover:bg-white/[0.03]'
                          }`}
                        >
                          <td
                            className="py-2.5 pl-4 pr-2 align-middle"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={selectedIds.has(post.id)}
                              onChange={() => toggleRow(post.id)}
                              aria-label={`Select post by ${post.authorName}`}
                              className="w-4 h-4 accent-[#2563EB] rounded"
                            />
                          </td>
                          <td className="py-2.5 px-3 align-middle whitespace-nowrap font-medium text-white">
                            {post.authorName}
                          </td>
                          <td className="py-2.5 px-3 align-middle max-w-[210px]">
                            <div className="text-[11px] font-mono text-zinc-400 truncate">
                              {primaryTopic} · {post.intent || 'Update'}
                            </div>
                            <div className="text-xs text-zinc-300 truncate">
                              {post.content.replace(/\n+/g, ' ')}
                            </div>
                          </td>
                          <td
                            className="py-2.5 px-3 align-middle max-w-[200px]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {safeUrl ? (
                              <div className="flex items-center gap-1.5">
                                <a
                                  href={safeUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-mono text-[11px] text-blue-400 hover:underline truncate"
                                  title={safeUrl}
                                >
                                  {safeUrl.replace(/^https:\/\/www\./, '')}
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleCopyPostUrl(safeUrl)}
                                  className="px-1.5 py-0.5 text-[10px] font-mono text-zinc-300 bg-[#181A20] border border-white/[0.1] hover:border-blue-400/50 rounded whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  {copiedRowUrl === safeUrl ? 'Copied' : 'Copy'}
                                </button>
                              </div>
                            ) : (
                              <span className="font-mono text-[11px] text-amber-400">Missing URL</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 align-middle text-xs font-mono text-zinc-300 whitespace-nowrap">
                            {post.mediaType}
                          </td>
                          <td className="py-2.5 pl-3 pr-4 align-middle text-right text-xs font-mono text-zinc-400 tabular-nums whitespace-nowrap">
                            {post.savedAtLabel}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-2.5 border-t border-white/[0.08] bg-[#14151B] flex items-center justify-between text-xs text-zinc-400 tabular-nums">
              <span>
                Showing {filteredPosts.length} of {posts.length} unique posts
              </span>
              <span>{selectedPosts.length} queued for export</span>
            </div>
          </div>

          {/* Detail Preview & Curation Inspector */}
          <div className="xl:col-span-5 bg-[#111216] border border-white/[0.08] rounded-xl p-6 space-y-4">
            {activePost ? (
              <>
                <div className="space-y-1.5 pb-4 border-b border-white/[0.08]">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-base font-semibold text-white">
                      {activePost.authorName}
                    </h3>
                    {activeSafePostUrl && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopyPostUrl(activeSafePostUrl)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-zinc-200 bg-[#181A20] border border-white/[0.1] hover:border-white/[0.25] rounded-md cursor-pointer"
                        >
                          {copiedRowUrl === activeSafePostUrl ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedRowUrl === activeSafePostUrl ? 'Copied' : 'Copy URL'}</span>
                        </button>
                        <a
                          href={activeSafePostUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:underline whitespace-nowrap shrink-0"
                        >
                          <span>Open Post</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    )}
                  </div>
                  {activePost.authorHeadline && (
                    <p className="text-xs text-zinc-400">{activePost.authorHeadline}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 pt-1 tabular-nums">
                    <span className="text-zinc-200">{activePost.mediaType}</span>
                    <span aria-hidden="true">·</span>
                    <span>{(activePost.topics || ['General']).join(', ')}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activePost.intent || 'Update'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Saved {activePost.savedAtLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activePost.readingMinutes || 1} min read</span>
                  </div>
                </div>

                <div className="text-sm text-zinc-200 whitespace-pre-line leading-relaxed max-h-60 overflow-y-auto">
                  {activePost.content}
                </div>

                {/* Curation: Reading Status + Personal Notes */}
                <div className="p-3.5 rounded-lg bg-[#09090B] border border-white/[0.08] space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="wbReadingStatus" className="text-xs font-medium text-zinc-300">
                      Reading Status
                    </label>
                    <select
                      id="wbReadingStatus"
                      value={activePost.readingStatus || 'unread'}
                      onChange={(e) =>
                        handleUpdateActiveMeta(activePost.id, {
                          readingStatus: e.target.value as ReadingStatus,
                        })
                      }
                      className="px-2.5 py-1 text-xs bg-[#181A20] border border-white/[0.12] rounded-md text-zinc-100 focus:outline-none focus:border-[#2563EB]"
                    >
                      <option value="unread">Unread</option>
                      <option value="reading">Reading</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="wbPersonalNotes" className="block text-xs font-medium text-zinc-300">
                      Personal Notes (Included in Obsidian, Notion, AI Context &amp; CSV exports)
                    </label>
                    <textarea
                      id="wbPersonalNotes"
                      rows={3}
                      value={activePost.notes || ''}
                      onChange={(e) =>
                        handleUpdateActiveMeta(activePost.id, { notes: e.target.value })
                      }
                      placeholder="Add takeaways, follow-up tasks, or project links..."
                      className="w-full p-2.5 text-xs bg-[#181A20] border border-white/[0.1] rounded-md text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-white/[0.08] space-y-2.5 text-xs">
                  <div className="space-y-0.5">
                    <div className="font-medium text-zinc-300">Canonical Post URL (Primary Key)</div>
                    {activeSafePostUrl ? (
                      <a
                        href={activeSafePostUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="block font-mono text-blue-400 hover:underline break-all"
                      >
                        {activeSafePostUrl}
                      </a>
                    ) : (
                      <div className="font-mono text-amber-400">
                        Unresolved in snippet — deduplicated via {activePost.urn || activePost.contentHash}
                      </div>
                    )}
                  </div>
                  {activeSafeAuthorUrl && (
                    <div className="space-y-0.5">
                      <div className="font-medium text-zinc-300">Author Profile URL</div>
                      <a
                        href={activeSafeAuthorUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="block font-mono text-zinc-400 hover:text-zinc-200 hover:underline truncate"
                      >
                        {activeSafeAuthorUrl}
                      </a>
                    </div>
                  )}
                  {activePost.urn && (
                    <div className="space-y-0.5">
                      <div className="font-medium text-zinc-300">Activity URN / Content Hash</div>
                      <div className="font-mono text-zinc-400 break-all">{activePost.urn}</div>
                    </div>
                  )}
                  {activePost.mediaUrls.length > 0 && (
                    <div className="space-y-1 pt-1">
                      <div className="font-medium text-zinc-300">Attached URLs</div>
                      {activePost.mediaUrls
                        .map((u) => safeHttpUrl(u))
                        .filter(Boolean)
                        .map((url) => (
                          <a
                            key={url}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="block font-mono text-blue-400 hover:underline truncate"
                          >
                            {url}
                          </a>
                        ))}
                    </div>
                  )}
                  {activePost.hashtags.length > 0 && (
                    <div className="text-zinc-400 pt-1">{activePost.hashtags.join(' · ')}</div>
                  )}
                </div>
              </>
            ) : (
              <div className="py-12 text-center text-sm text-zinc-400">
                Select a post row to inspect its Post URL, full content, and personal notes.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
