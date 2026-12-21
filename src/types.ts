export type PreviewScope = 'auto' | 'view' | 'table';
export type EffectiveScope = 'selected' | 'view' | 'table';
export type ViewMode = 'preview' | 'source';
export type ThemeMode = 'light' | 'dark';

export interface PreviewField {
  id: string;
  name: string;
  type: number;
  isPrimary: boolean;
}

export interface PreviewRecord {
  id: string;
  title: string;
  values: Record<string, string>;
}

export interface PreviewSnapshot {
  tableId: string;
  tableName: string;
  viewName: string;
  fields: PreviewField[];
  records: PreviewRecord[];
  source: 'feishu' | 'demo';
  effectiveScope: EffectiveScope;
  truncated: boolean;
  notice?: string;
  updatedAt: number;
}

export interface FieldConfig {
  order: string[];
  enabled: string[];
}
