import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import {
  DEFAULT_TITLE_BOX,
  type BoardResponse,
  type BoardSettings,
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
  normalizeItemType,
  normalizeVerticalAlign,
  type ProjectWithoutItems,
  type ReplaceBoardInput,
  type StorageHealth,
  type TimelineRepository,
} from '@/lib/repo-types';
import { getInitialSeedData } from '@/lib/seed';

interface BoardSettingsRow {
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
  sort_order: number;
  title: string;
  color: string;
  as_of_date: string;
  vertical_align: string | null;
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
  created_at: string;
  updated_at: string;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'timeline.db');

const globalForDb = globalThis as unknown as {
  __timelineDb?: Database.Database;
};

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

function mapBoardRow(row: BoardSettingsRow): BoardSettings {
  return {
    title: row.title,
    leftHeader: row.left_header,
    rightHeader: row.right_header,
    months: JSON.parse(row.months_json) as string[],
    notes: JSON.parse(row.notes_json) as string[],
    titleBox: parseTitleBox(row.title_box_json),
    pageBreaks: parsePageBreaks(row.page_breaks_json),
    updatedAt: row.updated_at,
  };
}

function mapProjectRow(row: ProjectRow): ProjectWithoutItems {
  return {
    id: row.id,
    sortOrder: row.sort_order,
    title: row.title,
    color: row.color,
    asOfDate: row.as_of_date,
    verticalAlign: normalizeVerticalAlign(row.vertical_align),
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
  };
}

function initSchema(db: Database.Database): void {
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  const defaultTitleBoxJson = JSON.stringify(DEFAULT_TITLE_BOX).replace(/'/g, "''");

  db.exec(`
    CREATE TABLE IF NOT EXISTS board_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      title TEXT NOT NULL,
      left_header TEXT NOT NULL,
      right_header TEXT NOT NULL,
      months_json TEXT NOT NULL,
      notes_json TEXT NOT NULL,
      title_box_json TEXT NOT NULL DEFAULT '${defaultTitleBoxJson}',
      page_breaks_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      sort_order INTEGER NOT NULL,
      title TEXT NOT NULL,
      color TEXT NOT NULL,
      as_of_date TEXT NOT NULL DEFAULT '',
      vertical_align TEXT NOT NULL DEFAULT 'middle' CHECK (vertical_align IN ('top', 'middle', 'bottom')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS timeline_items (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      start_month INTEGER NOT NULL CHECK (start_month >= 1 AND start_month <= 12),
      end_month INTEGER NOT NULL CHECK (end_month >= 1 AND end_month <= 12 AND end_month >= start_month),
      sort_order INTEGER NOT NULL,
      date_label TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL CHECK (type IN ('normal', 'range', 'meeting')),
      custom_color TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_projects_sort_order
      ON projects(sort_order);

    CREATE INDEX IF NOT EXISTS idx_timeline_items_project_month_order
      ON timeline_items(project_id, start_month, sort_order);
  `);

  // Safe auto-migration: add title_box_json and page_breaks_json columns if an existing DB lacks them
  const columns = db.prepare('PRAGMA table_info(board_settings)').all() as {
    name: string;
  }[];
  if (!columns.some((col) => col.name === 'title_box_json')) {
    db.exec(
      `ALTER TABLE board_settings ADD COLUMN title_box_json TEXT NOT NULL DEFAULT '${defaultTitleBoxJson}'`
    );
  }
  if (!columns.some((col) => col.name === 'page_breaks_json')) {
    db.exec(
      `ALTER TABLE board_settings ADD COLUMN page_breaks_json TEXT NOT NULL DEFAULT '[]'`
    );
  }

  // Safe auto-migration: add vertical_align column to projects if an existing DB lacks it
  const projectColumns = db.prepare('PRAGMA table_info(projects)').all() as {
    name: string;
  }[];
  if (!projectColumns.some((col) => col.name === 'vertical_align')) {
    db.exec(
      `ALTER TABLE projects ADD COLUMN vertical_align TEXT NOT NULL DEFAULT 'middle'`
    );
  }

  // Safe auto-migration: convert any legacy 'tentative' items to 'normal'
  db.prepare(`UPDATE timeline_items SET type = 'normal' WHERE type = 'tentative'`).run();
}

function insertFullBoardInTx(db: Database.Database, data: ReplaceBoardInput): void {
  const now = new Date().toISOString();
  const titleBox: TitleBoxConfig = {
    ...DEFAULT_TITLE_BOX,
    ...(data.board.titleBox ?? {}),
  };

  db.prepare('DELETE FROM timeline_items').run();
  db.prepare('DELETE FROM projects').run();
  db.prepare('DELETE FROM board_settings').run();

  const pageBreaks = Array.isArray(data.board.pageBreaks)
    ? Array.from(
        new Set(
          data.board.pageBreaks
            .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
            .map((id) => id.trim())
        )
      )
    : [];

  db.prepare(
    `INSERT INTO board_settings (id, title, left_header, right_header, months_json, notes_json, title_box_json, page_breaks_json, updated_at)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    data.board.title,
    data.board.leftHeader,
    data.board.rightHeader,
    JSON.stringify(data.board.months),
    JSON.stringify(data.board.notes),
    JSON.stringify(titleBox),
    JSON.stringify(pageBreaks),
    now
  );

  const insertProject = db.prepare(
    `INSERT INTO projects (id, sort_order, title, color, as_of_date, vertical_align, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const insertItem = db.prepare(
    `INSERT INTO timeline_items
       (id, project_id, start_month, end_month, sort_order, date_label, title, type, custom_color, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  data.projects.forEach((proj, projectIdx) => {
    const projectId = crypto.randomUUID();
    const sortOrder = typeof proj.sortOrder === 'number' ? proj.sortOrder : projectIdx;
    insertProject.run(
      projectId,
      sortOrder,
      proj.title,
      proj.color,
      proj.asOfDate ?? '',
      normalizeVerticalAlign(proj.verticalAlign),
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
        now,
        now
      );
    });
  });
}

function ensureSeeded(db: Database.Database): void {
  const existing = db.prepare('SELECT id FROM board_settings WHERE id = 1').get();
  if (!existing) {
    const seed = getInitialSeedData();
    const tx = db.transaction(() => {
      const checkAgain = db.prepare('SELECT id FROM board_settings WHERE id = 1').get();
      if (!checkAgain) {
        insertFullBoardInTx(db, seed);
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
  } else {
    ensureSeeded(globalForDb.__timelineDb);
  }
  return globalForDb.__timelineDb;
}

export function getBoardResponse(): BoardResponse {
  const db = getDb();
  const boardRow = db
    .prepare('SELECT * FROM board_settings WHERE id = 1')
    .get() as BoardSettingsRow;

  const projectRows = db
    .prepare('SELECT * FROM projects ORDER BY sort_order ASC, created_at ASC, id ASC')
    .all() as ProjectRow[];

  const itemRows = db
    .prepare(
      'SELECT * FROM timeline_items ORDER BY start_month ASC, sort_order ASC, created_at ASC, id ASC'
    )
    .all() as TimelineItemRow[];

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

export function updateBoardSettings(patch: UpdateBoardInput): BoardSettings {
  const db = getDb();
  const current = db
    .prepare('SELECT * FROM board_settings WHERE id = 1')
    .get() as BoardSettingsRow;

  const now = new Date().toISOString();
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

  db.prepare(
    `UPDATE board_settings
     SET title = ?, left_header = ?, right_header = ?, months_json = ?, notes_json = ?, title_box_json = ?, page_breaks_json = ?, updated_at = ?
     WHERE id = 1`
  ).run(
    title,
    leftHeader,
    rightHeader,
    monthsJson,
    notesJson,
    titleBoxJson,
    pageBreaksJson,
    now
  );

  const updated = db
    .prepare('SELECT * FROM board_settings WHERE id = 1')
    .get() as BoardSettingsRow;
  return mapBoardRow(updated);
}

export function createProject(input: CreateProjectInput): ProjectWithItems {
  const db = getDb();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  const tx = db.transaction(() => {
    let sortOrder: number;
    if (input.sortOrder !== undefined) {
      sortOrder = input.sortOrder;
    } else {
      const maxRow = db
        .prepare('SELECT COALESCE(MAX(sort_order), -1) AS maxOrder FROM projects')
        .get() as { maxOrder: number };
      sortOrder = maxRow.maxOrder + 1;
    }

    db.prepare(
      `INSERT INTO projects (id, sort_order, title, color, as_of_date, vertical_align, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      sortOrder,
      input.title,
      input.color,
      input.asOfDate,
      normalizeVerticalAlign(input.verticalAlign),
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

  db.prepare(
    `UPDATE projects
     SET title = ?, color = ?, as_of_date = ?, vertical_align = ?, updated_at = ?
     WHERE id = ?`
  ).run(title, color, asOfDate, verticalAlign, now, id);

  const updated = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as ProjectRow;
  return mapProjectRow(updated);
}

export function updateAllProjectsVerticalAlign(
  verticalAlign: VerticalAlign
): VerticalAlign {
  const db = getDb();
  const normalized = normalizeVerticalAlign(verticalAlign);
  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    db.prepare('UPDATE projects SET vertical_align = ?, updated_at = ?').run(
      normalized,
      now
    );
    return normalized;
  });

  return tx();
}

export function deleteProject(id: string): string {
  const db = getDb();
  const tx = db.transaction(() => {
    const info = db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    if (info.changes === 0) {
      throw new ApiError(404, 'Project not found', `No project found with id "${id}".`);
    }

    const remaining = db
      .prepare('SELECT id FROM projects ORDER BY sort_order ASC, created_at ASC, id ASC')
      .all() as { id: string }[];

    const updateOrder = db.prepare('UPDATE projects SET sort_order = ? WHERE id = ?');
    remaining.forEach((row, index) => {
      updateOrder.run(index, row.id);
    });

    // Prune deleted project ID from board_settings.page_breaks_json if present
    const boardRow = db
      .prepare('SELECT page_breaks_json FROM board_settings WHERE id = 1')
      .get() as { page_breaks_json: string | null } | undefined;
    if (boardRow) {
      const currentBreaks = parsePageBreaks(boardRow.page_breaks_json);
      const filteredBreaks = currentBreaks.filter((breakId) => breakId !== id);
      if (filteredBreaks.length !== currentBreaks.length) {
        db.prepare(
          'UPDATE board_settings SET page_breaks_json = ?, updated_at = ? WHERE id = 1'
        ).run(JSON.stringify(filteredBreaks), new Date().toISOString());
      }
    }

    return id;
  });

  return tx();
}

export function reorderProjects(orderedIds: string[]): string[] {
  const db = getDb();
  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    const existingRows = db
      .prepare('SELECT id FROM projects ORDER BY sort_order ASC, created_at ASC, id ASC')
      .all() as { id: string }[];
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
    .prepare('SELECT id FROM projects WHERE id = ?')
    .get(input.projectId) as { id: string } | undefined;

  if (!project) {
    throw new ApiError(
      404,
      'Project not found',
      `No project found with id "${input.projectId}".`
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
         (id, project_id, start_month, end_month, sort_order, date_label, title, type, custom_color, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
  if (projectId !== existing.project_id) {
    const targetProject = db
      .prepare('SELECT id FROM projects WHERE id = ?')
      .get(projectId) as { id: string } | undefined;
    if (!targetProject) {
      throw new ApiError(
        404,
        'Project not found',
        `No target project found with id "${projectId}".`
      );
    }
  }

  const startMonth =
    patch.startMonth !== undefined ? patch.startMonth : existing.start_month;
  const endMonth = patch.endMonth !== undefined ? patch.endMonth : existing.end_month;

  if (endMonth < startMonth || startMonth < 1 || endMonth > 12) {
    throw new ApiError(
      400,
      'Invalid month range',
      `Final range startMonth=${startMonth}, endMonth=${endMonth} must satisfy 1 <= startMonth <= endMonth <= 12.`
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
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE timeline_items
     SET project_id = ?, start_month = ?, end_month = ?, sort_order = ?,
         date_label = ?, title = ?, type = ?, custom_color = ?, updated_at = ?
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
      .prepare('SELECT id FROM projects WHERE id = ?')
      .get(input.targetProjectId) as { id: string } | undefined;

    if (!targetProject) {
      throw new ApiError(
        404,
        'Target project not found',
        `No project found with id "${input.targetProjectId}".`
      );
    }

    const oldProjectId = existing.project_id;
    const oldStartMonth = existing.start_month;
    const duration = existing.end_month - existing.start_month;

    const newStartMonth = input.targetStartMonth;
    const newEndMonth =
      input.targetEndMonth !== undefined
        ? input.targetEndMonth
        : Math.min(12, newStartMonth + duration);

    if (newEndMonth < newStartMonth || newEndMonth > 12 || newStartMonth < 1) {
      throw new ApiError(
        400,
        'Invalid month range',
        'targetEndMonth must be >= targetStartMonth and within 1..12.'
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

    const destSiblings = db
      .prepare(
        `SELECT id FROM timeline_items
         WHERE project_id = ? AND start_month = ? AND id != ?
         ORDER BY sort_order ASC, created_at ASC, id ASC`
      )
      .all(input.targetProjectId, newStartMonth, input.itemId) as { id: string }[];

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

    const movedBucket =
      oldProjectId !== input.targetProjectId || oldStartMonth !== newStartMonth;
    if (movedBucket) {
      const sourceSiblings = db
        .prepare(
          `SELECT id FROM timeline_items
           WHERE project_id = ? AND start_month = ?
           ORDER BY sort_order ASC, created_at ASC, id ASC`
        )
        .all(oldProjectId, oldStartMonth) as { id: string }[];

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

export function replaceAllBoardData(data: ReplaceBoardInput): BoardResponse {
  const db = getDb();
  const tx = db.transaction(() => {
    insertFullBoardInTx(db, data);
  });
  tx();
  return getBoardResponse();
}

export function resetBoardToSeed(): BoardResponse {
  const seed = getInitialSeedData();
  return replaceAllBoardData(seed);
}

export function getBoardVersion(): string {
  const db = getDb();
  const row = db
    .prepare('SELECT updated_at FROM board_settings WHERE id = 1')
    .get() as { updated_at: string } | undefined;
  return row?.updated_at ?? new Date().toISOString();
}

export function touchBoardUpdatedAt(): string {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare('UPDATE board_settings SET updated_at = ? WHERE id = 1').run(now);
  return now;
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
  getBoardResponse: async () => getBoardResponse(),
  getBoardVersion: async () => getBoardVersion(),
  touchBoardUpdatedAt: async () => touchBoardUpdatedAt(),
  updateBoardSettings: async (patch) => updateBoardSettings(patch),
  createProject: async (input) => createProject(input),
  updateProject: async (id, patch) => updateProject(id, patch),
  updateAllProjectsVerticalAlign: async (verticalAlign) =>
    updateAllProjectsVerticalAlign(verticalAlign),
  deleteProject: async (id) => deleteProject(id),
  reorderProjects: async (orderedIds) => reorderProjects(orderedIds),
  createItem: async (input) => createItem(input),
  updateItem: async (id, patch) => updateItem(id, patch),
  deleteItem: async (id) => deleteItem(id),
  moveItem: async (input) => moveItem(input),
  replaceAllBoardData: async (data) => replaceAllBoardData(data),
  resetBoardToSeed: async () => resetBoardToSeed(),
  checkHealth: async () => checkSqliteHealth(),
};

// Keep reference used if needed
void autoSyncItemType;
