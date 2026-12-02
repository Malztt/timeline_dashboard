import rawSeed from '../../data/seed-timeline70.json';
import { DEFAULT_TITLE_BOX, type TitleBoxConfig } from '@/types/timeline';
import {
  dedupePageBreaks,
  normalizeItemType,
  normalizeVerticalAlign,
  type ReplaceBoardInput,
} from '@/lib/repo-types';

interface RawSeedItem {
  startMonth: number;
  endMonth: number;
  sortOrder?: number;
  dateLabel?: string;
  title?: string;
  type?: string;
  customColor?: string | null;
}

interface RawSeedProject {
  sortOrder?: number;
  title: string;
  color: string;
  asOfDate?: string;
  verticalAlign?: string;
  items: RawSeedItem[];
}

interface RawSeed {
  board: {
    title: string;
    leftHeader: string;
    rightHeader: string;
    months: string[];
    notes: string[];
    titleBox?: Partial<TitleBoxConfig>;
    pageBreaks?: unknown;
  };
  projects: RawSeedProject[];
}

/**
 * FY70 seed data, bundled statically at build time (no runtime fs access, safe on Vercel).
 * Returns a fresh deep copy on every call so callers may mutate it freely.
 */
export function getInitialSeedData(): ReplaceBoardInput {
  const seed = rawSeed as unknown as RawSeed;
  return {
    board: {
      title: seed.board.title,
      leftHeader: seed.board.leftHeader,
      rightHeader: seed.board.rightHeader,
      months: [...seed.board.months],
      notes: [...seed.board.notes],
      titleBox: { ...DEFAULT_TITLE_BOX, ...(seed.board.titleBox ?? {}) },
      pageBreaks: dedupePageBreaks(seed.board.pageBreaks),
    },
    projects: seed.projects.map((project, projectIdx) => ({
      sortOrder: typeof project.sortOrder === 'number' ? project.sortOrder : projectIdx,
      title: project.title,
      color: project.color,
      asOfDate: project.asOfDate ?? '',
      verticalAlign: normalizeVerticalAlign(project.verticalAlign),
      items: project.items.map((item, itemIdx) => ({
        startMonth: item.startMonth,
        endMonth: item.endMonth,
        sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : itemIdx,
        dateLabel: item.dateLabel ?? '',
        title: item.title ?? '',
        type: normalizeItemType(item.type),
        customColor: item.customColor ?? null,
        textAlign: 'left',
      })),
    })),
  };
}

export function getBlankBoardData(
  name?: string,
  months?: string[]
): ReplaceBoardInput {
  const seed = rawSeed as unknown as RawSeed;
  const title = name?.trim() || 'Timeline ใหม่';
  const resolvedMonths =
    Array.isArray(months) && months.length > 0 ? [...months] : [...seed.board.months];
  return {
    board: {
      title,
      leftHeader: seed.board.leftHeader || 'โครงการ / แผนงาน',
      rightHeader: seed.board.rightHeader || '',
      months: resolvedMonths,
      notes: [],
      titleBox: { ...DEFAULT_TITLE_BOX },
      pageBreaks: [],
    },
    projects: [
      {
        sortOrder: 0,
        title: 'โครงการที่ 1',
        color: '#329EC6',
        asOfDate: '',
        verticalAlign: 'middle',
        items: [],
      },
    ],
  };
}
