import { NextResponse } from 'next/server';
import {
  getBoardResponse,
  replaceAllBoardData,
  updateBoardSettings,
} from '@/lib/db';
import {
  errorResponse,
  handleRouteError,
  jsonWithBoardVersion,
  parseJsonBody,
} from '@/lib/http';
import { notifyBoardUpdated, readBoardIdFromRequest } from '@/lib/realtime-server';
import type { ReplaceBoardInput } from '@/lib/repo-types';
import { validateUpdateBoard } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const boardId = readBoardIdFromRequest(request);
    const data = await getBoardResponse(boardId);
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function PATCH(request: Request): Promise<NextResponse> {
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) return parsed.response;

  const validation = validateUpdateBoard(parsed.body);
  if (!validation.ok) {
    return errorResponse(400, validation.error, validation.details);
  }

  try {
    const boardId = readBoardIdFromRequest(request);
    const board = await updateBoardSettings(validation.data, boardId);
    await notifyBoardUpdated(request, 'board:update', board.updatedAt, board.id);
    return jsonWithBoardVersion({ board }, board.updatedAt, 200);
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function PUT(request: Request): Promise<NextResponse> {
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) return parsed.response;

  const body = parsed.body as Partial<ReplaceBoardInput> | null;
  if (
    !body ||
    typeof body !== 'object' ||
    !body.board ||
    typeof body.board !== 'object' ||
    !Array.isArray(body.board.months) ||
    !Array.isArray(body.projects)
  ) {
    return errorResponse(
      400,
      'Invalid board snapshot',
      'Request body must contain board (with months array) and projects array.'
    );
  }

  try {
    const boardId = readBoardIdFromRequest(request);
    const data = await replaceAllBoardData(body as ReplaceBoardInput, boardId);
    await notifyBoardUpdated(
      request,
      'board:restore',
      data.board.updatedAt,
      data.board.id
    );
    return jsonWithBoardVersion(data, data.board.updatedAt, 200);
  } catch (err) {
    return handleRouteError(err);
  }
}
