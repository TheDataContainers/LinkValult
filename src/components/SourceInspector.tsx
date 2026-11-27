import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import { EXTENSION_FONT_ASSETS } from '../extension/bundledAssets';
import { downloadTextFile } from '../extension/exporters';
import { getAllExtensionFiles } from '../extension/generator';
import { ExtensionConfig } from '../extension/types';

interface SourceInspectorProps {
  config: ExtensionConfig;
  onDownloadZip: () => void;
  isDownloadingZip: boolean;
}

export const SourceInspector: React.FC<SourceInspectorProps> = ({
  config,
  onDownloadZip,
  isDownloadingZip,
}) => {
  const files = useMemo(() => getAllExtensionFiles(config), [config]);
  const [selectedPath, setSelectedPath] = useState(files[0].path);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const activeFile = files.find((f) => f.path === selectedPath) || files[0];
  const lines = activeFile.content.split('\n');
  const byteSize = new Blob([activeFile.content]).size;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeFile.content);
    setCopiedPath(activeFile.path);
    window.setTimeout(() => setCopiedPath(null), 1500);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* File Tree */}
      <div className="lg:col-span-4 bg-[#111216] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
          <div>
            <h2 className="font-display text-sm font-semibold tracking-tight text-white">
              Manifest V3 Package Files
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
              {files.length} source files · {EXTENSION_FONT_ASSETS.length} .woff2 fonts · 3 PNG icons
            </p>
          </div>
        </div>

        <div className="divide-y divide-white/[0.06] max-h-[540px] overflow-y-auto">
          {files.map((file) => {
            const isSelected = file.path === activeFile.path;
            const sizeKb = (new Blob([file.content]).size / 1024).toFixed(1);
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedPath(file.path)}
                className={`w-full text-left px-4 py-3 transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                  isSelected ? 'bg-[#181A20]' : 'hover:bg-white/[0.03]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <FileCode2
                      className={`w-4 h-4 shrink-0 ${
                        isSelected ? 'text-[#60A5FA]' : 'text-zinc-500'
                      }`}
                    />
                    <span className="font-mono text-xs font-medium text-white truncate">
                      {file.path}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-1 line-clamp-1">{file.description}</p>
                </div>
                <span className="font-mono text-[11px] text-zinc-400 tabular-nums shrink-0">
                  {sizeKb} KB
                </span>
              </button>
            );
          })}
        </div>

        <div className="p-4 border-t border-white/[0.08] bg-[#14151B]">
          <button
            type="button"
            onClick={onDownloadZip}
            disabled={isDownloadingZip}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-zinc-700 rounded-lg transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isDownloadingZip ? 'Packaging Bundle...' : 'Download Complete Extension (.zip)'}</span>
          </button>
        </div>
      </div>

      {/* Code Viewer */}
      <div className="lg:col-span-8 bg-[#111216] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-mono text-sm font-semibold text-white">{activeFile.path}</div>
            <div className="text-xs text-zinc-400 mt-0.5 tabular-nums">
              {lines.length} lines · {byteSize.toLocaleString()} bytes · {activeFile.language}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#181A20] border border-white/[0.1] hover:border-white/[0.25] rounded-lg cursor-pointer"
            >
              {copiedPath === activeFile.path ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedPath === activeFile.path ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile(activeFile.content, activeFile.name, 'text/plain;charset=utf-8')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#181A20] border border-white/[0.1] hover:border-white/[0.25] rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save File</span>
            </button>
          </div>
        </div>

        <div className="bg-[#09090B] text-zinc-100 overflow-x-auto max-h-[620px] overflow-y-auto p-4 font-mono text-xs leading-relaxed">
          <table className="w-full border-collapse">
            <tbody>
              {lines.map((line, idx) => (
                <tr key={idx}>
                  <td className="select-none pr-4 text-right text-zinc-500 tabular-nums w-10 align-top">
                    {idx + 1}
                  </td>
                  <td className="whitespace-pre text-zinc-200">{line || ' '}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
