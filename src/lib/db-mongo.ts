import crypto from 'node:crypto';
import { MongoClient, type Collection, type Db } from 'mongodb';
import {
  DEFAULT_BOARD_ID,
  DEFAULT_TITLE_BOX,
  type BoardFontId,
  type BoardResponse,
  type BoardSettings,
  type BoardSummary,
  type ItemType,
  type ProjectWithItems,
  type TextAlign,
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
  normalizeBoardFontId,
  normalizeBoardFontScale,
  normalizeLeftColWidth,
} from '@/lib/fonts';
import { MAX_BOARD_MONTHS, MIN_BOARD_MONTHS } from '@/lib/thai-months';
import { hashPasscode, verifyPasscode } from '@/lib/lock';

interface BoardSettingsDoc {
  _id: string;
  tabName?: string;
  sortOrder?: number;
  title: string;
  leftHeader: string;
  rightHeader: string;
  months: string[];
  notes: string[];
  titleBox: TitleBoxConfig;
  pageBreaks: string[];
  fontFamily?: BoardFontId;
  fontScale?: number;
  projectFontScale?: number;
  headerFontScale?: number;
  leftColWidth?: number;
  lockHash?: string | null;
  updatedAt: string;
}

interface ProjectDoc {
  _id: string;
  id: string;
  boardId?: string;
  sortOrder: number;
  title: string;
  color: string;
  asOfDate: string;
  verticalAlign: VerticalAlign;
  textAlign?: TextAlign;
  fontScale?: number | null;
  createdAt: string;
  updatedAt: string;
}

interface TimelineItemDoc {
  _id: string;
  id: string;
  projectId: string;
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
  createdAt: string;
  updatedAt: string;
}

const DEFAULT_DB_NAME = 'timeline_dashboard';

const globalForMongo = globalThis as unknown as {
  __timelineMongoClientPromise?: Promise<MongoClient>;
  __timelineMongoClientUri?: string;
  __timelineMongoReadyPromise?: Promise<void>;
  __timelineMongoReadyKey?: string;
};

export function resolveMongoDbName(uri: string, envDbName?: string): string {
  const override = (envDbName !== undefined ? envDbName : process.env.MONGODB_DB_NAME)?.trim();
  if (override) return override;

  const trimmedUri = uri.trim();
  if (trimmedUri) {
    try {
      const parsed = new URL(trimmedUri);
      const segment = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      if (segment) {
        const decoded = decodeURIComponent(segment).trim();
        if (decoded) return decoded;
      }
    } catch {
      const match = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^/?#]+)/i.exec(trimmedUri);
      if (match?.[1]) {
        const decoded = decodeURIComponent(match[1]).trim();
        if (decoded) return decoded;
      }
    }
  }

  return DEFAULT_DB_NAME;
}

function getRequiredMongoUri(): string {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error('MONGODB_URI is not configured');
  }
  return uri;
}

async function getMongoClient(): Promise<MongoClient> {
  const uri = getRequiredMongoUri();

  if (
    !globalForMongo.__timelineMongoClientPromise ||
    globalForMongo.__timelineMongoClientUri !== uri
  ) {
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
    });
    const connectPromise = client.connect().catch((err) => {
      if (globalForMongo.__timelineMongoClientPromise === connectPromise) {
        globalForMongo.__timelineMongoClientPromise = undefined;
        globalForMongo.__timelineMongoClientUri = undefined;
      }
      throw err;
    });
    globalForMongo.__timelineMongoClientPromise = connectPromise;
    globalForMongo.__timelineMongoClientUri = uri;
  }

  return globalForMongo.__timelineMongoClientPromise;
}

interface Collections {
  db: Db;
  dbName: string;
  boardSettings: Collection<BoardSettingsDoc>;
  projects: Collection<ProjectDoc>;
  items: Collection<TimelineItemDoc>;
}

async function getRawCollections(): Promise<Collections> {
  const uri = getRequiredMongoUri();
  const dbName = resolveMongoDbName(uri);
  const client = await getMongoClient();
  const db = client.db(dbName);
  return {
    db,
    dbName,
    boardSettings: db.collection<BoardSettingsDoc>('board_settings'),
    projects: db.collection<ProjectDoc>('projects'),
    items: db.collection<TimelineItemDoc>('timeline_items'),
  };
}

function resolveBoardId(boardId?: string): string {
  const trimmed = boardId?.trim();
  return trimmed ? trimmed : DEFAULT_BOARD_ID;
}

function defaultTabNameFor(doc: { _id: string; tabName?: string; title?: string }): string {
  if (doc.tabName && doc.tabName.trim().length > 0) return doc.tabName.trim();
  if (doc._id === DEFAULT_BOARD_ID) return 'Timeline หลัก';
  const firstLine = (doc.title ?? '').split('\n')[0]?.trim();
  return firstLine ? firstLine.slice(0, 40) : 'Timeline ใหม่';
}

function mapBoardDoc(doc: BoardSettingsDoc): BoardSettings {
  return {
    id: doc._id,
    tabName: defaultTabNameFor(doc),
    title: doc.title,
    leftHeader: doc.leftHeader,
    rightHeader: doc.rightHeader,
    months: Array.isArray(doc.months) ? doc.months : [],
    notes: Array.isArray(doc.notes) ? doc.notes : [],
    titleBox: { ...DEFAULT_TITLE_BOX, ...(doc.titleBox ?? {}) },
    pageBreaks: dedupePageBreaks(doc.pageBreaks),
    fontFamily: normalizeBoardFontId(doc.fontFamily),
    fontScale: normalizeBoardFontScale(doc.fontScale),
    projectFontScale: normalizeBoardFontScale(doc.projectFontScale),
    headerFontScale: normalizeBoardFontScale(doc.headerFontScale),
    leftColWidth: normalizeLeftColWidth(doc.leftColWidth),
    isLocked: Boolean(doc.lockHash),
    updatedAt: doc.updatedAt,
  };
}

async function buildBoardSummaries(
  docs: BoardSettingsDoc[],
  projectsCol: Collection<ProjectDoc>,
  itemsCol: Collection<TimelineItemDoc>
): Promise<BoardSummary[]> {
  if (docs.length === 0) return [];

  const boardIds = docs.map((d) => d._id);
  const projectRows = await projectsCol
    .find(
      { boardId: { $in: boardIds } },
      { projection: { _id: 1, id: 1, boardId: 1, color: 1, sortOrder: 1 } }
    )
    .sort({ sortOrder: 1, createdAt: 1, id: 1 })
    .toArray();

  const projectCountByBoard = new Map<string, number>();
  const previewColorsByBoard = new Map<string, string[]>();
  const boardIdByProjectId = new Map<string, string>();
  const allProjectIds: string[] = [];

  for (const proj of projectRows) {
    const bId = proj.boardId || DEFAULT_BOARD_ID;
    const pId = proj.id || proj._id;
    boardIdByProjectId.set(pId, bId);
    allProjectIds.push(pId);

    projectCountByBoard.set(bId, (projectCountByBoard.get(bId) ?? 0) + 1);
    const colors = previewColorsByBoard.get(bId) ?? [];
    if (colors.length < 6 && typeof proj.color === 'string' && proj.color.trim()) {
      colors.push(proj.color.trim());
    }
    previewColorsByBoard.set(bId, colors);
  }

  const itemCountByBoard = new Map<string, number>();
  if (allProjectIds.length > 0) {
    const itemCounts = await itemsCol
      .aggregate<{ _id: string; count: number }>([
        { $match: { projectId: { $in: allProjectIds } } },
        { $group: { _id: '$projectId', count: { $sum: 1 } } },
      ])
      .toArray();

    for (const entry of itemCounts) {
      const bId = boardIdByProjectId.get(entry._id);
      if (bId) {
        itemCountByBoard.set(bId, (itemCountByBoard.get(bId) ?? 0) + entry.count);
      }
    }
  }

  return docs.map((doc) => ({
    id: doc._id,
    tabName: defaultTabNameFor(doc),
    title: doc.title,
    sortOrder: typeof doc.sortOrder === 'number' ? doc.sortOrder : 0,
    updatedAt: doc.updatedAt,
    projectCount: projectCountByBoard.get(doc._id) ?? 0,
    itemCount: itemCountByBoard.get(doc._id) ?? 0,
    previewColors: previewColorsByBoard.get(doc._id) ?? [],
    monthRange: formatMonthRange(doc.months),
    isLocked: Boolean(doc.lockHash),
  }));
}

function mapProjectDoc(doc: ProjectDoc): ProjectWithoutItems {
  return {
    id: doc.id,
    sortOrder: doc.sortOrder,
    title: doc.title,
    color: doc.color,
    asOfDate: doc.asOfDate ?? '',
    verticalAlign: normalizeVerticalAlign(doc.verticalAlign),
    textAlign: normalizeTextAlign(doc.textAlign),
    fontScale: normalizeItemFontScale(doc.fontScale),
  };
}

function mapItemDoc(doc: TimelineItemDoc): TimelineItem {
  return {
    id: doc.id,
    projectId: doc.projectId,
    startMonth: doc.startMonth,
    endMonth: doc.endMonth,
    sortOrder: doc.sortOrder,
    dateLabel: doc.dateLabel ?? '',
    title: doc.title ?? '',
    type: normalizeItemType(doc.type),
    customColor: doc.customColor ?? null,
    borderColor: normalizeItemBorderColor(doc.borderColor),
    borderWidth: normalizeItemBorderWidth(doc.borderWidth),
    textAlign: normalizeTextAlign(doc.textAlign),
    fontScale: normalizeItemFontScale(doc.fontScale),
  };
}

function buildDocsFromReplaceInput(
  data: ReplaceBoardInput,
  options: {
    boardId: string;
    tabName?: string;
    sortOrder?: number;
    fontFamily?: BoardFontId;
    fontScale?: number;
    projectFontScale?: number;
    headerFontScale?: number;
    leftColWidth?: number;
  }
): {
  boardDoc: BoardSettingsDoc;
  projectDocs: ProjectDoc[];
  itemDocs: TimelineItemDoc[];
} {
  const now = new Date().toISOString();
  const boardDoc: BoardSettingsDoc = {
    _id: options.boardId,
    tabName:
      options.tabName?.trim() ||
      (options.boardId === DEFAULT_BOARD_ID
        ? 'Timeline หลัก'
        : data.board.title.split('\n')[0]?.trim().slice(0, 40) || 'Timeline ใหม่'),
    sortOrder: options.sortOrder ?? 0,
    title: data.board.title,
    leftHeader: data.board.leftHeader,
    rightHeader: data.board.rightHeader,
    months: [...data.board.months],
    notes: [...data.board.notes],
    titleBox: { ...DEFAULT_TITLE_BOX, ...(data.board.titleBox ?? {}) },
    pageBreaks: dedupePageBreaks(data.board.pageBreaks),
    fontFamily: normalizeBoardFontId(data.board.fontFamily ?? options.fontFamily),
    fontScale: normalizeBoardFontScale(data.board.fontScale ?? options.fontScale),
    projectFontScale: normalizeBoardFontScale(
      data.board.projectFontScale ?? options.projectFontScale
    ),
    headerFontScale: normalizeBoardFontScale(
      data.board.headerFontScale ?? options.headerFontScale
    ),
    leftColWidth: normalizeLeftColWidth(
      data.board.leftColWidth ?? options.leftColWidth
    ),
    updatedAt: now,
  };

  const projectDocs: ProjectDoc[] = [];
  const itemDocs: TimelineItemDoc[] = [];

  data.projects.forEach((proj, projectIdx) => {
    const projectId = crypto.randomUUID();
    const sortOrder = typeof proj.sortOrder === 'number' ? proj.sortOrder : projectIdx;
    projectDocs.push({
      _id: projectId,
      id: projectId,
      boardId: options.boardId,
      sortOrder,
      title: proj.title,
      color: proj.color,
      asOfDate: proj.asOfDate ?? '',
      verticalAlign: normalizeVerticalAlign(proj.verticalAlign),
      textAlign: normalizeTextAlign(proj.textAlign),
      fontScale: normalizeItemFontScale(proj.fontScale),
      createdAt: now,
      updatedAt: now,
    });

    proj.items.forEach((item, itemIdx) => {
      const itemId = crypto.randomUUID();
      itemDocs.push({
        _id: itemId,
        id: itemId,
        projectId,
        startMonth: item.startMonth,
        endMonth: item.endMonth,
        sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : itemIdx,
        dateLabel: item.dateLabel ?? '',
        title: item.title ?? '',
        type: normalizeItemType(item.type),
        customColor: item.customColor ?? null,
        borderColor: normalizeItemBorderColor(item.borderColor),
        borderWidth: normalizeItemBorderWidth(item.borderWidth),
        textAlign: normalizeTextAlign(item.textAlign),
        fontScale: normalizeItemFontScale(item.fontScale),
        createdAt: now,
        updatedAt: now,
      });
    });
  });

  return { boardDoc, projectDocs, itemDocs };
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}

async function ensureReady(): Promise<Collections> {
  const cols = await getRawCollections();
  const readyKey = `${getRequiredMongoUri()}::${cols.dbName}`;

  if (
    !globalForMongo.__timelineMongoReadyPromise ||
    globalForMongo.__timelineMongoReadyKey !== readyKey
  ) {
    const initPromise = (async () => {
      await Promise.all([
        cols.projects.createIndex({ boardId: 1, sortOrder: 1 }),
        cols.projects.createIndex({ sortOrder: 1 }),
        cols.items.createIndex({ projectId: 1, startMonth: 1, sortOrder: 1 }),
      ]);

      // Safe backward-compatible backfill for existing single-board databases
      await cols.projects.updateMany(
        { boardId: { $exists: false } },
        { $set: { boardId: DEFAULT_BOARD_ID } }
      );

      const boardCount = await cols.boardSettings.countDocuments();
      if (boardCount === 0) {
        const seed = getInitialSeedData();
        const { boardDoc, projectDocs, itemDocs } = buildDocsFromReplaceInput(seed, {
          boardId: DEFAULT_BOARD_ID,
          tabName: 'Timeline หลัก',
          sortOrder: 0,
        });
        try {
          await cols.boardSettings.insertOne(boardDoc);
        } catch (err) {
          if (isDuplicateKeyError(err)) {
            return;
          }
          throw err;
        }
        if (projectDocs.length > 0) {
          await cols.projects.insertMany(projectDocs);
        }
        if (itemDocs.length > 0) {
          await cols.items.insertMany(itemDocs);
        }
      } else {
        await cols.boardSettings.updateOne(
          { _id: DEFAULT_BOARD_ID, tabName: { $exists: false } },
          { $set: { tabName: 'Timeline หลัก', sortOrder: 0 } }
        );
      }
    })().catch((err) => {
      if (globalForMongo.__timelineMongoReadyPromise === initPromise) {
        globalForMongo.__timelineMongoReadyPromise = undefined;
        globalForMongo.__timelineMongoReadyKey = undefined;
      }
      throw err;
    });

    globalForMongo.__timelineMongoReadyPromise = initPromise;
    globalForMongo.__timelineMongoReadyKey = readyKey;
  }

  await globalForMongo.__timelineMongoReadyPromise;
  return cols;
}

async function getBoardMonthCount(
  boardSettings: Collection<BoardSettingsDoc>,
  boardId?: string
): Promise<number> {
  const id = resolveBoardId(boardId);
  const doc = await boardSettings.findOne(
    { _id: id },
    { projection: { months: 1 } }
  );
  if (!doc || !Array.isArray(doc.months)) return 12;
  const len = doc.months.length;
  if (len < MIN_BOARD_MONTHS) return 12;
  return Math.min(MAX_BOARD_MONTHS, len);
}

export async function listBoards(): Promise<BoardSummary[]> {
  const { boardSettings, projects, items } = await ensureReady();
  const docs = await boardSettings
    .find({})
    .sort({ sortOrder: 1, _id: 1 })
    .toArray();
  return buildBoardSummaries(docs, projects, items);
}

export async function createBoard(input: CreateBoardInput): Promise<BoardSummary> {
  const { boardSettings, projects, items } = await ensureReady();
  const existingBoards = await boardSettings
    .find({}, { projection: { sortOrder: 1 } })
    .sort({ sortOrder: -1 })
    .limit(1)
    .toArray();
  const nextSortOrder =
    existingBoards.length > 0 && typeof existingBoards[0].sortOrder === 'number'
      ? existingBoards[0].sortOrder + 1
      : 1;

  const newBoardId = `board_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  if (input.mode === 'copy') {
    const sourceId = resolveBoardId(input.sourceBoardId);
    const sourceBoard = await boardSettings.findOne({ _id: sourceId });
    if (!sourceBoard) {
      throw new ApiError(404, 'Board not found', `No board found with id "${sourceId}".`);
    }

    const sourceProjects = await projects
      .find({ boardId: sourceId })
      .sort({ sortOrder: 1, createdAt: 1, id: 1 })
      .toArray();
    const sourceProjectIds = sourceProjects.map((p) => p.id);
    const sourceItems =
      sourceProjectIds.length > 0
        ? await items
            .find({ projectId: { $in: sourceProjectIds } })
            .sort({ startMonth: 1, sortOrder: 1, createdAt: 1, id: 1 })
            .toArray()
        : [];

    const projectIdMap = new Map<string, string>();
    const newProjects: ProjectDoc[] = sourceProjects.map((p) => {
      const nextId = crypto.randomUUID();
      projectIdMap.set(p.id, nextId);
      return {
        ...p,
        _id: nextId,
        id: nextId,
        boardId: newBoardId,
        createdAt: now,
        updatedAt: now,
      };
    });

    const customMonths =
      input.months && input.months.length > 0 ? [...input.months] : undefined;
    const targetMonthCount = customMonths ? customMonths.length : null;

    const newItems: TimelineItemDoc[] = sourceItems
      .filter((item) => {
        if (!projectIdMap.has(item.projectId)) return false;
        if (targetMonthCount !== null && item.startMonth > targetMonthCount) {
          return false;
        }
        return true;
      })
      .map((item) => {
        const nextItemId = crypto.randomUUID();
        const clampedEnd =
          targetMonthCount !== null
            ? Math.min(targetMonthCount, item.endMonth)
            : item.endMonth;
        const syncedType =
          targetMonthCount !== null
            ? autoSyncItemType(
                normalizeItemType(item.type),
                item.startMonth,
                clampedEnd
              )
            : normalizeItemType(item.type);
        return {
          ...item,
          _id: nextItemId,
          id: nextItemId,
          projectId: projectIdMap.get(item.projectId)!,
          endMonth: clampedEnd,
          type: syncedType,
          textAlign: normalizeTextAlign(item.textAlign),
          borderColor: normalizeItemBorderColor(item.borderColor),
          borderWidth: normalizeItemBorderWidth(item.borderWidth),
          fontScale: normalizeItemFontScale(item.fontScale),
          createdAt: now,
          updatedAt: now,
        };
      });

    const remappedPageBreaks = dedupePageBreaks(sourceBoard.pageBreaks)
      .map((oldId) => projectIdMap.get(oldId))
      .filter((id): id is string => Boolean(id));

    const tabName =
      input.name?.trim() || `${defaultTabNameFor(sourceBoard)} (สำเนา)`;

    const newBoardDoc: BoardSettingsDoc = {
      _id: newBoardId,
      tabName,
      sortOrder: nextSortOrder,
      title: sourceBoard.title,
      leftHeader: sourceBoard.leftHeader,
      rightHeader: sourceBoard.rightHeader,
      months: customMonths ?? [...sourceBoard.months],
      notes: [...sourceBoard.notes],
      titleBox: { ...DEFAULT_TITLE_BOX, ...(sourceBoard.titleBox ?? {}) },
      pageBreaks: remappedPageBreaks,
      fontFamily: normalizeBoardFontId(sourceBoard.fontFamily),
      fontScale: normalizeBoardFontScale(sourceBoard.fontScale),
      projectFontScale: normalizeBoardFontScale(sourceBoard.projectFontScale),
      headerFontScale: normalizeBoardFontScale(sourceBoard.headerFontScale),
      leftColWidth: normalizeLeftColWidth(sourceBoard.leftColWidth),
      updatedAt: now,
    };

    await boardSettings.insertOne(newBoardDoc);
    if (newProjects.length > 0) await projects.insertMany(newProjects);
    if (newItems.length > 0) await items.insertMany(newItems);
    return (await buildBoardSummaries([newBoardDoc], projects, items))[0];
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

  const { boardDoc, projectDocs, itemDocs } = buildDocsFromReplaceInput(
    templateData,
    { boardId: newBoardId, tabName, sortOrder: nextSortOrder }
  );

  await boardSettings.insertOne(boardDoc);
  if (projectDocs.length > 0) await projects.insertMany(projectDocs);
  if (itemDocs.length > 0) await items.insertMany(itemDocs);
  return (await buildBoardSummaries([boardDoc], projects, items))[0];
}

export async function renameBoard(
  boardId: string,
  tabName: string
): Promise<BoardSummary> {
  const { boardSettings, projects, items } = await ensureReady();
  const id = resolveBoardId(boardId);
  const existing = await boardSettings.findOne({ _id: id });
  if (!existing) {
    throw new ApiError(404, 'Board not found', `No board found with id "${id}".`);
  }
  const now = new Date().toISOString();
  const nextName = tabName.trim().slice(0, 80);
  await boardSettings.updateOne(
    { _id: id },
    { $set: { tabName: nextName, updatedAt: now } }
  );
  return (
    await buildBoardSummaries(
      [{ ...existing, tabName: nextName, updatedAt: now }],
      projects,
      items
    )
  )[0];
}

export async function deleteBoard(boardId: string): Promise<string> {
  const { boardSettings, projects, items } = await ensureReady();
  const id = resolveBoardId(boardId);
  const total = await boardSettings.countDocuments();
  if (total <= 1) {
    throw new ApiError(
      400,
      'Cannot delete last board',
      'ต้องมีหน้า Timeline อย่างน้อย 1 หน้า'
    );
  }

  const existing = await boardSettings.findOne({ _id: id });
  if (!existing) {
    throw new ApiError(404, 'Board not found', `No board found with id "${id}".`);
  }

  const boardProjects = await projects
    .find({ boardId: id }, { projection: { id: 1 } })
    .toArray();
  const projectIds = boardProjects.map((p) => p.id);

  if (projectIds.length > 0) {
    await items.deleteMany({ projectId: { $in: projectIds } });
    await projects.deleteMany({ boardId: id });
  }
  await boardSettings.deleteOne({ _id: id });
  return id;
}

export async function getBoardResponse(boardId?: string): Promise<BoardResponse> {
  const { boardSettings, projects, items } = await ensureReady();
  const id = resolveBoardId(boardId);

  let boardDoc = await boardSettings.findOne({ _id: id });
  if (!boardDoc) {
    // Fallback to first available board if requested board was deleted
    boardDoc = await boardSettings.findOne({}, { sort: { sortOrder: 1, _id: 1 } });
  }
  if (!boardDoc) {
    globalForMongo.__timelineMongoReadyPromise = undefined;
    return getBoardResponse(DEFAULT_BOARD_ID);
  }

  const resolvedId = boardDoc._id;
  const projectDocs = await projects
    .find({ boardId: resolvedId })
    .sort({ sortOrder: 1, createdAt: 1, id: 1 })
    .toArray();
  const projectIds = projectDocs.map((p) => p.id);
  const itemDocs =
    projectIds.length > 0
      ? await items
          .find({ projectId: { $in: projectIds } })
          .sort({ startMonth: 1, sortOrder: 1, createdAt: 1, id: 1 })
          .toArray()
      : [];

  const itemsByProject = new Map<string, TimelineItem[]>();
  for (const doc of itemDocs) {
    const mapped = mapItemDoc(doc);
    const list = itemsByProject.get(doc.projectId);
    if (list) {
      list.push(mapped);
    } else {
      itemsByProject.set(doc.projectId, [mapped]);
    }
  }

  const projectsWithItems: ProjectWithItems[] = projectDocs.map((p) => ({
    ...mapProjectDoc(p),
    items: itemsByProject.get(p.id) ?? [],
  }));

  return {
    board: mapBoardDoc(boardDoc),
    projects: projectsWithItems,
  };
}

export async function updateBoardSettings(
  patch: UpdateBoardInput,
  boardId?: string
): Promise<BoardSettings> {
  const { boardSettings } = await ensureReady();
  const id = resolveBoardId(boardId);
  const current = await boardSettings.findOne({ _id: id });
  if (!current) {
    throw new ApiError(404, 'Board not found', `No board found with id "${id}".`);
  }

  const now = new Date().toISOString();
  const nextTitleBox: TitleBoxConfig =
    patch.titleBox !== undefined
      ? { ...DEFAULT_TITLE_BOX, ...(current.titleBox ?? {}), ...patch.titleBox }
      : { ...DEFAULT_TITLE_BOX, ...(current.titleBox ?? {}) };

  const updatedDoc: BoardSettingsDoc = {
    _id: id,
    tabName: patch.tabName !== undefined ? patch.tabName : defaultTabNameFor(current),
    sortOrder: typeof current.sortOrder === 'number' ? current.sortOrder : 0,
    title: patch.title !== undefined ? patch.title : current.title,
    leftHeader: patch.leftHeader !== undefined ? patch.leftHeader : current.leftHeader,
    rightHeader: patch.rightHeader !== undefined ? patch.rightHeader : current.rightHeader,
    months: patch.months !== undefined ? [...patch.months] : current.months,
    notes: patch.notes !== undefined ? [...patch.notes] : current.notes,
    titleBox: nextTitleBox,
    pageBreaks:
      patch.pageBreaks !== undefined
        ? dedupePageBreaks(patch.pageBreaks)
        : dedupePageBreaks(current.pageBreaks),
    fontFamily:
      patch.fontFamily !== undefined
        ? normalizeBoardFontId(patch.fontFamily)
        : normalizeBoardFontId(current.fontFamily),
    fontScale:
      patch.fontScale !== undefined
        ? normalizeBoardFontScale(patch.fontScale)
        : normalizeBoardFontScale(current.fontScale),
    projectFontScale:
      patch.projectFontScale !== undefined
        ? normalizeBoardFontScale(patch.projectFontScale)
        : normalizeBoardFontScale(current.projectFontScale),
    headerFontScale:
      patch.headerFontScale !== undefined
        ? normalizeBoardFontScale(patch.headerFontScale)
        : normalizeBoardFontScale(current.headerFontScale),
    leftColWidth:
      patch.leftColWidth !== undefined
        ? normalizeLeftColWidth(patch.leftColWidth)
        : normalizeLeftColWidth(current.leftColWidth),
    updatedAt: now,
  };

  await boardSettings.replaceOne({ _id: id }, updatedDoc, { upsert: true });
  return mapBoardDoc(updatedDoc);
}

export async function createProject(
  input: CreateProjectInput,
  boardId?: string
): Promise<ProjectWithItems> {
  const { projects } = await ensureReady();
  const targetBoardId = resolveBoardId(boardId);
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  let sortOrder: number;
  if (input.sortOrder !== undefined) {
    sortOrder = input.sortOrder;
  } else {
    const last = await projects
      .find({ boardId: targetBoardId }, { projection: { sortOrder: 1 } })
      .sort({ sortOrder: -1 })
      .limit(1)
      .toArray();
    sortOrder = last.length > 0 ? last[0].sortOrder + 1 : 0;
  }

  const doc: ProjectDoc = {
    _id: id,
    id,
    boardId: targetBoardId,
    sortOrder,
    title: input.title,
    color: input.color,
    asOfDate: input.asOfDate,
    verticalAlign: normalizeVerticalAlign(input.verticalAlign),
    textAlign: normalizeTextAlign(input.textAlign),
    fontScale: normalizeItemFontScale(input.fontScale),
    createdAt: now,
    updatedAt: now,
  };

  await projects.insertOne(doc);
  return {
    ...mapProjectDoc(doc),
    items: [],
  };
}

export async function updateProject(
  id: string,
  patch: UpdateProjectInput
): Promise<ProjectWithoutItems> {
  const { projects } = await ensureReady();
  const existing = await projects.findOne({ _id: id });
  if (!existing) {
    throw new ApiError(404, 'Project not found', `No project found with id "${id}".`);
  }

  const now = new Date().toISOString();
  const updateFields: Partial<ProjectDoc> = {
    title: patch.title !== undefined ? patch.title : existing.title,
    color: patch.color !== undefined ? patch.color : existing.color,
    asOfDate: patch.asOfDate !== undefined ? patch.asOfDate : existing.asOfDate,
    verticalAlign:
      patch.verticalAlign !== undefined
        ? normalizeVerticalAlign(patch.verticalAlign)
        : normalizeVerticalAlign(existing.verticalAlign),
    textAlign:
      patch.textAlign !== undefined
        ? normalizeTextAlign(patch.textAlign)
        : normalizeTextAlign(existing.textAlign),
    fontScale:
      patch.fontScale !== undefined
        ? normalizeItemFontScale(patch.fontScale)
        : normalizeItemFontScale(existing.fontScale),
    updatedAt: now,
  };

  await projects.updateOne({ _id: id }, { $set: updateFields });
  return mapProjectDoc({ ...existing, ...updateFields });
}

export async function updateAllProjectsVerticalAlign(
  verticalAlign: VerticalAlign,
  boardId?: string
): Promise<VerticalAlign> {
  const { projects } = await ensureReady();
  const targetBoardId = resolveBoardId(boardId);
  const normalized = normalizeVerticalAlign(verticalAlign);
  const now = new Date().toISOString();
  await projects.updateMany(
    { boardId: targetBoardId },
    { $set: { verticalAlign: normalized, updatedAt: now } }
  );
  return normalized;
}

export async function deleteProject(id: string): Promise<string> {
  const { boardSettings, projects, items } = await ensureReady();
  const existing = await projects.findOne({ _id: id });
  if (!existing) {
    throw new ApiError(404, 'Project not found', `No project found with id "${id}".`);
  }
  const projectBoardId = resolveBoardId(existing.boardId);

  await projects.deleteOne({ _id: id });
  await items.deleteMany({ projectId: id });

  // Re-index remaining projects in the same board
  const remaining = await projects
    .find({ boardId: projectBoardId }, { projection: { _id: 1 } })
    .sort({ sortOrder: 1, createdAt: 1, id: 1 })
    .toArray();
  if (remaining.length > 0) {
    await projects.bulkWrite(
      remaining.map((row, index) => ({
        updateOne: {
          filter: { _id: row._id },
          update: { $set: { sortOrder: index } },
        },
      }))
    );
  }

  // Prune deleted project ID from board's pageBreaks if present
  const boardDoc = await boardSettings.findOne({ _id: projectBoardId });
  if (boardDoc) {
    const currentBreaks = dedupePageBreaks(boardDoc.pageBreaks);
    const filteredBreaks = currentBreaks.filter((breakId) => breakId !== id);
    if (filteredBreaks.length !== currentBreaks.length) {
      await boardSettings.updateOne(
        { _id: projectBoardId },
        { $set: { pageBreaks: filteredBreaks, updatedAt: new Date().toISOString() } }
      );
    }
  }

  return id;
}

export async function reorderProjects(
  orderedIds: string[],
  boardId?: string
): Promise<string[]> {
  const { projects } = await ensureReady();
  const targetBoardId = resolveBoardId(boardId);
  const now = new Date().toISOString();

  const existingRows = await projects
    .find({ boardId: targetBoardId }, { projection: { _id: 1, id: 1 } })
    .sort({ sortOrder: 1, createdAt: 1, id: 1 })
    .toArray();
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

  if (finalOrder.length > 0) {
    await projects.bulkWrite(
      finalOrder.map((id, index) => ({
        updateOne: {
          filter: { _id: id },
          update: { $set: { sortOrder: index, updatedAt: now } },
        },
      }))
    );
  }

  return orderedIds;
}

export async function createItem(input: CreateItemInput): Promise<TimelineItem> {
  const { boardSettings, projects, items } = await ensureReady();
  const project = await projects.findOne(
    { _id: input.projectId },
    { projection: { _id: 1, boardId: 1 } }
  );
  if (!project) {
    throw new ApiError(
      404,
      'Project not found',
      `No project found with id "${input.projectId}".`
    );
  }

  const maxMonths = await getBoardMonthCount(boardSettings, project.boardId);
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

  let sortOrder: number;
  if (input.sortOrder !== undefined) {
    sortOrder = input.sortOrder;
  } else {
    const last = await items
      .find(
        { projectId: input.projectId, startMonth: input.startMonth },
        { projection: { sortOrder: 1 } }
      )
      .sort({ sortOrder: -1 })
      .limit(1)
      .toArray();
    sortOrder = last.length > 0 ? last[0].sortOrder + 1 : 0;
  }

  const doc: TimelineItemDoc = {
    _id: id,
    id,
    projectId: input.projectId,
    startMonth: input.startMonth,
    endMonth: input.endMonth,
    sortOrder,
    dateLabel: input.dateLabel,
    title: input.title,
    type: normalizeItemType(input.type),
    customColor: input.customColor,
    borderColor: normalizeItemBorderColor(input.borderColor),
    borderWidth: normalizeItemBorderWidth(input.borderWidth),
    textAlign: normalizeTextAlign(input.textAlign),
    fontScale: normalizeItemFontScale(input.fontScale),
    createdAt: now,
    updatedAt: now,
  };

  await items.insertOne(doc);
  return mapItemDoc(doc);
}

export async function updateItem(
  id: string,
  patch: UpdateItemInput
): Promise<TimelineItem> {
  const { boardSettings, projects, items } = await ensureReady();
  const existing = await items.findOne({ _id: id });
  if (!existing) {
    throw new ApiError(404, 'Item not found', `No timeline item found with id "${id}".`);
  }

  const projectId = patch.projectId !== undefined ? patch.projectId : existing.projectId;
  const targetProject = await projects.findOne(
    { _id: projectId },
    { projection: { _id: 1, boardId: 1 } }
  );
  if (!targetProject) {
    throw new ApiError(
      404,
      'Project not found',
      `No target project found with id "${projectId}".`
    );
  }

  const maxMonths = await getBoardMonthCount(boardSettings, targetProject.boardId);
  const startMonth =
    patch.startMonth !== undefined ? patch.startMonth : existing.startMonth;
  const endMonth = patch.endMonth !== undefined ? patch.endMonth : existing.endMonth;

  if (endMonth < startMonth || startMonth < 1 || endMonth > maxMonths) {
    throw new ApiError(
      400,
      'Invalid month range',
      `Final range startMonth=${startMonth}, endMonth=${endMonth} must satisfy 1 <= startMonth <= endMonth <= ${maxMonths}.`
    );
  }

  const dateLabel = patch.dateLabel !== undefined ? patch.dateLabel : existing.dateLabel;
  const title = patch.title !== undefined ? patch.title : existing.title;
  if (dateLabel.trim().length === 0 && title.trim().length === 0) {
    throw new ApiError(
      400,
      'Empty item content',
      'At least one of dateLabel or title must be non-empty.'
    );
  }

  const sortOrder = patch.sortOrder !== undefined ? patch.sortOrder : existing.sortOrder;
  const baseType: ItemType =
    patch.type !== undefined
      ? normalizeItemType(patch.type)
      : normalizeItemType(existing.type);
  const type = autoSyncItemType(baseType, startMonth, endMonth, patch.type);
  const customColor =
    patch.customColor !== undefined ? patch.customColor : existing.customColor;
  const borderColor =
    patch.borderColor !== undefined
      ? normalizeItemBorderColor(patch.borderColor)
      : normalizeItemBorderColor(existing.borderColor);
  const borderWidth =
    patch.borderWidth !== undefined
      ? normalizeItemBorderWidth(patch.borderWidth)
      : normalizeItemBorderWidth(existing.borderWidth);
  const textAlign =
    patch.textAlign !== undefined
      ? normalizeTextAlign(patch.textAlign)
      : normalizeTextAlign(existing.textAlign);
  const fontScale =
    patch.fontScale !== undefined
      ? normalizeItemFontScale(patch.fontScale)
      : normalizeItemFontScale(existing.fontScale);
  const now = new Date().toISOString();

  const updateFields: Partial<TimelineItemDoc> = {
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
    updatedAt: now,
  };

  await items.updateOne({ _id: id }, { $set: updateFields });
  return mapItemDoc({ ...existing, ...updateFields });
}

export async function deleteItem(id: string): Promise<string> {
  const { items } = await ensureReady();
  const res = await items.deleteOne({ _id: id });
  if (res.deletedCount === 0) {
    throw new ApiError(404, 'Item not found', `No timeline item found with id "${id}".`);
  }
  return id;
}

export async function moveItem(input: MoveItemInput): Promise<{
  item: TimelineItem;
  affectedProjectIds: string[];
}> {
  const { boardSettings, projects, items } = await ensureReady();
  const now = new Date().toISOString();

  const existing = await items.findOne({ _id: input.itemId });
  if (!existing) {
    throw new ApiError(
      404,
      'Item not found',
      `No timeline item found with id "${input.itemId}".`
    );
  }

  const targetProject = await projects.findOne(
    { _id: input.targetProjectId },
    { projection: { _id: 1, boardId: 1 } }
  );
  if (!targetProject) {
    throw new ApiError(
      404,
      'Target project not found',
      `No project found with id "${input.targetProjectId}".`
    );
  }

  const maxMonths = await getBoardMonthCount(boardSettings, targetProject.boardId);
  const oldProjectId = existing.projectId;
  const oldStartMonth = existing.startMonth;
  const duration = existing.endMonth - existing.startMonth;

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

  const nextType = autoSyncItemType(
    normalizeItemType(existing.type),
    newStartMonth,
    newEndMonth
  );

  // Unified project-level ordering so single-month and multi-month items can interleave freely
  const destSiblingsRaw = await items
    .find(
      {
        projectId: input.targetProjectId,
        _id: { $ne: input.itemId },
      },
      { projection: { _id: 1, sortOrder: 1, startMonth: 1, endMonth: 1 } }
    )
    .toArray();

  destSiblingsRaw.sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    const aSpan = a.endMonth > a.startMonth ? 0 : 1;
    const bSpan = b.endMonth > b.startMonth ? 0 : 1;
    if (aSpan !== bSpan) return aSpan - bSpan;
    if (a.startMonth !== b.startMonth) return a.startMonth - b.startMonth;
    return a._id.localeCompare(b._id);
  });

  const destIds = destSiblingsRaw.map((r) => r._id);
  const insertIdx =
    input.targetIndex !== undefined
      ? Math.max(0, Math.min(input.targetIndex, destIds.length))
      : destIds.length;
  destIds.splice(insertIdx, 0, input.itemId);

  const ops = destIds.map((id, idx) =>
    id === input.itemId
      ? {
          updateOne: {
            filter: { _id: id },
            update: {
              $set: {
                projectId: input.targetProjectId,
                startMonth: newStartMonth,
                endMonth: newEndMonth,
                type: nextType,
                sortOrder: idx,
                updatedAt: now,
              },
            },
          },
        }
      : {
          updateOne: {
            filter: { _id: id },
            update: { $set: { sortOrder: idx, updatedAt: now } },
          },
        }
  );

  await items.bulkWrite(ops);

  // Re-index source bucket if moved across buckets
  const movedBucket =
    oldProjectId !== input.targetProjectId || oldStartMonth !== newStartMonth;
  if (movedBucket) {
    const sourceSiblings = await items
      .find(
        { projectId: oldProjectId, startMonth: oldStartMonth },
        { projection: { _id: 1 } }
      )
      .sort({ sortOrder: 1, createdAt: 1, id: 1 })
      .toArray();
    if (sourceSiblings.length > 0) {
      await items.bulkWrite(
        sourceSiblings.map((row, idx) => ({
          updateOne: {
            filter: { _id: row._id },
            update: { $set: { sortOrder: idx, updatedAt: now } },
          },
        }))
      );
    }
  }

  const updated = await items.findOne({ _id: input.itemId });
  if (!updated) {
    throw new ApiError(500, 'Failed to read moved item');
  }

  const affectedProjectIds =
    oldProjectId === input.targetProjectId
      ? [oldProjectId]
      : [oldProjectId, input.targetProjectId];

  return {
    item: mapItemDoc(updated),
    affectedProjectIds,
  };
}

export async function replaceAllBoardData(
  data: ReplaceBoardInput,
  boardId?: string
): Promise<BoardResponse> {
  const { boardSettings, projects, items } = await ensureReady();
  const id = resolveBoardId(boardId);
  const existingBoard = await boardSettings.findOne({ _id: id });
  const { boardDoc, projectDocs, itemDocs } = buildDocsFromReplaceInput(data, {
    boardId: id,
    tabName: existingBoard ? defaultTabNameFor(existingBoard) : undefined,
    sortOrder: existingBoard?.sortOrder ?? 0,
    fontFamily: existingBoard?.fontFamily,
    fontScale: existingBoard?.fontScale,
    projectFontScale: existingBoard?.projectFontScale,
    headerFontScale: existingBoard?.headerFontScale,
    leftColWidth: existingBoard?.leftColWidth,
  });

  const existingProjects = await projects
    .find({ boardId: id }, { projection: { id: 1 } })
    .toArray();
  const existingProjectIds = existingProjects.map((p) => p.id);

  if (existingProjectIds.length > 0) {
    await items.deleteMany({ projectId: { $in: existingProjectIds } });
  }
  await projects.deleteMany({ boardId: id });
  await boardSettings.replaceOne({ _id: id }, boardDoc, { upsert: true });

  if (projectDocs.length > 0) {
    await projects.insertMany(projectDocs);
  }
  if (itemDocs.length > 0) {
    await items.insertMany(itemDocs);
  }

  return getBoardResponse(id);
}

export async function resetBoardToSeed(boardId?: string): Promise<BoardResponse> {
  return replaceAllBoardData(getInitialSeedData(), boardId);
}

export async function getBoardVersion(boardId?: string): Promise<string> {
  const { boardSettings } = await ensureReady();
  const id = resolveBoardId(boardId);
  const doc = await boardSettings.findOne(
    { _id: id },
    { projection: { updatedAt: 1 } }
  );
  if (doc?.updatedAt) return doc.updatedAt;
  const fallback = await boardSettings
    .find({}, { projection: { updatedAt: 1 } })
    .sort({ sortOrder: 1, _id: 1 })
    .limit(1)
    .toArray();
  return fallback[0]?.updatedAt ?? '';
}

export async function touchBoardUpdatedAt(boardId?: string): Promise<string> {
  const { boardSettings } = await ensureReady();
  const id = resolveBoardId(boardId);
  const now = new Date().toISOString();
  await boardSettings.updateOne(
    { _id: id },
    { $set: { updatedAt: now } }
  );
  return now;
}

export async function lockBoard(
  boardId: string,
  passcode: string
): Promise<BoardSettings> {
  const { boardSettings } = await ensureReady();
  const id = resolveBoardId(boardId);
  const existing = await boardSettings.findOne({ _id: id });
  if (!existing) {
    throw new ApiError(404, 'Board not found', `No timeline board found with id "${id}".`);
  }
  if (existing.lockHash) {
    throw new ApiError(409, 'Already locked', 'หน้า Timeline นี้ถูกล็อกอยู่แล้ว');
  }
  const now = new Date().toISOString();
  const hashed = hashPasscode(passcode);
  await boardSettings.updateOne(
    { _id: id },
    { $set: { lockHash: hashed, updatedAt: now } }
  );
  return mapBoardDoc({ ...existing, lockHash: hashed, updatedAt: now });
}

export async function unlockBoard(
  boardId: string,
  passcode: string
): Promise<BoardSettings> {
  const { boardSettings } = await ensureReady();
  const id = resolveBoardId(boardId);
  const existing = await boardSettings.findOne({ _id: id });
  if (!existing) {
    throw new ApiError(404, 'Board not found', `No timeline board found with id "${id}".`);
  }
  if (!existing.lockHash) {
    return mapBoardDoc(existing);
  }
  if (!verifyPasscode(passcode, existing.lockHash)) {
    throw new ApiError(403, 'Invalid passcode', 'รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง');
  }
  const now = new Date().toISOString();
  await boardSettings.updateOne(
    { _id: id },
    { $set: { lockHash: null, updatedAt: now } }
  );
  return mapBoardDoc({ ...existing, lockHash: null, updatedAt: now });
}

export async function checkMongoHealth(): Promise<StorageHealth> {
  const { db, dbName } = await getRawCollections();
  await db.command({ ping: 1 });
  return {
    ok: true,
    storage: 'mongodb',
    dbName,
  };
}

export const mongoRepository: TimelineRepository = {
  listBoards,
  createBoard,
  renameBoard,
  deleteBoard,
  lockBoard,
  unlockBoard,
  getBoardResponse,
  getBoardVersion,
  touchBoardUpdatedAt,
  updateBoardSettings,
  createProject,
  updateProject,
  updateAllProjectsVerticalAlign,
  deleteProject,
  reorderProjects,
  createItem,
  updateItem,
  deleteItem,
  moveItem,
  replaceAllBoardData,
  resetBoardToSeed,
  checkHealth: checkMongoHealth,
};
