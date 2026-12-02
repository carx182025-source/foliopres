export type AppRoute =
  | 'home'
  | 'photo-compressor'
  | 'photo-editor'
  | 'pdf-compressor'
  | 'pdf-editor'
  | 'login'
  | 'dashboard'
  | 'history'
  | 'profile'
  | 'settings'
  | 'about'
  | 'contact'
  | 'privacy'
  | 'terms';

export type ToolId =
  | 'photo-compressor'
  | 'photo-editor'
  | 'pdf-compressor'
  | 'pdf-editor';

export type ThemeMode = 'light' | 'dark';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  retentionDays: number;
  themePreference?: 'light' | 'dark' | 'system';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProcessingRecord {
  id: string;
  userId: string;
  tool: ToolId;
  actionSummary: string;
  fileName: string;
  fileCount: number;
  originalBytes: number;
  outputBytes: number;
  savedBytes: number;
  savedPercent: number;
  outputFormat: string;
  createdAt?: unknown;
}

export interface NewProcessingRecordInput {
  tool: ToolId;
  actionSummary: string;
  fileName: string;
  fileCount: number;
  originalBytes: number;
  outputBytes: number;
  outputFormat: string;
}
