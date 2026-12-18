import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import {
  DEFAULT_BOARD_ID,
  DEFAULT_TITLE_BOX,
  type BoardResponse,
  type BoardSettings,
  type BoardSummary,
  type ItemType,
  type ProjectWithItems,
  type TimelineItem,
  type TitleBoxConfig,
  type VerticalAlign,
} from '@/types/timeline';
import type {
  CreateItemInput,
  CreateProjectInput,
  MoveItemInput,
  UpdateBoardInput,
  UpdateItemInput,
  UpdateProjectInput,
} from '@/lib/validation';
import { ApiError } from '@/lib/errors';
import {
  autoSyncItemType,
  dedupePageBreaks,
  formatMonthRange,
  normalizeItemBorderColor,
  normalizeItemBorderWidth,
  normalizeItemFontScale,
  normalizeItemType,
  normalizeTextAlign,
  normalizeVerticalAlign,
  type CreateBoardInput,
  type ProjectWithoutItems,
  type ReplaceBoardInput,
  type StorageHealth,
  type TimelineRepository,
} from '@/lib/repo-types';
import { getBlankBoardData, getInitialSeedData } from '@/lib/seed';
import {
  DEFAULT_BOARD_FONT_ID,
  DEFAULT_BOARD_FONT_SCALE,
  DEFAULT_LEFT_COL_WIDTH,
  normalizeBoardFontId,
  normalizeBoardFontScale,
  normalizeLeftColWidth,
} from '@/lib/fonts';
import { MAX_BOARD_MONTHS, MIN_BOARD_MONTHS } from '@/lib/thai-months';
import { hashPasscode, verifyPasscode } from '@/lib/lock';

interface BoardRow {
  id: string;
  tab_name: string;
  sort_order: number;
  title: string;
  left_header: string;
  right_header: string;
  months_json: string;
  notes_json: string;
  title_box_json: string | null;
  page_breaks_json: string | null;
  font_family: string | null;
  font_scale: number | null;
  project_font_scale: number | null;
  header_font_scale?: number | null;
  left_col_width: number | null;
  lock_hash?: string | null;
  updated_at: string;
}

interface LegacyBoardSettingsRow {
  id: number;
  title: string;
  left_header: string;
  right_header: string;
  months_json: string;
  notes_json: string;
  title_box_json: string | null;
  page_breaks_json: string | null;
  updated_at: string;
}

interface ProjectRow {
  id: string;
  board_id: string;
  sort_order: number;
  title: string;
  color: string;
  as_of_date: string;
  vertical_align: string | null;
  text_align?: string | null;
  font_scale?: number | null;
  created_at: string;
  updated_at: string;
}

interface TimelineItemRow {
  id: string;
  project_id: string;
  start_month: number;
  end_month: number;
  sort_order: number;
  date_label: string;
  title: string;
  type: string;
  custom_color: string | null;
  border_color?: string | null;
  border_width?: number | null;
  text_align: string | null;
  font_scale?: number | null;
  created_at: string;
  updated_at: string;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'timeline.db');

const SCHEMA_VERSION = 5;

const globalForDb = globalThis as unknown as {
  __timelineDb?: Database.Database;
  __timelineSchemaVersion?: number;
};

function resolveBoardId(boardId?: string): string {
  const trimmed = boardId?.trim();
  return trimmed ? trimmed : DEFAULT_BOARD_ID;
}

function parseTitleBox(json: string | null | undefined): TitleBoxConfig {
  if (!json) return { ...DEFAULT_TITLE_BOX };
  try {
    const parsed = JSON.parse(json) as Partial<TitleBoxConfig>;
    return {
      ...DEFAULT_TITLE_BOX,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_TITLE_BOX };
  }
}

function parsePageBreaks(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    return dedupePageBreaks(JSON.parse(json));
  } catch {
    return [];
  }
}

function mapBoardRow(row: BoardRow): BoardSettings {
  return {
    id: row.id,
    tabName: row.tab_name || 'Timeline หลัก',
    title: row.title,
    leftHeader: row.left_header,
    rightHeader: row.right_header,
    months: JSON.parse(row.months_json) as string[],
    notes: JSON.parse(row.notes_json) as string[],
    titleBox: parseTitleBox(row.title_box_json),
    pageBreaks: parsePageBreaks(row.page_breaks_json),
    fontFamily: normalizeBoardFontId(row.font_family),
    fontScale: normalizeBoardFontScale(row.font_scale),
    projectFontScale: normalizeBoardFontScale(row.project_font_scale),
    headerFontScale: normalizeBoardFontScale(row.header_font_scale),
    leftColWidth: normalizeLeftColWidth(row.left_col_width),
    isLocked: Boolean(row.lock_hash),
    updatedAt: row.updated_at,
  };
}

function parseMonthsJson(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((m): m is string => typeof m === 'string')
      : [];
  } catch {
    return [];
  }
}

function getBoardMonthCount(db: Database.Database, boardId?: string): number {
  const id = resolveBoardId(boardId);
  const row = db
    .prepare('SELECT months_json FROM boards WHERE id = ?')
    .get(id) as { months_json: string } | undefined;
  if (!row) return 12;
  const len = parseMonthsJson(row.months_json).length;
  if (len < MIN_BOARD_MONTHS) return 12;
  return Math.min(MAX_BOARD_MONTHS, len);
}

function buildBoardSummaries(
  db: Database.Database,
  rows: BoardRow[]
): BoardSummary[] {
  if (rows.length === 0) return [];

  const boardIds = rows.map((r) => r.id);
  const placeholders = boardIds.map(() => '?').join(', ');

  const projectMetaRows = db
    .prepare(
      `SELECT board_id, color FROM projects
       WHERE board_id IN (${placeholders})
       ORDER BY sort_order ASC, created_at ASC, id ASC`
    )
    .all(...boardIds) as { board_id: string; color: string }[];

  const projectCountByBoard = new Map<string, number>();
  const previewColorsByBoard = new Map<string, string[]>();
  for (const proj of projectMetaRows) {
    projectCountByBoard.set(
      proj.board_id,
      (projectCountByBoard.get(proj.board_id) ?? 0) + 1
    );
    const colors = previewColorsByBoard.get(proj.board_id) ?? [];
    if (colors.length < 6 && typeof proj.color === 'string' && proj.color.trim()) {
      colors.push(proj.color.trim());
    }
    previewColorsByBoard.set(proj.board_id, colors);
  }

  const itemCountRows = db
    .prepare(
      `SELECT p.board_id AS board_id, COUNT(i.id) AS cnt
       FROM projects p
       JOIN timeline_items i ON i.project_id = p.id
       WHERE p.board_id IN (${placeholders})
       GROUP BY p.board_id`
    )
    .all(...boardIds) as { board_id: string; cnt: number }[];

  const itemCountByBoard = new Map<string, number>();
  for (const row of itemCountRows) {
    itemCountByBoard.set(row.board_id, row.cnt);
  }

  return rows.map((row) => ({
    id: row.id,
    tabName: row.tab_name || 'Timeline หลัก',
    title: row.title,
    sortOrder: row.sort_order,
    updatedAt: row.updated_at,
    projectCount: projectCountByBoard.get(row.id) ?? 0,
    itemCount: itemCountByBoard.get(row.id) ?? 0,
    previewColors: previewColorsByBoard.get(row.id) ?? [],
    monthRange: formatMonthRange(parseMonthsJson(row.months_json)),
    isLocked: Boolean(row.lock_hash),
  }));
}

function mapProjectRow(row: ProjectRow): ProjectWithoutItems {
  return {
    id: row.id,
    sortOrder: row.sort_order,
    title: row.title,
    color: row.color,
    asOfDate: row.as_of_date,
    verticalAlign: normalizeVerticalAlign(row.vertical_align),
    textAlign: normalizeTextAlign(row.text_align),
    fontScale: normalizeItemFontScale(row.font_scale),
  };
}

function mapItemRow(row: TimelineItemRow): TimelineItem {
  return {
    id: row.id,
    projectId: row.project_id,
    startMonth: row.start_month,
    endMonth: row.end_month,
    sortOrder: row.sort_order,
    dateLabel: row.date_label,
    title: row.title,
    type: normalizeItemType(row.type),
    customColor: row.custom_color,
    borderColor: normalizeItemBorderColor(row.border_color),
    borderWidth: normalizeItemBorderWidth(row.border_width),
    textAlign: normalizeTextAlign(row.text_align),
    fontScale: normalizeItemFontScale(row.font_scale),
  };
}

function initSchema(db: Database.Database): void {
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  const defaultTitleBoxJson = JSON.stringify(DEFAULT_TITLE_BOX).replace(/'/g, "''");

  db.exec(`
    CREATE TABLE IF NOT EXISTS boards (
      id TEXT PRIMARY KEY,
      tab_name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      left_header TEXT NOT NULL,
      right_header TEXT NOT NULL,
      months_json TEXT NOT NULL,
      notes_json TEXT NOT NULL,
      title_box_json TEXT NOT NULL DEFAULT '${defaultTitleBoxJson}',
      page_breaks_json TEXT NOT NULL DEFAULT '[]',
      font_family TEXT NOT NULL DEFAULT '${DEFAULT_BOARD_FONT_ID}',
      font_scale INTEGER NOT NULL DEFAULT ${DEFAULT_BOARD_FONT_SCALE},
      project_font_scale INTEGER NOT NULL DEFAULT ${DEFAULT_BOARD_FONT_SCALE},
      header_font_scale INTEGER NOT NULL DEFAULT ${DEFAULT_BOARD_FONT_SCALE},
      left_col_width REAL NOT NULL DEFAULT ${DEFAULT_LEFT_COL_WIDTH},
      lock_hash TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      board_id TEXT NOT NULL DEFAULT 'default',
      sort_order INTEGER NOT NULL,
      title TEXT NOT NULL,
      color TEXT NOT NULL,
      as_of_date TEXT NOT NULL DEFAULT '',
      vertical_align TEXT NOT NULL DEFAULT 'middle' CHECK (vertical_align IN ('top', 'middle', 'bottom')),
      text_align TEXT NOT NULL DEFAULT 'left' CHECK (text_align IN ('left', 'center', 'right')),
      font_scale INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS timeline_items (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      start_month INTEGER NOT NULL CHECK (start_month >= 1 AND start_month <= 24),
      end_month INTEGER NOT NULL CHECK (end_month >= 1 AND end_month <= 24 AND end_month >= start_month),
      sort_order INTEGER NOT NULL,
      date_label TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL CHECK (type IN ('normal', 'range', 'meeting')),
      custom_color TEXT,
      border_color TEXT,
      border_width INTEGER,
      text_align TEXT NOT NULL DEFAULT 'left' CHECK (text_align IN ('left', 'center', 'right')),
      font_scale INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_projects_sort_order
      ON projects(sort_order);

    CREATE INDEX IF NOT EXISTS idx_timeline_items_project_month_order
      ON timeline_items(project_id, start_month, sort_order);
  `);

  // Safe auto-migration: add font_family & font_scale columns to boards if missing
  const boardColumns = db.prepare('PRAGMA table_info(boards)').all() as {
    name: string;
  }[];
  if (!boardColumns.some((col) => col.name === 'font_family')) {
    db.exec(
      `ALTER TABLE boards ADD COLUMN font_family TEXT NOT NULL DEFAULT '${DEFAULT_BOARD_FONT_ID}'`
    );
  }
  if (!boardColumns.some((col) => col.name === 'font_scale')) {
    db.exec(
      `ALTER TABLE boards ADD COLUMN font_scale INTEGER NOT NULL DEFAULT ${DEFAULT_BOARD_FONT_SCALE}`
    );
  }
  if (!boardColumns.some((col) => col.name === 'project_font_scale')) {
    db.exec(
      `ALTER TABLE boards ADD COLUMN project_font_scale INTEGER NOT NULL DEFAULT ${DEFAULT_BOARD_FONT_SCALE}`
    );
  }
  if (!boardColumns.some((col) => col.name === 'header_font_scale')) {
    db.exec(
      `ALTER TABLE boards ADD COLUMN header_font_scale INTEGER NOT NULL DEFAULT ${DEFAULT_BOARD_FONT_SCALE}`
    );
  }
  if (!boardColumns.some((col) => col.name === 'left_col_width')) {
    db.exec(
      `ALTER TABLE boards ADD COLUMN left_col_width REAL NOT NULL DEFAULT ${DEFAULT_LEFT_COL_WIDTH}`
    );
  }
  if (!boardColumns.some((col) => col.name === 'lock_hash')) {
    db.exec(`ALTER TABLE boards ADD COLUMN lock_hash TEXT`);
  }

  // Safe auto-migration: add board_id & vertical_align columns to projects if missing
  const projectColumns = db.prepare('PRAGMA table_info(projects)').all() as {
    name: string;
  }[];
  if (!projectColumns.some((col) => col.name === 'vertical_align')) {
    db.exec(
      `ALTER TABLE projects ADD COLUMN vertical_align TEXT NOT NULL DEFAULT 'middle'`
    );
  }
  if (!projectColumns.some((col) => col.name === 'board_id')) {
    db.exec(
      `ALTER TABLE projects ADD COLUMN board_id TEXT NOT NULL DEFAULT 'default'`
    );
  }
  if (!projectColumns.some((col) => col.name === 'text_align')) {
    db.exec(
      `ALTER TABLE projects ADD COLUMN text_align TEXT NOT NULL DEFAULT 'left'`
    );
  }
  if (!projectColumns.some((col) => col.name === 'font_scale')) {
    db.exec(`ALTER TABLE projects ADD COLUMN font_scale INTEGER`);
  }

  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_projects_board_sort ON projects(board_id, sort_order)'
  );

  // Safe auto-migration: add text_align column to timeline_items if missing
  const itemColumns = db.prepare('PRAGMA table_info(timeline_items)').all() as {
    name: string;
  }[];
  if (!itemColumns.some((col) => col.name === 'text_align')) {
    db.exec(
      `ALTER TABLE timeline_items ADD COLUMN text_align TEXT NOT NULL DEFAULT 'left'`
    );
  }
  if (!itemColumns.some((col) => col.name === 'font_scale')) {
    db.exec(`ALTER TABLE timeline_items ADD COLUMN font_scale INTEGER`);
  }
  if (!itemColumns.some((col) => col.name === 'border_color')) {
    db.exec(`ALTER TABLE timeline_items ADD COLUMN border_color TEXT`);
  }
  if (!itemColumns.some((col) => col.name === 'border_width')) {
    db.exec(`ALTER TABLE timeline_items ADD COLUMN border_width INTEGER`);
  }

  // Safe auto-migration: migrate legacy singleton board_settings table into boards
  const boardsCount = (
    db.prepare('SELECT COUNT(*) AS cnt FROM boards').get() as { cnt: number }
  ).cnt;
  if (boardsCount === 0) {
    const legacyTable = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'board_settings'"
      )
      .get() as { name: string } | undefined;
    if (legacyTable) {
      const legacyRow = db
        .prepare('SELECT * FROM board_settings WHERE id = 1')
        .get() as LegacyBoardSettingsRow | undefined;
      if (legacyRow) {
        db.prepare(
          `INSERT INTO boards (id, tab_name, sort_order, title, left_header, right_header, months_json, notes_json, title_box_json, page_breaks_json, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          DEFAULT_BOARD_ID,
          'Timeline หลัก',
          0,
          legacyRow.title,
          legacyRow.left_header,
          legacyRow.right_header,
          legacyRow.months_json,
          legacyRow.notes_json,
          legacyRow.title_box_json ?? JSON.stringify(DEFAULT_TITLE_BOX),
          legacyRow.page_breaks_json ?? '[]',
          legacyRow.updated_at
        );
      }
    }
  }

  // Safe auto-migration: convert any legacy 'tentative' items to 'normal'
  db.prepare(`UPDATE timeline_items SET type = 'normal' WHERE type = 'tentative'`).run();

  // Safe zero-data-loss auto-migration: widen timeline_items month CHECK from <= 12 to <= 24
  const itemsTableMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'timeline_items'")
    .get() as { sql: string | null } | undefined;
  if (itemsTableMeta?.sql && /start_month\s*<=\s*12/.test(itemsTableMeta.sql)) {
    db.pragma('foreign_keys = OFF');
    try {
      const rebuildTx = db.transaction(() => {
        db.exec(`
          CREATE TABLE timeline_items_new (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            start_month INTEGER NOT NULL CHECK (start_month >= 1 AND start_month <= 24),
            end_month INTEGER NOT NULL CHECK (end_month >= 1 AND end_month <= 24 AND end_month >= start_month),
            sort_order INTEGER NOT NULL,
            date_label TEXT NOT NULL DEFAULT '',
            title TEXT NOT NULL DEFAULT '',
            type TEXT NOT NULL CHECK (type IN ('normal', 'range', 'meeting')),
            custom_color TEXT,
            text_align TEXT NOT NULL DEFAULT 'left' CHECK (text_align IN ('left', 'center', 'right')),
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );

          INSERT INTO timeline_items_new (
            id, project_id, start_month, end_month, sort_order,
            date_label, title, type, custom_color, text_align, created_at, updated_at
          )
          SELECT
            id, project_id, start_month, end_month, sort_order,
            date_label, title,
            CASE WHEN type IN ('normal', 'range', 'meeting') THEN type ELSE 'normal' END,
            custom_color,
            COALESCE(text_align, 'left'),
            created_at, updated_at
          FROM timeline_items;

          DROP TABLE timeline_items;
          ALTER TABLE timeline_items_new RENAME TO timeline_items;
          CREATE INDEX IF NOT EXISTS idx_timeline_items_project_month_order
            ON timeline_items(project_id, start_month, sort_order);
        `);
      });
      rebuildTx();
    } finally {
      db.pragma('foreign_keys = ON');
    }
  }
}

function insertFullBoardInTx(
  db: Database.Database,
  data: ReplaceBoardInput,
  options: { boardId: string; tabName?: string; sortOrder?: number }
): void {
  const now = new Date().toISOString();
  const titleBox: TitleBoxConfig = {
    ...DEFAULT_TITLE_BOX,
    ...(data.board.titleBox ?? {}),
  };

  const existingBoard = db
    .prepare(
      'SELECT tab_name, sort_order, font_family, font_scale, project_font_scale, header_font_scale, left_col_width FROM boards WHERE id = ?'
    )
    .get(options.boardId) as
    | {
        tab_name: string;
        sort_order: number;
        font_family: string | null;
        font_scale: number | null;
        project_font_scale: number | null;
        header_font_scale: number | null;
        left_col_width: number | null;
      }
    | undefined;

  const tabName =
    options.tabName?.trim() ||
    existingBoard?.tab_name ||
    (options.boardId === DEFAULT_BOARD_ID
      ? 'Timeline หลัก'
      : data.board.title.split('\n')[0]?.trim().slice(0, 40) || 'Timeline ใหม่');
  const sortOrder =
    options.sortOrder !== undefined
      ? options.sortOrder
      : (existingBoard?.sort_order ?? 0);
  const fontFamily = normalizeBoardFontId(
    data.board.fontFamily ?? existingBoard?.font_family
  );
  const fontScale = normalizeBoardFontScale(
    data.board.fontScale ?? existingBoard?.font_scale
  );
  const projectFontScale = normalizeBoardFontScale(
    data.board.projectFontScale ?? existingBoard?.project_font_scale
  );
  const headerFontScale = normalizeBoardFontScale(
    data.board.headerFontScale ?? existingBoard?.header_font_scale
  );
  const leftColWidth = normalizeLeftColWidth(
    data.board.leftColWidth ?? existingBoard?.left_col_width
  );

  // Cascade deletes timeline_items for projects belonging to this board
  db.prepare('DELETE FROM projects WHERE board_id = ?').run(options.boardId);
  db.prepare('DELETE FROM boards WHERE id = ?').run(options.boardId);

  const pageBreaks = dedupePageBreaks(data.board.pageBreaks);

  db.prepare(
    `INSERT INTO boards (id, tab_name, sort_order, title, left_header, right_header, months_json, notes_json, title_box_json, page_breaks_json, font_family, font_scale, project_font_scale, header_font_scale, left_col_width, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    options.boardId,
    tabName,
    sortOrder,
    data.board.title,
    data.board.leftHeader,
    data.board.rightHeader,
    JSON.stringify(data.board.months),
    JSON.stringify(data.board.notes),
    JSON.stringify(titleBox),
    JSON.stringify(pageBreaks),
    fontFamily,
    fontScale,
    projectFontScale,
    headerFontScale,
    leftColWidth,
    now
  );

  const insertProject = db.prepare(
    `INSERT INTO projects (id, board_id, sort_order, title, color, as_of_date, vertical_align, text_align, font_scale, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const insertItem = db.prepare(
    `INSERT INTO timeline_items
       (id, project_id, start_month, end_month, sort_order, date_label, title, type, custom_color, border_color, border_width, text_align, font_scale, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  data.projects.forEach((proj, projectIdx) => {
    const projectId = crypto.randomUUID();
    const pSortOrder = typeof proj.sortOrder === 'number' ? proj.sortOrder : projectIdx;
    insertProject.run(
      projectId,
      options.boardId,
      pSortOrder,
      proj.title,
      proj.color,
      proj.asOfDate ?? '',
      normalizeVerticalAlign(proj.verticalAlign),
      normalizeTextAlign(proj.textAlign),
      normalizeItemFontScale(proj.fontScale),
      now,
      now
    );

    proj.items.forEach((item, itemIdx) => {
      const itemId = crypto.randomUUID();
      insertItem.run(
        itemId,
        projectId,
        item.startMonth,
        item.endMonth,
        typeof item.sortOrder === 'number' ? item.sortOrder : itemIdx,
        item.dateLabel ?? '',
        item.title ?? '',
        normalizeItemType(item.type),
        item.customColor ?? null,
        normalizeItemBorderColor(item.borderColor),
        normalizeItemBorderWidth(item.borderWidth),
        normalizeTextAlign(item.textAlign),
        normalizeItemFontScale(item.fontScale),
        now,
        now
      );
    });
  });
}

function ensureSeeded(db: Database.Database): void {
  const existing = db.prepare('SELECT id FROM boards LIMIT 1').get();
  if (!existing) {
    const seed = getInitialSeedData();
    const tx = db.transaction(() => {
      const checkAgain = db.prepare('SELECT id FROM boards LIMIT 1').get();
      if (!checkAgain) {
        insertFullBoardInTx(db, seed, {
          boardId: DEFAULT_BOARD_ID,
          tabName: 'Timeline หลัก',
          sortOrder: 0,
        });
      }
    });
    tx();
  }
}

export function getDb(): Database.Database {
  if (!globalForDb.__timelineDb) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const db = new Database(DB_PATH);
    initSchema(db);
    ensureSeeded(db);
    globalForDb.__timelineDb = db;
    globalForDb.__timelineSchemaVersion = SCHEMA_VERSION;
  } else {
    if (globalForDb.__timelineSchemaVersion !== SCHEMA_VERSION) {
      initSchema(globalForDb.__timelineDb);
      globalForDb.__timelineSchemaVersion = SCHEMA_VERSION;
    }
    ensureSeeded(globalForDb.__timelineDb);
  }
  return globalForDb.__timelineDb;
}

export function listBoards(): BoardSummary[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM boards ORDER BY sort_order ASC, id ASC')
    .all() as BoardRow[];
  return buildBoardSummaries(db, rows);
}

export function createBoard(input: CreateBoardInput): BoardSummary {
  const db = getDb();
  const now = new Date().toISOString();
  const newBoardId = `board_${crypto.randomUUID().slice(0, 12)}`;

  const tx = db.transaction(() => {
    const maxRow = db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) AS maxOrder FROM boards')
      .get() as { maxOrder: number };
    const nextSortOrder = maxRow.maxOrder + 1;

    if (input.mode === 'copy') {
      const sourceId = resolveBoardId(input.sourceBoardId);
      const sourceBoard = db
        .prepare('SELECT * FROM boards WHERE id = ?')
        .get(sourceId) as BoardRow | undefined;
      if (!sourceBoard) {
        throw new ApiError(404, 'Board not found', `No board found with id "${sourceId}".`);
      }

      const sourceProjects = db
        .prepare(
          'SELECT * FROM projects WHERE board_id = ? ORDER BY sort_order ASC, created_at ASC, id ASC'
        )
        .all(sourceId) as ProjectRow[];

      const projectIdMap = new Map<string, string>();
      sourceProjects.forEach((p) => {
        projectIdMap.set(p.id, crypto.randomUUID());
      });

      const remappedPageBreaks = parsePageBreaks(sourceBoard.page_breaks_json)
        .map((oldId) => projectIdMap.get(oldId))
        .filter((id): id is string => Boolean(id));

      const tabName =
        input.name?.trim() || `${sourceBoard.tab_name || 'Timeline'} (สำเนา)`;
      const customMonths =
        input.months && input.months.length > 0 ? input.months : undefined;
      const targetMonthsJson = customMonths
        ? JSON.stringify(customMonths)
        : sourceBoard.months_json;
      const targetMonthCount = customMonths ? customMonths.length : null;

      db.prepare(
        `INSERT INTO boards (id, tab_name, sort_order, title, left_header, right_header, months_json, notes_json, title_box_json, page_breaks_json, font_family, font_scale, project_font_scale, header_font_scale, left_col_width, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        newBoardId,
        tabName,
        nextSortOrder,
        sourceBoard.title,
        sourceBoard.left_header,
        sourceBoard.right_header,
        targetMonthsJson,
        sourceBoard.notes_json,
        sourceBoard.title_box_json ?? JSON.stringify(DEFAULT_TITLE_BOX),
        JSON.stringify(remappedPageBreaks),
        normalizeBoardFontId(sourceBoard.font_family),
        normalizeBoardFontScale(sourceBoard.font_scale),
        normalizeBoardFontScale(sourceBoard.project_font_scale),
        normalizeBoardFontScale(sourceBoard.header_font_scale),
        normalizeLeftColWidth(sourceBoard.left_col_width),
        now
      );

      const insertProject = db.prepare(
        `INSERT INTO projects (id, board_id, sort_order, title, color, as_of_date, vertical_align, text_align, font_scale, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const selectItems = db.prepare(
        'SELECT * FROM timeline_items WHERE project_id = ? ORDER BY start_month ASC, sort_order ASC, created_at ASC, id ASC'
      );
      const insertItem = db.prepare(
        `INSERT INTO timeline_items
           (id, project_id, start_month, end_month, sort_order, date_label, title, type, custom_color, border_color, border_width, text_align, font_scale, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const proj of sourceProjects) {
        const nextProjectId = projectIdMap.get(proj.id)!;
        insertProject.run(
          nextProjectId,
          newBoardId,
          proj.sort_order,
          proj.title,
          proj.color,
          proj.as_of_date,
          normalizeVerticalAlign(proj.vertical_align),
          normalizeTextAlign(proj.text_align),
          normalizeItemFontScale(proj.font_scale),
          now,
          now
        );

        const projItems = selectItems.all(proj.id) as TimelineItemRow[];
        for (const item of projItems) {
          if (targetMonthCount !== null && item.start_month > targetMonthCount) {
            continue;
          }
          const clampedEnd =
            targetMonthCount !== null
              ? Math.min(targetMonthCount, item.end_month)
              : item.end_month;
          const syncedType =
            targetMonthCount !== null
              ? autoSyncItemType(
                  normalizeItemType(item.type),
                  item.start_month,
                  clampedEnd
                )
              : normalizeItemType(item.type);

          insertItem.run(
            crypto.randomUUID(),
            nextProjectId,
            item.start_month,
            clampedEnd,
            item.sort_order,
            item.date_label,
            item.title,
            syncedType,
            item.custom_color,
            normalizeItemBorderColor(item.border_color),
            normalizeItemBorderWidth(item.border_width),
            normalizeTextAlign(item.text_align),
            normalizeItemFontScale(item.font_scale),
            now,
            now
          );
        }
      }

      const created = db
        .prepare('SELECT * FROM boards WHERE id = ?')
        .get(newBoardId) as BoardRow;
      return buildBoardSummaries(db, [created])[0];
    }

    const templateData =
      input.mode === 'seed'
        ? getInitialSeedData()
        : getBlankBoardData(input.name, input.months);

    if (input.mode === 'seed' && input.months && input.months.length > 0) {
      const targetMonthCount = input.months.length;
      templateData.board.months = [...input.months];
      templateData.projects = templateData.projects.map((proj) => ({
        ...proj,
        items: proj.items
          .filter((item) => item.startMonth <= targetMonthCount)
          .map((item) => {
            const clampedEnd = Math.min(targetMonthCount, item.endMonth);
            return {
              ...item,
              endMonth: clampedEnd,
              type: autoSyncItemType(item.type, item.startMonth, clampedEnd),
            };
          }),
      }));
    }
    const tabName =
      input.name?.trim() ||
      (input.mode === 'seed'
        ? `Timeline ปี 70 (${nextSortOrder + 1})`
        : `Timeline ${nextSortOrder + 1}`);

    insertFullBoardInTx(db, templateData, {
      boardId: newBoardId,
      tabName,
      sortOrder: nextSortOrder,
    });

    const created = db
      .prepare('SELECT * FROM boards WHERE id = ?')
      .get(newBoardId) as BoardRow;
    return buildBoardSummaries(db, [created])[0];
  });

  return tx();
}

export function renameBoard(boardId: string, tabName: string): BoardSummary {
  const db = getDb();
  const id = resolveBoardId(boardId);
  const existing = db.prepare('SELECT * FROM boards WHERE id = ?').get(id) as
    | BoardRow
    | undefined;
  if (!existing) {
    throw new ApiError(404, 'Board not found', `No board found with id "${id}".`);
  }
  const now = new Date().toISOString();
  const nextName = tabName.trim().slice(0, 80);
  db.prepare('UPDATE boards SET tab_name = ?, updated_at = ? WHERE id = ?').run(
    nextName,
    now,
    id
  );
  const updated = db.prepare('SELECT * FROM boards WHERE id = ?').get(id) as BoardRow;
  return buildBoardSummaries(db, [updated])[0];
}

export function deleteBoard(boardId: string): string {
  const db = getDb();
  const id = resolveBoardId(boardId);
  const tx = db.transaction(() => {
    const countRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM boards')
      .get() as { cnt: number };
    if (countRow.cnt <= 1) {
      throw new ApiError(
        400,
        'Cannot delete last board',
        'ต้องมีหน้า Timeline อย่างน้อย 1 หน้า'
      );
    }
    const existing = db.prepare('SELECT id FROM boards WHERE id = ?').get(id);
    if (!existing) {
      throw new ApiError(404, 'Board not found', `No board found with id "${id}".`);
    }
    db.prepare('DELETE FROM projects WHERE board_id = ?').run(id);
    db.prepare('DELETE FROM boards WHERE id = ?').run(id);
    return id;
  });
  return tx();
}

export function getBoardResponse(boardId?: string): BoardResponse {
  const db = getDb();
  const id = resolveBoardId(boardId);
  let boardRow = db.prepare('SELECT * FROM boards WHERE id = ?').get(id) as
    | BoardRow
    | undefined;
  if (!boardRow) {
    boardRow = db
      .prepare('SELECT * FROM boards ORDER BY sort_order ASC, id ASC LIMIT 1')
      .get() as BoardRow;
  }

  const resolvedId = boardRow.id;
  const projectRows = db
    .prepare(
      'SELECT * FROM projects WHERE board_id = ? ORDER BY sort_order ASC, created_at ASC, id ASC'
    )
    .all(resolvedId) as ProjectRow[];

  const itemRows = db
    .prepare(
      `SELECT ti.* FROM timeline_items ti
       INNER JOIN projects p ON p.id = ti.project_id
       WHERE p.board_id = ?
       ORDER BY ti.start_month ASC, ti.sort_order ASC, ti.created_at ASC, ti.id ASC`
    )
    .all(resolvedId) as TimelineItemRow[];

  const itemsByProject = new Map<string, TimelineItem[]>();
  for (const row of itemRows) {
    const mapped = mapItemRow(row);
    const list = itemsByProject.get(row.project_id);
    if (list) {
      list.push(mapped);
    } else {
      itemsByProject.set(row.project_id, [mapped]);
    }
  }

  const projects: ProjectWithItems[] = projectRows.map((p) => ({
    ...mapProjectRow(p),
    items: itemsByProject.get(p.id) ?? [],
  }));

  return {
    board: mapBoardRow(boardRow),
    projects,
  };
}

export function updateBoardSettings(
  patch: UpdateBoardInput,
  boardId?: string
): BoardSettings {
  const db = getDb();
  const id = resolveBoardId(boardId);
  const current = db.prepare('SELECT * FROM boards WHERE id = ?').get(id) as
    | BoardRow
    | undefined;
  if (!current) {
    throw new ApiError(404, 'Board not found', `No board found with id "${id}".`);
  }

  const now = new Date().toISOString();
  const tabName = patch.tabName !== undefined ? patch.tabName : current.tab_name;
  const title = patch.title !== undefined ? patch.title : current.title;
  const leftHeader = patch.leftHeader !== undefined ? patch.leftHeader : current.left_header;
  const rightHeader = patch.rightHeader !== undefined ? patch.rightHeader : current.right_header;
  const monthsJson =
    patch.months !== undefined ? JSON.stringify(patch.months) : current.months_json;
  const notesJson =
    patch.notes !== undefined ? JSON.stringify(patch.notes) : current.notes_json;
  const currentTitleBox = parseTitleBox(current.title_box_json);
  const nextTitleBox: TitleBoxConfig =
    patch.titleBox !== undefined
      ? { ...currentTitleBox, ...patch.titleBox }
      : currentTitleBox;
  const titleBoxJson = JSON.stringify(nextTitleBox);
  const pageBreaksJson =
    patch.pageBreaks !== undefined
      ? JSON.stringify(patch.pageBreaks)
      : JSON.stringify(parsePageBreaks(current.page_breaks_json));
  const fontFamily =
    patch.fontFamily !== undefined
      ? normalizeBoardFontId(patch.fontFamily)
      : normalizeBoardFontId(current.font_family);
  const fontScale =
    patch.fontScale !== undefined
      ? normalizeBoardFontScale(patch.fontScale)
      : normalizeBoardFontScale(current.font_scale);
  const projectFontScale =
    patch.projectFontScale !== undefined
      ? normalizeBoardFontScale(patch.projectFontScale)
      : normalizeBoardFontScale(current.project_font_scale);
  const headerFontScale =
    patch.headerFontScale !== undefined
      ? normalizeBoardFontScale(patch.headerFontScale)
      : normalizeBoardFontScale(current.header_font_scale);
  const leftColWidth =
    patch.leftColWidth !== undefined
      ? normalizeLeftColWidth(patch.leftColWidth)
      : normalizeLeftColWidth(current.left_col_width);

  db.prepare(
    `UPDATE boards
     SET tab_name = ?, title = ?, left_header = ?, right_header = ?, months_json = ?, notes_json = ?, title_box_json = ?, page_breaks_json = ?, font_family = ?, font_scale = ?, project_font_scale = ?, header_font_scale = ?, left_col_width = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    tabName,
    title,
    leftHeader,
    rightHeader,
    monthsJson,
    notesJson,
    titleBoxJson,
    pageBreaksJson,
    fontFamily,
    fontScale,
    projectFontScale,
    headerFontScale,
    leftColWidth,
    now,
    id
  );

  const updated = db.prepare('SELECT * FROM boards WHERE id = ?').get(id) as BoardRow;
  return mapBoardRow(updated);
}

export function createProject(
  input: CreateProjectInput,
  boardId?: string
): ProjectWithItems {
  const db = getDb();
  const targetBoardId = resolveBoardId(boardId);
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  const tx = db.transaction(() => {
    let sortOrder: number;
    if (input.sortOrder !== undefined) {
      sortOrder = input.sortOrder;
    } else {
      const maxRow = db
        .prepare(
          'SELECT COALESCE(MAX(sort_order), -1) AS maxOrder FROM projects WHERE board_id = ?'
        )
        .get(targetBoardId) as { maxOrder: number };
      sortOrder = maxRow.maxOrder + 1;
    }

    db.prepare(
      `INSERT INTO projects (id, board_id, sort_order, title, color, as_of_date, vertical_align, text_align, font_scale, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      targetBoardId,
      sortOrder,
      input.title,
      input.color,
      input.asOfDate,
      normalizeVerticalAlign(input.verticalAlign),
      normalizeTextAlign(input.textAlign),
      normalizeItemFontScale(input.fontScale),
      now,
      now
    );

    const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as ProjectRow;
    return {
      ...mapProjectRow(row),
      items: [],
    };
  });

  return tx();
}

export function updateProject(
  id: string,
  patch: UpdateProjectInput
): ProjectWithoutItems {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as
    | ProjectRow
    | undefined;
  if (!existing) {
    throw new ApiError(404, 'Project not found', `No project found with id "${id}".`);
  }

  const now = new Date().toISOString();
  const title = patch.title !== undefined ? patch.title : existing.title;
  const color = patch.color !== undefined ? patch.color : existing.color;
  const asOfDate = patch.asOfDate !== undefined ? patch.asOfDate : existing.as_of_date;
  const verticalAlign =
    patch.verticalAlign !== undefined
      ? normalizeVerticalAlign(patch.verticalAlign)
      : normalizeVerticalAlign(existing.vertical_align);
  const textAlign =
    patch.textAlign !== undefined
      ? normalizeTextAlign(patch.textAlign)
      : normalizeTextAlign(existing.text_align);
  const fontScale =
    patch.fontScale !== undefined
      ? normalizeItemFontScale(patch.fontScale)
      : normalizeItemFontScale(existing.font_scale);

  db.prepare(
    `UPDATE projects
     SET title = ?, color = ?, as_of_date = ?, vertical_align = ?, text_align = ?, font_scale = ?, updated_at = ?
     WHERE id = ?`
  ).run(title, color, asOfDate, verticalAlign, textAlign, fontScale, now, id);

  const updated = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as ProjectRow;
  return mapProjectRow(updated);
}

export function updateAllProjectsVerticalAlign(
  verticalAlign: VerticalAlign,
  boardId?: string
): VerticalAlign {
  const db = getDb();
  const targetBoardId = resolveBoardId(boardId);
  const normalized = normalizeVerticalAlign(verticalAlign);
  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    db.prepare(
      'UPDATE projects SET vertical_align = ?, updated_at = ? WHERE board_id = ?'
    ).run(normalized, now, targetBoardId);
    return normalized;
  });

  return tx();
}

export function deleteProject(id: string): string {
  const db = getDb();
  const tx = db.transaction(() => {
    const existing = db
      .prepare('SELECT board_id FROM projects WHERE id = ?')
      .get(id) as { board_id: string } | undefined;
    if (!existing) {
      throw new ApiError(404, 'Project not found', `No project found with id "${id}".`);
    }
    const projectBoardId = resolveBoardId(existing.board_id);

    db.prepare('DELETE FROM projects WHERE id = ?').run(id);

    const remaining = db
      .prepare(
        'SELECT id FROM projects WHERE board_id = ? ORDER BY sort_order ASC, created_at ASC, id ASC'
      )
      .all(projectBoardId) as { id: string }[];

    const updateOrder = db.prepare('UPDATE projects SET sort_order = ? WHERE id = ?');
    remaining.forEach((row, index) => {
      updateOrder.run(index, row.id);
    });

    // Prune deleted project ID from boards.page_breaks_json if present
    const boardRow = db
      .prepare('SELECT page_breaks_json FROM boards WHERE id = ?')
      .get(projectBoardId) as { page_breaks_json: string | null } | undefined;
    if (boardRow) {
      const currentBreaks = parsePageBreaks(boardRow.page_breaks_json);
      const filteredBreaks = currentBreaks.filter((breakId) => breakId !== id);
      if (filteredBreaks.length !== currentBreaks.length) {
        db.prepare(
          'UPDATE boards SET page_breaks_json = ?, updated_at = ? WHERE id = ?'
        ).run(JSON.stringify(filteredBreaks), new Date().toISOString(), projectBoardId);
      }
    }

    return id;
  });

  return tx();
}

export function reorderProjects(orderedIds: string[], boardId?: string): string[] {
  const db = getDb();
  const targetBoardId = resolveBoardId(boardId);
  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    const existingRows = db
      .prepare(
        'SELECT id FROM projects WHERE board_id = ? ORDER BY sort_order ASC, created_at ASC, id ASC'
      )
      .all(targetBoardId) as { id: string }[];
    const existingSet = new Set(existingRows.map((r) => r.id));

    const seen = new Set<string>();
    const finalOrder: string[] = [];

    for (const id of orderedIds) {
      if (existingSet.has(id) && !seen.has(id)) {
        seen.add(id);
        finalOrder.push(id);
      }
    }

    for (const row of existingRows) {
      if (!seen.has(row.id)) {
        seen.add(row.id);
        finalOrder.push(row.id);
      }
    }

    const stmt = db.prepare(
      'UPDATE projects SET sort_order = ?, updated_at = ? WHERE id = ?'
    );
    finalOrder.forEach((id, index) => {
      stmt.run(index, now, id);
    });

    return orderedIds;
  });

  return tx();
}

export function createItem(input: CreateItemInput): TimelineItem {
  const db = getDb();
  const project = db
    .prepare('SELECT id, board_id FROM projects WHERE id = ?')
    .get(input.projectId) as { id: string; board_id: string } | undefined;

  if (!project) {
    throw new ApiError(
      404,
      'Project not found',
      `No project found with id "${input.projectId}".`
    );
  }

  const maxMonths = getBoardMonthCount(db, project.board_id);
  if (
    input.startMonth < 1 ||
    input.endMonth > maxMonths ||
    input.endMonth < input.startMonth
  ) {
    throw new ApiError(
      400,
      'Invalid month range',
      `startMonth=${input.startMonth}, endMonth=${input.endMonth} must satisfy 1 <= startMonth <= endMonth <= ${maxMonths}.`
    );
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  const tx = db.transaction(() => {
    let sortOrder: number;
    if (input.sortOrder !== undefined) {
      sortOrder = input.sortOrder;
    } else {
      const maxRow = db
        .prepare(
          'SELECT COALESCE(MAX(sort_order), -1) AS maxOrder FROM timeline_items WHERE project_id = ? AND start_month = ?'
        )
        .get(input.projectId, input.startMonth) as { maxOrder: number };
      sortOrder = maxRow.maxOrder + 1;
    }

    db.prepare(
      `INSERT INTO timeline_items
         (id, project_id, start_month, end_month, sort_order, date_label, title, type, custom_color, border_color, border_width, text_align, font_scale, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      input.projectId,
      input.startMonth,
      input.endMonth,
      sortOrder,
      input.dateLabel,
      input.title,
      normalizeItemType(input.type),
      input.customColor,
      normalizeItemBorderColor(input.borderColor),
      normalizeItemBorderWidth(input.borderWidth),
      normalizeTextAlign(input.textAlign),
      normalizeItemFontScale(input.fontScale),
      now,
      now
    );

    const row = db
      .prepare('SELECT * FROM timeline_items WHERE id = ?')
      .get(id) as TimelineItemRow;
    return mapItemRow(row);
  });

  return tx();
}

export function updateItem(id: string, patch: UpdateItemInput): TimelineItem {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM timeline_items WHERE id = ?')
    .get(id) as TimelineItemRow | undefined;

  if (!existing) {
    throw new ApiError(404, 'Item not found', `No timeline item found with id "${id}".`);
  }

  const projectId = patch.projectId !== undefined ? patch.projectId : existing.project_id;
  const targetProject = db
    .prepare('SELECT id, board_id FROM projects WHERE id = ?')
    .get(projectId) as { id: string; board_id: string } | undefined;
  if (!targetProject) {
    throw new ApiError(
      404,
      'Project not found',
      `No target project found with id "${projectId}".`
    );
  }

  const maxMonths = getBoardMonthCount(db, targetProject.board_id);
  const startMonth =
    patch.startMonth !== undefined ? patch.startMonth : existing.start_month;
  const endMonth = patch.endMonth !== undefined ? patch.endMonth : existing.end_month;

  if (endMonth < startMonth || startMonth < 1 || endMonth > maxMonths) {
    throw new ApiError(
      400,
      'Invalid month range',
      `Final range startMonth=${startMonth}, endMonth=${endMonth} must satisfy 1 <= startMonth <= endMonth <= ${maxMonths}.`
    );
  }

  const dateLabel = patch.dateLabel !== undefined ? patch.dateLabel : existing.date_label;
  const title = patch.title !== undefined ? patch.title : existing.title;
  if (dateLabel.trim().length === 0 && title.trim().length === 0) {
    throw new ApiError(
      400,
      'Empty item content',
      'At least one of dateLabel or title must be non-empty.'
    );
  }

  const sortOrder = patch.sortOrder !== undefined ? patch.sortOrder : existing.sort_order;
  let type: ItemType =
    patch.type !== undefined
      ? normalizeItemType(patch.type)
      : normalizeItemType(existing.type);

  if (endMonth > startMonth && type === 'normal') {
    type = 'range';
  } else if (
    endMonth === startMonth &&
    type === 'range' &&
    patch.type !== 'range'
  ) {
    type = 'normal';
  }

  const customColor =
    patch.customColor !== undefined ? patch.customColor : existing.custom_color;
  const borderColor =
    patch.borderColor !== undefined
      ? normalizeItemBorderColor(patch.borderColor)
      : normalizeItemBorderColor(existing.border_color);
  const borderWidth =
    patch.borderWidth !== undefined
      ? normalizeItemBorderWidth(patch.borderWidth)
      : normalizeItemBorderWidth(existing.border_width);
  const textAlign =
    patch.textAlign !== undefined
      ? normalizeTextAlign(patch.textAlign)
      : normalizeTextAlign(existing.text_align);
  const fontScale =
    patch.fontScale !== undefined
      ? normalizeItemFontScale(patch.fontScale)
      : normalizeItemFontScale(existing.font_scale);
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE timeline_items
     SET project_id = ?, start_month = ?, end_month = ?, sort_order = ?,
         date_label = ?, title = ?, type = ?, custom_color = ?, border_color = ?, border_width = ?, text_align = ?, font_scale = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    projectId,
    startMonth,
    endMonth,
    sortOrder,
    dateLabel,
    title,
    type,
    customColor,
    borderColor,
    borderWidth,
    textAlign,
    fontScale,
    now,
    id
  );

  const updated = db
    .prepare('SELECT * FROM timeline_items WHERE id = ?')
    .get(id) as TimelineItemRow;
  return mapItemRow(updated);
}

export function deleteItem(id: string): string {
  const db = getDb();
  const info = db.prepare('DELETE FROM timeline_items WHERE id = ?').run(id);
  if (info.changes === 0) {
    throw new ApiError(404, 'Item not found', `No timeline item found with id "${id}".`);
  }
  return id;
}

export function moveItem(input: MoveItemInput): {
  item: TimelineItem;
  affectedProjectIds: string[];
} {
  const db = getDb();
  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    const existing = db
      .prepare('SELECT * FROM timeline_items WHERE id = ?')
      .get(input.itemId) as TimelineItemRow | undefined;

    if (!existing) {
      throw new ApiError(
        404,
        'Item not found',
        `No timeline item found with id "${input.itemId}".`
      );
    }

    const targetProject = db
      .prepare('SELECT id, board_id FROM projects WHERE id = ?')
      .get(input.targetProjectId) as { id: string; board_id: string } | undefined;

    if (!targetProject) {
      throw new ApiError(
        404,
        'Target project not found',
        `No project found with id "${input.targetProjectId}".`
      );
    }

    const maxMonths = getBoardMonthCount(db, targetProject.board_id);
    const oldProjectId = existing.project_id;
    const oldStartMonth = existing.start_month;
    const duration = existing.end_month - existing.start_month;

    const newStartMonth = input.targetStartMonth;
    const newEndMonth =
      input.targetEndMonth !== undefined
        ? input.targetEndMonth
        : Math.min(maxMonths, newStartMonth + duration);

    if (newEndMonth < newStartMonth || newEndMonth > maxMonths || newStartMonth < 1) {
      throw new ApiError(
        400,
        'Invalid month range',
        `targetEndMonth must be >= targetStartMonth and within 1..${maxMonths}.`
      );
    }

    let nextType: ItemType = normalizeItemType(existing.type);
    if (newEndMonth > newStartMonth && nextType === 'normal') {
      nextType = 'range';
    } else if (newEndMonth === newStartMonth && nextType === 'range') {
      nextType = 'normal';
    }

    db.prepare(
      `UPDATE timeline_items
       SET project_id = ?, start_month = ?, end_month = ?, type = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      input.targetProjectId,
      newStartMonth,
      newEndMonth,
      nextType,
      now,
      input.itemId
    );

    // Unified project-level ordering so single-month and multi-month items can interleave freely
    const destSiblings = db
      .prepare(
        `SELECT id FROM timeline_items
         WHERE project_id = ? AND id != ?
         ORDER BY sort_order ASC,
                  CASE WHEN end_month > start_month THEN 0 ELSE 1 END ASC,
                  start_month ASC,
                  id ASC`
      )
      .all(input.targetProjectId, input.itemId) as { id: string }[];

    const destIds = destSiblings.map((r) => r.id);
    const insertIdx =
      input.targetIndex !== undefined
        ? Math.max(0, Math.min(input.targetIndex, destIds.length))
        : destIds.length;
    destIds.splice(insertIdx, 0, input.itemId);

    const updateOrder = db.prepare(
      'UPDATE timeline_items SET sort_order = ?, updated_at = ? WHERE id = ?'
    );
    destIds.forEach((id, idx) => {
      updateOrder.run(idx, now, id);
    });

    if (oldProjectId !== input.targetProjectId) {
      const sourceSiblings = db
        .prepare(
          `SELECT id FROM timeline_items
           WHERE project_id = ?
           ORDER BY sort_order ASC,
                    CASE WHEN end_month > start_month THEN 0 ELSE 1 END ASC,
                    start_month ASC,
                    id ASC`
        )
        .all(oldProjectId) as { id: string }[];

      sourceSiblings.forEach((row, idx) => {
        updateOrder.run(idx, now, row.id);
      });
    }

    const updated = db
      .prepare('SELECT * FROM timeline_items WHERE id = ?')
      .get(input.itemId) as TimelineItemRow;

    const affectedProjectIds =
      oldProjectId === input.targetProjectId
        ? [oldProjectId]
        : [oldProjectId, input.targetProjectId];

    return {
      item: mapItemRow(updated),
      affectedProjectIds,
    };
  });

  return tx();
}

export function replaceAllBoardData(
  data: ReplaceBoardInput,
  boardId?: string
): BoardResponse {
  const db = getDb();
  const id = resolveBoardId(boardId);
  const tx = db.transaction(() => {
    insertFullBoardInTx(db, data, { boardId: id });
  });
  tx();
  return getBoardResponse(id);
}

export function resetBoardToSeed(boardId?: string): BoardResponse {
  const seed = getInitialSeedData();
  return replaceAllBoardData(seed, boardId);
}

export function getBoardVersion(boardId?: string): string {
  const db = getDb();
  const id = resolveBoardId(boardId);
  const row = db
    .prepare('SELECT updated_at FROM boards WHERE id = ?')
    .get(id) as { updated_at: string } | undefined;
  if (row?.updated_at) return row.updated_at;
  const fallback = db
    .prepare('SELECT updated_at FROM boards ORDER BY sort_order ASC, id ASC LIMIT 1')
    .get() as { updated_at: string } | undefined;
  return fallback?.updated_at ?? '';
}

export function touchBoardUpdatedAt(boardId?: string): string {
  const db = getDb();
  const id = resolveBoardId(boardId);
  const now = new Date().toISOString();
  db.prepare('UPDATE boards SET updated_at = ? WHERE id = ?').run(now, id);
  return now;
}

export function lockBoard(boardId: string, passcode: string): BoardSettings {
  const db = getDb();
  const id = resolveBoardId(boardId);
  const row = db
    .prepare('SELECT * FROM boards WHERE id = ?')
    .get(id) as BoardRow | undefined;
  if (!row) {
    throw new ApiError(404, 'Board not found', `No timeline board found with id "${id}".`);
  }
  if (row.lock_hash) {
    throw new ApiError(409, 'Already locked', 'หน้า Timeline นี้ถูกล็อกอยู่แล้ว');
  }
  const now = new Date().toISOString();
  const hashed = hashPasscode(passcode);
  db.prepare('UPDATE boards SET lock_hash = ?, updated_at = ? WHERE id = ?').run(
    hashed,
    now,
    id
  );
  const updated = db
    .prepare('SELECT * FROM boards WHERE id = ?')
    .get(id) as BoardRow;
  return mapBoardRow(updated);
}

export function unlockBoard(boardId: string, passcode: string): BoardSettings {
  const db = getDb();
  const id = resolveBoardId(boardId);
  const row = db
    .prepare('SELECT * FROM boards WHERE id = ?')
    .get(id) as BoardRow | undefined;
  if (!row) {
    throw new ApiError(404, 'Board not found', `No timeline board found with id "${id}".`);
  }
  if (!row.lock_hash) {
    return mapBoardRow(row);
  }
  if (!verifyPasscode(passcode, row.lock_hash)) {
    throw new ApiError(403, 'Invalid passcode', 'รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง');
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE boards SET lock_hash = NULL, updated_at = ? WHERE id = ?').run(
    now,
    id
  );
  const updated = db
    .prepare('SELECT * FROM boards WHERE id = ?')
    .get(id) as BoardRow;
  return mapBoardRow(updated);
}

export function checkSqliteHealth(): StorageHealth {
  const db = getDb();
  db.prepare('SELECT 1').get();
  return {
    ok: true,
    storage: 'sqlite',
    dbName: 'data/timeline.db',
  };
}

export const sqliteRepository: TimelineRepository = {
  listBoards: async () => listBoards(),
  createBoard: async (input) => createBoard(input),
  renameBoard: async (boardId, tabName) => renameBoard(boardId, tabName),
  deleteBoard: async (boardId) => deleteBoard(boardId),
  lockBoard: async (boardId, passcode) => lockBoard(boardId, passcode),
  unlockBoard: async (boardId, passcode) => unlockBoard(boardId, passcode),
  getBoardResponse: async (boardId) => getBoardResponse(boardId),
  getBoardVersion: async (boardId) => getBoardVersion(boardId),
  touchBoardUpdatedAt: async (boardId) => touchBoardUpdatedAt(boardId),
  updateBoardSettings: async (patch, boardId) => updateBoardSettings(patch, boardId),
  createProject: async (input, boardId) => createProject(input, boardId),
  updateProject: async (id, patch) => updateProject(id, patch),
  updateAllProjectsVerticalAlign: async (verticalAlign, boardId) =>
    updateAllProjectsVerticalAlign(verticalAlign, boardId),
  deleteProject: async (id) => deleteProject(id),
  reorderProjects: async (orderedIds, boardId) => reorderProjects(orderedIds, boardId),
  createItem: async (input) => createItem(input),
  updateItem: async (id, patch) => updateItem(id, patch),
  deleteItem: async (id) => deleteItem(id),
  moveItem: async (input) => moveItem(input),
  replaceAllBoardData: async (data, boardId) => replaceAllBoardData(data, boardId),
  resetBoardToSeed: async (boardId) => resetBoardToSeed(boardId),
  checkHealth: async () => checkSqliteHealth(),
};

// Keep reference used if needed
void autoSyncItemType;
