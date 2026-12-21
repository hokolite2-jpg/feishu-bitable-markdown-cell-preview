import { bitable } from '@lark-base-open/js-sdk';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CopyIcon,
  DownloadIcon,
  MarkdownMark,
  RefreshIcon
} from './components/Icons';
import { useCellPreview } from './hooks/useCellPreview';
import { renderMarkdownHtml, sanitizeFilename } from './lib/markdown';
import type { ThemeMode, ViewMode } from './types';

const copyText = async (text: string): Promise<void> => {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    // Use the selection-based fallback below.
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();
  if (!copied) {
    throw new Error('浏览器未允许复制');
  }
};

const dateStamp = (): string => {
  const date = new Date();
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
};

export default function CellPreviewApp() {
  const { state, navigate, refresh } = useCellPreview();
  const [viewMode, setViewMode] = useState<ViewMode>('preview');
  const [toast, setToast] = useState('');
  const [theme, setTheme] = useState<ThemeMode>(() =>
    window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  );
  const toastTimer = useRef<number | undefined>(undefined);

  const notify = useCallback((message: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(''), 2_100);
  }, []);

  useEffect(() => {
    let stopTheme: (() => void) | undefined;
    try {
      bitable.bridge
        .getTheme()
        .then((hostTheme) => {
          setTheme(String(hostTheme) === 'DARK' ? 'dark' : 'light');
        })
        .catch(() => undefined);
      stopTheme = bitable.bridge.onThemeChange((event) => {
        setTheme(String(event.data.theme) === 'DARK' ? 'dark' : 'light');
      });
    } catch {
      // Keep the browser theme outside the Feishu host.
    }
    return () => stopTheme?.();
  }, []);

  useEffect(
    () => () => {
      window.clearTimeout(toastTimer.current);
    },
    []
  );

  const renderedHtml = useMemo(
    () => renderMarkdownHtml(state.markdown),
    [state.markdown]
  );

  const canShare = state.status === 'ready' && Boolean(state.markdown);
  const canGoPrevious =
    state.canNavigate && state.rowNumber > 1 && state.status !== 'loading';
  const canGoNext =
    state.canNavigate &&
    state.totalRows > 0 &&
    (state.rowNumber < 0 || state.rowNumber < state.totalRows) &&
    state.status !== 'loading';

  const handleCopy = async () => {
    try {
      await copyText(state.markdown);
      notify('已复制当前单元格的 Markdown');
    } catch (error) {
      notify(error instanceof Error ? error.message : '复制失败');
    }
  };

  const handleDownload = () => {
    const filename = sanitizeFilename(
      `${state.recordTitle || state.fieldName || 'Markdown预览'}-${dateStamp()}.md`
    );
    const blob = new Blob([state.markdown], {
      type: 'text/markdown;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
    notify(`已下载 ${filename}`);
  };

  const positionText =
    state.rowNumber > 0 && state.totalRows > 0
      ? `${state.rowNumber} / ${state.totalRows}`
      : `0 / ${state.totalRows || 0}`;

  return (
    <div className="cv-app" data-theme={theme}>
      <header className="cv-topbar">
        <div className="cv-brand">
          <span className="cv-brand-mark">
            <MarkdownMark />
          </span>
          <div>
            <h1>Markdown 预览</h1>
            <p>点击左侧单元格，即可在这里预览内容</p>
          </div>
        </div>
        <button
          type="button"
          className="cv-icon-button"
          onClick={refresh}
          disabled={state.source === 'demo' || state.status === 'loading'}
          aria-label="刷新当前单元格"
          title="刷新当前单元格"
        >
          <RefreshIcon className={state.status === 'loading' ? 'is-spinning' : ''} />
        </button>
      </header>

      {state.source === 'demo' && (
        <div className="cv-demo-banner">
          <AlertIcon width={15} height={15} />
          <span>当前不在飞书多维表格中，下面是边栏插件的交互演示。</span>
        </div>
      )}

      <section className="cv-cell-context" aria-label="当前单元格">
        <div className="cv-cell-copy">
          <span className="cv-cell-dot" />
          <div>
            <strong>{state.fieldName || '等待选择单元格'}</strong>
            <small>
              {state.rowNumber > 0
                ? `第 ${state.rowNumber} 行${state.recordTitle ? ` · ${state.recordTitle}` : ''}`
                : state.recordTitle || '请在表格中点选一个多行文本单元格'}
            </small>
          </div>
        </div>
        <div className="cv-position">
          <button
            type="button"
            onClick={() => navigate(-1)}
            disabled={!canGoPrevious}
            aria-label="预览上一行"
            title="上一行"
          >
            <ChevronUpIcon width={16} height={16} />
          </button>
          <span>{positionText}</span>
          <button
            type="button"
            onClick={() => navigate(1)}
            disabled={!canGoNext}
            aria-label="预览下一行"
            title="下一行"
          >
            <ChevronDownIcon width={16} height={16} />
          </button>
        </div>
      </section>

      <nav className="cv-toolbar" aria-label="预览工具栏">
        <div className="cv-view-switch" role="tablist" aria-label="展示方式">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'preview'}
            className={viewMode === 'preview' ? 'is-active' : ''}
            onClick={() => setViewMode('preview')}
          >
            预览
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'source'}
            className={viewMode === 'source' ? 'is-active' : ''}
            onClick={() => setViewMode('source')}
          >
            Markdown
          </button>
        </div>
        <div className="cv-actions">
          <button type="button" onClick={() => void handleCopy()} disabled={!canShare}>
            <CopyIcon width={16} height={16} />
            复制
          </button>
          <button type="button" onClick={handleDownload} disabled={!canShare}>
            <DownloadIcon width={16} height={16} />
            下载
          </button>
        </div>
      </nav>

      <main className="cv-main">
        {state.status === 'idle' && (
          <div className="cv-placeholder">
            <span className="cv-placeholder-icon">
              <MarkdownMark />
            </span>
            <h2>先点一个单元格</h2>
            <p>点击左侧表格中的多行文本单元格，内容会自动渲染成 Markdown 文档。</p>
          </div>
        )}

        {state.status === 'loading' && (
          <div className="cv-loading" aria-label="正在读取单元格">
            <span />
            <span />
            <span />
            <p>正在读取当前单元格…</p>
          </div>
        )}

        {state.status === 'unsupported' && (
          <div className="cv-placeholder cv-placeholder-warning">
            <span className="cv-placeholder-icon">
              <AlertIcon width={23} height={23} />
            </span>
            <h2>{state.fieldName || '这个单元格暂不支持预览'}</h2>
            <p>{state.error}</p>
          </div>
        )}

        {state.status === 'error' && (
          <div className="cv-placeholder cv-placeholder-error">
            <span className="cv-placeholder-icon">
              <AlertIcon width={23} height={23} />
            </span>
            <h2>读取失败</h2>
            <p>{state.error}</p>
          </div>
        )}

        {state.status === 'empty' && (
          <div className="cv-placeholder">
            <h2>这个单元格是空的</h2>
            <p>填入内容后，这里会自动刷新。</p>
          </div>
        )}

        {state.status === 'ready' && viewMode === 'preview' && (
          <article
            className="cv-paper markdown-body"
            dangerouslySetInnerHTML={{ __html: renderedHtml }}
          />
        )}

        {state.status === 'ready' && viewMode === 'source' && (
          <section className="cv-source" aria-label="Markdown 原文">
            <div className="cv-source-head">
              <span>RAW.MD</span>
              <span>UTF-8</span>
            </div>
            <pre>
              <code>{state.markdown}</code>
            </pre>
          </section>
        )}
      </main>

      <div className={`cv-toast ${toast ? 'is-visible' : ''}`} aria-live="polite">
        {toast}
      </div>
    </div>
  );
}
