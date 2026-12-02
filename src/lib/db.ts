import type {
  BoardResponse,
  BoardSettings,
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
  ReplaceBoardInput,
  StorageHealth,
  StorageKind,
  TimelineRepository,
} from '@/lib/repo-types';

export { ApiError } from '@/lib/errors';
export type {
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

export async function getBoardResponse(): Promise<BoardResponse> {
  return (await getRepository()).getBoardResponse();
}

export async function getBoardVersion(): Promise<string> {
  return (await getRepository()).getBoardVersion();
}

export async function updateBoardSettings(
  patch: UpdateBoardInput
): Promise<BoardSettings> {
  return (await getRepository()).updateBoardSettings(patch);
}

export async function createProject(
  input: CreateProjectInput
): Promise<ProjectWithItems> {
  const repo = await getRepository();
  const result = await repo.createProject(input);
  await repo.touchBoardUpdatedAt();
  return result;
}

export async function updateProject(
  id: string,
  patch: UpdateProjectInput
): Promise<Omit<ProjectWithItems, 'items'>> {
  const repo = await getRepository();
  const result = await repo.updateProject(id, patch);
  await repo.touchBoardUpdatedAt();
  return result;
}

export async function updateAllProjectsVerticalAlign(
  verticalAlign: VerticalAlign
): Promise<VerticalAlign> {
  const repo = await getRepository();
  const result = await repo.updateAllProjectsVerticalAlign(verticalAlign);
  await repo.touchBoardUpdatedAt();
  return result;
}

export async function deleteProject(id: string): Promise<string> {
  const repo = await getRepository();
  const result = await repo.deleteProject(id);
  await repo.touchBoardUpdatedAt();
  return result;
}

export async function reorderProjects(orderedIds: string[]): Promise<string[]> {
  const repo = await getRepository();
  const result = await repo.reorderProjects(orderedIds);
  await repo.touchBoardUpdatedAt();
  return result;
}

export async function createItem(input: CreateItemInput): Promise<TimelineItem> {
  const repo = await getRepository();
  const result = await repo.createItem(input);
  await repo.touchBoardUpdatedAt();
  return result;
}

export async function updateItem(
  id: string,
  patch: UpdateItemInput
): Promise<TimelineItem> {
  const repo = await getRepository();
  const result = await repo.updateItem(id, patch);
  await repo.touchBoardUpdatedAt();
  return result;
}

export async function deleteItem(id: string): Promise<string> {
  const repo = await getRepository();
  const result = await repo.deleteItem(id);
  await repo.touchBoardUpdatedAt();
  return result;
}

export async function moveItem(input: MoveItemInput): Promise<{
  item: TimelineItem;
  affectedProjectIds: string[];
}> {
  const repo = await getRepository();
  const result = await repo.moveItem(input);
  await repo.touchBoardUpdatedAt();
  return result;
}

export async function replaceAllBoardData(
  data: ReplaceBoardInput
): Promise<BoardResponse> {
  return (await getRepository()).replaceAllBoardData(data);
}

export async function resetBoardToSeed(): Promise<BoardResponse> {
  return (await getRepository()).resetBoardToSeed();
}

export async function getStorageHealth(): Promise<StorageHealth> {
  return (await getRepository()).checkHealth();
}
