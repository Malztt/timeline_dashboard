import { NextResponse } from 'next/server';
import { deleteItem, updateItem } from '@/lib/db';
import { errorResponse, handleRouteError, parseJsonBody } from '@/lib/http';
import { notifyBoardUpdated } from '@/lib/realtime-server';
import { validateUpdateItem } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(
  request: Request,
  context: RouteContext
): Promise<NextResponse> {
  const { id } = await context.params;
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) return parsed.response;

  const validation = validateUpdateItem(parsed.body);
  if (!validation.ok) {
    return errorResponse(400, validation.error, validation.details);
  }

  try {
    const item = await updateItem(id, validation.data);
    await notifyBoardUpdated(request, 'item:update');
    return NextResponse.json({ item }, { status: 200 });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext
): Promise<NextResponse> {
  const { id } = await context.params;
  try {
    const deletedId = await deleteItem(id);
    await notifyBoardUpdated(request, 'item:delete');
    return NextResponse.json({ deletedId }, { status: 200 });
  } catch (err) {
    return handleRouteError(err);
  }
}
