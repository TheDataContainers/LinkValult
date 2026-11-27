import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  Download,
  ExternalLink,
  Play,
  RotateCcw,
  Square,
} from 'lucide-react';
import {
  downloadObsidianVaultZip,
  exportPostsWithConfig,
  formatPostsAsCsv,
  formatPostsAsJson,
  formatPostsAsMarkdown,
  formatPostsAsNotionCsv,
  safeHttpUrl,
  SAMPLE_SAVED_POSTS,
} from '../extension/exporters';
import { ExportFormat, ExtensionConfig, SavedPost } from '../extension/types';

interface ExtensionStudioProps {
  config: ExtensionConfig;
  onChangeConfig: (next: ExtensionConfig) => void;
  onDownloadZip: () => void;
  isDownloadingZip: boolean;
  onOpenWorkbenchWithPosts: (posts: SavedPost[]) => void;
}

type SimTabContext = 'saved-posts' | 'other-site';
type PopupSimFormat = ExportFormat | 'notion-csv' | 'obsidian';

export const ExtensionStudio: React.FC<ExtensionStudioProps> = ({
  config,
  onChangeConfig,
  onDownloadZip,
  isDownloadingZip,
  onOpenWorkbenchWithPosts,
}) => {
  const [simContext, setSimContext] = useState<SimTabContext>('saved-posts');
  const [simScanning, setSimScanning] = useState(false);
  const [simCount, setSimCount] = useState(0);
  const [simDupes, setSimDupes] = useState(0);
  const [simIncremental, setSimIncremental] = useState(config.incrementalSync);
  const [simKnownCount, setSimKnownCount] = useState(2);
  const [simStoppedEarly, setSimStoppedEarly] = useState(false);
  const [simFormat, setSimFormat] = useState<PopupSimFormat>(config.defaultFormat);
  const [simCopied, setSimCopied] = useState(false);
  const [simCopiedUrl, setSimCopiedUrl] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setSimFormat(config.defaultFormat);
  }, [config.defaultFormat]);

  useEffect(() => {
    setSimIncremental(config.incrementalSync);
  }, [config.incrementalSync]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
    };
  }, []);

  const maxAvailable =
    simIncremental && simKnownCount > 0
      ? Math.max(1, SAMPLE_SAVED_POSTS.length - simKnownCount)
      : SAMPLE_SAVED_POSTS.length;

  const targetSimTotal =
    config.maxPosts > 0 ? Math.min(config.maxPosts, maxAvailable) : maxAvailable;

  const startSimulatedScan = () => {
    if (simScanning) return;
    setSimScanning(true);
    setSimCount(0);
    setSimDupes(0);
    setSimStoppedEarly(false);

    const stepMs = Math.max(220, Math.min(600, Math.round(config.scrollDelayMs / 3)));
    let current = 0;

    timerRef.current = window.setInterval(() => {
      current += 1;
      setSimCount(current);
      if (config.deduplicateByUrl && current === 2) {
        setSimDupes((d) => d + 1);
      }
      if (current >= targetSimTotal) {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        if (simIncremental && simKnownCount > 0) {
          setSimDupes((d) => d + config.earlyExitThreshold);
          setSimStoppedEarly(true);
        }
        setSimScanning(false);
      }
    }, stepMs);
  };

  const stopSimulatedScan = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setSimScanning(false);
  };

  const resetSimulation = () => {
    stopSimulatedScan();
    setSimCount(0);
    setSimDupes(0);
    setSimStoppedEarly(false);
  };

  const simPosts = SAMPLE_SAVED_POSTS.slice(0, simCount);
  const simResolvedCount = simPosts.filter((p) => Boolean(safeHttpUrl(p.postUrl))).length;
  const simResolvedRate =
    simCount > 0 ? `${Math.round((simResolvedCount / simCount) * 100)}%` : '--';

  const handleSimDownload = () => {
    if (!simPosts.length) return;
    if (simFormat === 'obsidian') {
      void downloadObsidianVaultZip(simPosts, config);
    } else {
      exportPostsWithConfig(simPosts, config, simFormat);
    }
  };

  const handleSimCopy = async () => {
    if (!simPosts.length) return;
    const text =
      simFormat === 'csv'
        ? formatPostsAsCsv(simPosts, config)
        : simFormat === 'notion-csv'
        ? formatPostsAsNotionCsv(simPosts, config)
        : simFormat === 'json'
        ? formatPostsAsJson(simPosts, config)
        : formatPostsAsMarkdown(simPosts, config);
    await navigator.clipboard.writeText(text);
    setSimCopied(true);
    window.setTimeout(() => setSimCopied(false), 1500);
  };

  const handleCopySimPostUrl = async (url: string) => {
    await navigator.clipboard.writeText(url);
    setSimCopiedUrl(url);
    window.setTimeout(() => setSimCopiedUrl(null), 1400);
  };

  const toggleMetadata = (key: keyof ExtensionConfig['includeMetadata']) => {
    if (key === 'postUrl') return;
    onChangeConfig({
      ...config,
      includeMetadata: {
        ...config.includeMetadata,
        [key]: !config.includeMetadata[key],
      },
    });
  };

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        {/* Left: Scraper & Sync Configuration */}
        <div className="xl:col-span-7 bg-[#111216] border border-white/[0.08] rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-white/[0.08]">
            <div>
              <h2 className="font-display text-lg font-semibold tracking-tight text-white">
                Extension Bundle Configuration
              </h2>
              <p className="text-sm text-zinc-400 mt-1">
                Configure scraper pacing, deduplication, and incremental sync baked into your Manifest V3 package.
              </p>
            </div>
            <button
              type="button"
              onClick={onDownloadZip}
              disabled={isDownloadingZip}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-zinc-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{isDownloadingZip ? 'Packaging...' : 'Download .zip'}</span>
            </button>
          </div>

          {/* Default Format Segmented Control */}
          <div className="space-y-2">
            <label className="block text-sm font-medium text-zinc-200">
              Default Export Format
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#09090B] border border-white/[0.08] rounded-xl">
              {(['csv', 'json', 'markdown'] as ExportFormat[]).map((fmt) => {
                const active = config.defaultFormat === fmt;
                const label =
                  fmt === 'csv'
                    ? 'CSV Spreadsheet'
                    : fmt === 'json'
                    ? 'Structured JSON'
                    : 'Markdown Notes';
                return (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => onChangeConfig({ ...config, defaultFormat: fmt })}
                    className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#2563EB] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Timing & Limit Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="scrollDelayRange" className="text-sm font-medium text-zinc-200">
                  Scroll Pagination Pacing
                </label>
                <span className="font-mono text-xs font-medium text-blue-400 tabular-nums">
                  {config.scrollDelayMs} ms
                </span>
              </div>
              <input
                id="scrollDelayRange"
                type="range"
                min={1000}
                max={3500}
                step={100}
                value={config.scrollDelayMs}
                onChange={(e) =>
                  onChangeConfig({ ...config, scrollDelayMs: Number(e.target.value) })
                }
                className="w-full accent-[#2563EB] cursor-pointer"
              />
              <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                <span>1600–2000ms recommended for multi-year backlogs.</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {[1600, 1800, 2000].map((ms) => (
                    <button
                      key={ms}
                      type="button"
                      onClick={() => onChangeConfig({ ...config, scrollDelayMs: ms })}
                      className={`font-mono text-[11px] px-1.5 py-0.5 rounded-md border cursor-pointer tabular-nums transition-colors ${
                        config.scrollDelayMs === ms
                          ? 'border-[#2563EB] text-blue-400 bg-blue-500/15'
                          : 'border-white/[0.1] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {ms}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="maxPostsSelect" className="block text-sm font-medium text-zinc-200">
                Default Post Cap
              </label>
              <select
                id="maxPostsSelect"
                value={config.maxPosts}
                onChange={(e) =>
                  onChangeConfig({ ...config, maxPosts: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm bg-[#09090B] border border-white/[0.12] rounded-lg text-zinc-100 focus:outline-none focus:border-[#2563EB]"
              >
                <option value={0}>Unlimited (Full multi-year backlog)</option>
                <option value={50}>Latest 50 posts</option>
                <option value={100}>Latest 100 posts</option>
                <option value={250}>Latest 250 posts</option>
                <option value={500}>Latest 500 posts</option>
              </select>
              <p className="text-xs text-zinc-400">
                Can also be overridden per scan directly inside the extension popup.
              </p>
            </div>
          </div>

          {/* Incremental Sync & Deduplication */}
          <div className="pt-4 border-t border-white/[0.08] grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-3">
              <div className="text-sm font-medium text-zinc-200">
                Deduplication &amp; Incremental Sync
              </div>

              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.deduplicateByUrl}
                  onChange={(e) =>
                    onChangeConfig({ ...config, deduplicateByUrl: e.target.checked })
                  }
                  className="mt-0.5 w-4 h-4 accent-[#2563EB] rounded"
                />
                <span className="text-sm text-zinc-300">
                  4-layer <span className="font-mono text-xs text-white">Set</span> deduplication by Activity ID, URL, URN &amp; ContentHash
                </span>
              </label>

              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.incrementalSync}
                  onChange={(e) =>
                    onChangeConfig({ ...config, incrementalSync: e.target.checked })
                  }
                  className="mt-0.5 w-4 h-4 accent-[#2563EB] rounded"
                />
                <span className="text-sm text-zinc-300">
                  Incremental sync (stop top-down scan on known Post URL)
                </span>
              </label>

              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.autoExpandSeeMore}
                  onChange={(e) =>
                    onChangeConfig({ ...config, autoExpandSeeMore: e.target.checked })
                  }
                  className="mt-0.5 w-4 h-4 accent-[#2563EB] rounded"
                />
                <span className="text-sm text-zinc-300">
                  Auto-click <span className="font-mono text-xs text-white">“see more”</span> on truncated posts
                </span>
              </label>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="earlyExitThreshold" className="block text-sm font-medium text-zinc-200">
                  Early-Exit Threshold
                </label>
                <select
                  id="earlyExitThreshold"
                  disabled={!config.incrementalSync}
                  value={config.earlyExitThreshold}
                  onChange={(e) =>
                    onChangeConfig({ ...config, earlyExitThreshold: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#09090B] border border-white/[0.12] rounded-lg text-zinc-100 disabled:opacity-50 focus:outline-none focus:border-[#2563EB]"
                >
                  <option value={1}>Stop on 1st known post (fastest)</option>
                  <option value={2}>Stop after 2 consecutive known posts</option>
                  <option value={3}>Stop after 3 consecutive known posts</option>
                </select>
                <p className="text-xs text-zinc-400">
                  Guards against false early exits if a single older item was bumped.
                </p>
              </div>

              <div className="space-y-2">
                <label htmlFor="filenamePrefix" className="block text-sm font-medium text-zinc-200">
                  Export Filename Prefix
                </label>
                <input
                  id="filenamePrefix"
                  type="text"
                  value={config.filenamePrefix}
                  onChange={(e) =>
                    onChangeConfig({ ...config, filenamePrefix: e.target.value })
                  }
                  placeholder="linkedin-saved-posts"
                  className="w-full px-3 py-2 text-sm font-mono bg-[#09090B] border border-white/[0.12] rounded-lg text-zinc-100 focus:outline-none focus:border-[#2563EB]"
                />
              </div>
            </div>
          </div>

          {/* Metadata Fields */}
          <div className="pt-4 border-t border-white/[0.08] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-zinc-200">Export Schema Columns</span>
              <span className="text-xs text-zinc-400">
                Canonical Post URL &amp; Activity URN always included as unique keys
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {(
                [
                  ['postUrl', 'Post URL (Primary Key)'],
                  ['authorHeadline', 'Author Headline'],
                  ['authorUrl', 'Author Profile URL'],
                  ['savedAge', 'Saved Age'],
                  ['mediaLinks', 'Attached Links'],
                  ['hashtags', 'Hashtags'],
                ] as const
              ).map(([key, label]) => {
                const locked = key === 'postUrl';
                return (
                  <label
                    key={key}
                    className={`flex items-center gap-2.5 text-sm ${
                      locked ? 'text-zinc-500 cursor-not-allowed' : 'text-zinc-300 cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={locked ? true : config.includeMetadata[key]}
                      disabled={locked}
                      onChange={() => toggleMetadata(key)}
                      className="w-4 h-4 accent-[#2563EB] rounded"
                    />
                    <span>{label}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Interactive Chrome Extension Popup Simulator */}
        <div className="xl:col-span-5 bg-[#111216] border border-white/[0.08] rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
            <div>
              <h2 className="font-display text-lg font-semibold tracking-tight text-white">
                Popup Simulator (v2.0 Parity)
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Preview <span className="font-mono text-zinc-300">popup.html</span> 5-format export, URL resolution %, and 15-item URL preview.
              </p>
            </div>
            <button
              type="button"
              onClick={resetSimulation}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:text-white bg-[#181A20] border border-white/[0.1] rounded-lg transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#09090B] border border-white/[0.08] rounded-xl">
            <button
              type="button"
              onClick={() => setSimContext('saved-posts')}
              className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                simContext === 'saved-posts'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              On /my-items/saved-posts/
            </button>
            <button
              type="button"
              onClick={() => {
                stopSimulatedScan();
                setSimContext('other-site');
              }}
              className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                simContext === 'other-site'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              On Other Tab
            </button>
          </div>

          {/* Authentic 380px Obsidian Popup Frame matching popup.css */}
          <div className="mx-auto w-full max-w-[380px] border border-white/[0.12] rounded-xl overflow-hidden bg-[#09090B] text-zinc-50 shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 bg-[#111216]/95 border-b border-white/[0.08]">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#2563EB] text-white">
                  <Bookmark className="w-3 h-3" />
                </span>
                <span className="font-display font-bold text-sm text-white tracking-tight">
                  LinkVault
                </span>
              </div>
              <span className="text-[11px] font-medium text-zinc-400">
                {simContext === 'other-site'
                  ? 'Off target page'
                  : simScanning
                  ? 'Scanning...'
                  : simStoppedEarly
                  ? 'Synced (early exit)'
                  : simCount > 0
                  ? 'Complete'
                  : 'Ready on LinkedIn'}
              </span>
            </div>

            <div className="p-4 space-y-3 bg-[radial-gradient(360px_120px_at_50%_0%,rgba(37,99,235,0.14),transparent_70%)]">
              {simContext === 'other-site' ? (
                <div className="bg-[#111216] border border-white/[0.08] rounded-xl p-3.5 space-y-3">
                  <div>
                    <div className="text-[13px] font-semibold text-white">
                      Navigate to LinkedIn Saved Posts
                    </div>
                    <p className="text-xs text-zinc-400 mt-1">
                      Open your saved posts feed so LinkVault can extract canonical Post URLs locally.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSimContext('saved-posts')}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors cursor-pointer"
                  >
                    <span>Open Saved Posts</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="bg-[#111216] border border-white/[0.08] rounded-xl p-3.5 space-y-3">
                    <div className="grid grid-cols-3 gap-2.5 pb-3 border-b border-white/[0.08]">
                      <div>
                        <div className="text-[11px] text-zinc-500">Extracted</div>
                        <div className="text-lg font-mono font-bold text-white tabular-nums mt-0.5">
                          {simCount}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-zinc-500">Dupes Skipped</div>
                        <div className="text-lg font-mono font-bold text-white tabular-nums mt-0.5">
                          {simDupes}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-zinc-500">URL Resolved</div>
                        <div className="text-lg font-mono font-bold text-emerald-400 tabular-nums mt-0.5">
                          {simResolvedRate}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="space-y-1">
                        <span className="block text-[11px] font-medium text-zinc-400">
                          Export Format
                        </span>
                        <select
                          value={simFormat}
                          onChange={(e) => setSimFormat(e.target.value as PopupSimFormat)}
                          className="w-full px-2 py-1.5 text-xs bg-[#09090B] border border-white/[0.1] rounded-lg text-white focus:outline-none focus:border-blue-500"
                        >
                          <option value="csv">CSV (.csv)</option>
                          <option value="json">JSON (.json)</option>
                          <option value="markdown">Markdown (.md)</option>
                          <option value="notion-csv">Notion (.csv)</option>
                          <option value="obsidian">Obsidian (.zip)</option>
                        </select>
                      </label>

                      <div className="space-y-1">
                        <span className="block text-[11px] font-medium text-zinc-400">
                          Post Limit
                        </span>
                        <div className="px-2 py-1.5 text-xs bg-[#09090B] border border-white/[0.1] rounded-lg text-zinc-300 tabular-nums">
                          {config.maxPosts === 0 ? 'All Saved' : `Latest ${config.maxPosts}`}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 py-2 border-y border-white/[0.08] text-[11px]">
                      <label className="inline-flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={simIncremental}
                          onChange={(e) => setSimIncremental(e.target.checked)}
                          className="accent-[#2563EB]"
                        />
                        <span>Incremental sync</span>
                      </label>
                      <div className="inline-flex items-center gap-1.5 text-zinc-500 tabular-nums">
                        <span>{simKnownCount} synced</span>
                        <button
                          type="button"
                          onClick={() => setSimKnownCount((c) => (c > 0 ? 0 : 2))}
                          className="text-blue-400 hover:underline cursor-pointer"
                        >
                          {simKnownCount > 0 ? 'Reset' : 'Seed 2'}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={startSimulatedScan}
                        disabled={simScanning}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-zinc-800 disabled:text-zinc-500 rounded-lg transition-colors cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{simScanning ? 'Scanning Feed...' : 'Scan Saved Posts'}</span>
                      </button>
                      {simScanning && (
                        <button
                          type="button"
                          onClick={stopSimulatedScan}
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-zinc-200 bg-zinc-900 border border-white/10 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                        >
                          <Square className="w-3 h-3" />
                          <span>Stop</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {simCount > 0 && !simScanning && (
                    <div className="bg-[#111216] border border-white/[0.08] rounded-xl p-3.5 space-y-2.5">
                      <div className="text-xs font-semibold text-emerald-400">
                        {simStoppedEarly
                          ? `${simCount} new posts synced (early exit on known post)`
                          : `${simCount} posts ready (showing latest ${Math.min(15, simCount)})`}
                      </div>

                      {/* Popup 15-item URL preview parity */}
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {simPosts.slice(0, 15).map((p) => {
                          const safeUrl = safeHttpUrl(p.postUrl);
                          return (
                            <div
                              key={p.id}
                              className="p-2 rounded-lg bg-[#09090B] border border-white/[0.06] space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-semibold text-zinc-100 truncate">
                                  {p.authorName}
                                </span>
                                <span className="font-mono text-zinc-400 shrink-0">
                                  {p.mediaType} · {p.topics?.[0] || 'General'}
                                </span>
                              </div>
                              {safeUrl && (
                                <div className="flex items-center justify-between gap-2">
                                  <a
                                    href={safeUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="font-mono text-[10px] text-blue-400 hover:underline truncate"
                                  >
                                    {safeUrl.replace(/^https:\/\/www\./, '')}
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => handleCopySimPostUrl(safeUrl)}
                                    className="font-mono text-[10px] text-zinc-300 px-1.5 py-0.5 rounded bg-[#181A20] border border-white/[0.08] shrink-0 cursor-pointer"
                                  >
                                    {simCopiedUrl === safeUrl ? 'Copied' : 'Copy'}
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSimDownload}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>
                            {simFormat === 'obsidian' ? 'Build Obsidian .zip' : 'Download Export'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={handleSimCopy}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-200 bg-zinc-900 border border-white/10 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                        >
                          {simCopied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{simCopied ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenWorkbenchWithPosts(simPosts)}
                        className="w-full text-center text-xs font-medium text-blue-400 hover:underline pt-1 cursor-pointer"
                      >
                        Inspect {simCount} posts in Saved Vault
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="px-4 py-2.5 bg-[#0D0E12] border-t border-white/[0.08] text-[11px] text-zinc-400 flex items-center justify-between">
              <span>0 Outbound Requests · Privacy</span>
              <button
                type="button"
                onClick={() =>
                  onOpenWorkbenchWithPosts(simPosts.length ? simPosts : SAMPLE_SAVED_POSTS)
                }
                className="text-blue-400 font-semibold hover:underline cursor-pointer"
              >
                Open Saved Vault →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
