import { NextResponse } from 'next/server';
import { getBoardVersion } from '@/lib/db';
import { handleRouteError } from '@/lib/http';
import {
  isPusherServerConfigured,
  readBoardIdFromRequest,
} from '@/lib/realtime-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const boardId = readBoardIdFromRequest(request);
    const updatedAt = await getBoardVersion(boardId);
    return NextResponse.json(
      {
        updatedAt,
        realtimeEnabled: isPusherServerConfigured(),
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, max-age=0',
        },
      }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
