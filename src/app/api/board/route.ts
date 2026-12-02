import { NextResponse } from 'next/server';
import { getBoardResponse, updateBoardSettings } from '@/lib/db';
import { errorResponse, handleRouteError, parseJsonBody } from '@/lib/http';
import { notifyBoardUpdated } from '@/lib/realtime-server';
import { validateUpdateBoard } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const data = await getBoardResponse();
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function PATCH(request: Request): Promise<NextResponse> {
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) return parsed.response;

  const validation = validateUpdateBoard(parsed.body);
  if (!validation.ok) {
    return errorResponse(400, validation.error, validation.details);
  }

  try {
    const board = await updateBoardSettings(validation.data);
    await notifyBoardUpdated(request, 'board:update', board.updatedAt);
    return NextResponse.json({ board }, { status: 200 });
  } catch (err) {
    return handleRouteError(err);
  }
}
