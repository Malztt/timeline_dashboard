import { NextResponse } from 'next/server';
import { getActiveStorageKind, getStorageHealth } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function sanitizeHealthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Database connection failed';
  // Never leak connection strings, usernames, or passwords in responses
  return raw
    .replace(/mongodb(?:\+srv)?:\/\/\S+/gi, '[redacted-uri]')
    .replace(/\/\/[^@\s]+@/g, '//[redacted]@');
}

export async function GET(): Promise<NextResponse> {
  const storage = getActiveStorageKind();
  try {
    const health = await getStorageHealth();
    return NextResponse.json(health, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        storage,
        error: sanitizeHealthError(err),
      },
      { status: 500 }
    );
  }
}
