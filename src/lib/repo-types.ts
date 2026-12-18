import type {
  BoardFontId,
  BoardResponse,
  BoardSettings,
  BoardSummary,
  ItemType,
  ProjectWithItems,
  TextAlign,
  TimelineItem,
  TitleBoxConfig,
  VerticalAlign,
} from '@/types/timeline';
import type {
  CreateItemInput,
  CreateProjectInput,
  MoveItemInput,
  UpdateBoardInput,
  UpdateItemInput,
  UpdateProjectInput,
} from '@/lib/validation';

export interface SeedItemInput {
  startMonth: number;
  endMonth: number;
  sortOrder: number;
  dateLabel: string;
  title: string;
  type: ItemType;
  customColor: string | null;
  borderColor?: string | null;
  borderWidth?: number | null;
  textAlign?: TextAlign;
  fontScale?: number | null;
}

export interface SeedProjectInput {
  sortOrder: number;
  title: string;
  color: string;
  asOfDate: string;
  verticalAlign?: VerticalAlign;
  textAlign?: TextAlign;
  fontScale?: number | null;
  items: SeedItemInput[];
}

export interface ReplaceBoardInput {
  board: {
    title: string;
    leftHeader: string;
    rightHeader: string;
    months: string[];
    notes: string[];
    titleBox?: TitleBoxConfig;
    pageBreaks?: string[];
    fontFamily?: BoardFontId;
    fontScale?: number;
    projectFontScale?: number;
    headerFontScale?: number;
    leftColWidth?: number;
  };
  projects: SeedProjectInput[];
}

export interface CreateBoardInput {
  mode: 'blank' | 'copy' | 'seed';
  name?: string;
  sourceBoardId?: string;
  months?: string[];
}

export type ProjectWithoutItems = Omit<ProjectWithItems, 'items'>;

export type StorageKind = 'mongodb' | 'sqlite';

export interface StorageHealth {
  ok: true;
  storage: StorageKind;
  dbName: string;
}

/** Contract shared by the SQLite and MongoDB repositories. Errors are thrown as ApiError. */
export interface TimelineRepository {
  listBoards(): Promise<BoardSummary[]>;
  createBoard(input: CreateBoardInput): Promise<BoardSummary>;
  renameBoard(boardId: string, tabName: string): Promise<BoardSummary>;
  deleteBoard(boardId: string): Promise<string>;
  lockBoard(boardId: string, passcode: string): Promise<BoardSettings>;
  unlockBoard(boardId: string, passcode: string): Promise<BoardSettings>;
  getBoardResponse(boardId?: string): Promise<BoardResponse>;
  getBoardVersion(boardId?: string): Promise<string>;
  touchBoardUpdatedAt(boardId?: string): Promise<string>;
  updateBoardSettings(patch: UpdateBoardInput, boardId?: string): Promise<BoardSettings>;
  createProject(input: CreateProjectInput, boardId?: string): Promise<ProjectWithItems>;
  updateProject(id: string, patch: UpdateProjectInput): Promise<ProjectWithoutItems>;
  updateAllProjectsVerticalAlign(
    verticalAlign: VerticalAlign,
    boardId?: string
  ): Promise<VerticalAlign>;
  deleteProject(id: string): Promise<string>;
  reorderProjects(orderedIds: string[], boardId?: string): Promise<string[]>;
  createItem(input: CreateItemInput): Promise<TimelineItem>;
  updateItem(id: string, patch: UpdateItemInput): Promise<TimelineItem>;
  deleteItem(id: string): Promise<string>;
  moveItem(
    input: MoveItemInput
  ): Promise<{ item: TimelineItem; affectedProjectIds: string[] }>;
  replaceAllBoardData(data: ReplaceBoardInput, boardId?: string): Promise<BoardResponse>;
  resetBoardToSeed(boardId?: string): Promise<BoardResponse>;
  checkHealth(): Promise<StorageHealth>;
}

export function normalizeItemType(raw: unknown): ItemType {
  if (raw === 'range' || raw === 'meeting' || raw === 'normal') return raw;
  return 'normal';
}

export function normalizeVerticalAlign(raw: unknown): VerticalAlign {
  if (raw === 'top' || raw === 'middle' || raw === 'bottom') return raw;
  return 'middle';
}

export function normalizeTextAlign(raw: unknown): TextAlign {
  if (raw === 'left' || raw === 'center' || raw === 'right') return raw;
  return 'left';
}

export function normalizeItemFontScale(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return null;
  const clamped = Math.round(Math.min(200, Math.max(60, n)));
  return clamped === 100 ? null : clamped;
}

export function normalizeItemBorderColor(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toUpperCase();
  return /^#[0-9A-F]{6}$/.test(trimmed) ? trimmed : null;
}

export function normalizeItemBorderWidth(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return null;
  const clamped = Math.round(Math.min(3, Math.max(0, n)));
  return clamped === 1 ? null : clamped;
}

export function dedupePageBreaks(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

export function formatMonthRange(months: unknown): string {
  if (!Array.isArray(months)) return '';
  const nonEmpty = months
    .filter((m): m is string => typeof m === 'string')
    .map((m) => m.trim())
    .filter(Boolean);
  if (nonEmpty.length === 0) return '';
  if (nonEmpty.length === 1) return nonEmpty[0];
  return `${nonEmpty[0]} – ${nonEmpty[nonEmpty.length - 1]}`;
}

/**
 * Multi-month cards become 'range'; shrinking back to one month reverts 'range' to 'normal'
 * unless the caller explicitly asked for 'range'. 'meeting' is always preserved.
 */
export function autoSyncItemType(
  type: ItemType,
  startMonth: number,
  endMonth: number,
  explicitType?: ItemType
): ItemType {
  if (endMonth > startMonth && type === 'normal') return 'range';
  if (endMonth === startMonth && type === 'range' && explicitType !== 'range') return 'normal';
  return type;
}
