import { NextResponse } from 'next/server';
import { getBoardResponse } from '@/lib/db';
import { buildTimelineExcel } from '@/lib/excel';
import { handleRouteError } from '@/lib/http';
import { readBoardIdFromRequest } from '@/lib/realtime-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const { searchParams } = new URL(request.url);
    const paperParam = searchParams.get('paper')?.toLowerCase();
    const paper: 'a3' | 'a4' = paperParam === 'a4' ? 'a4' : 'a3';
    const boardId = readBoardIdFromRequest(request);
    const filename =
      paper === 'a4'
        ? 'Timeline-Dashboard-A4.xlsx'
        : 'Timeline-Dashboard-A3.xlsx';

    const boardData = await getBoardResponse(boardId);
    const buffer = await buildTimelineExcel(boardData, { paper });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
