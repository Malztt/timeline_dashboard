import { NextResponse } from 'next/server';
import { reorderProjects } from '@/lib/db';
import {
  errorResponse,
  handleRouteError,
  jsonWithBoardVersion,
  parseJsonBody,
} from '@/lib/http';
import { notifyBoardUpdated, readBoardIdFromRequest } from '@/lib/realtime-server';
import { validateReorderProjects } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(request: Request): Promise<NextResponse> {
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) return parsed.response;

  const validation = validateReorderProjects(parsed.body);
  if (!validation.ok) {
    return errorResponse(400, validation.error, validation.details);
  }

  try {
    const boardId = readBoardIdFromRequest(request);
    const { orderedIds, boardUpdatedAt } = await reorderProjects(
      validation.data.orderedIds,
      boardId
    );
    await notifyBoardUpdated(request, 'project:reorder', boardUpdatedAt, boardId);
    return jsonWithBoardVersion({ orderedIds }, boardUpdatedAt, 200);
  } catch (err) {
    return handleRouteError(err);
  }
}
