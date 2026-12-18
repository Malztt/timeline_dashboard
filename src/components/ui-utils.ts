import {
  ITEM_TYPE_STYLES,
  type ItemType,
  type ProjectWithItems,
  type TimelineItem,
} from '@/types/timeline';
import { stripRichText } from '@/lib/rich-text';

export type PaperSize = 'a3' | 'a4';
export type PrintLayoutMode = 'fit1' | 'multipage';

export interface PaperMetrics {
  id: PaperSize;
  label: string;
  shortLabel: string;
  widthMm: number;
  heightMm: number;
  printableWidthMm: number;
  printableHeightMm: number;
  safePrintHeightMm: number;
  widthPx: number;
  heightPx: number;
  safeHeightPx: number;
}

export const PAPER_METRICS: Record<PaperSize, PaperMetrics> = {
  a3: {
    id: 'a3',
    label: 'A3 แนวนอน (420 × 297 มม. · ขอบ 6 มม.)',
    shortLabel: 'A3',
    widthMm: 420,
    heightMm: 297,
    printableWidthMm: 408,
    printableHeightMm: 285,
    safePrintHeightMm: 283,
    widthPx: 1542,
    heightPx: 1077,
    safeHeightPx: 1066,
  },
  a4: {
    id: 'a4',
    label: 'A4 แนวนอน (297 × 210 มม. · ขอบ 6 มม.)',
    shortLabel: 'A4',
    widthMm: 297,
    heightMm: 210,
    printableWidthMm: 285,
    printableHeightMm: 198,
    safePrintHeightMm: 196,
    widthPx: 1077,
    heightPx: 748,
    safeHeightPx: 738,
  },
};

export const A3_CANVAS_WIDTH_PX = PAPER_METRICS.a3.widthPx;
export const A3_CANVAS_HEIGHT_PX = PAPER_METRICS.a3.heightPx;
export const A3_SAFE_HEIGHT_PX = PAPER_METRICS.a3.safeHeightPx;
export const MIN_A3_SCALE = 0.7;

export type ColumnWidthMode = 'auto' | 'equal';

export const DEFAULT_BOARD_ZOOM = 140;
export const MIN_BOARD_ZOOM = 50;
export const MAX_BOARD_ZOOM = 200;
export const BOARD_ZOOM_STEP = 10;
export const BOARD_ZOOM_PRESETS = [
  50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 175, 200,
];

export function clampBoardZoom(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_BOARD_ZOOM;
  return Math.min(MAX_BOARD_ZOOM, Math.max(MIN_BOARD_ZOOM, Math.round(value)));
}

const THAI_COMBINING_MARKS_RE = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g;

/**
 * Measures visual character length of Thai/Latin text by stripping
 * zero-width Thai combining vowels and tone marks.
 */
export function visualThaiLength(text: string): number {
  if (!text) return 0;
  return text.replace(THAI_COMBINING_MARKS_RE, '').trim().length;
}

/**
 * Computes relative CSS Grid `fr` weights for dynamic month columns (1..24).
 * In `'auto'` mode, each column adapts to the longest line of its single-month cards
 * (with a slim width for empty months and a slight boost for dense columns).
 */
export function computeMonthColumnWeights(
  visibleProjects: Array<{ project: ProjectWithItems; visibleItems: TimelineItem[] }>,
  months: string[],
  mode: ColumnWidthMode
): number[] {
  const monthCount = Math.max(1, months.length);
  if (mode === 'equal') {
    return Array.from({ length: monthCount }, () => 1);
  }

  const weights: number[] = [];

  for (let m = 1; m <= monthCount; m++) {
    let longestLine = visualThaiLength(months[m - 1] ?? '');
    let cardCount = 0;

    for (const { visibleItems } of visibleProjects) {
      for (const item of visibleItems) {
        if (item.startMonth === m && item.endMonth === m) {
          cardCount += 1;
          for (const line of stripRichText(item.dateLabel).split('\n')) {
            const len = visualThaiLength(line);
            if (len > longestLine) longestLine = len;
          }
          for (const line of stripRichText(item.title).split('\n')) {
            const len = visualThaiLength(line);
            if (len > longestLine) longestLine = len;
          }
        }
      }
    }

    if (cardCount === 0) {
      // Compact width for empty months — wide enough for Thai month labels (e.g. ก.ย.70) without wrapping
      weights.push(1.15);
    } else {
      const base = Math.min(3.4, Math.max(1.35, 0.9 + longestLine * 0.085));
      const densityBoost =
        cardCount >= 8 ? Math.min(0.45, (cardCount - 7) * 0.05) : 0;
      weights.push(Math.min(3.6, base + densityBoost));
    }
  }

  return weights;
}

export function buildMonthGridTemplate(weights: number[]): string {
  return weights.map((w) => `minmax(0, ${w.toFixed(2)}fr)`).join(' ');
}

export function isValidHexColor(color: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(color);
}

/**
 * Computes high-contrast text color (#0F172A dark or #FFFFFF light) for a hex background.
 * Prefers crisp dark text for all pastel/medium project swimlane colors.
 */
export function getContrastTextColor(hex: string): string {
  if (!isValidHexColor(hex)) return '#0F172A';
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance < 0.2 ? '#FFFFFF' : '#0F172A';
}

/**
 * Produces a slightly softer tint of the project color for the 12-month swimlane grid
 * while keeping the project header cell vivid and recognizable.
 */
export function getSwimlaneTint(hex: string, mixWhite = 0.25): string {
  if (!isValidHexColor(hex)) return '#F8FAFC';
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const nr = Math.round(r + (255 - r) * mixWhite);
  const ng = Math.round(g + (255 - g) * mixWhite);
  const nb = Math.round(b + (255 - b) * mixWhite);
  return `rgb(${nr}, ${ng}, ${nb})`;
}

export function getCardVisualStyle(
  item: Pick<TimelineItem, 'type' | 'customColor' | 'borderColor' | 'borderWidth'>
) {
  const base = ITEM_TYPE_STYLES[item.type] ?? ITEM_TYPE_STYLES.normal;
  const bg = item.customColor && isValidHexColor(item.customColor) ? item.customColor : base.bg;
  const text = item.customColor && isValidHexColor(item.customColor)
    ? getContrastTextColor(item.customColor)
    : base.text;
  const border =
    item.borderColor && isValidHexColor(item.borderColor)
      ? item.borderColor
      : base.border;
  const borderWidth =
    typeof item.borderWidth === 'number' && Number.isFinite(item.borderWidth)
      ? Math.min(3, Math.max(0, Math.round(item.borderWidth)))
      : 1;
  return {
    bg,
    border,
    borderWidth,
    text,
    isBoldBorder: borderWidth >= 2,
  };
}

export function getTodayThaiBEDate(): string {
  const now = new Date();
  const day = now.getDate();
  const month = now.getMonth() + 1;
  const beYear = now.getFullYear() + 543;
  return `${day}/${month}/${beYear}`;
}

export function makeCellDroppableId(projectId: string, month: number): string {
  return `cell::${projectId}::${month}`;
}

export function parseCellDroppableId(
  id: string
): { projectId: string; month: number } | null {
  if (!id.startsWith('cell::')) return null;
  const parts = id.split('::');
  if (parts.length !== 3) return null;
  const month = Number(parts[2]);
  if (!Number.isInteger(month) || month < 1 || month > 24) return null;
  return { projectId: parts[1], month };
}

export const ITEM_TYPE_FILTER_OPTIONS: Array<{ value: ItemType | 'all'; label: string }> = [
  { value: 'all', label: 'ทั้งหมด' },
  { value: 'normal', label: 'กำหนดการปกติ' },
  { value: 'range', label: 'ข้ามเดือน' },
  { value: 'meeting', label: 'ประชุม' },
];
