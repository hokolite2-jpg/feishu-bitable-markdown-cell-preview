import { describe, expect, it } from 'vitest';
import { formatCellValue, formatTimestamp } from './fieldFormat';

describe('formatCellValue', () => {
  it('keeps Markdown text and turns rich-text segments into links', () => {
    const value = [
      { type: 'text', text: '先看 **演示**，再点 ' },
      { type: 'url', text: '原片', link: 'https://example.com/video' }
    ];

    expect(formatCellValue(1, value)).toBe(
      '先看 **演示**，再点 [原片](https://example.com/video)'
    );
  });

  it('joins multi-select options and escapes Markdown punctuation', () => {
    expect(
      formatCellValue(4, [
        { id: '1', text: '强场景' },
        { id: '2', text: 'A/B*对比' }
      ])
    ).toBe('强场景、A/B\\*对比');
  });

  it('formats people, checkboxes, URLs and attachments for reading', () => {
    expect(
      formatCellValue(11, [
        { id: '1', name: '老六一号' },
        { id: '2', name: '运营同学' }
      ])
    ).toBe('老六一号、运营同学');
    expect(formatCellValue(7, true)).toBe('☑ 是');
    expect(formatCellValue(7, false)).toBe('☐ 否');
    expect(formatCellValue(15, 'https://example.com/a')).toBe(
      '[https://example.com/a](https://example.com/a)'
    );
    expect(
      formatCellValue(17, [
        { name: '分镜表.png', size: 10 },
        { name: '口播稿.md', size: 20 }
      ])
    ).toBe('- 分镜表.png\n- 口播稿.md');
  });

  it('uses local time consistently for date values', () => {
    const timestamp = new Date(2026, 11, 18, 9, 5, 0).getTime();
    expect(formatTimestamp(timestamp)).toBe('2026-12-18 09:05');
  });
});
