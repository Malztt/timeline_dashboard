import { NextResponse } from 'next/server';
import { updateAllProjectsVerticalAlign } from '@/lib/db';
import {
  errorResponse,
  handleRouteError,
  jsonWithBoardVersion,
  parseJsonBody,
} from '@/lib/http';
import { notifyBoardUpdated, readBoardIdFromRequest } from '@/lib/realtime-server';
import { validateBulkAlign } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(request: Request): Promise<NextResponse> {
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) return parsed.response;

  const validation = validateBulkAlign(parsed.body);
  if (!validation.ok) {
    return errorResponse(400, validation.error, validation.details);
  }

  try {
    const boardId = readBoardIdFromRequest(request);
    const { verticalAlign, boardUpdatedAt } = await updateAllProjectsVerticalAlign(
      validation.data.verticalAlign,
      boardId
    );
    await notifyBoardUpdated(request, 'project:align', boardUpdatedAt, boardId);
    return jsonWithBoardVersion({ verticalAlign }, boardUpdatedAt, 200);
  } catch (err) {
    return handleRouteError(err);
  }
}
