import { NextResponse } from 'next/server';
import { getBoardVersion } from '@/lib/db';
import { handleRouteError } from '@/lib/http';
import { isPusherServerConfigured } from '@/lib/realtime-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const updatedAt = await getBoardVersion();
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
