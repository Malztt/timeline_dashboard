import { NextResponse } from 'next/server';
import { updateAllProjectsVerticalAlign } from '@/lib/db';
import { errorResponse, handleRouteError, parseJsonBody } from '@/lib/http';
import { notifyBoardUpdated } from '@/lib/realtime-server';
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
    const verticalAlign = await updateAllProjectsVerticalAlign(
      validation.data.verticalAlign
    );
    await notifyBoardUpdated(request, 'project:align');
    return NextResponse.json({ verticalAlign }, { status: 200 });
  } catch (err) {
    return handleRouteError(err);
  }
}
