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
  ProjectWithoutItems,
  ReplaceBoardInput,
  StorageHealth,
  StorageKind,
  TimelineRepository,
} from '@/lib/repo-types';

import { ApiError } from '@/lib/errors';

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

async function assertBoardUnlocked(
  repo: TimelineRepository,
  boardId?: string
): Promise<void> {
  const { board } = await repo.getBoardResponse(boardId);
  if (board.isLocked) {
    throw new ApiError(
      423,
      'Board is locked',
      'หน้า Timeline นี้ถูกล็อกด้วยรหัสผ่าน กรุณาปลดล็อกก่อนแก้ไข'
    );
  }
}

export async function renameBoard(
  boardId: string,
  tabName: string
): Promise<BoardSummary> {
  const repo = await getRepository();
  await assertBoardUnlocked(repo, boardId);
  return repo.renameBoard(boardId, tabName);
}

export async function deleteBoard(boardId: string): Promise<string> {
  const repo = await getRepository();
  await assertBoardUnlocked(repo, boardId);
  return repo.deleteBoard(boardId);
}

export async function lockBoard(
  boardId: string,
  passcode: string
): Promise<BoardSettings> {
  return (await getRepository()).lockBoard(boardId, passcode);
}

export async function unlockBoard(
  boardId: string,
  passcode: string
): Promise<BoardSettings> {
  return (await getRepository()).unlockBoard(boardId, passcode);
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
  const repo = await getRepository();
  await assertBoardUnlocked(repo, boardId);
  return repo.updateBoardSettings(patch, boardId);
}

export async function createProject(
  input: CreateProjectInput,
  boardId?: string
): Promise<{ project: ProjectWithItems; boardUpdatedAt: string }> {
  const repo = await getRepository();
  await assertBoardUnlocked(repo, boardId);
  const project = await repo.createProject(input, boardId);
  const boardUpdatedAt = await repo.touchBoardUpdatedAt(boardId);
  return { project, boardUpdatedAt };
}

export async function updateProject(
  id: string,
  patch: UpdateProjectInput,
  boardId?: string
): Promise<{ project: ProjectWithoutItems; boardUpdatedAt: string }> {
  const repo = await getRepository();
  await assertBoardUnlocked(repo, boardId);
  const project = await repo.updateProject(id, patch);
  const boardUpdatedAt = await repo.touchBoardUpdatedAt(boardId);
  return { project, boardUpdatedAt };
}

export async function updateAllProjectsVerticalAlign(
  verticalAlign: VerticalAlign,
  boardId?: string
): Promise<{ verticalAlign: VerticalAlign; boardUpdatedAt: string }> {
  const repo = await getRepository();
  await assertBoardUnlocked(repo, boardId);
  const nextAlign = await repo.updateAllProjectsVerticalAlign(verticalAlign, boardId);
  const boardUpdatedAt = await repo.touchBoardUpdatedAt(boardId);
  return { verticalAlign: nextAlign, boardUpdatedAt };
}

export async function deleteProject(
  id: string,
  boardId?: string
): Promise<{ deletedId: string; boardUpdatedAt: string }> {
  const repo = await getRepository();
  await assertBoardUnlocked(repo, boardId);
  const deletedId = await repo.deleteProject(id);
  const boardUpdatedAt = await repo.touchBoardUpdatedAt(boardId);
  return { deletedId, boardUpdatedAt };
}

export async function reorderProjects(
  orderedIds: string[],
  boardId?: string
): Promise<{ orderedIds: string[]; boardUpdatedAt: string }> {
  const repo = await getRepository();
  await assertBoardUnlocked(repo, boardId);
  const nextOrder = await repo.reorderProjects(orderedIds, boardId);
  const boardUpdatedAt = await repo.touchBoardUpdatedAt(boardId);
  return { orderedIds: nextOrder, boardUpdatedAt };
}

export async function createItem(
  input: CreateItemInput,
  boardId?: string
): Promise<{ item: TimelineItem; boardUpdatedAt: string }> {
  const repo = await getRepository();
  await assertBoardUnlocked(repo, boardId);
  const item = await repo.createItem(input);
  const boardUpdatedAt = await repo.touchBoardUpdatedAt(boardId);
  return { item, boardUpdatedAt };
}

export async function updateItem(
  id: string,
  patch: UpdateItemInput,
  boardId?: string
): Promise<{ item: TimelineItem; boardUpdatedAt: string }> {
  const repo = await getRepository();
  await assertBoardUnlocked(repo, boardId);
  const item = await repo.updateItem(id, patch);
  const boardUpdatedAt = await repo.touchBoardUpdatedAt(boardId);
  return { item, boardUpdatedAt };
}

export async function deleteItem(
  id: string,
  boardId?: string
): Promise<{ deletedId: string; boardUpdatedAt: string }> {
  const repo = await getRepository();
  await assertBoardUnlocked(repo, boardId);
  const deletedId = await repo.deleteItem(id);
  const boardUpdatedAt = await repo.touchBoardUpdatedAt(boardId);
  return { deletedId, boardUpdatedAt };
}

export async function moveItem(
  input: MoveItemInput,
  boardId?: string
): Promise<{
  item: TimelineItem;
  affectedProjectIds: string[];
  boardUpdatedAt: string;
}> {
  const repo = await getRepository();
  await assertBoardUnlocked(repo, boardId);
  const result = await repo.moveItem(input);
  const boardUpdatedAt = await repo.touchBoardUpdatedAt(boardId);
  return { ...result, boardUpdatedAt };
}

export async function replaceAllBoardData(
  data: ReplaceBoardInput,
  boardId?: string
): Promise<BoardResponse> {
  const repo = await getRepository();
  await assertBoardUnlocked(repo, boardId);
  return repo.replaceAllBoardData(data, boardId);
}

export async function resetBoardToSeed(boardId?: string): Promise<BoardResponse> {
  const repo = await getRepository();
  await assertBoardUnlocked(repo, boardId);
  return repo.resetBoardToSeed(boardId);
}

export async function getStorageHealth(): Promise<StorageHealth> {
  return (await getRepository()).checkHealth();
}
