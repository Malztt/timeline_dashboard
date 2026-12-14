import { NextResponse } from 'next/server';
import { createItem } from '@/lib/db';
import {
  errorResponse,
  handleRouteError,
  jsonWithBoardVersion,
  parseJsonBody,
} from '@/lib/http';
import { notifyBoardUpdated, readBoardIdFromRequest } from '@/lib/realtime-server';
import { validateCreateItem, type CreateItemInput } from '@/lib/validation';
import type { TimelineItem } from '@/types/timeline';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BATCH_ITEMS = 100;

export async function POST(request: Request): Promise<NextResponse> {
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) return parsed.response;

  const body = parsed.body as { items?: unknown } | null;
  if (!body || typeof body !== 'object' || !Array.isArray(body.items)) {
    return errorResponse(
      400,
      'Invalid request body',
      'Expected { items: [...] } with at least 1 item.'
    );
  }

  if (body.items.length === 0) {
    return errorResponse(400, 'Empty batch', 'At least 1 item is required.');
  }

  if (body.items.length > MAX_BATCH_ITEMS) {
    return errorResponse(
      400,
      'Batch too large',
      `Maximum ${MAX_BATCH_ITEMS} items per batch request.`
    );
  }

  const validated: CreateItemInput[] = [];
  for (let idx = 0; idx < body.items.length; idx++) {
    const res = validateCreateItem(body.items[idx]);
    if (!res.ok) {
      return errorResponse(
        400,
        `Invalid item at row ${idx + 1}: ${res.error}`,
        res.details
      );
    }
    validated.push(res.data);
  }

  try {
    const boardId = readBoardIdFromRequest(request);
    const createdItems: TimelineItem[] = [];
    let latestUpdatedAt = new Date().toISOString();

    for (const input of validated) {
      const { item, boardUpdatedAt } = await createItem(input, boardId);
      createdItems.push(item);
      latestUpdatedAt = boardUpdatedAt;
    }

    await notifyBoardUpdated(
      request,
      'item:batch-create',
      latestUpdatedAt,
      boardId
    );
    return jsonWithBoardVersion({ items: createdItems }, latestUpdatedAt, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
