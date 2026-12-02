import { NextResponse } from 'next/server';
import { deleteItem, updateItem } from '@/lib/db';
import {
  errorResponse,
  handleRouteError,
  jsonWithBoardVersion,
  parseJsonBody,
} from '@/lib/http';
import { notifyBoardUpdated, readBoardIdFromRequest } from '@/lib/realtime-server';
import { validateUpdateItem } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(
  request: Request,
  context: RouteContext
): Promise<NextResponse> {
  const { id } = await context.params;
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) return parsed.response;

  const validation = validateUpdateItem(parsed.body);
  if (!validation.ok) {
    return errorResponse(400, validation.error, validation.details);
  }

  try {
    const boardId = readBoardIdFromRequest(request);
    const { item, boardUpdatedAt } = await updateItem(id, validation.data, boardId);
    await notifyBoardUpdated(request, 'item:update', boardUpdatedAt, boardId);
    return jsonWithBoardVersion({ item }, boardUpdatedAt, 200);
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext
): Promise<NextResponse> {
  const { id } = await context.params;
  try {
    const boardId = readBoardIdFromRequest(request);
    const { deletedId, boardUpdatedAt } = await deleteItem(id, boardId);
    await notifyBoardUpdated(request, 'item:delete', boardUpdatedAt, boardId);
    return jsonWithBoardVersion({ deletedId }, boardUpdatedAt, 200);
  } catch (err) {
    return handleRouteError(err);
  }
}
