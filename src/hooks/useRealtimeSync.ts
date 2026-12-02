'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PusherClient, { type PresenceChannel } from 'pusher-js';
import {
  REALTIME_CHANNEL,
  REALTIME_EVENTS,
  type BoardUpdatedEvent,
  type LocalDragBroadcastPayload,
  type PresenceUser,
  type RemoteDragEndEvent,
  type RemoteDragState,
  type SyncConnectionMode,
} from '@/types/realtime';

const USER_COLORS = [
  '#0284C7', // sky
  '#7C3AED', // violet
  '#DB2777', // pink
  '#EA580C', // orange
  '#059669', // emerald
  '#0891B2', // cyan
  '#D97706', // amber
  '#4F46E5', // indigo
];

const POLL_INTERVAL_MS = 2500;
const DRAG_BROADCAST_THROTTLE_MS = 65;
const REMOTE_DRAG_STALE_MS = 4000;

interface ClientIdentity {
  id: string;
  name: string;
  color: string;
}

function getOrCreateClientIdentity(): ClientIdentity {
  if (typeof window === 'undefined') {
    return { id: 'ssr-client', name: 'ผู้ใช้งาน', color: USER_COLORS[0] };
  }

  try {
    const raw = window.sessionStorage.getItem('timeline_realtime_identity');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ClientIdentity>;
      if (parsed.id && parsed.name && parsed.color) {
        return {
          id: parsed.id,
          name: parsed.name,
          color: parsed.color,
        };
      }
    }
  } catch {
    // ignore storage errors
  }

  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  const id = `u_${Date.now().toString(36)}_${rand.toLowerCase()}`;
  const color = USER_COLORS[Math.floor(Math.random() * USER_COLORS.length)];
  const identity: ClientIdentity = {
    id,
    name: `ผู้ใช้ #${rand}`,
    color,
  };

  try {
    window.sessionStorage.setItem(
      'timeline_realtime_identity',
      JSON.stringify(identity)
    );
  } catch {
    // ignore storage errors
  }

  return identity;
}

interface PresenceMemberRaw {
  id: string;
  info?: {
    name?: string;
    color?: string;
  };
}

interface PresenceMembersRaw {
  each?: (cb: (member: PresenceMemberRaw) => void) => void;
}

interface UseRealtimeSyncOptions {
  /** Active timeline board ID */
  boardId: string;
  /** Latest known board.updatedAt from the loaded board state */
  boardUpdatedAt: string | null;
  /** Pause incoming polling checks while the local user is dragging or editing */
  isPaused: boolean;
  /** Called when another client updated a board or the board list */
  onRemoteBoardUpdated: (event: BoardUpdatedEvent) => void;
}

export interface UseRealtimeSyncResult {
  clientId: string;
  connectionMode: SyncConnectionMode;
  onlineUsers: PresenceUser[];
  remoteDrags: RemoteDragState[];
  emitDragMove: (payload: LocalDragBroadcastPayload) => void;
  emitDragEnd: () => void;
}

export function useRealtimeSync({
  boardId,
  boardUpdatedAt,
  isPaused,
  onRemoteBoardUpdated,
}: UseRealtimeSyncOptions): UseRealtimeSyncResult {
  const identityRef = useRef<ClientIdentity | null>(null);
  if (identityRef.current === null && typeof window !== 'undefined') {
    identityRef.current = getOrCreateClientIdentity();
  }
  const clientId = identityRef.current?.id ?? 'ssr-client';

  const pusherKey = process.env.NEXT_PUBLIC_PUSHER_KEY?.trim() ?? '';
  const pusherCluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER?.trim() ?? '';
  const hasPusherEnv = Boolean(pusherKey && pusherCluster);

  const [connectionMode, setConnectionMode] = useState<SyncConnectionMode>(
    hasPusherEnv ? 'connecting' : 'polling'
  );
  const [onlineUsers, setOnlineUsers] = useState<PresenceUser[]>([]);
  const [remoteDragMap, setRemoteDragMap] = useState<
    Record<string, RemoteDragState>
  >({});

  const channelRef = useRef<PresenceChannel | null>(null);
  const lastDragSentAtRef = useRef<number>(0);
  const boardIdRef = useRef<string>(boardId);
  const lastKnownUpdatedAtRef = useRef<string | null>(boardUpdatedAt);
  const isPausedRef = useRef<boolean>(isPaused);
  const onRemoteUpdatedRef = useRef(onRemoteBoardUpdated);
  const clientEventsDisabledRef = useRef<boolean>(false);

  useEffect(() => {
    boardIdRef.current = boardId;
  }, [boardId]);

  useEffect(() => {
    lastKnownUpdatedAtRef.current = boardUpdatedAt;
  }, [boardUpdatedAt]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    onRemoteUpdatedRef.current = onRemoteBoardUpdated;
  }, [onRemoteBoardUpdated]);

  // Pusher presence connection (when NEXT_PUBLIC_PUSHER_KEY & CLUSTER are set)
  useEffect(() => {
    if (!hasPusherEnv) {
      setConnectionMode('polling');
      return;
    }

    const identity = getOrCreateClientIdentity();
    identityRef.current = identity;

    let disposed = false;
    let wasDisconnected = false;

    const pusher = new PusherClient(pusherKey, {
      cluster: pusherCluster,
      forceTLS: true,
      channelAuthorization: {
        endpoint: '/api/realtime/auth',
        transport: 'ajax',
        headers: {
          'x-client-id': identity.id,
          'x-client-name': encodeURIComponent(identity.name),
          'x-client-color': identity.color,
        },
      },
    });

    const syncMembersList = (members: PresenceMembersRaw | undefined) => {
      if (!members?.each) return;
      const list: PresenceUser[] = [];
      members.each((m) => {
        list.push({
          id: m.id,
          name: m.info?.name || 'ผู้ใช้งาน',
          color: m.info?.color || USER_COLORS[0],
        });
      });
      setOnlineUsers(list);
    };

    pusher.connection.bind(
      'state_change',
      (states: { previous: string; current: string }) => {
        if (disposed) return;
        if (
          states.current === 'unavailable' ||
          states.current === 'failed' ||
          states.current === 'disconnected'
        ) {
          wasDisconnected = true;
          setConnectionMode('polling');
        } else if (states.current === 'connected') {
          if (wasDisconnected) {
            wasDisconnected = false;
            // Re-sync board in case updates happened while offline
            onRemoteUpdatedRef.current({
              clientId: null,
              reason: 'reconnect',
              updatedAt: new Date().toISOString(),
            });
          }
        }
      }
    );

    const channel = pusher.subscribe(REALTIME_CHANNEL) as PresenceChannel;
    channelRef.current = channel;

    channel.bind('pusher:subscription_succeeded', (members: PresenceMembersRaw) => {
      if (disposed) return;
      setConnectionMode('pusher');
      syncMembersList(members);
    });

    channel.bind('pusher:subscription_error', () => {
      if (disposed) return;
      setConnectionMode('polling');
    });

    channel.bind('pusher:member_added', (member: PresenceMemberRaw) => {
      if (disposed) return;
      setOnlineUsers((prev) => {
        if (prev.some((u) => u.id === member.id)) return prev;
        return [
          ...prev,
          {
            id: member.id,
            name: member.info?.name || 'ผู้ใช้งาน',
            color: member.info?.color || USER_COLORS[0],
          },
        ];
      });
    });

    channel.bind('pusher:member_removed', (member: PresenceMemberRaw) => {
      if (disposed) return;
      setOnlineUsers((prev) => prev.filter((u) => u.id !== member.id));
      setRemoteDragMap((prev) => {
        if (!prev[member.id]) return prev;
        const next = { ...prev };
        delete next[member.id];
        return next;
      });
    });

    channel.bind(
      REALTIME_EVENTS.BOARD_UPDATED,
      (payload: BoardUpdatedEvent) => {
        if (disposed) return;
        if (payload?.clientId && payload.clientId === identity.id) {
          return;
        }
        // Clear remote drag ghost from the user who just finished dropping
        if (payload?.clientId) {
          setRemoteDragMap((prev) => {
            if (!prev[payload.clientId!]) return prev;
            const next = { ...prev };
            delete next[payload.clientId!];
            return next;
          });
        }
        onRemoteUpdatedRef.current(payload);
      }
    );

    channel.bind(
      REALTIME_EVENTS.CLIENT_DRAG_MOVE,
      (payload: RemoteDragState) => {
        if (disposed || !payload?.clientId) return;
        if (payload.clientId === identity.id) return;
        setRemoteDragMap((prev) => ({
          ...prev,
          [payload.clientId]: {
            ...payload,
            updatedAt: Date.now(),
          },
        }));
      }
    );

    channel.bind(
      REALTIME_EVENTS.CLIENT_DRAG_END,
      (payload: RemoteDragEndEvent) => {
        if (disposed || !payload?.clientId) return;
        setRemoteDragMap((prev) => {
          if (!prev[payload.clientId]) return prev;
          const next = { ...prev };
          delete next[payload.clientId];
          return next;
        });
      }
    );

    return () => {
      disposed = true;
      channelRef.current = null;
      try {
        channel.unbind_all();
        pusher.unsubscribe(REALTIME_CHANNEL);
        pusher.disconnect();
      } catch {
        // ignore cleanup errors
      }
    };
  }, [hasPusherEnv, pusherKey, pusherCluster]);

  // Prune stale remote drag ghosts only while at least one remote drag is active
  const hasRemoteDrags = Object.keys(remoteDragMap).length > 0;
  useEffect(() => {
    if (!hasRemoteDrags) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setRemoteDragMap((prev) => {
        let changed = false;
        const next: Record<string, RemoteDragState> = {};
        for (const [id, state] of Object.entries(prev)) {
          if (now - state.updatedAt < REMOTE_DRAG_STALE_MS) {
            next[id] = state;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasRemoteDrags]);

  // Lightweight Smart Polling fallback (active when Pusher is not connected)
  const checkVersionOnce = useCallback(async () => {
    if (document.visibilityState !== 'visible' || isPausedRef.current) return;
    const activeBoardId = boardIdRef.current;
    try {
      const res = await fetch(
        `/api/board/version?boardId=${encodeURIComponent(activeBoardId)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = (await res.json()) as { updatedAt?: string };
      if (!data.updatedAt) return;
      const known = lastKnownUpdatedAtRef.current;
      if (known && data.updatedAt !== known && boardIdRef.current === activeBoardId) {
        onRemoteUpdatedRef.current({
          clientId: null,
          boardId: activeBoardId,
          reason: 'poll',
          updatedAt: data.updatedAt,
        });
      }
    } catch {
      // ignore transient polling errors
    }
  }, []);

  useEffect(() => {
    if (connectionMode !== 'polling') return;
    const timer = window.setInterval(() => {
      void checkVersionOnce();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [connectionMode, checkVersionOnce]);

  // Also check for updates when user switches back to this browser tab
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkVersionOnce();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [checkVersionOnce]);

  const emitDragMove = useCallback((payload: LocalDragBroadcastPayload) => {
    const channel = channelRef.current;
    const identity = identityRef.current;
    if (!channel || !identity || clientEventsDisabledRef.current) return;

    const now = Date.now();
    if (now - lastDragSentAtRef.current < DRAG_BROADCAST_THROTTLE_MS) return;
    lastDragSentAtRef.current = now;

    const eventData: RemoteDragState = {
      ...payload,
      boardId: payload.boardId ?? boardIdRef.current,
      clientId: identity.id,
      userName: identity.name,
      userColor: identity.color,
      updatedAt: now,
    };

    try {
      channel.trigger(REALTIME_EVENTS.CLIENT_DRAG_MOVE, eventData);
    } catch {
      // Client events may not be enabled in Pusher dashboard; fail silently
      clientEventsDisabledRef.current = true;
    }
  }, []);

  const emitDragEnd = useCallback(() => {
    const channel = channelRef.current;
    const identity = identityRef.current;
    if (!channel || !identity || clientEventsDisabledRef.current) return;

    lastDragSentAtRef.current = 0;
    try {
      channel.trigger(REALTIME_EVENTS.CLIENT_DRAG_END, {
        clientId: identity.id,
      } satisfies RemoteDragEndEvent);
    } catch {
      clientEventsDisabledRef.current = true;
    }
  }, []);

  const remoteDrags = useMemo(
    () =>
      Object.values(remoteDragMap).filter(
        (drag) => !drag.boardId || drag.boardId === boardId
      ),
    [remoteDragMap, boardId]
  );

  return {
    clientId,
    connectionMode,
    onlineUsers,
    remoteDrags,
    emitDragMove,
    emitDragEnd,
  };
}
