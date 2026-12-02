import type {
  BoardResponse,
  BoardSettings,
  ItemType,
  ProjectWithItems,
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
}

export interface SeedProjectInput {
  sortOrder: number;
  title: string;
  color: string;
  asOfDate: string;
  verticalAlign?: VerticalAlign;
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
  };
  projects: SeedProjectInput[];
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
  getBoardResponse(): Promise<BoardResponse>;
  getBoardVersion(): Promise<string>;
  touchBoardUpdatedAt(): Promise<string>;
  updateBoardSettings(patch: UpdateBoardInput): Promise<BoardSettings>;
  createProject(input: CreateProjectInput): Promise<ProjectWithItems>;
  updateProject(id: string, patch: UpdateProjectInput): Promise<ProjectWithoutItems>;
  updateAllProjectsVerticalAlign(verticalAlign: VerticalAlign): Promise<VerticalAlign>;
  deleteProject(id: string): Promise<string>;
  reorderProjects(orderedIds: string[]): Promise<string[]>;
  createItem(input: CreateItemInput): Promise<TimelineItem>;
  updateItem(id: string, patch: UpdateItemInput): Promise<TimelineItem>;
  deleteItem(id: string): Promise<string>;
  moveItem(
    input: MoveItemInput
  ): Promise<{ item: TimelineItem; affectedProjectIds: string[] }>;
  replaceAllBoardData(data: ReplaceBoardInput): Promise<BoardResponse>;
  resetBoardToSeed(): Promise<BoardResponse>;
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
