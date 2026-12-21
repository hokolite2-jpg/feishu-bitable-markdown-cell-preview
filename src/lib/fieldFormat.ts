const FIELD_TYPE = {
  TEXT: 1,
  NUMBER: 2,
  SINGLE_SELECT: 3,
  MULTI_SELECT: 4,
  DATE_TIME: 5,
  CHECKBOX: 7,
  USER: 11,
  PHONE: 13,
  URL: 15,
  ATTACHMENT: 17,
  SINGLE_LINK: 18,
  LOOKUP: 19,
  FORMULA: 20,
  DUPLEX_LINK: 21,
  LOCATION: 22,
  GROUP_CHAT: 23,
  CREATED_TIME: 1001,
  MODIFIED_TIME: 1002,
  CREATED_USER: 1003,
  MODIFIED_USER: 1004,
  CURRENCY: 99003
} as const;

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isDateField = (fieldType: number): boolean =>
  fieldType === FIELD_TYPE.DATE_TIME ||
  fieldType === FIELD_TYPE.CREATED_TIME ||
  fieldType === FIELD_TYPE.MODIFIED_TIME;

const isMarkdownTextField = (fieldType: number): boolean =>
  fieldType === FIELD_TYPE.TEXT || fieldType === FIELD_TYPE.FORMULA;

const isHttpUrl = (value: string): boolean => /^https?:\/\//i.test(value.trim());

export const escapeInlineMarkdown = (value: string): string =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/([`*_[\]<>|#])/g, '\\$1')
    .replace(/\r?\n/g, ' ');

const formatNumber = (value: number): string =>
  new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 8 }).format(value);

export const formatTimestamp = (value: number): string => {
  if (!Number.isFinite(value) || value <= 0) {
    return String(value);
  }

  const milliseconds = value < 100_000_000_000 ? value * 1000 : value;
  const date = new Date(milliseconds);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  const pad = (part: number) => String(part).padStart(2, '0');
  const datePart = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const timePart = `${pad(date.getHours())}:${pad(date.getMinutes())}`;

  if (date.getHours() === 0 && date.getMinutes() === 0 && date.getSeconds() === 0) {
    return datePart;
  }

  return `${datePart} ${timePart}`;
};

const formatUrl = (link: string, label?: string): string => {
  const normalizedLink = link.trim();
  if (!normalizedLink) {
    return '';
  }

  const safeLabel = (label ?? normalizedLink).replace(/[\[\]\r\n]/g, ' ');
  if (!isHttpUrl(normalizedLink)) {
    return escapeInlineMarkdown(label ?? normalizedLink);
  }

  const target = normalizedLink.replace(/[()\s]/g, (char) => encodeURIComponent(char));
  return `[${safeLabel}](${target})`;
};

const formatSegments = (segments: unknown[], fieldType: number): string => {
  if (!isMarkdownTextField(fieldType)) {
    return segments
      .map((segment) => formatValue(segment, fieldType))
      .filter(Boolean)
      .join('、');
  }

  return segments
    .map((segment) => {
      if (typeof segment === 'string') {
        return segment;
      }
      if (!isRecord(segment)) {
        return formatValue(segment, fieldType);
      }

      const text = typeof segment.text === 'string' ? segment.text : '';
      const link =
        typeof segment.link === 'string'
          ? segment.link
          : typeof segment.url === 'string'
            ? segment.url
            : '';

      if (link) {
        return formatUrl(link, text || link);
      }
      if (text) {
        return text;
      }

      const name =
        typeof segment.name === 'string'
          ? segment.name
          : typeof segment.enName === 'string'
            ? segment.enName
            : '';
      return name;
    })
    .join('');
};

const formatObject = (value: UnknownRecord, fieldType: number): string => {
  if (typeof value.text === 'string') {
    if (typeof value.link === 'string' && isHttpUrl(value.link)) {
      return formatUrl(value.link, value.text);
    }
    if (typeof value.url === 'string' && isHttpUrl(value.url)) {
      return formatUrl(value.url, value.text);
    }
    return isMarkdownTextField(fieldType)
      ? value.text
      : escapeInlineMarkdown(value.text);
  }

  if (typeof value.link === 'string' || typeof value.url === 'string') {
    const link = String(value.link ?? value.url);
    const label = typeof value.name === 'string' ? value.name : undefined;
    return formatUrl(link, label);
  }

  if (typeof value.fullAddress === 'string' || typeof value.full_address === 'string') {
    return escapeInlineMarkdown(String(value.fullAddress ?? value.full_address));
  }
  if (typeof value.address === 'string') {
    return escapeInlineMarkdown(value.address);
  }
  if (typeof value.name === 'string') {
    return escapeInlineMarkdown(value.name);
  }
  if (typeof value.enName === 'string') {
    return escapeInlineMarkdown(value.enName);
  }
  if (typeof value.title === 'string') {
    return escapeInlineMarkdown(value.title);
  }
  if (typeof value.value === 'number' || typeof value.value === 'string') {
    return formatValue(value.value, fieldType);
  }
  if (typeof value.timestamp === 'number' && isDateField(fieldType)) {
    return formatTimestamp(value.timestamp);
  }

  return Object.values(value)
    .map((part) => formatValue(part, fieldType))
    .filter(Boolean)
    .join(' ');
};

/**
 * Converts unknown SDK cell values into readable Markdown fragments.
 * Markdown text fields keep their authoring syntax; option/name-like values are
 * escaped so characters such as * or # do not turn into unintended formatting.
 */
export const formatValue = (value: unknown, fieldType: number): string => {
  if (value === null || value === undefined || value === '') {
    return '';
  }

  if (typeof value === 'boolean') {
    return value ? '☑ 是' : '☐ 否';
  }

  if (typeof value === 'number') {
    if (isDateField(fieldType)) {
      return formatTimestamp(value);
    }
    if (fieldType === FIELD_TYPE.CURRENCY) {
      return formatNumber(value);
    }
    return formatNumber(value);
  }

  if (typeof value === 'string') {
    const normalized = value.trim();
    if (!normalized) {
      return '';
    }
    if (fieldType === FIELD_TYPE.URL) {
      return isHttpUrl(normalized)
        ? formatUrl(normalized)
        : escapeInlineMarkdown(normalized);
    }
    if (isMarkdownTextField(fieldType)) {
      return value;
    }
    return escapeInlineMarkdown(value);
  }

  if (Array.isArray(value)) {
    if (fieldType === FIELD_TYPE.ATTACHMENT) {
      return value
        .map((item) => {
          const name =
            isRecord(item) && typeof item.name === 'string'
              ? item.name.replace(/\r?\n/g, ' ').trim()
              : '';
          return name ? `- ${escapeInlineMarkdown(name)}` : '';
        })
        .filter(Boolean)
        .join('\n');
    }
    return formatSegments(value, fieldType);
  }

  if (isRecord(value)) {
    return formatObject(value, fieldType);
  }

  return escapeInlineMarkdown(String(value));
};

export const formatCellValue = (fieldType: number, value: unknown): string =>
  formatValue(value, fieldType).trim();
