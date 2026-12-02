import { NextResponse } from 'next/server';
import { getPusherServer } from '@/lib/realtime-server';
import { REALTIME_CHANNEL } from '@/types/realtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SAFE_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function sanitizeClientId(raw: string | null): string {
  const cleaned = (raw ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (cleaned) return cleaned;
  return `guest-${Math.random().toString(36).slice(2, 10)}`;
}

function sanitizeDisplayName(raw: string | null): string {
  const decoded = raw ? decodeURIComponent(raw).trim() : '';
  if (!decoded) return 'ผู้ใช้งาน';
  return decoded.slice(0, 40);
}

function sanitizeColor(raw: string | null): string {
  const trimmed = (raw ?? '').trim();
  return SAFE_COLOR_RE.test(trimmed) ? trimmed : '#0284C7';
}

export async function POST(request: Request): Promise<NextResponse> {
  const pusher = getPusherServer();
  if (!pusher) {
    return NextResponse.json(
      { error: 'Realtime (Pusher) is not configured on this server.' },
      { status: 503 }
    );
  }

  let socketId = '';
  let channelName = '';

  const contentType = request.headers.get('content-type') ?? '';
  try {
    if (contentType.includes('application/json')) {
      const body = (await request.json()) as {
        socket_id?: string;
        channel_name?: string;
      };
      socketId = String(body.socket_id ?? '').trim();
      channelName = String(body.channel_name ?? '').trim();
    } else {
      const text = await request.text();
      const params = new URLSearchParams(text);
      socketId = (params.get('socket_id') ?? '').trim();
      channelName = (params.get('channel_name') ?? '').trim();
    }
  } catch {
    return NextResponse.json({ error: 'Invalid auth payload' }, { status: 400 });
  }

  if (!socketId || channelName !== REALTIME_CHANNEL) {
    return NextResponse.json(
      { error: 'Forbidden channel or missing socket_id' },
      { status: 403 }
    );
  }

  const userId = sanitizeClientId(request.headers.get('x-client-id'));
  const userName = sanitizeDisplayName(request.headers.get('x-client-name'));
  const userColor = sanitizeColor(request.headers.get('x-client-color'));

  const authResponse = pusher.authorizeChannel(socketId, channelName, {
    user_id: userId,
    user_info: {
      name: userName,
      color: userColor,
    },
  });

  return NextResponse.json(authResponse, { status: 200 });
}
