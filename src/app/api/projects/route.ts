import { NextResponse } from 'next/server';
import { createProject } from '@/lib/db';
import {
  errorResponse,
  handleRouteError,
  jsonWithBoardVersion,
  parseJsonBody,
} from '@/lib/http';
import { notifyBoardUpdated, readBoardIdFromRequest } from '@/lib/realtime-server';
import { validateCreateProject } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) return parsed.response;

  const validation = validateCreateProject(parsed.body);
  if (!validation.ok) {
    return errorResponse(400, validation.error, validation.details);
  }

  try {
    const boardId = readBoardIdFromRequest(request);
    const { project, boardUpdatedAt } = await createProject(validation.data, boardId);
    await notifyBoardUpdated(request, 'project:create', boardUpdatedAt, boardId);
    return jsonWithBoardVersion({ project }, boardUpdatedAt, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
