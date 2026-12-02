import Pusher from 'pusher';
import {
  REALTIME_CHANNEL,
  REALTIME_EVENTS,
  type BoardUpdatedEvent,
} from '@/types/realtime';

const globalForPusher = globalThis as unknown as {
  __timelinePusherServer?: Pusher | null;
};

function readPusherConfig(): {
  appId: string;
  key: string;
  secret: string;
  cluster: string;
} | null {
  const appId = process.env.PUSHER_APP_ID?.trim();
  const key = (process.env.PUSHER_KEY ?? process.env.NEXT_PUBLIC_PUSHER_KEY)?.trim();
  const secret = process.env.PUSHER_SECRET?.trim();
  const cluster = (
    process.env.PUSHER_CLUSTER ?? process.env.NEXT_PUBLIC_PUSHER_CLUSTER
  )?.trim();

  if (!appId || !key || !secret || !cluster) {
    return null;
  }

  return { appId, key, secret, cluster };
}

export function isPusherServerConfigured(): boolean {
  return readPusherConfig() !== null;
}

export function getPusherServer(): Pusher | null {
  if (globalForPusher.__timelinePusherServer !== undefined) {
    return globalForPusher.__timelinePusherServer;
  }

  const config = readPusherConfig();
  if (!config) {
    globalForPusher.__timelinePusherServer = null;
    return null;
  }

  const instance = new Pusher({
    appId: config.appId,
    key: config.key,
    secret: config.secret,
    cluster: config.cluster,
    useTLS: true,
  });

  globalForPusher.__timelinePusherServer = instance;
  return instance;
}

export function readBoardIdFromRequest(request: Request | null): string | undefined {
  if (!request) return undefined;
  const headerVal = request.headers.get('x-board-id')?.trim();
  if (headerVal) return headerVal;
  try {
    const url = new URL(request.url);
    const param = url.searchParams.get('boardId')?.trim();
    if (param) return param;
  } catch {
    // ignore URL parse error
  }
  return undefined;
}

/**
 * Broadcasts a board-updated signal to all connected clients via Pusher.
 * Awaited with a short timeout so Vercel Serverless functions finish sending
 * before freezing, while never throwing or failing the underlying API mutation.
 */
export async function notifyBoardUpdated(
  request: Request | null,
  reason: string,
  updatedAt?: string,
  boardId?: string
): Promise<void> {
  const pusher = getPusherServer();
  if (!pusher) return;

  const clientId = request?.headers.get('x-client-id')?.trim() || null;
  const resolvedBoardId = boardId ?? readBoardIdFromRequest(request) ?? 'default';
  const payload: BoardUpdatedEvent = {
    clientId,
    boardId: resolvedBoardId,
    reason,
    updatedAt: updatedAt ?? new Date().toISOString(),
  };

  try {
    await Promise.race([
      pusher.trigger(REALTIME_CHANNEL, REALTIME_EVENTS.BOARD_UPDATED, payload),
      new Promise<void>((resolve) => setTimeout(resolve, 2500)),
    ]);
  } catch (err) {
    console.error('[realtime] Failed to broadcast board-updated event:', err);
  }
}
