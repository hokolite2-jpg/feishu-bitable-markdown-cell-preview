import DOMPurify from 'dompurify';
import MarkdownIt from 'markdown-it';
import type { PreviewField, PreviewSnapshot } from '../types';
import { escapeInlineMarkdown } from './fieldFormat';

export interface MarkdownBuildOptions {
  enabledFieldIds: string[];
  showEmptyFields?: boolean;
}

const markdown = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
  typographer: false
});

const defaultLinkOpen =
  markdown.renderer.rules.link_open ??
  ((tokens, index, options, _env, self) =>
    self.renderToken(tokens, index, options));

markdown.renderer.rules.link_open = (tokens, index, options, env, self) => {
  tokens[index]?.attrSet('target', '_blank');
  tokens[index]?.attrSet('rel', 'noopener noreferrer');
  return defaultLinkOpen(tokens, index, options, env, self);
};

const singleLineBreaks = (value: string): string =>
  value.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

const formatGeneratedAt = (timestamp: number): string => {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
};

const scopeLabel: Record<PreviewSnapshot['effectiveScope'], string> = {
  selected: '选中记录',
  view: '当前视图',
  table: '整张表'
};

export const buildMarkdownDocument = (
  snapshot: PreviewSnapshot,
  options: MarkdownBuildOptions
): string => {
  const enabled = new Set(options.enabledFieldIds);
  const fieldsById = new Map<string, PreviewField>(
    snapshot.fields.map((field) => [field.id, field])
  );
  const fields = options.enabledFieldIds
    .map((fieldId) => fieldsById.get(fieldId))
    .filter((field): field is PreviewField => Boolean(field));

  const lines: string[] = [`# ${snapshot.tableName || '未命名表格'}`, ''];
  const contextParts = [
    `来源：${snapshot.source === 'feishu' ? '飞书多维表格' : '本地演示'}`,
    `范围：${scopeLabel[snapshot.effectiveScope]}`
  ];

  if (snapshot.effectiveScope === 'view' && snapshot.viewName) {
    contextParts.push(`视图：${snapshot.viewName}`);
  }
  contextParts.push(`记录：${snapshot.records.length} 条`);

  const generatedAt = formatGeneratedAt(snapshot.updatedAt);
  if (generatedAt) {
    contextParts.push(`生成时间：${generatedAt}`);
  }

  lines.push(`> ${contextParts.join(' · ')}`, '');

  if (snapshot.notice && snapshot.source === 'feishu') {
    lines.push(`> ${snapshot.notice}`, '');
  }
  if (snapshot.truncated) {
    lines.push('> 记录较多，本次预览只读取了前一批记录。', '');
  }

  if (snapshot.records.length === 0) {
    lines.push('_当前范围内没有可预览的记录。_', '');
    return lines.join('\n').trimEnd() + '\n';
  }

  snapshot.records.forEach((record, recordIndex) => {
    if (recordIndex > 0) {
      lines.push('---', '');
    }

    const recordTitle =
      escapeInlineMarkdown(singleLineBreaks(record.title)) ||
      `记录 ${recordIndex + 1}`;
    lines.push(`## ${recordIndex + 1}. ${recordTitle}`, '');

    fields.forEach((field) => {
      // The primary field is already used as the record heading.
      if (field.isPrimary) {
        return;
      }
      const value = singleLineBreaks(record.values[field.id] ?? '');
      if (!value && !options.showEmptyFields) {
        return;
      }

      lines.push(`**${escapeInlineMarkdown(field.name.replace(/\r?\n/g, ' '))}**`, '');
      lines.push(value || '_（空）_', '');
    });
  });

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
};

export const renderMarkdownHtml = (source: string): string => {
  const rendered = markdown.render(source);
  return DOMPurify.sanitize(rendered, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target', 'rel'],
    FORBID_TAGS: [
      'style',
      'form',
      'input',
      'button',
      'textarea',
      'select',
      'option',
      'img'
    ],
    FORBID_ATTR: ['style']
  });
};

export const sanitizeFilename = (value: string): string => {
  const cleaned = value
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim();
  return cleaned || '多维表格预览';
};
