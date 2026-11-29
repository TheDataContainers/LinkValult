import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  HardDrive,
  Lock,
  Play,
  ShieldCheck,
} from 'lucide-react';
import {
  formatPostAsObsidianMarkdown,
  formatPostsAsAiContextPack,
  formatPostsAsCsv,
  formatPostsAsNotionCsv,
  formatPostsAsRagJsonl,
  LINKEDIN_DOM_FIXTURES,
  parseLinkedInSavedPostsHtmlWithDiagnostics,
  safeHttpUrl,
  SAMPLE_SAVED_POSTS,
} from '../extension/exporters';
import { ExtensionConfig, SavedPost } from '../extension/types';
import { WorkspaceTab } from './Sidebar';

interface LandingPageProps {
  config: ExtensionConfig;
  onDownloadZip: () => void;
  isDownloadingZip: boolean;
  justDownloaded: boolean;
  onOpenStudio: (tab?: WorkspaceTab) => void;
  onImportExtractedToVault: (posts: SavedPost[]) => void;
}

type HeroStageTab = 'feed' | 'obsidian' | 'privacy';
type FormatPreviewKey = 'obsidian' | 'notion' | 'ai-context' | 'rag-jsonl' | 'csv' | 'sql';

const FORMAT_TABS: { id: FormatPreviewKey; label: string }[] = [
  { id: 'obsidian', label: 'Obsidian Note' },
  { id: 'notion', label: 'Notion CSV' },
  { id: 'ai-context', label: 'AI Context Pack' },
  { id: 'rag-jsonl', label: 'RAG JSONL' },
  { id: 'csv', label: 'Standard CSV' },
  { id: 'sql', label: 'PostgreSQL Upsert' },
];

const PERMISSION_AUDIT_ROWS = [
  {
    scope: 'linkedin.com/my-items/*',
    purpose: 'Loads the pure-JS DOM extractor strictly on your Saved Items feed.',
    boundary: 'Cannot read home feed, direct messages, profile settings, or external sites.',
  },
  {
    scope: 'scripting',
    purpose: 'Runs extraction only after an explicit click on Scan Saved Posts.',
    boundary: 'Never executes automatically on page load or inside background tabs.',
  },
  {
    scope: 'storage',
    purpose: 'Stores multi-year post archives, notes, and sync checkpoints in chrome.storage.local.',
    boundary: 'Serialized background write queue with zero remote servers; inspectable and wipeable.',
  },
  {
    scope: 'downloads',
    purpose: 'Writes exported CSV, JSON, Markdown, Notion, Obsidian .zip, and AI Context files.',
    boundary: 'Triggered strictly by user export clicks; Obsidian .zip runs inside background.js.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  config,
  onDownloadZip,
  isDownloadingZip,
  justDownloaded,
  onOpenStudio,
  onImportExtractedToVault,
}) => {
  const [heroStage, setHeroStage] = useState<HeroStageTab>('feed');
  const [activeFormat, setActiveFormat] = useState<FormatPreviewKey>('obsidian');
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [copiedHeroUrl, setCopiedHeroUrl] = useState<string | null>(null);

  // Live DOM Extraction Sandbox state
  const [selectedFixtureId, setSelectedFixtureId] = useState<string>(LINKEDIN_DOM_FIXTURES[0].id);
  const [sandboxHtml, setSandboxHtml] = useState<string>(LINKEDIN_DOM_FIXTURES[0].html);
  const [sandboxRunTick, setSandboxRunTick] = useState<number>(1);

  const sandboxResult = useMemo(() => {
    void sandboxRunTick;
    return parseLinkedInSavedPostsHtmlWithDiagnostics(sandboxHtml);
  }, [sandboxHtml, sandboxRunTick]);

  const previewSnippet = useMemo(() => {
    const sample = SAMPLE_SAVED_POSTS[0];
    if (activeFormat === 'obsidian') {
      return formatPostAsObsidianMarkdown(sample, config);
    }
    if (activeFormat === 'notion') {
      return formatPostsAsNotionCsv(SAMPLE_SAVED_POSTS.slice(0, 2), config);
    }
    if (activeFormat === 'ai-context') {
      return formatPostsAsAiContextPack(SAMPLE_SAVED_POSTS.slice(0, 2));
    }
    if (activeFormat === 'rag-jsonl') {
      return formatPostsAsRagJsonl(SAMPLE_SAVED_POSTS.slice(0, 2));
    }
    if (activeFormat === 'csv') {
      return formatPostsAsCsv(SAMPLE_SAVED_POSTS.slice(0, 2), config);
    }
    return `CREATE TABLE IF NOT EXISTS saved_posts (
  post_url        TEXT PRIMARY KEY,
  activity_urn    TEXT UNIQUE,
  author_name     TEXT NOT NULL,
  post_content    TEXT NOT NULL,
  media_type      TEXT NOT NULL,
  topics          TEXT,
  intent          TEXT,
  reading_status  TEXT NOT NULL DEFAULT 'unread',
  notes           TEXT,
  extracted_at    TIMESTAMPTZ NOT NULL,
  synced_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO saved_posts (
  post_url, activity_urn, author_name, post_content,
  media_type, topics, intent, reading_status, notes, extracted_at
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
ON CONFLICT (post_url) DO UPDATE SET
  post_content = EXCLUDED.post_content,
  topics       = EXCLUDED.topics,
  synced_at    = NOW();`;
  }, [activeFormat, config]);

  const handleCopyPreview = async () => {
    await navigator.clipboard.writeText(previewSnippet);
    setCopiedSnippet(true);
    window.setTimeout(() => setCopiedSnippet(false), 1500);
  };

  const handleCopyHeroUrl = async (url: string) => {
    if (!url) return;
    await navigator.clipboard.writeText(url);
    setCopiedHeroUrl(url);
    window.setTimeout(() => setCopiedHeroUrl(null), 1500);
  };

  const handleSelectFixture = (fixtureId: string) => {
    const found = LINKEDIN_DOM_FIXTURES.find((f) => f.id === fixtureId);
    if (!found) return;
    setSelectedFixtureId(found.id);
    setSandboxHtml(found.html);
    setSandboxRunTick((n) => n + 1);
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-[#09090B]/90 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            LinkVault
          </a>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-zinc-400">
            <a
              href="#features"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#demo"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Live Demo
            </a>
            <a
              href="#exports"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Exports
            </a>
            <a
              href="#privacy"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Privacy
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onOpenStudio('workbench')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Open Saved Vault</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Stage */}
        <section className="relative overflow-hidden border-b border-white/[0.08]">
          <div
            className="pointer-events-none absolute inset-x-0 -top-40 h-[420px] opacity-40"
            style={{
              background:
                'radial-gradient(60% 60% at 50% 0%, rgba(37, 99, 235, 0.28) 0%, rgba(9, 9, 11, 0) 100%)',
            }}
            aria-hidden="true"
          />

          <div className="relative max-w-6xl mx-auto px-6 pt-16 pb-16 lg:pt-24 lg:pb-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
              {/* Left Column: Proposition & Action */}
              <div className="lg:col-span-6 space-y-7">
                <div className="text-xs font-medium text-zinc-400 tracking-wide">
                  Manifest V3 Chrome Extension · Zero Outbound Requests · MIT Open Source
                </div>

                <h1
                  className="font-display font-bold tracking-[-0.03em] text-white leading-[1.06]"
                  style={{ fontSize: 'clamp(2.5rem, 4.4vw, 3.75rem)', textWrap: 'balance' }}
                >
                  Turn LinkedIn saved bookmarks into a clean, deduplicated local knowledge base.
                </h1>

                <p className="text-base sm:text-lg text-zinc-400 leading-relaxed max-w-xl">
                  Recover canonical Post URLs, classify Video, Article, Document, Image, and Text posts accurately,
                  cluster by topic, and export to Obsidian, Notion, CSV, or AI Context Packs—100% locally in Chrome.
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <button
                    type="button"
                    onClick={onDownloadZip}
                    disabled={isDownloadingZip}
                    className="inline-flex items-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-zinc-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {justDownloaded ? <Check className="w-4 h-4" /> : <Download className="w-4 h-4" />}
                    <span>
                      {isDownloadingZip
                        ? 'Building Package...'
                        : justDownloaded
                        ? 'Extension .zip Saved'
                        : 'Download Extension (.zip)'}
                    </span>
                  </button>

                  <a
                    href="#demo"
                    className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-zinc-200 hover:text-white border border-white/15 hover:border-white/30 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 text-[#60A5FA]" />
                    <span>Test Live HTML Extractor</span>
                  </a>
                </div>
              </div>

              {/* Right Column: Interactive Product Stage */}
              <div className="lg:col-span-6">
                <div className="rounded-xl border border-white/[0.1] bg-[#111216] overflow-hidden shadow-2xl shadow-black/60">
                  <div className="px-4 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3 bg-[#14151B]">
                    <div className="text-xs font-mono text-zinc-400">linkvault · saved-vault</div>
                    <div className="flex items-center gap-1 p-0.5 bg-black/40 rounded-lg border border-white/[0.06]">
                      {(
                        [
                          { id: 'feed', label: 'Vault & URLs' },
                          { id: 'obsidian', label: 'Obsidian' },
                          { id: 'privacy', label: 'Privacy Audit' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setHeroStage(tab.id)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            heroStage === tab.id
                              ? 'bg-zinc-800 text-white'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {heroStage === 'feed' && (
                    <div className="p-5 space-y-3">
                      <div className="flex items-center justify-between text-xs text-zinc-400 pb-2 border-b border-white/[0.06] tabular-nums">
                        <span>Canonical Key Deduplication · 100% URL Resolved</span>
                        <span className="font-mono text-zinc-300">0 dupes</span>
                      </div>
                      {[SAMPLE_SAVED_POSTS[4], SAMPLE_SAVED_POSTS[2], SAMPLE_SAVED_POSTS[0]].map((post) => {
                        const safePostUrl = safeHttpUrl(post.postUrl);
                        return (
                          <div
                            key={post.id}
                            className="p-3.5 rounded-lg bg-white/[0.02] border border-white/[0.06] hover:border-white/[0.14] transition-colors space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-sm font-semibold text-zinc-100 truncate">
                                {post.authorName}
                              </span>
                              <span className="text-xs font-mono text-zinc-400 tabular-nums whitespace-nowrap shrink-0">
                                {post.mediaType} · {post.topics?.[0]} · {post.savedAtLabel}
                              </span>
                            </div>
                            <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                              {post.content.replace(/\n+/g, ' ')}
                            </p>
                            {safePostUrl && (
                              <div className="flex items-center justify-between gap-2 pt-0.5">
                                <a
                                  href={safePostUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[11px] font-mono text-blue-400 hover:underline truncate"
                                >
                                  {safePostUrl.replace('https://www.', '')}
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleCopyHeroUrl(safePostUrl)}
                                  className="text-[11px] font-mono text-zinc-300 hover:text-white px-2 py-0.5 rounded border border-white/10 hover:border-white/25 whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  {copiedHeroUrl === safePostUrl ? 'Copied' : 'Copy URL'}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {heroStage === 'obsidian' && (
                    <div className="p-5 space-y-3">
                      <div className="flex items-center justify-between text-xs text-zinc-400 pb-2 border-b border-white/[0.06]">
                        <span className="font-mono">posts/2026-11-elena-rostova-028096.md</span>
                        <span className="text-zinc-300">YAML + Topics + Notes</span>
                      </div>
                      <pre className="text-xs font-mono text-zinc-300 leading-relaxed overflow-x-auto max-h-[280px]">
                        {formatPostAsObsidianMarkdown(SAMPLE_SAVED_POSTS[0], config)}
                      </pre>
                    </div>
                  )}

                  {heroStage === 'privacy' && (
                    <div className="p-5 space-y-4">
                      <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
                        <span className="text-sm font-semibold text-white">Local Storage Sandbox</span>
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>0 Outbound Calls</span>
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-3">
                        <div className="p-3 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                          <div className="text-[11px] text-zinc-400">Network Calls</div>
                          <div className="text-lg font-mono font-semibold text-white tabular-nums mt-0.5">0</div>
                        </div>
                        <div className="p-3 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                          <div className="text-[11px] text-zinc-400">Bundled Fonts</div>
                          <div className="text-sm font-mono font-semibold text-white mt-1 truncate">8 .woff2</div>
                        </div>
                        <div className="p-3 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                          <div className="text-[11px] text-zinc-400">Storage API</div>
                          <div className="text-sm font-mono font-semibold text-white mt-1">local</div>
                        </div>
                      </div>
                      <div className="p-3.5 rounded-lg bg-white/[0.02] border border-white/[0.06] text-xs text-zinc-400 leading-relaxed">
                        Zero Google Fonts requests, zero remote scripts, and all ZIP exports execute via bundled{' '}
                        <span className="font-mono text-zinc-200">fflate</span> inside Chrome&apos;s background service worker.
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 4-Column Factual Architecture Strip */}
            <div className="mt-14 grid grid-cols-2 lg:grid-cols-4 border border-white/[0.08] bg-[#111216] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08]">
              <div className="p-5 sm:p-6">
                <div className="font-mono text-2xl font-bold text-white tabular-nums">0</div>
                <div className="text-xs text-zinc-400 mt-1">Outbound network calls or telemetry hooks</div>
              </div>
              <div className="p-5 sm:p-6">
                <div className="font-mono text-2xl font-bold text-white tabular-nums">4-Layer</div>
                <div className="text-xs text-zinc-400 mt-1">Activity ID, URL, URN &amp; ContentHash dedup</div>
              </div>
              <div className="p-5 sm:p-6">
                <div className="font-mono text-2xl font-bold text-white tabular-nums">7 Exports</div>
                <div className="text-xs text-zinc-400 mt-1">CSV, Notion, Obsidian, AI Pack, RAG JSONL</div>
              </div>
              <div className="p-5 sm:p-6">
                <div className="font-mono text-2xl font-bold text-white tabular-nums">5 Types</div>
                <div className="text-xs text-zinc-400 mt-1">Accurate Video, Article, Document, Image, Text</div>
              </div>
            </div>
          </div>
        </section>

        {/* 01. 6-Capability Bento Feature Showcase */}
        <section id="features" className="max-w-6xl mx-auto px-6 py-20 border-b border-white/[0.08]">
          <div className="max-w-2xl mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              01. Built like a local data pipeline, not a fragile scraper
            </h2>
            <p className="text-sm sm:text-base text-zinc-400 mt-2.5 leading-relaxed">
              Every selector, deduplication key, and export pipeline is engineered to eliminate broken URLs,
              misclassified media types, and infinite-scroll duplicates.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Marquee Card 1: 2 cols */}
            <div className="md:col-span-2 bg-[#111216] border border-white/[0.08] rounded-xl p-7 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <div className="text-xs font-medium text-blue-400">Canonical Post URL Recovery</div>
                <h3 className="font-display text-xl font-semibold text-white">
                  Unwraps SDUI <span className="font-mono text-base">fsd_update</span> &amp; URL-encoded URNs into direct permalinks
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed max-w-2xl">
                  LinkedIn&apos;s Saved Posts DOM hides permalinks inside <span className="font-mono text-zinc-300">urn%3Ali%3Afsd_update%3A(...)</span>{' '}
                  tracking scopes and mixes author profile anchors above post copy. LinkVault recursively decodes URNs,
                  excludes <span className="font-mono text-zinc-300">/in/</span> and <span className="font-mono text-zinc-300">/company/</span>{' '}
                  links, and synthesizes canonical <span className="font-mono text-zinc-300">/feed/update/urn:li:activity:...</span> URLs.
                </p>
              </div>
              <div className="pt-4 border-t border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-mono">
                <div className="p-3 rounded-lg bg-[#09090B] border border-white/[0.06] text-zinc-400 truncate">
                  urn%3Ali%3Afsd_update%3A(urn%3Ali%3Aactivity%3A7271001122...)
                </div>
                <div className="p-3 rounded-lg bg-[#09090B] border border-blue-500/30 text-blue-400 truncate">
                  → linkedin.com/feed/update/urn:li:activity:7271001122...
                </div>
              </div>
            </div>

            {/* Card 2 */}
            <div className="bg-[#111216] border border-white/[0.08] rounded-xl p-7 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="text-xs font-medium text-zinc-400">Strict Media Classification</div>
                <h3 className="font-display text-lg font-semibold text-white">
                  Separates Video, Article, Document, Image &amp; Text
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Detects lazy <span className="font-mono text-zinc-300">.vjs-poster</span> videos before playback,
                  distinguishes preview-card <span className="font-mono text-zinc-300">lnkd.in</span> articles from
                  inline text links, and excludes author avatars without layout reflow.
                </p>
              </div>
              <div className="text-xs font-mono text-zinc-400 pt-3 border-t border-white/[0.06]">
                Video → Document → Article → Image → Text
              </div>
            </div>

            {/* Card 3 */}
            <div className="bg-[#111216] border border-white/[0.08] rounded-xl p-7 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="text-xs font-medium text-zinc-400">4-Layer Atomic Deduplication</div>
                <h3 className="font-display text-lg font-semibold text-white">
                  Zero duplicate rows across multi-year syncs
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Cross-indexes numeric Activity IDs across <span className="font-mono text-zinc-300">/posts/</span> and{' '}
                  <span className="font-mono text-zinc-300">/feed/update/</span> formats, replaces fragile positional keys
                  with deterministic <span className="font-mono text-zinc-300">contentHash</span>, and serializes writes in{' '}
                  <span className="font-mono text-zinc-300">background.js</span>.
                </p>
              </div>
              <div className="text-xs font-mono text-zinc-400 pt-3 border-t border-white/[0.06]">
                WeakSet DOM guard + single-writer batch queue
              </div>
            </div>

            {/* Card 4 */}
            <div className="bg-[#111216] border border-white/[0.08] rounded-xl p-7 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="text-xs font-medium text-zinc-400">Deterministic Intelligence</div>
                <h3 className="font-display text-lg font-semibold text-white">
                  Word-boundary Topic Clustering &amp; Personal Queue
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Automatically classifies saved posts into Engineering, AI &amp; LLMs, Product, Design, Growth, and
                  Career using zero-API word-boundary rules, plus local Unread / Reading / Archived status and notes.
                </p>
              </div>
              <div className="text-xs font-mono text-zinc-400 pt-3 border-t border-white/[0.06]">
                100% local regex clustering · notes preserved on sync
              </div>
            </div>

            {/* Card 5 */}
            <div className="bg-[#111216] border border-white/[0.08] rounded-xl p-7 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="text-xs font-medium text-zinc-400">7 Local Export Targets</div>
                <h3 className="font-display text-lg font-semibold text-white">
                  Popup 5-format parity &amp; AI Knowledge Packs
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Export directly from the 380px popup or full vault into CSV, Notion CSV, JSON, Markdown,{' '}
                  <span className="font-mono text-zinc-300">fflate</span> Obsidian <span className="font-mono text-zinc-300">.zip</span>{' '}
                  (never aborted on popup close), NotebookLM Context Pack <span className="font-mono text-zinc-300">.md</span>, or RAG <span className="font-mono text-zinc-300">.jsonl</span>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenStudio('workbench')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 pt-3 border-t border-white/[0.06] cursor-pointer"
              >
                <span>Open Saved Vault Workbench</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* 02. Live Interactive DOM Extraction Sandbox */}
        <section id="demo" className="max-w-6xl mx-auto px-6 py-20 border-b border-white/[0.08]">
          <div className="flex flex-wrap items-end justify-between gap-6 mb-8">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                02. Live DOM Extraction &amp; URL Recovery Sandbox
              </h2>
              <p className="text-sm sm:text-base text-zinc-400 mt-2.5 leading-relaxed">
                Test the exact parser used by LinkVault against realistic LinkedIn Saved Posts HTML edge cases—or paste
                your own snippet to verify Post URL recovery and media accuracy immediately.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#111216] border border-white/[0.08] rounded-lg">
              {LINKEDIN_DOM_FIXTURES.map((fixture) => (
                <button
                  key={fixture.id}
                  type="button"
                  onClick={() => handleSelectFixture(fixture.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedFixtureId === fixture.id
                      ? 'bg-[#2563EB] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {fixture.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Input Fixture HTML */}
            <div className="lg:col-span-6 bg-[#111216] border border-white/[0.08] rounded-xl overflow-hidden flex flex-col">
              <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-zinc-300">
                  Input LinkedIn Saved Post DOM HTML
                </span>
                <button
                  type="button"
                  onClick={() => setSandboxRunTick((n) => n + 1)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                  <span>Run Local Parser</span>
                </button>
              </div>
              <textarea
                aria-label="LinkedIn DOM HTML input"
                value={sandboxHtml}
                onChange={(e) => setSandboxHtml(e.target.value)}
                rows={12}
                className="flex-1 w-full bg-[#09090B] text-zinc-200 p-4 font-mono text-xs leading-relaxed focus:outline-none resize-y border-0"
              />
            </div>

            {/* Live Extraction Diagnostics & Output */}
            <div className="lg:col-span-6 bg-[#111216] border border-white/[0.08] rounded-xl overflow-hidden flex flex-col justify-between">
              <div className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
                  <span className="text-xs font-medium text-zinc-300">
                    Extraction Quality Diagnostics
                  </span>
                  <span className="font-mono text-xs text-emerald-400 tabular-nums">
                    {sandboxResult.diagnostics.urlResolutionRate}% Post URL Resolved
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-3 text-center">
                  <div className="p-3 rounded-lg bg-[#09090B] border border-white/[0.06]">
                    <div className="text-[11px] text-zinc-400">Posts</div>
                    <div className="font-mono text-lg font-bold text-white tabular-nums mt-0.5">
                      {sandboxResult.diagnostics.totalCards}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#09090B] border border-white/[0.06]">
                    <div className="text-[11px] text-zinc-400">URLs Found</div>
                    <div className="font-mono text-lg font-bold text-blue-400 tabular-nums mt-0.5">
                      {sandboxResult.diagnostics.resolvedUrls}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#09090B] border border-white/[0.06]">
                    <div className="text-[11px] text-zinc-400">URNs Unwrapped</div>
                    <div className="font-mono text-lg font-bold text-white tabular-nums mt-0.5">
                      {sandboxResult.diagnostics.decodedUrns}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#09090B] border border-white/[0.06]">
                    <div className="text-[11px] text-zinc-400">Dupes</div>
                    <div className="font-mono text-lg font-bold text-white tabular-nums mt-0.5">
                      {sandboxResult.diagnostics.duplicatesSkipped}
                    </div>
                  </div>
                </div>

                {sandboxResult.posts.length === 0 ? (
                  <div className="p-6 rounded-lg bg-[#09090B] border border-white/[0.06] text-xs text-zinc-400 text-center">
                    No LinkedIn post cards recognized in the HTML above. Select a fixture preset or paste a &lt;li&gt; container.
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[260px] overflow-y-auto">
                    {sandboxResult.posts.map((post) => {
                      const safeUrl = safeHttpUrl(post.postUrl);
                      return (
                        <div
                          key={post.id}
                          className="p-4 rounded-lg bg-[#09090B] border border-white/[0.08] space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-white">{post.authorName}</span>
                            <span className="text-xs font-mono text-zinc-300">
                              {post.mediaType} · {(post.topics || ['General']).join(', ')} · {post.intent}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                            {post.content}
                          </p>
                          <div className="pt-1 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                            <span className="text-zinc-500 truncate">{post.urn}</span>
                            {safeUrl ? (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-blue-400 hover:underline truncate max-w-full"
                              >
                                <span className="truncate">{safeUrl}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            ) : (
                              <span className="text-amber-400">Fallback hash key</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="px-5 py-3.5 border-t border-white/[0.08] bg-[#14151B] flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-zinc-400">
                  Deterministic browser-local extraction · Zero server round-trips
                </span>
                <button
                  type="button"
                  disabled={sandboxResult.posts.length === 0}
                  onClick={() => onImportExtractedToVault(sandboxResult.posts)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 hover:text-blue-300 disabled:text-zinc-600 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Save Extracted Post(s) to Vault</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 03. Knowledge-Base, AI & Database Exports */}
        <section id="exports" className="max-w-6xl mx-auto px-6 py-20 border-b border-white/[0.08]">
          <div className="flex flex-wrap items-end justify-between gap-6 mb-8">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                03. Export straight to Obsidian, Notion, AI Context, or SQL
              </h2>
              <p className="text-sm sm:text-base text-zinc-400 mt-2.5 leading-relaxed">
                Zero cloud sync tokens required. Generate clean local packages ready for your second brain, NotebookLM,
                vector index, or PostgreSQL warehouse.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#111216] border border-white/[0.08] rounded-lg">
              {FORMAT_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveFormat(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeFormat === tab.id
                      ? 'bg-[#2563EB] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-[#111216] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-400">
              <span>
                {activeFormat === 'obsidian' &&
                  'Multi-file .zip vault with YAML frontmatter, topic links, personal notes, and [[Author]] wikilinks.'}
                {activeFormat === 'notion' &&
                  'Notion-ready CSV with Title, Topics, Intent, Reading Status, clean Tags, and Post URL.'}
                {activeFormat === 'ai-context' &&
                  'Topic-clustered Markdown briefing ready to upload straight into NotebookLM, Claude Projects, or ChatGPT.'}
                {activeFormat === 'rag-jsonl' &&
                  'Line-delimited JSONL chunks with canonical IDs and structured metadata for local vector indexing.'}
                {activeFormat === 'csv' &&
                  'UTF-8 BOM spreadsheet schema with formula-injection safety compatible with Excel, Sheets, and Pandas.'}
                {activeFormat === 'sql' &&
                  'Idempotent PostgreSQL table schema and ON CONFLICT (post_url) DO UPDATE routine.'}
              </span>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={handleCopyPreview}
                  className="inline-flex items-center gap-1.5 text-zinc-300 hover:text-white transition-colors cursor-pointer"
                >
                  {copiedSnippet ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedSnippet ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenStudio('sync')}
                  className="font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  View full schema
                </button>
              </div>
            </div>
            <pre className="bg-[#0B0C10] text-zinc-200 p-6 overflow-x-auto font-mono text-xs leading-relaxed max-h-80">
              {previewSnippet}
            </pre>
          </div>
        </section>

        {/* 04. Verifiable Privacy & Chrome Web Store Privacy Policy (#privacy) */}
        <section id="privacy" className="max-w-6xl mx-auto px-6 py-20 border-b border-white/[0.08]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start mb-10">
            <div className="lg:col-span-5 space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-400">
                <ShieldCheck className="w-4 h-4" />
                <span>Verifiable Local Architecture · Zero Data Collected</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                04. Privacy &amp; Data Safety Guarantee
              </h2>
              <p className="text-sm sm:text-base text-zinc-400 leading-relaxed">
                Every parser, deduplication Set, local font asset, and exporter runs strictly inside your browser. Open
                the extension&apos;s <strong className="text-zinc-200 font-medium">Privacy &amp; Data Safety</strong> tab
                anytime to inspect disk bytes used or wipe all local storage.
              </p>

              <div className="space-y-3 pt-2">
                <div className="p-4 rounded-xl bg-[#111216] border border-white/[0.08] flex items-start gap-3">
                  <Lock className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-white">Zero Telemetry or Remote Code</div>
                    <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                      Zero analytics scripts, zero CDN font calls, zero external endpoints, and all source files
                      auditable under MIT.
                    </p>
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-[#111216] border border-white/[0.08] flex items-start gap-3">
                  <HardDrive className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-white">On-Device Local Storage Sandbox</div>
                    <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                      Posts, notes, and sync checkpoints reside solely in chrome.storage.local managed by a serialized
                      background.js queue.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Permission Scope Audit Table */}
            <div className="lg:col-span-7 bg-[#111216] border border-white/[0.08] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-white/[0.08]">
                <h3 className="font-display text-base font-semibold text-white">
                  Manifest V3 Permission Scope Audit
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Every permission declared in manifest.json and its technical boundary.
                </p>
              </div>
              <div className="divide-y divide-white/[0.06]">
                {PERMISSION_AUDIT_ROWS.map((row) => (
                  <div key={row.scope} className="px-6 py-4 space-y-1">
                    <div className="font-mono text-xs font-medium text-blue-400">{row.scope}</div>
                    <div className="text-sm text-zinc-200">{row.purpose}</div>
                    <div className="text-xs text-zinc-400">{row.boundary}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Full CWS Privacy Policy */}
          <div className="bg-[#111216] border border-white/[0.08] rounded-xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-white/[0.08]">
              <h3 className="font-display text-base font-semibold text-white">LinkVault Privacy Policy</h3>
              <span className="text-xs text-zinc-400">Effective November 2026 · Zero Data Collection</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-zinc-400 leading-relaxed">
              <div className="space-y-1.5">
                <div className="font-semibold text-zinc-200">1. No Collection or Transmission</div>
                <p>
                  LinkVault does not collect, transmit, or sell personal data, browsing history, LinkedIn credentials,
                  cookies, or saved post contents to any server or third party.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="font-semibold text-zinc-200">2. Local Storage Control</div>
                <p>
                  Preferences, sync checkpoints, personal notes, and extracted posts remain in Chrome&apos;s local
                  storage on your computer and can be exported or wiped anytime from the extension UI.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="font-semibold text-zinc-200">3. Independent Open Source</div>
                <p>
                  LinkVault is licensed under the MIT License for transparent inspection and is not affiliated with,
                  endorsed by, or sponsored by LinkedIn Corporation.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Action */}
        <section className="max-w-6xl mx-auto px-6 py-16">
          <div className="bg-[#111216] border border-white/[0.08] rounded-xl p-8 sm:p-10 flex flex-wrap items-center justify-between gap-6">
            <div className="max-w-xl space-y-1.5">
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                Start archiving your saved posts locally
              </h2>
              <p className="text-sm text-zinc-400">
                Download the unpacked Manifest V3 Chrome extension or open the Saved Vault workbench right now.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onDownloadZip}
                disabled={isDownloadingZip}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-zinc-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{isDownloadingZip ? 'Packaging...' : 'Download Extension (.zip)'}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenStudio('workbench')}
                className="px-4 py-2.5 text-sm font-medium text-zinc-300 hover:text-white border border-white/10 hover:border-white/25 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Saved Vault
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-white/[0.08] bg-[#09090B]">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-500">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-display font-semibold text-zinc-200">LinkVault</span>
            <span aria-hidden="true">·</span>
            <span>MIT Open Source</span>
            <span aria-hidden="true">·</span>
            <span>Independent utility; not affiliated with LinkedIn Corporation.</span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#features" className="hover:text-zinc-200 transition-colors">
              Features
            </a>
            <a href="#demo" className="hover:text-zinc-200 transition-colors">
              Live Demo
            </a>
            <a href="#exports" className="hover:text-zinc-200 transition-colors">
              Exports
            </a>
            <a href="#privacy" className="hover:text-zinc-200 transition-colors">
              Privacy Policy
            </a>
            <button
              type="button"
              onClick={() => onOpenStudio('workbench')}
              className="hover:text-zinc-200 transition-colors cursor-pointer"
            >
              Saved Vault
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
