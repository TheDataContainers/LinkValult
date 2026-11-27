import React, { useState } from 'react';
import { Check, Copy, Database, Download, Terminal } from 'lucide-react';
import { downloadTextFile } from '../extension/exporters';

const SCHEMA_FIELDS = [
  { name: 'Author Name', type: 'String', constraint: 'NOT NULL', description: 'Full name of the post author' },
  { name: 'Author Headline', type: 'String', constraint: 'Nullable', description: 'Professional title or subtitle' },
  { name: 'Author URL', type: 'String', constraint: 'Normalized', description: 'Canonical LinkedIn profile link (/in/...)' },
  { name: 'Post Content', type: 'Text', constraint: 'NOT NULL', description: 'Full cleaned text content of the post' },
  { name: 'Media Type', type: 'String', constraint: 'Enum', description: 'Text, Image, Video, Document, or Article' },
  { name: 'Topics', type: 'String', constraint: 'Deterministic', description: 'Word-boundary matched clusters (e.g. AI & LLMs, Engineering)' },
  { name: 'Intent', type: 'String', constraint: 'Enum', description: 'Benchmark, Playbook, Case Study, Tooling, Opinion, or Update' },
  { name: 'Reading Status', type: 'String', constraint: 'Default unread', description: 'Local curation state: unread, reading, or archived' },
  { name: 'Notes', type: 'Text', constraint: 'Preserved', description: 'Personal annotations preserved across incremental syncs' },
  { name: 'Post URL', type: 'String', constraint: 'PRIMARY KEY', description: 'Canonical URL unwrapped from fsd_update / encoded URNs' },
  { name: 'Activity URN', type: 'String', constraint: 'UNIQUE', description: 'Unwrapped LinkedIn URN (urn:li:activity:...) or ContentHash' },
  { name: 'Saved Age', type: 'String', constraint: 'Nullable', description: 'Relative timestamp or saved age indicator' },
  { name: 'Attached Links', type: 'String', constraint: 'Delimited', description: 'External links embedded or attached in the post' },
  { name: 'Hashtags', type: 'String', constraint: 'CSV List', description: 'Comma-separated list of extracted hashtags' },
  { name: 'Extracted At', type: 'ISO Timestamp', constraint: 'TIMESTAMPTZ', description: 'UTC timestamp of extraction' },
];

const POSTGRES_SQL = `-- PostgreSQL Schema & Idempotent Upsert Routine for LinkVault v2.0 Exports
CREATE TABLE IF NOT EXISTS saved_posts (
  post_url        TEXT PRIMARY KEY,
  activity_urn    TEXT UNIQUE,
  author_name     TEXT NOT NULL,
  author_headline TEXT,
  author_url      TEXT,
  post_content    TEXT NOT NULL,
  media_type      TEXT NOT NULL CHECK (media_type IN ('Text', 'Image', 'Video', 'Document', 'Article')),
  topics          TEXT,
  intent          TEXT,
  reading_status  TEXT NOT NULL DEFAULT 'unread',
  notes           TEXT,
  saved_age       TEXT,
  attached_links  TEXT,
  hashtags        TEXT,
  extracted_at    TIMESTAMPTZ NOT NULL,
  synced_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_saved_posts_extracted_at
  ON saved_posts (extracted_at DESC);

-- Idempotent Upsert (preserves existing notes & reading_status when empty in incoming sync)
INSERT INTO saved_posts (
  post_url,
  activity_urn,
  author_name,
  author_headline,
  author_url,
  post_content,
  media_type,
  topics,
  intent,
  reading_status,
  notes,
  saved_age,
  attached_links,
  hashtags,
  extracted_at
) VALUES (
  $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15
)
ON CONFLICT (post_url) DO UPDATE SET
  activity_urn    = COALESCE(EXCLUDED.activity_urn, saved_posts.activity_urn),
  author_name     = EXCLUDED.author_name,
  author_headline = EXCLUDED.author_headline,
  post_content    = EXCLUDED.post_content,
  media_type      = EXCLUDED.media_type,
  topics          = COALESCE(NULLIF(EXCLUDED.topics, ''), saved_posts.topics),
  intent          = COALESCE(NULLIF(EXCLUDED.intent, ''), saved_posts.intent),
  reading_status  = COALESCE(NULLIF(saved_posts.reading_status, ''), EXCLUDED.reading_status),
  notes           = COALESCE(NULLIF(saved_posts.notes, ''), EXCLUDED.notes),
  saved_age       = EXCLUDED.saved_age,
  attached_links  = EXCLUDED.attached_links,
  hashtags        = EXCLUDED.hashtags,
  extracted_at    = EXCLUDED.extracted_at,
  synced_at       = NOW();
`;

const PYTHON_SYNC_SCRIPT = `"""
Idempotent Pandas + PostgreSQL Ingestion Script for LinkVault v2.0 Exports
Supports full historical backfills, top-down incremental delta syncs, and curation columns.
"""

import os
import sys
import pandas as pd
import psycopg

UPSERT_SQL = """
INSERT INTO saved_posts (
  post_url, activity_urn, author_name, author_headline, author_url,
  post_content, media_type, topics, intent, reading_status, notes,
  saved_age, attached_links, hashtags, extracted_at
) VALUES (
  %(post_url)s, %(activity_urn)s, %(author_name)s, %(author_headline)s, %(author_url)s,
  %(post_content)s, %(media_type)s, %(topics)s, %(intent)s, %(reading_status)s, %(notes)s,
  %(saved_age)s, %(attached_links)s, %(hashtags)s, %(extracted_at)s
)
ON CONFLICT (post_url) DO UPDATE SET
  activity_urn    = COALESCE(EXCLUDED.activity_urn, saved_posts.activity_urn),
  author_name     = EXCLUDED.author_name,
  author_headline = EXCLUDED.author_headline,
  post_content    = EXCLUDED.post_content,
  media_type      = EXCLUDED.media_type,
  topics          = COALESCE(NULLIF(EXCLUDED.topics, ''), saved_posts.topics),
  intent          = COALESCE(NULLIF(EXCLUDED.intent, ''), saved_posts.intent),
  reading_status  = COALESCE(NULLIF(saved_posts.reading_status, ''), EXCLUDED.reading_status),
  notes           = COALESCE(NULLIF(saved_posts.notes, ''), EXCLUDED.notes),
  saved_age       = EXCLUDED.saved_age,
  attached_links  = EXCLUDED.attached_links,
  hashtags        = EXCLUDED.hashtags,
  extracted_at    = EXCLUDED.extracted_at,
  synced_at       = NOW();
"""


def normalize_url(url: str) -> str:
    if not isinstance(url, str):
        return ""
    return url.split("?")[0].split("#")[0].rstrip("/")


def ingest_csv(csv_path: str, dsn: str, early_exit: bool = True) -> None:
    df = pd.read_csv(csv_path, dtype=str).fillna("")
    df["Post URL"] = df["Post URL"].map(normalize_url)
    df = df[df["Post URL"] != ""].drop_duplicates(subset=["Post URL"], keep="first")

    inserted_or_updated = 0
    with psycopg.connect(dsn) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT post_url FROM saved_posts")
            known_urls = {row[0] for row in cur.fetchall()}

            for _, row in df.iterrows():
                post_url = row["Post URL"]
                if early_exit and post_url in known_urls:
                    print(f"Early exit: reached known Post URL {post_url}")
                    break

                cur.execute(
                    UPSERT_SQL,
                    {
                        "post_url": post_url,
                        "activity_urn": row.get("Activity URN") or None,
                        "author_name": row["Author Name"],
                        "author_headline": row.get("Author Headline", ""),
                        "author_url": normalize_url(row.get("Author URL", "")),
                        "post_content": row["Post Content"],
                        "media_type": row.get("Media Type", "Text"),
                        "topics": row.get("Topics", ""),
                        "intent": row.get("Intent", "Update"),
                        "reading_status": row.get("Reading Status", "unread"),
                        "notes": row.get("Notes", ""),
                        "saved_age": row.get("Saved Age", ""),
                        "attached_links": row.get("Attached Links", ""),
                        "hashtags": row.get("Hashtags", ""),
                        "extracted_at": row["Extracted At"],
                    },
                )
                inserted_or_updated += 1
        conn.commit()

    print(f"Sync complete. Upserted {inserted_or_updated} records.")


if __name__ == "__main__":
    csv_file = sys.argv[1] if len(sys.argv) > 1 else "linkedin-saved-posts.csv"
    database_url = os.environ["DATABASE_URL"]
    ingest_csv(csv_file, database_url, early_exit=True)
`;

export const SyncSchemaView: React.FC = () => {
  const [copiedTarget, setCopiedTarget] = useState<'sql' | 'py' | null>(null);

  const handleCopy = async (target: 'sql' | 'py', content: string) => {
    await navigator.clipboard.writeText(content);
    setCopiedTarget(target);
    window.setTimeout(() => setCopiedTarget(null), 1500);
  };

  return (
    <div className="space-y-8 max-w-5xl">
      {/* Export Data Specification */}
      <div className="bg-[#111216] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Database className="w-4 h-4 text-[#60A5FA] shrink-0" />
            <div>
              <h2 className="font-display text-base font-semibold tracking-tight text-white">
                Export Data Specification v2.0 &amp; Primary Key Constraints
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Guaranteed column schema emitted by both the Chrome Extension and Saved Vault exports.
              </p>
            </div>
          </div>
          <span className="font-mono text-xs text-zinc-400 tabular-nums">
            {SCHEMA_FIELDS.length} fields
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#14151B] text-xs font-medium text-zinc-400">
                <th className="py-2.5 px-6">Field Name</th>
                <th className="py-2.5 px-6">Data Type</th>
                <th className="py-2.5 px-6">Constraint</th>
                <th className="py-2.5 px-6">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-sm">
              {SCHEMA_FIELDS.map((field) => (
                <tr key={field.name}>
                  <td className="py-2.5 px-6 font-mono text-xs font-medium text-white whitespace-nowrap">
                    {field.name}
                  </td>
                  <td className="py-2.5 px-6 font-mono text-xs text-zinc-300 whitespace-nowrap">
                    {field.type}
                  </td>
                  <td className="py-2.5 px-6 font-mono text-xs text-blue-400 whitespace-nowrap">
                    {field.constraint}
                  </td>
                  <td className="py-2.5 px-6 text-zinc-400">{field.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Knowledge-Base & AI Pipelines */}
      <div className="bg-[#111216] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08]">
          <h3 className="font-display text-sm font-semibold tracking-tight text-white">
            Obsidian, Notion, NotebookLM &amp; RAG Pipelines (100% Local)
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            Direct local exports with zero OAuth tokens, cloud sync servers, or popup-close download aborts.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/[0.08]">
          <div className="p-6 space-y-2">
            <div className="font-display text-sm font-semibold text-white">
              Obsidian Vault (.zip) via Background fflate
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Packages one Markdown note per post with YAML frontmatter (<span className="font-mono text-zinc-200">source_url</span>,{' '}
              <span className="font-mono text-zinc-200">topics</span>, <span className="font-mono text-zinc-200">reading_status</span>),
              personal notes, and <span className="font-mono text-zinc-200">[[Author]]</span> backlinks. Built inside{' '}
              <span className="font-mono text-zinc-200">background.js</span> so closing the popup never interrupts packaging.
            </p>
          </div>
          <div className="p-6 space-y-2">
            <div className="font-display text-sm font-semibold text-white">
              AI Context Pack (.md) &amp; RAG Chunks (.jsonl)
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Exports a single topic-clustered Markdown briefing for NotebookLM / Claude Projects, or line-delimited{' '}
              <span className="font-mono text-zinc-200">.jsonl</span> chunks keyed by canonical Activity ID for local
              embedding pipelines alongside Notion-mapped CSVs.
            </p>
          </div>
        </div>
      </div>

      {/* PostgreSQL DDL + Upsert */}
      <div className="bg-[#111216] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold tracking-tight text-white">
              PostgreSQL Schema &amp; Idempotent Upsert SQL
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Enforces <span className="font-mono text-zinc-200">post_url TEXT PRIMARY KEY</span> and preserves local notes on conflict.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopy('sql', POSTGRES_SQL)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#181A20] border border-white/[0.1] hover:border-white/[0.25] rounded-lg cursor-pointer"
            >
              {copiedTarget === 'sql' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedTarget === 'sql' ? 'Copied' : 'Copy SQL'}</span>
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile(POSTGRES_SQL, 'linkvault_schema.sql', 'text/sql;charset=utf-8')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#181A20] border border-white/[0.1] hover:border-white/[0.25] rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save .sql</span>
            </button>
          </div>
        </div>
        <pre className="bg-[#09090B] text-zinc-200 p-5 overflow-x-auto font-mono text-xs leading-relaxed">
          {POSTGRES_SQL}
        </pre>
      </div>

      {/* Python / Pandas Incremental Ingestion Script */}
      <div className="bg-[#111216] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Terminal className="w-4 h-4 text-[#60A5FA] shrink-0" />
            <div>
              <h3 className="font-display text-sm font-semibold tracking-tight text-white">
                Python / Pandas Incremental Ingestion Script
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Deduplicates CSV rows by normalized <span className="font-mono text-zinc-200">Post URL</span> and exits early on known records.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopy('py', PYTHON_SYNC_SCRIPT)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#181A20] border border-white/[0.1] hover:border-white/[0.25] rounded-lg cursor-pointer"
            >
              {copiedTarget === 'py' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedTarget === 'py' ? 'Copied' : 'Copy Python'}</span>
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile(PYTHON_SYNC_SCRIPT, 'sync_ingest.py', 'text/x-python;charset=utf-8')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#181A20] border border-white/[0.1] hover:border-white/[0.25] rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save .py</span>
            </button>
          </div>
        </div>
        <pre className="bg-[#09090B] text-zinc-200 p-5 overflow-x-auto font-mono text-xs leading-relaxed">
          {PYTHON_SYNC_SCRIPT}
        </pre>
      </div>
    </div>
  );
};
