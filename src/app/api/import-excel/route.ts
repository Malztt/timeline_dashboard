import { NextResponse } from 'next/server';
import { replaceAllBoardData } from '@/lib/db';
import { parseTimelineExcel } from '@/lib/excel';
import { errorResponse, jsonWithBoardVersion } from '@/lib/http';
import { notifyBoardUpdated, readBoardIdFromRequest } from '@/lib/realtime-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

export async function POST(request: Request): Promise<NextResponse> {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return errorResponse(
      400,
      'Invalid multipart form data',
      'Upload an .xlsx file in the "file" field.'
    );
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return errorResponse(
      400,
      'Missing file',
      'Expected an uploaded .xlsx file under form field "file".'
    );
  }

  if (file.size === 0) {
    return errorResponse(400, 'Empty file', 'Uploaded file is empty.');
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return errorResponse(
      400,
      'File too large',
      'Maximum allowed file size is 15 MB.'
    );
  }

  const lowerName = file.name.toLowerCase();
  if (lowerName && !lowerName.endsWith('.xlsx')) {
    return errorResponse(
      400,
      'Unsupported file format',
      'Only .xlsx Excel workbooks are supported.'
    );
  }

  try {
    const boardId = readBoardIdFromRequest(request);
    const buffer = Buffer.from(await file.arrayBuffer());
    const parsed = await parseTimelineExcel(buffer);
    if (parsed.projects.length === 0) {
      return errorResponse(
        400,
        'No projects parsed',
        'Could not find any project blocks in column A of the uploaded workbook.'
      );
    }

    const boardData = await replaceAllBoardData(parsed, boardId);
    await notifyBoardUpdated(
      request,
      'board:import',
      boardData.board.updatedAt,
      boardData.board.id
    );
    return jsonWithBoardVersion(boardData, boardData.board.updatedAt, 200);
  } catch (err) {
    const details = err instanceof Error ? err.message : 'Failed to parse .xlsx file.';
    return errorResponse(400, 'Failed to import Excel file', details);
  }
}
