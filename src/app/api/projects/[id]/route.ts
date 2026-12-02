import { NextResponse } from 'next/server';
import { deleteProject, updateProject } from '@/lib/db';
import { errorResponse, handleRouteError, parseJsonBody } from '@/lib/http';
import { notifyBoardUpdated } from '@/lib/realtime-server';
import { validateUpdateProject } from '@/lib/validation';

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

  const validation = validateUpdateProject(parsed.body);
  if (!validation.ok) {
    return errorResponse(400, validation.error, validation.details);
  }

  try {
    const project = await updateProject(id, validation.data);
    await notifyBoardUpdated(request, 'project:update');
    return NextResponse.json({ project }, { status: 200 });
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
    const deletedId = await deleteProject(id);
    await notifyBoardUpdated(request, 'project:delete');
    return NextResponse.json({ deletedId }, { status: 200 });
  } catch (err) {
    return handleRouteError(err);
  }
}
