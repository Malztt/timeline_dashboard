import { NextResponse } from 'next/server';
import { resetBoardToSeed } from '@/lib/db';
import { handleRouteError } from '@/lib/http';
import { notifyBoardUpdated } from '@/lib/realtime-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const data = await resetBoardToSeed();
    await notifyBoardUpdated(request, 'board:reset', data.board.updatedAt);
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    return handleRouteError(err);
  }
}
