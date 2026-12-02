export type BoardFontId =
  | 'thsarabunpsk'
  | 'sarabun'
  | 'prompt'
  | 'kanit'
  | 'noto-sans-thai'
  | 'ibm-plex-sans-thai';

export interface BoardFontOption {
  id: BoardFontId;
  label: string;
  description: string;
  cssFamily: string;
  excelName: string;
}

export const DEFAULT_BOARD_FONT_ID: BoardFontId = 'thsarabunpsk';
export const DEFAULT_BOARD_FONT_SCALE = 100;
export const MIN_BOARD_FONT_SCALE = 75;
export const MAX_BOARD_FONT_SCALE = 150;
export const BOARD_FONT_SCALE_STEP = 5;

export const DEFAULT_LEFT_COL_WIDTH = 15;
export const MIN_LEFT_COL_WIDTH = 10;
export const MAX_LEFT_COL_WIDTH = 30;

export const BOARD_FONT_OPTIONS: readonly BoardFontOption[] = [
  {
    id: 'thsarabunpsk',
    label: 'TH SarabunPSK',
    description: 'ฟอนต์ราชการไทย (ค่าเริ่มต้น)',
    cssFamily:
      '"TH SarabunPSK", "TH Sarabun New", var(--font-sarabun), "Sarabun", sans-serif',
    excelName: 'TH SarabunPSK',
  },
  {
    id: 'sarabun',
    label: 'Sarabun',
    description: 'สารบรรณเว็บ (แสดงเหมือนกันทุกเครื่อง)',
    cssFamily: 'var(--font-sarabun), "Sarabun", sans-serif',
    excelName: 'Sarabun',
  },
  {
    id: 'prompt',
    label: 'Prompt',
    description: 'โมเดิร์น ไม่มีหัว อ่านง่าย',
    cssFamily: 'var(--font-prompt), "Prompt", sans-serif',
    excelName: 'Prompt',
  },
  {
    id: 'kanit',
    label: 'Kanit',
    description: 'ทันสมัย กระชับ ชัดเจน',
    cssFamily: 'var(--font-kanit), "Kanit", sans-serif',
    excelName: 'Kanit',
  },
  {
    id: 'noto-sans-thai',
    label: 'Noto Sans Thai',
    description: 'สะอาดตา มาตรฐานเว็บ',
    cssFamily: 'var(--font-noto-sans-thai), "Noto Sans Thai", sans-serif',
    excelName: 'Noto Sans Thai',
  },
  {
    id: 'ibm-plex-sans-thai',
    label: 'IBM Plex Sans Thai',
    description: 'ทางการสมัยใหม่ ตัวเลขคมชัด',
    cssFamily: 'var(--font-ibm-plex-sans-thai), "IBM Plex Sans Thai", sans-serif',
    excelName: 'IBM Plex Sans Thai',
  },
] as const;

const BOARD_FONT_MAP = new Map<BoardFontId, BoardFontOption>(
  BOARD_FONT_OPTIONS.map((opt) => [opt.id, opt])
);

export function isValidBoardFontId(raw: unknown): raw is BoardFontId {
  return typeof raw === 'string' && BOARD_FONT_MAP.has(raw as BoardFontId);
}

export function normalizeBoardFontId(raw: unknown): BoardFontId {
  return isValidBoardFontId(raw) ? raw : DEFAULT_BOARD_FONT_ID;
}

export function normalizeBoardFontScale(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_BOARD_FONT_SCALE;
  }
  const rounded = Math.round(raw);
  return Math.max(MIN_BOARD_FONT_SCALE, Math.min(MAX_BOARD_FONT_SCALE, rounded));
}

export function normalizeLeftColWidth(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_LEFT_COL_WIDTH;
  }
  const clamped = Math.max(MIN_LEFT_COL_WIDTH, Math.min(MAX_LEFT_COL_WIDTH, raw));
  return Math.round(clamped * 10) / 10;
}

export function getBoardFontOption(id: unknown): BoardFontOption {
  const normalized = normalizeBoardFontId(id);
  return BOARD_FONT_MAP.get(normalized) ?? BOARD_FONT_OPTIONS[0];
}
