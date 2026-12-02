import { NextResponse } from 'next/server';
import { createBoard, listBoards } from '@/lib/db';
import { errorResponse, handleRouteError, parseJsonBody } from '@/lib/http';
import { notifyBoardUpdated } from '@/lib/realtime-server';
import { validateCreateBoard } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const boards = await listBoards();
    return NextResponse.json(
      { boards },
      { status: 200, headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) return parsed.response;

  const validation = validateCreateBoard(parsed.body);
  if (!validation.ok) {
    return errorResponse(400, validation.error, validation.details);
  }

  try {
    const board = await createBoard(validation.data);
    await notifyBoardUpdated(request, 'boards:create', board.updatedAt, board.id);
    return NextResponse.json({ board }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
