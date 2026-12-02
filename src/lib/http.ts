import { NextResponse } from 'next/server';
import { ApiError } from '@/lib/db';

export function jsonWithBoardVersion(
  data: unknown,
  updatedAt?: string,
  status = 200
): NextResponse {
  const headers: Record<string, string> = {};
  if (updatedAt) {
    headers['x-board-updated-at'] = updatedAt;
  }
  return NextResponse.json(data, { status, headers });
}

export function errorResponse(
  status: number,
  error: string,
  details?: string
): NextResponse {
  const payload: { error: string; details?: string } = { error };
  if (details) payload.details = details;
  return NextResponse.json(payload, { status });
}

export function handleRouteError(err: unknown): NextResponse {
  if (err instanceof ApiError) {
    return errorResponse(err.status, err.message, err.details);
  }
  const message =
    err instanceof Error ? err.message : 'Internal server error';
  return errorResponse(500, 'Internal server error', message);
}

export async function parseJsonBody(
  request: Request
): Promise<{ ok: true; body: unknown } | { ok: false; response: NextResponse }> {
  try {
    const body = await request.json();
    return { ok: true, body };
  } catch {
    return {
      ok: false,
      response: errorResponse(400, 'Invalid JSON body', 'Request body must be valid JSON.'),
    };
  }
}
