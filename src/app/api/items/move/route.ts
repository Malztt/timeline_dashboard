import { NextResponse } from 'next/server';
import { moveItem } from '@/lib/db';
import {
  errorResponse,
  handleRouteError,
  jsonWithBoardVersion,
  parseJsonBody,
} from '@/lib/http';
import { notifyBoardUpdated, readBoardIdFromRequest } from '@/lib/realtime-server';
import { validateMoveItem } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(request: Request): Promise<NextResponse> {
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) return parsed.response;

  const validation = validateMoveItem(parsed.body);
  if (!validation.ok) {
    return errorResponse(400, validation.error, validation.details);
  }

  try {
    const boardId = readBoardIdFromRequest(request);
    const { item, affectedProjectIds, boardUpdatedAt } = await moveItem(
      validation.data,
      boardId
    );
    await notifyBoardUpdated(request, 'item:move', boardUpdatedAt, boardId);
    return jsonWithBoardVersion({ item, affectedProjectIds }, boardUpdatedAt, 200);
  } catch (err) {
    return handleRouteError(err);
  }
}
