import React from 'react';
import { Download, ExternalLink, ShieldCheck } from 'lucide-react';

interface InstallGuideProps {
  onDownloadZip: () => void;
  isDownloadingZip: boolean;
}

const STEPS = [
  {
    number: '01.',
    title: 'Download and extract the extension bundle',
    detail:
      'Click Download Extension (.zip) to save linkvault-linkedin-exporter.zip, then unzip it into a folder you will keep on disk (including manifest.json, background.js, content.js, vendor/, fonts/, and icons/).',
  },
  {
    number: '02.',
    title: 'Open Chrome Extensions and enable Developer mode',
    detail:
      'In Google Chrome, type chrome://extensions in the address bar and press Enter. Toggle Developer mode on in the upper-right corner.',
  },
  {
    number: '03.',
    title: 'Load the unpacked extension folder',
    detail:
      'Click Load unpacked in the top-left toolbar and select the unzipped linkvault-linkedin-exporter folder containing manifest.json.',
  },
  {
    number: '04.',
    title: 'Open LinkedIn Saved Posts and export',
    detail:
      'Navigate to linkedin.com/my-items/saved-posts/, pin and click the LinkVault bookmark icon in Chrome, and choose Scan Saved Posts. Export CSV, JSON, Markdown, Notion CSV, or Obsidian .zip directly from the popup or full Saved Vault tab.',
  },
];

const PERMISSIONS = [
  {
    permission: 'activeTab & scripting',
    scope: 'linkedin.com/my-items/saved-posts/*',
    purpose: 'Reads visible saved post cards on your active LinkedIn Saved Posts tab only when you click Scan.',
  },
  {
    permission: 'storage & unlimitedStorage',
    scope: 'chrome.storage.local (serialized queue)',
    purpose: 'Persists multi-year post archives, notes, reading status, and sync checkpoints locally without 10 MB quota truncation.',
  },
  {
    permission: 'downloads',
    scope: 'Local filesystem',
    purpose: 'Saves your generated .csv, .json, .md, .jsonl, or Obsidian .zip archive directly to your Downloads folder.',
  },
  {
    permission: '0 External Hosts',
    scope: 'Bundled .woff2 + fflate.umd.js',
    purpose: 'All fonts and ZIP compression libraries live inside the package; zero Google Fonts or analytics network requests.',
  },
];

export const InstallGuide: React.FC<InstallGuideProps> = ({
  onDownloadZip,
  isDownloadingZip,
}) => {
  return (
    <div className="space-y-8 max-w-4xl">
      {/* Header Card */}
      <div className="bg-[#111216] border border-white/[0.08] rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-xl">
          <h2 className="font-display text-lg font-semibold tracking-tight text-white">
            Load LinkVault v2.0 in Chrome Developer Mode
          </h2>
          <p className="text-sm text-zinc-400">
            Install the unpacked Manifest V3 extension in under a minute with zero build tools and zero network calls.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <a
            href="https://www.linkedin.com/my-items/saved-posts/"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-zinc-200 bg-[#181A20] border border-white/[0.12] hover:border-white/[0.25] rounded-lg whitespace-nowrap shrink-0"
          >
            <span>LinkedIn Saved Posts</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={onDownloadZip}
            disabled={isDownloadingZip}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-zinc-700 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isDownloadingZip ? 'Packaging...' : 'Download .zip'}</span>
          </button>
        </div>
      </div>

      {/* 4 Installation Steps */}
      <div className="bg-[#111216] border border-white/[0.08] rounded-xl divide-y divide-white/[0.06]">
        {STEPS.map((step) => (
          <div key={step.number} className="p-6 flex items-start gap-5">
            <span className="font-mono text-sm font-semibold text-[#60A5FA] tabular-nums pt-0.5 shrink-0">
              {step.number}
            </span>
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold tracking-tight text-white">
                {step.title}
              </h3>
              <p className="text-sm text-zinc-400 leading-relaxed">{step.detail}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Permissions & Privacy Table */}
      <div className="bg-[#111216] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <h3 className="font-display text-sm font-semibold tracking-tight text-white">
            Manifest V3 Permissions &amp; Zero-Network Architecture
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#14151B] text-xs font-medium text-zinc-400">
                <th className="py-2.5 px-6">Permission</th>
                <th className="py-2.5 px-6">Scope</th>
                <th className="py-2.5 px-6">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-sm">
              {PERMISSIONS.map((row) => (
                <tr key={row.permission}>
                  <td className="py-3 px-6 font-mono text-xs font-medium text-white whitespace-nowrap">
                    {row.permission}
                  </td>
                  <td className="py-3 px-6 font-mono text-xs text-blue-400 whitespace-nowrap">
                    {row.scope}
                  </td>
                  <td className="py-3 px-6 text-zinc-400">{row.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
