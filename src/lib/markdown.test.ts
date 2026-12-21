// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import type { PreviewSnapshot } from '../types';
import {
  buildMarkdownDocument,
  renderMarkdownHtml,
  sanitizeFilename
} from './markdown';

const snapshot: PreviewSnapshot = {
  tableId: 'tbl1',
  tableName: '内容选题表',
  viewName: '本周',
  source: 'feishu',
  effectiveScope: 'view',
  truncated: false,
  updatedAt: new Date(2026, 11, 18, 10, 30).getTime(),
  fields: [
    { id: 'title', name: '标题', type: 1, isPrimary: true },
    { id: 'body', name: '拆解正文', type: 1, isPrimary: false },
    { id: 'score', name: '评分', type: 2, isPrimary: false }
  ],
  records: [
    {
      id: 'r1',
      title: '测试记录',
      values: {
        title: '测试记录',
        body: '### 拆解\n\n- 第一点\n- 第二点',
        score: '9.2'
      }
    },
    {
      id: 'r2',
      title: '空值记录',
      values: { title: '空值记录', body: '', score: '' }
    }
  ]
};

describe('buildMarkdownDocument', () => {
  it('builds readable records while preserving cell Markdown', () => {
    const source = buildMarkdownDocument(snapshot, {
      enabledFieldIds: ['title', 'body', 'score'],
      showEmptyFields: false
    });

    expect(source).toContain('# 内容选题表');
    expect(source).toContain('## 1. 测试记录');
    expect(source).toContain('### 拆解');
    expect(source).toContain('- 第一点');
    expect(source).toContain('**评分**');
    expect(source).toContain('9.2');
    expect(source).toContain('## 2. 空值记录');
    expect(source).not.toContain('**标题**');
    expect(source).not.toContain('（空）');
  });

  it('can show empty fields on request', () => {
    const source = buildMarkdownDocument(snapshot, {
      enabledFieldIds: ['body', 'score'],
      showEmptyFields: true
    });
    expect(source.match(/_（空）_/g)).toHaveLength(2);
  });
});

describe('renderMarkdownHtml', () => {
  it('renders Markdown and opens links safely in a new tab', () => {
    const html = renderMarkdownHtml(
      '# 标题\n\n| 列 | 值 |\n| --- | --- |\n| A | 1 |\n\n[来源](https://example.com)'
    );
    expect(html).toContain('<h1>标题</h1>');
    expect(html).toContain('<table>');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it('blocks scripts, event handlers and javascript links', () => {
    const html = renderMarkdownHtml(
      '<script>alert("x")</script>\n\n<img src=x onerror=alert(1)>\n\n![远程图](https://example.com/pixel.png)\n\n[点我](javascript:alert(1))'
    );
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('pixel.png');
  });
});

describe('sanitizeFilename', () => {
  it('removes characters that are unsafe in downloaded filenames', () => {
    expect(sanitizeFilename('项目/周报: 12.18?.md')).toBe('项目-周报- 12.18-.md');
  });
});
