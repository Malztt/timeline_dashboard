import { NextResponse } from 'next/server';
import { createItem } from '@/lib/db';
import { errorResponse, handleRouteError, parseJsonBody } from '@/lib/http';
import { notifyBoardUpdated, readBoardIdFromRequest } from '@/lib/realtime-server';
import { validateCreateItem } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) return parsed.response;

  const validation = validateCreateItem(parsed.body);
  if (!validation.ok) {
    return errorResponse(400, validation.error, validation.details);
  }

  try {
    const boardId = readBoardIdFromRequest(request);
    const item = await createItem(validation.data, boardId);
    await notifyBoardUpdated(request, 'item:create', undefined, boardId);
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
