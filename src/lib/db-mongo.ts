import crypto from 'node:crypto';
import { MongoClient, type Collection, type Db } from 'mongodb';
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

interface BoardSettingsDoc {
  _id: 'default';
  title: string;
  leftHeader: string;
  rightHeader: string;
  months: string[];
  notes: string[];
  titleBox: TitleBoxConfig;
  pageBreaks: string[];
  updatedAt: string;
}

interface ProjectDoc {
  _id: string;
  id: string;
  sortOrder: number;
  title: string;
  color: string;
  asOfDate: string;
  verticalAlign: VerticalAlign;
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

function mapBoardDoc(doc: BoardSettingsDoc): BoardSettings {
  return {
    title: doc.title,
    leftHeader: doc.leftHeader,
    rightHeader: doc.rightHeader,
    months: Array.isArray(doc.months) ? doc.months : [],
    notes: Array.isArray(doc.notes) ? doc.notes : [],
    titleBox: { ...DEFAULT_TITLE_BOX, ...(doc.titleBox ?? {}) },
    pageBreaks: dedupePageBreaks(doc.pageBreaks),
    updatedAt: doc.updatedAt,
  };
}

function mapProjectDoc(doc: ProjectDoc): ProjectWithoutItems {
  return {
    id: doc.id,
    sortOrder: doc.sortOrder,
    title: doc.title,
    color: doc.color,
    asOfDate: doc.asOfDate ?? '',
    verticalAlign: normalizeVerticalAlign(doc.verticalAlign),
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
  };
}

function buildDocsFromReplaceInput(data: ReplaceBoardInput): {
  boardDoc: BoardSettingsDoc;
  projectDocs: ProjectDoc[];
  itemDocs: TimelineItemDoc[];
} {
  const now = new Date().toISOString();
  const boardDoc: BoardSettingsDoc = {
    _id: 'default',
    title: data.board.title,
    leftHeader: data.board.leftHeader,
    rightHeader: data.board.rightHeader,
    months: [...data.board.months],
    notes: [...data.board.notes],
    titleBox: { ...DEFAULT_TITLE_BOX, ...(data.board.titleBox ?? {}) },
    pageBreaks: dedupePageBreaks(data.board.pageBreaks),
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
      sortOrder,
      title: proj.title,
      color: proj.color,
      asOfDate: proj.asOfDate ?? '',
      verticalAlign: normalizeVerticalAlign(proj.verticalAlign),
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
        cols.projects.createIndex({ sortOrder: 1 }),
        cols.items.createIndex({ projectId: 1, startMonth: 1, sortOrder: 1 }),
      ]);

      const existing = await cols.boardSettings.findOne({ _id: 'default' });
      if (!existing) {
        const seed = getInitialSeedData();
        const { boardDoc, projectDocs, itemDocs } = buildDocsFromReplaceInput(seed);
        try {
          // Atomic singleton insert: if two cold starts race, only one wins and seeds projects/items.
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

export async function getBoardResponse(): Promise<BoardResponse> {
  const { boardSettings, projects, items } = await ensureReady();

  const [boardDoc, projectDocs, itemDocs] = await Promise.all([
    boardSettings.findOne({ _id: 'default' }),
    projects.find({}).sort({ sortOrder: 1, createdAt: 1, id: 1 }).toArray(),
    items.find({}).sort({ startMonth: 1, sortOrder: 1, createdAt: 1, id: 1 }).toArray(),
  ]);

  if (!boardDoc) {
    // Re-seed defensively if board_settings was manually deleted while process stayed warm
    globalForMongo.__timelineMongoReadyPromise = undefined;
    return getBoardResponse();
  }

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
  patch: UpdateBoardInput
): Promise<BoardSettings> {
  const { boardSettings } = await ensureReady();
  const current = await boardSettings.findOne({ _id: 'default' });
  if (!current) {
    throw new ApiError(500, 'Board settings not initialized');
  }

  const now = new Date().toISOString();
  const nextTitleBox: TitleBoxConfig =
    patch.titleBox !== undefined
      ? { ...DEFAULT_TITLE_BOX, ...(current.titleBox ?? {}), ...patch.titleBox }
      : { ...DEFAULT_TITLE_BOX, ...(current.titleBox ?? {}) };

  const updatedDoc: BoardSettingsDoc = {
    _id: 'default',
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
    updatedAt: now,
  };

  await boardSettings.replaceOne({ _id: 'default' }, updatedDoc, { upsert: true });
  return mapBoardDoc(updatedDoc);
}

export async function createProject(
  input: CreateProjectInput
): Promise<ProjectWithItems> {
  const { projects } = await ensureReady();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  let sortOrder: number;
  if (input.sortOrder !== undefined) {
    sortOrder = input.sortOrder;
  } else {
    const last = await projects
      .find({}, { projection: { sortOrder: 1 } })
      .sort({ sortOrder: -1 })
      .limit(1)
      .toArray();
    sortOrder = last.length > 0 ? last[0].sortOrder + 1 : 0;
  }

  const doc: ProjectDoc = {
    _id: id,
    id,
    sortOrder,
    title: input.title,
    color: input.color,
    asOfDate: input.asOfDate,
    verticalAlign: normalizeVerticalAlign(input.verticalAlign),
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
    updatedAt: now,
  };

  await projects.updateOne({ _id: id }, { $set: updateFields });
  return mapProjectDoc({ ...existing, ...updateFields });
}

export async function updateAllProjectsVerticalAlign(
  verticalAlign: VerticalAlign
): Promise<VerticalAlign> {
  const { projects } = await ensureReady();
  const normalized = normalizeVerticalAlign(verticalAlign);
  const now = new Date().toISOString();
  await projects.updateMany({}, { $set: { verticalAlign: normalized, updatedAt: now } });
  return normalized;
}

export async function deleteProject(id: string): Promise<string> {
  const { boardSettings, projects, items } = await ensureReady();
  const res = await projects.deleteOne({ _id: id });
  if (res.deletedCount === 0) {
    throw new ApiError(404, 'Project not found', `No project found with id "${id}".`);
  }

  // Cascade delete items
  await items.deleteMany({ projectId: id });

  // Re-index remaining projects' sortOrder 0..N-1
  const remaining = await projects
    .find({}, { projection: { _id: 1 } })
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

  // Prune deleted project ID from board_settings.pageBreaks if present
  const boardDoc = await boardSettings.findOne({ _id: 'default' });
  if (boardDoc) {
    const currentBreaks = dedupePageBreaks(boardDoc.pageBreaks);
    const filteredBreaks = currentBreaks.filter((breakId) => breakId !== id);
    if (filteredBreaks.length !== currentBreaks.length) {
      await boardSettings.updateOne(
        { _id: 'default' },
        { $set: { pageBreaks: filteredBreaks, updatedAt: new Date().toISOString() } }
      );
    }
  }

  return id;
}

export async function reorderProjects(orderedIds: string[]): Promise<string[]> {
  const { projects } = await ensureReady();
  const now = new Date().toISOString();

  const existingRows = await projects
    .find({}, { projection: { _id: 1, id: 1 } })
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
  const { projects, items } = await ensureReady();
  const project = await projects.findOne(
    { _id: input.projectId },
    { projection: { _id: 1 } }
  );
  if (!project) {
    throw new ApiError(
      404,
      'Project not found',
      `No project found with id "${input.projectId}".`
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
  const { projects, items } = await ensureReady();
  const existing = await items.findOne({ _id: id });
  if (!existing) {
    throw new ApiError(404, 'Item not found', `No timeline item found with id "${id}".`);
  }

  const projectId = patch.projectId !== undefined ? patch.projectId : existing.projectId;
  if (projectId !== existing.projectId) {
    const targetProject = await projects.findOne(
      { _id: projectId },
      { projection: { _id: 1 } }
    );
    if (!targetProject) {
      throw new ApiError(
        404,
        'Project not found',
        `No target project found with id "${projectId}".`
      );
    }
  }

  const startMonth =
    patch.startMonth !== undefined ? patch.startMonth : existing.startMonth;
  const endMonth = patch.endMonth !== undefined ? patch.endMonth : existing.endMonth;

  if (endMonth < startMonth || startMonth < 1 || endMonth > 12) {
    throw new ApiError(
      400,
      'Invalid month range',
      `Final range startMonth=${startMonth}, endMonth=${endMonth} must satisfy 1 <= startMonth <= endMonth <= 12.`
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
  const { projects, items } = await ensureReady();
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
    { projection: { _id: 1 } }
  );
  if (!targetProject) {
    throw new ApiError(
      404,
      'Target project not found',
      `No project found with id "${input.targetProjectId}".`
    );
  }

  const oldProjectId = existing.projectId;
  const oldStartMonth = existing.startMonth;
  const duration = existing.endMonth - existing.startMonth;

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

  const nextType = autoSyncItemType(
    normalizeItemType(existing.type),
    newStartMonth,
    newEndMonth
  );

  // Fetch destination siblings excluding moved item
  const destSiblings = await items
    .find(
      {
        projectId: input.targetProjectId,
        startMonth: newStartMonth,
        _id: { $ne: input.itemId },
      },
      { projection: { _id: 1 } }
    )
    .sort({ sortOrder: 1, createdAt: 1, id: 1 })
    .toArray();

  const destIds = destSiblings.map((r) => r._id);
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
  data: ReplaceBoardInput
): Promise<BoardResponse> {
  const { boardSettings, projects, items } = await ensureReady();
  const { boardDoc, projectDocs, itemDocs } = buildDocsFromReplaceInput(data);

  await Promise.all([items.deleteMany({}), projects.deleteMany({})]);
  await boardSettings.replaceOne({ _id: 'default' }, boardDoc, { upsert: true });

  if (projectDocs.length > 0) {
    await projects.insertMany(projectDocs);
  }
  if (itemDocs.length > 0) {
    await items.insertMany(itemDocs);
  }

  return getBoardResponse();
}

export async function resetBoardToSeed(): Promise<BoardResponse> {
  return replaceAllBoardData(getInitialSeedData());
}

export async function getBoardVersion(): Promise<string> {
  const { boardSettings } = await ensureReady();
  const doc = await boardSettings.findOne(
    { _id: 'default' },
    { projection: { updatedAt: 1 } }
  );
  return doc?.updatedAt ?? new Date().toISOString();
}

export async function touchBoardUpdatedAt(): Promise<string> {
  const { boardSettings } = await ensureReady();
  const now = new Date().toISOString();
  await boardSettings.updateOne(
    { _id: 'default' },
    { $set: { updatedAt: now } }
  );
  return now;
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
