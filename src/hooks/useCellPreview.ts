import { bitable, FieldType, ViewType } from '@lark-base-open/js-sdk';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatCellValue } from '../lib/fieldFormat';

export type CellPreviewStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'unsupported'
  | 'empty'
  | 'error';

export interface CellPreviewState {
  status: CellPreviewStatus;
  markdown: string;
  fieldName: string;
  fieldType: number;
  rowNumber: number;
  totalRows: number;
  canNavigate: boolean;
  fieldIndex: number;
  totalFields: number;
  canNavigateField: boolean;
  recordTitle: string;
  source: 'feishu' | 'demo';
  error: string;
  updatedAt: number;
}

const initialState: CellPreviewState = {
  status: 'idle',
  markdown: '',
  fieldName: '',
  fieldType: 0,
  rowNumber: -1,
  totalRows: 0,
  canNavigate: false,
  fieldIndex: -1,
  totalFields: 0,
  canNavigateField: false,
  recordTitle: '',
  source: 'feishu',
  error: '',
  updatedAt: Date.now()
};

const demoState: CellPreviewState = {
  status: 'ready',
  markdown:
    '### 数据来源与统计周期\n\nEchoTik **2026-12-18 累计快照**，同账号前后 7 天内作品排除原片，`n=9`。\n\n| 指标 | 当前值 |\n| --- | ---: |\n| 播放量 | 5,133,036 |\n| 点赞数 | 35,895 |\n| 订单数估算 | 133 |\n| GMV 估算 | $2,061.50 |\n\n> 第三方估算仅供参考，不能当作真实成交。\n\n- 商品级前台已售：77.5K\n- 本视频归因订单数：未知\n\n[查看原始视频](https://example.com/video)',
  fieldName: '数据来源与统计周期',
  fieldType: FieldType.Text,
  rowNumber: 1,
  totalRows: 18,
  canNavigate: true,
  fieldIndex: -1,
  totalFields: 0,
  canNavigateField: false,
  recordTitle: '汽修车间｜磁吸长条工作灯圣诞送礼',
  source: 'demo',
  error: '',
  updatedAt: Date.now()
};

interface SelectionContext {
  tableId: string;
  viewId: string;
  fieldId: string;
  recordId: string;
  recordIds: string[];
  fieldIds: string[];
  fieldName: string;
  fieldType: number;
  recordTitle: string;
}

type AnyRecord = Record<string, unknown>;

const withTimeout = <T>(promise: Promise<T>, milliseconds: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error('连接飞书多维表格超时')),
      milliseconds
    );
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timer);
        reject(error);
      }
    );
  });

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error || '读取失败');

const isTextMarkdownField = (fieldType: number): boolean =>
  fieldType === FieldType.Text || fieldType === FieldType.Formula;

const getPreviewableFieldIds = async (
  table: Awaited<ReturnType<typeof bitable.base.getTableById>>,
  viewId: string,
  currentFieldId: string
): Promise<string[]> => {
  try {
    const fields = await table.getFieldMetaList();
    let ids = fields
      .filter((field) => isTextMarkdownField(field.type))
      .map((field) => field.id);

    try {
      const view = await table.getViewById(viewId);
      const visibleIds = await view.getVisibleFieldIdList();
      const visibleSet = new Set(visibleIds);
      ids = ids.filter((fieldId) => visibleSet.has(fieldId));
    } catch {
      // Fall back to the table's field order.
    }

    if (!ids.includes(currentFieldId)) {
      const current = fields.find((field) => field.id === currentFieldId);
      if (current && isTextMarkdownField(current.type)) {
        ids.push(currentFieldId);
      }
    }
    return ids;
  } catch {
    return [];
  }
};

const getVisibleRecordIds = async (
  table: Awaited<ReturnType<typeof bitable.base.getTableById>>,
  viewId: string
): Promise<string[]> => {
  try {
    const view = await table.getViewById(viewId);
    const viewType = await view.getType();
    if (viewType !== ViewType.Grid) {
      return [];
    }

    const gridView = view as unknown as {
      getVisibleRecordIdListByPage: (params: {
        pageSize: number;
        pageToken?: number;
      }) => Promise<{
        recordIds: Array<string | undefined>;
        hasMore: boolean;
        pageToken?: number;
      }>;
    };
    const ids: string[] = [];
    let pageToken: number | undefined;
    let hasMore = true;

    while (hasMore && ids.length < 5_000) {
      const page = await gridView.getVisibleRecordIdListByPage({
        pageSize: 200,
        pageToken
      });
      ids.push(
        ...page.recordIds.filter((recordId): recordId is string =>
          Boolean(recordId)
        )
      );
      hasMore = Boolean(page.hasMore && page.recordIds.length);
      pageToken = page.pageToken;
    }

    return ids;
  } catch {
    return [];
  }
};

const readPrimaryTitle = async (
  table: Awaited<ReturnType<typeof bitable.base.getTableById>>,
  recordId: string
): Promise<string> => {
  try {
    const fields = await table.getFieldMetaList();
    const primary = fields.find((field) => field.isPrimary);
    if (!primary) {
      return '';
    }
    const value = await table.getCellValue(primary.id, recordId);
    return formatCellValue(primary.type, value).replace(/\s+/g, ' ').trim();
  } catch {
    return '';
  }
};

export function useCellPreview() {
  const [state, setState] = useState<CellPreviewState>(initialState);
  const contextRef = useRef<SelectionContext | null>(null);
  const requestRef = useRef(0);

  const loadCell = useCallback(
    async (
      tableId: string,
      viewId: string,
      fieldId: string,
      recordId: string,
      existingRecordIds?: string[],
      existingFieldIds?: string[]
    ) => {
      const requestId = ++requestRef.current;
      setState((previous) => ({
        ...previous,
        status: 'loading',
        error: '',
        updatedAt: Date.now()
      }));

      try {
        const table = await bitable.base.getTableById(tableId);
        const [fieldMeta, recordIds, recordTitle, fieldIds] = await Promise.all([
          table.getFieldMetaById(fieldId),
          existingRecordIds
            ? Promise.resolve(existingRecordIds)
            : getVisibleRecordIds(table, viewId),
          readPrimaryTitle(table, recordId),
          existingFieldIds
            ? Promise.resolve(existingFieldIds)
            : getPreviewableFieldIds(table, viewId, fieldId)
        ]);

        let effectiveType = fieldMeta.type;
        try {
          const field = await table.getField(fieldId);
          const proxyType = await field.getProxyType();
          if (proxyType !== undefined && proxyType !== null) {
            effectiveType = proxyType;
          }
        } catch {
          // Fall back to the declared field type.
        }

        if (!isTextMarkdownField(effectiveType)) {
          contextRef.current = {
            tableId,
            viewId,
            fieldId,
            recordId,
            recordIds,
            fieldIds,
            fieldName: fieldMeta.name,
            fieldType: effectiveType,
            recordTitle
          };
          if (requestId === requestRef.current) {
            setState({
              ...initialState,
              status: 'unsupported',
              fieldName: fieldMeta.name,
              fieldType: effectiveType,
              rowNumber: recordIds.indexOf(recordId) + 1 || -1,
              totalRows: recordIds.length,
              canNavigate: recordIds.length > 0,
              fieldIndex: fieldIds.indexOf(fieldId) + 1 || -1,
              totalFields: fieldIds.length,
              canNavigateField: fieldIds.length > 1,
              recordTitle,
              source: 'feishu',
              error: `「${fieldMeta.name}」不是文本字段，请点击多行文本或公式文本单元格。`,
              updatedAt: Date.now()
            });
          }
          return;
        }

        const value = await table.getCellValue(fieldId, recordId);
        let markdown = formatCellValue(effectiveType, value);

        if (!markdown.trim()) {
          const legacyTable = table as unknown as {
            getCellString?: (cellFieldId: string, cellRecordId: string) => Promise<string>;
          };
          markdown = (await legacyTable.getCellString?.(fieldId, recordId))?.trim() || '';
        }

        const rowIndex = recordIds.indexOf(recordId);
        const fieldIndex = fieldIds.indexOf(fieldId);
        contextRef.current = {
          tableId,
          viewId,
          fieldId,
          recordId,
          recordIds,
          fieldIds,
          fieldName: fieldMeta.name,
          fieldType: effectiveType,
          recordTitle
        };

        if (requestId !== requestRef.current) {
          return;
        }

        setState({
          status: markdown.trim() ? 'ready' : 'empty',
          markdown,
          fieldName: fieldMeta.name,
          fieldType: effectiveType,
          rowNumber: rowIndex >= 0 ? rowIndex + 1 : -1,
          totalRows: recordIds.length,
          canNavigate: recordIds.length > 1,
          fieldIndex: fieldIndex >= 0 ? fieldIndex + 1 : -1,
          totalFields: fieldIds.length,
          canNavigateField: fieldIds.length > 1,
          recordTitle,
          source: 'feishu',
          error: markdown.trim() ? '' : '当前单元格为空',
          updatedAt: Date.now()
        });
      } catch (error) {
        if (requestId !== requestRef.current) {
          return;
        }
        setState({
          ...initialState,
          status: 'error',
          source: 'feishu',
          error: `读取单元格失败：${getErrorMessage(error)}`,
          updatedAt: Date.now()
        });
      }
    },
    []
  );

  const handleSelection = useCallback(
    async (
      selection: {
        tableId: string | null;
        viewId: string | null;
        fieldId: string | null;
        recordId: string | null;
      }
    ) => {
      const { tableId, viewId, fieldId, recordId } = selection;
      if (!tableId || !viewId || !fieldId || !recordId) {
        contextRef.current = null;
        setState({ ...initialState, updatedAt: Date.now() });
        return;
      }
      await loadCell(tableId, viewId, fieldId, recordId);
    },
    [loadCell]
  );

  useEffect(() => {
    let stopped = false;
    let stopSelection: (() => void) | undefined;
    let stopRecordModify: (() => void) | undefined;

    const bootstrap = async () => {
      let selection: Awaited<ReturnType<typeof bitable.base.getSelection>>;
      try {
        selection = await withTimeout(bitable.base.getSelection(), 1_800);
      } catch {
        if (!stopped) {
          setState({ ...demoState, updatedAt: Date.now() });
        }
        return;
      }
      if (stopped) {
        return;
      }

      stopSelection = bitable.base.onSelectionChange((event) => {
        void handleSelection(event.data);
      });

      try {
        const table = await bitable.base.getActiveTable();
        const typedTable = table as unknown as {
          onRecordModify?: (
            callback: (event: {
              data: { recordId: string; fieldIds: string[] };
            }) => void
          ) => () => void;
        };
        stopRecordModify = typedTable.onRecordModify?.((event) => {
          const context = contextRef.current;
          if (!context || event.data.recordId !== context.recordId) {
            return;
          }
          if (
            event.data.fieldIds.includes(context.fieldId) ||
            !event.data.fieldIds.length
          ) {
            void loadCell(
              context.tableId,
              context.viewId,
              context.fieldId,
              context.recordId,
              context.recordIds,
              context.fieldIds
            );
          }
        });
      } catch {
        // Record updates are optional; selection changes still work.
      }

      await handleSelection(selection);
    };

    void bootstrap();
    return () => {
      stopped = true;
      stopSelection?.();
      stopRecordModify?.();
    };
  }, [handleSelection, loadCell]);

  const navigate = useCallback(
    (direction: -1 | 1) => {
      const context = contextRef.current;
      if (!context || context.recordIds.length === 0) {
        return;
      }
      const currentIndex = context.recordIds.indexOf(context.recordId);
      const nextIndex = currentIndex + direction;
      if (nextIndex < 0 || nextIndex >= context.recordIds.length) {
        return;
      }
      void loadCell(
        context.tableId,
        context.viewId,
        context.fieldId,
        context.recordIds[nextIndex] as string,
        context.recordIds,
        context.fieldIds
      );
    },
    [loadCell]
  );

  const navigateField = useCallback(
    (direction: -1 | 1) => {
      const context = contextRef.current;
      if (!context || context.fieldIds.length === 0) {
        return;
      }
      const currentIndex = context.fieldIds.indexOf(context.fieldId);
      const nextIndex = currentIndex + direction;
      if (nextIndex < 0 || nextIndex >= context.fieldIds.length) {
        return;
      }
      void loadCell(
        context.tableId,
        context.viewId,
        context.fieldIds[nextIndex] as string,
        context.recordId,
        context.recordIds,
        context.fieldIds
      );
    },
    [loadCell]
  );

  const refresh = useCallback(() => {
    const context = contextRef.current;
    if (!context) {
      return;
    }
    void loadCell(
      context.tableId,
      context.viewId,
      context.fieldId,
      context.recordId,
      context.recordIds,
      context.fieldIds
    );
  }, [loadCell]);

  return { state, navigate, navigateField, refresh };
}
