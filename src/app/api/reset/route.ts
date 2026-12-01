import { NextResponse } from 'next/server';
import { resetBoardToSeed } from '@/lib/db';
import { handleRouteError } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(): Promise<NextResponse> {
  try {
    const data = await resetBoardToSeed();
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    return handleRouteError(err);
  }
}
