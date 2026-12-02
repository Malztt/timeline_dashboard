import { NextResponse } from 'next/server';
import { createProject } from '@/lib/db';
import { errorResponse, handleRouteError, parseJsonBody } from '@/lib/http';
import { notifyBoardUpdated } from '@/lib/realtime-server';
import { validateCreateProject } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) return parsed.response;

  const validation = validateCreateProject(parsed.body);
  if (!validation.ok) {
    return errorResponse(400, validation.error, validation.details);
  }

  try {
    const project = await createProject(validation.data);
    await notifyBoardUpdated(request, 'project:create');
    return NextResponse.json({ project }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
