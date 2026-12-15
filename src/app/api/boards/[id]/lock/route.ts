import { NextResponse } from 'next/server';
import { lockBoard, unlockBoard } from '@/lib/db';
import {
  errorResponse,
  handleRouteError,
  jsonWithBoardVersion,
  parseJsonBody,
} from '@/lib/http';
import { notifyBoardUpdated } from '@/lib/realtime-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(
  request: Request,
  context: RouteContext
): Promise<NextResponse> {
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) return parsed.response;

  const { id } = await context.params;
  const boardId = id?.trim();
  if (!boardId) {
    return errorResponse(400, 'Invalid board id', 'Board id is required.');
  }

  const body = parsed.body as { action?: unknown; passcode?: unknown } | null;
  if (!body || typeof body !== 'object') {
    return errorResponse(400, 'Invalid request body', 'Expected JSON object.');
  }

  const action = body.action;
  if (action !== 'lock' && action !== 'unlock') {
    return errorResponse(
      400,
      'Invalid action',
      'action must be either "lock" or "unlock".'
    );
  }

  if (typeof body.passcode !== 'string') {
    return errorResponse(400, 'Invalid passcode', 'กรุณากรอกรหัสผ่าน');
  }

  const passcode = body.passcode.trim();
  if (passcode.length < 4 || passcode.length > 32) {
    return errorResponse(
      400,
      'Invalid passcode',
      'รหัสผ่านต้องมีความยาว 4–32 ตัวอักษร'
    );
  }

  try {
    const board =
      action === 'lock'
        ? await lockBoard(boardId, passcode)
        : await unlockBoard(boardId, passcode);

    await notifyBoardUpdated(
      request,
      action === 'lock' ? 'board:lock' : 'board:unlock',
      board.updatedAt,
      board.id
    );
    return jsonWithBoardVersion({ board }, board.updatedAt, 200);
  } catch (err) {
    return handleRouteError(err);
  }
}
