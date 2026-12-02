import { NextResponse } from 'next/server';
import { resetBoardToSeed } from '@/lib/db';
import { handleRouteError } from '@/lib/http';
import { notifyBoardUpdated, readBoardIdFromRequest } from '@/lib/realtime-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const boardId = readBoardIdFromRequest(request);
    const data = await resetBoardToSeed(boardId);
    await notifyBoardUpdated(request, 'board:reset', data.board.updatedAt, data.board.id);
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    return handleRouteError(err);
  }
}
