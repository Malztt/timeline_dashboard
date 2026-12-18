import type { BoardFontId } from '@/lib/fonts';

export type { BoardFontId };

export type ItemType = 'normal' | 'range' | 'meeting';

export type VerticalAlign = 'top' | 'middle' | 'bottom';

export type TextAlign = 'left' | 'center' | 'right';

export const DEFAULT_BOARD_ID = 'default';

export interface TitleBoxConfig {
  /** Horizontal center or left anchor in % of board width (0..100). Treated as center X% (transform: translateX(-50%)) or clamped left% — spec: left% of board width (0..95) */
  x: number;
  /** Top offset in % of board height (0..95) */
  y: number;
  /** Box width in % of board width (15..100) */
  width: number;
  /** Base font size in px (11..32) */
  fontSize: number;
  bgColor: string;
  textColor: string;
  align: TextAlign;
}

export const DEFAULT_TITLE_BOX: TitleBoxConfig = {
  x: 28,
  y: 0.6,
  width: 44,
  fontSize: 18,
  bgColor: '#0F172A',
  textColor: '#FFFFFF',
  align: 'center',
};

export interface BoardSummary {
  id: string;
  tabName: string;
  title: string;
  sortOrder: number;
  updatedAt: string;
  projectCount: number;
  itemCount: number;
  previewColors: string[];
  monthRange: string;
  isLocked?: boolean;
}

export interface BoardSettings {
  id: string;
  tabName: string;
  title: string;
  leftHeader: string;
  rightHeader: string; // Kept for backward compatibility; hidden from 13-col UI & Excel export
  months: string[]; // Always length 12
  notes: string[];
  titleBox: TitleBoxConfig;
  pageBreaks: string[]; // Project IDs before which a new A3 page starts
  fontFamily: BoardFontId;
  fontScale: number; // 75..150, default 100 (event cards & footer notes)
  projectFontScale: number; // 75..150, default 100 (leftmost project rows)
  headerFontScale: number; // 75..150, default 100 (table header row: Timeline + months)
  leftColWidth: number; // 10..30 (% of board width), default 15
  isLocked?: boolean;
  updatedAt: string;
}

export interface TimelineItem {
  id: string;
  projectId: string;
  startMonth: number; // 1..12
  endMonth: number; // 1..12 (>= startMonth)
  sortOrder: number;
  dateLabel: string;
  title: string;
  type: ItemType;
  customColor: string | null;
  borderColor?: string | null;
  borderWidth?: number | null; // 0..3 px, null/undefined = 1px default
  textAlign?: TextAlign;
  fontScale?: number | null; // 60..200 (%), null/undefined = 100% (default)
}

export interface ProjectWithItems {
  id: string;
  sortOrder: number;
  title: string;
  color: string;
  asOfDate: string;
  verticalAlign: VerticalAlign;
  textAlign?: TextAlign;
  fontScale?: number | null; // 60..200 (%), null/undefined = 100% (default)
  items: TimelineItem[];
}

export interface BoardResponse {
  board: BoardSettings;
  projects: ProjectWithItems[];
}

export const ITEM_TYPE_STYLES: Record<
  ItemType,
  { label: string; bg: string; border: string; text: string }
> = {
  normal: {
    label: 'กำหนดการปกติ',
    bg: '#FFFFFF',
    border: '#CBD5E1',
    text: '#0F172A',
  },
  range: {
    label: 'ช่วงเวลา / ข้ามเดือน',
    bg: '#FFFFFF',
    border: '#CBD5E1',
    text: '#0F172A',
  },
  meeting: {
    label: 'ประชุม',
    bg: '#F4B183',
    border: '#C26D32',
    text: '#1E293B',
  },
};

export const PROJECT_COLOR_PRESETS = [
  '#329EC6',
  '#1DA0A8',
  '#98D1A9',
  '#D9A05B',
  '#FFD966',
  '#FED6D0',
  '#FC9B8E',
  '#FE8A8F',
  '#BDD7EE',
  '#C4B5FD',
  '#A5F3FC',
  '#E2E8F0',
];
