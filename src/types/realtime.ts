import type { ItemType, TextAlign } from './timeline';

export const REALTIME_CHANNEL = 'presence-timeline-board';

export const REALTIME_EVENTS = {
  BOARD_UPDATED: 'board-updated',
  CLIENT_DRAG_MOVE: 'client-drag-move',
  CLIENT_DRAG_END: 'client-drag-end',
} as const;

export type SyncConnectionMode = 'pusher' | 'polling' | 'connecting';

export interface PresenceUser {
  id: string;
  name: string;
  color: string;
}

export interface BoardUpdatedEvent {
  clientId: string | null;
  boardId?: string;
  reason: string;
  updatedAt: string;
}

export interface RemoteDragState {
  clientId: string;
  boardId?: string;
  userName: string;
  userColor: string;
  itemId: string;
  itemTitle: string;
  itemDateLabel: string;
  itemType: ItemType;
  itemCustomColor: string | null;
  itemTextAlign?: TextAlign;
  /** Horizontal position in % of the board canvas (0..100) */
  xPct: number;
  /** Vertical position in % of the board canvas (0..100) */
  yPct: number;
  targetProjectId?: string;
  targetMonth?: number;
  updatedAt: number;
}

export interface LocalDragBroadcastPayload {
  boardId?: string;
  itemId: string;
  itemTitle: string;
  itemDateLabel: string;
  itemType: ItemType;
  itemCustomColor: string | null;
  itemTextAlign?: TextAlign;
  xPct: number;
  yPct: number;
  targetProjectId?: string;
  targetMonth?: number;
}

export interface RemoteDragEndEvent {
  clientId: string;
}
