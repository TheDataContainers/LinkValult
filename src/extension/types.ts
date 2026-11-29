export type ExportFormat = 'csv' | 'json' | 'markdown';

export type MediaType = 'Text' | 'Article' | 'Document' | 'Video' | 'Image';

export type PostIntent = 'Playbook' | 'Benchmark' | 'Case Study' | 'Tooling' | 'Opinion' | 'Update';

export type ReadingStatus = 'unread' | 'reading' | 'archived';

export interface IncludeMetadataConfig {
  authorHeadline: boolean;
  authorUrl: boolean;
  postUrl: boolean;
  savedAge: boolean;
  mediaLinks: boolean;
  hashtags: boolean;
}

export interface ExtensionConfig {
  defaultFormat: ExportFormat;
  scrollDelayMs: number;
  maxPosts: number; // 0 means unlimited
  autoExpandSeeMore: boolean;
  deduplicateByUrl: boolean;
  incrementalSync: boolean;
  earlyExitThreshold: number; // consecutive known posts before stopping top-down sync
  filenamePrefix: string;
  includeMetadata: IncludeMetadataConfig;
}

export interface SavedPost {
  id: string;
  urn: string;
  contentHash?: string;
  authorName: string;
  authorHeadline: string;
  authorUrl: string;
  postUrl: string;
  content: string;
  savedAtLabel: string;
  mediaType: MediaType;
  mediaUrls: string[];
  hashtags: string[];
  extractedAt: string;
  topics?: string[];
  intent?: PostIntent;
  readingStatus?: ReadingStatus;
  notes?: string;
  readingMinutes?: number;
}

export interface ExtractionDiagnostics {
  totalCards: number;
  resolvedUrls: number;
  decodedUrns: number;
  fallbackKeys: number;
  duplicatesSkipped: number;
  urlResolutionRate: number;
  mediaBreakdown: Record<MediaType, number>;
}

export interface UpsertSummary {
  totalIncoming: number;
  inserted: number;
  updated: number;
  skippedDuplicates: number;
  upgradedUrlLess?: number;
  stoppedEarly: boolean;
  stoppedAtUrl?: string;
  rejected?: number;
  diagnostics?: ExtractionDiagnostics;
}

export interface ExtensionFile {
  path: string;
  name: string;
  language: 'json' | 'javascript' | 'html' | 'css' | 'markdown';
  description: string;
  content: string;
}

export const DEFAULT_EXTENSION_CONFIG: ExtensionConfig = {
  defaultFormat: 'csv',
  scrollDelayMs: 1800,
  maxPosts: 0,
  autoExpandSeeMore: true,
  deduplicateByUrl: true,
  incrementalSync: true,
  earlyExitThreshold: 2,
  filenamePrefix: 'linkedin-saved-posts',
  includeMetadata: {
    authorHeadline: true,
    authorUrl: true,
    postUrl: true,
    savedAge: true,
    mediaLinks: true,
    hashtags: true,
  },
};
