import { NextResponse } from 'next/server';
import { deleteBoard, renameBoard } from '@/lib/db';
import { errorResponse, handleRouteError, parseJsonBody } from '@/lib/http';
import { notifyBoardUpdated } from '@/lib/realtime-server';
import { validateRenameBoard } from '@/lib/validation';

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

  const validation = validateRenameBoard(parsed.body);
  if (!validation.ok) {
    return errorResponse(400, validation.error, validation.details);
  }

  try {
    const board = await renameBoard(id, validation.data.tabName);
    await notifyBoardUpdated(request, 'boards:rename', board.updatedAt, board.id);
    return NextResponse.json({ board }, { status: 200 });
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
    const deletedId = await deleteBoard(id);
    await notifyBoardUpdated(request, 'boards:delete', undefined, deletedId);
    return NextResponse.json({ deletedId }, { status: 200 });
  } catch (err) {
    return handleRouteError(err);
  }
}
