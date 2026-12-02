import type {
  BoardResponse,
  BoardSettings,
  BoardSummary,
  ProjectWithItems,
  TimelineItem,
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
import type {
  CreateBoardInput,
  ReplaceBoardInput,
  StorageHealth,
  StorageKind,
  TimelineRepository,
} from '@/lib/repo-types';

export { ApiError } from '@/lib/errors';
export type {
  CreateBoardInput,
  ProjectWithoutItems,
  ReplaceBoardInput,
  SeedItemInput,
  SeedProjectInput,
  StorageHealth,
  StorageKind,
} from '@/lib/repo-types';

export function getActiveStorageKind(): StorageKind {
  return process.env.MONGODB_URI?.trim() ? 'mongodb' : 'sqlite';
}

async function getRepository(): Promise<TimelineRepository> {
  if (getActiveStorageKind() === 'mongodb') {
    const mod = await import('./db-mongo');
    return mod.mongoRepository;
  }
  const mod = await import('./db-sqlite');
  return mod.sqliteRepository;
}

export async function listBoards(): Promise<BoardSummary[]> {
  return (await getRepository()).listBoards();
}

export async function createBoard(input: CreateBoardInput): Promise<BoardSummary> {
  return (await getRepository()).createBoard(input);
}

export async function renameBoard(
  boardId: string,
  tabName: string
): Promise<BoardSummary> {
  return (await getRepository()).renameBoard(boardId, tabName);
}

export async function deleteBoard(boardId: string): Promise<string> {
  return (await getRepository()).deleteBoard(boardId);
}

export async function getBoardResponse(boardId?: string): Promise<BoardResponse> {
  return (await getRepository()).getBoardResponse(boardId);
}

export async function getBoardVersion(boardId?: string): Promise<string> {
  return (await getRepository()).getBoardVersion(boardId);
}

export async function updateBoardSettings(
  patch: UpdateBoardInput,
  boardId?: string
): Promise<BoardSettings> {
  return (await getRepository()).updateBoardSettings(patch, boardId);
}

export async function createProject(
  input: CreateProjectInput,
  boardId?: string
): Promise<ProjectWithItems> {
  const repo = await getRepository();
  const result = await repo.createProject(input, boardId);
  await repo.touchBoardUpdatedAt(boardId);
  return result;
}

export async function updateProject(
  id: string,
  patch: UpdateProjectInput,
  boardId?: string
): Promise<Omit<ProjectWithItems, 'items'>> {
  const repo = await getRepository();
  const result = await repo.updateProject(id, patch);
  await repo.touchBoardUpdatedAt(boardId);
  return result;
}

export async function updateAllProjectsVerticalAlign(
  verticalAlign: VerticalAlign,
  boardId?: string
): Promise<VerticalAlign> {
  const repo = await getRepository();
  const result = await repo.updateAllProjectsVerticalAlign(verticalAlign, boardId);
  await repo.touchBoardUpdatedAt(boardId);
  return result;
}

export async function deleteProject(id: string, boardId?: string): Promise<string> {
  const repo = await getRepository();
  const result = await repo.deleteProject(id);
  await repo.touchBoardUpdatedAt(boardId);
  return result;
}

export async function reorderProjects(
  orderedIds: string[],
  boardId?: string
): Promise<string[]> {
  const repo = await getRepository();
  const result = await repo.reorderProjects(orderedIds, boardId);
  await repo.touchBoardUpdatedAt(boardId);
  return result;
}

export async function createItem(
  input: CreateItemInput,
  boardId?: string
): Promise<TimelineItem> {
  const repo = await getRepository();
  const result = await repo.createItem(input);
  await repo.touchBoardUpdatedAt(boardId);
  return result;
}

export async function updateItem(
  id: string,
  patch: UpdateItemInput,
  boardId?: string
): Promise<TimelineItem> {
  const repo = await getRepository();
  const result = await repo.updateItem(id, patch);
  await repo.touchBoardUpdatedAt(boardId);
  return result;
}

export async function deleteItem(id: string, boardId?: string): Promise<string> {
  const repo = await getRepository();
  const result = await repo.deleteItem(id);
  await repo.touchBoardUpdatedAt(boardId);
  return result;
}

export async function moveItem(
  input: MoveItemInput,
  boardId?: string
): Promise<{
  item: TimelineItem;
  affectedProjectIds: string[];
}> {
  const repo = await getRepository();
  const result = await repo.moveItem(input);
  await repo.touchBoardUpdatedAt(boardId);
  return result;
}

export async function replaceAllBoardData(
  data: ReplaceBoardInput,
  boardId?: string
): Promise<BoardResponse> {
  return (await getRepository()).replaceAllBoardData(data, boardId);
}

export async function resetBoardToSeed(boardId?: string): Promise<BoardResponse> {
  return (await getRepository()).resetBoardToSeed(boardId);
}

export async function getStorageHealth(): Promise<StorageHealth> {
  return (await getRepository()).checkHealth();
}
