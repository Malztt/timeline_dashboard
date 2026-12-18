'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FolderPlus,
  RefreshCw,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_BOARD_ID,
  type BoardResponse,
  type BoardSettings,
  type BoardSummary,
  type ItemType,
  type ProjectWithItems,
  type TextAlign,
  type TimelineItem,
  type VerticalAlign,
} from '@/types/timeline';
import type { BoardUpdatedEvent } from '@/types/realtime';
import { BatchItemModal } from '@/components/BatchItemModal';
import { BoardLockModal } from '@/components/BoardLockModal';
import {
  CreateBoardModal,
  type CreateBoardMode,
} from '@/components/CreateBoardModal';
import { ItemModal, type ItemFormPayload } from '@/components/ItemModal';
import { ProjectModal } from '@/components/ProjectModal';
import { sortProjectItemsUnified } from '@/components/ProjectRow';
import {
  TimelineBoard,
  type MoveItemRequest,
} from '@/components/TimelineBoard';
import { TimelineHub } from '@/components/TimelineHub';
import { TimelineTabsBar } from '@/components/TimelineTabsBar';
import { Toolbar, type ViewMode } from '@/components/Toolbar';
import {
  DEFAULT_BOARD_ZOOM,
  clampBoardZoom,
  type ColumnWidthMode,
  type PaperSize,
  type PrintLayoutMode,
} from '@/components/ui-utils';
import { exportSheetsToPdf } from '@/lib/pdf-client';
import {
  normalizeBoardFontId,
  normalizeBoardFontScale,
  type BoardFontId,
} from '@/lib/fonts';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';

type AppView = 'hub' | 'board';

interface ToastMessage {
  id: number;
  kind: 'success' | 'error';
  text: string;
}

type ConfirmDialogState =
  | null
  | {
      title: string;
      description: string;
      confirmLabel: string;
      danger?: boolean;
      onConfirm: () => Promise<void>;
    };

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string; details?: string };
    if (data?.error) {
      return data.details ? `${data.error} (${data.details})` : data.error;
    }
  } catch {
    // ignore JSON parse failure
  }
  return fallback;
}

/**
 * Pure helper to apply an optimistic drag/drop move or span resize
 * to the projects array before the API responds.
 */
function applyOptimisticMove(
  projects: ProjectWithItems[],
  req: MoveItemRequest
): ProjectWithItems[] {
  let movedItem: TimelineItem | null = null;
  for (const p of projects) {
    const found = p.items.find((i) => i.id === req.itemId);
    if (found) {
      movedItem = found;
      break;
    }
  }
  if (!movedItem) return projects;

  const nextType: ItemType =
    req.targetEndMonth > req.targetStartMonth && movedItem.type === 'normal'
      ? 'range'
      : req.targetEndMonth === req.targetStartMonth && movedItem.type === 'range'
        ? 'normal'
        : movedItem.type;

  const updatedItem: TimelineItem = {
    ...movedItem,
    projectId: req.targetProjectId,
    startMonth: req.targetStartMonth,
    endMonth: req.targetEndMonth,
    type: nextType,
  };

  return projects.map((project) => {
    const withoutMoved = project.items.filter((i) => i.id !== req.itemId);

    if (project.id !== req.targetProjectId) {
      if (project.id === movedItem!.projectId) {
        return {
          ...project,
          items: sortProjectItemsUnified(withoutMoved).map((item, idx) => ({
            ...item,
            sortOrder: idx,
          })),
        };
      }
      return project;
    }

    const orderedTarget = sortProjectItemsUnified(withoutMoved);
    const insertAt =
      req.targetIndex !== undefined
        ? Math.max(0, Math.min(orderedTarget.length, req.targetIndex))
        : orderedTarget.length;

    orderedTarget.splice(insertAt, 0, updatedItem);
    const reindexedTarget = orderedTarget.map((item, idx) => ({
      ...item,
      sortOrder: idx,
    }));

    return {
      ...project,
      items: reindexedTarget,
    };
  });
}

export default function TimelineDashboardPage() {
  // Navigation view: Landing Page Hub ('/') vs Table View ('/?board=<id>')
  const [view, setView] = useState<AppView>('hub');
  const [hubLoading, setHubLoading] = useState(true);

  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [activeBoardId, setActiveBoardId] = useState<string>(DEFAULT_BOARD_ID);
  const [tabBusy, setTabBusy] = useState(false);
  const [board, setBoard] = useState<BoardSettings | null>(null);
  const [projects, setProjects] = useState<ProjectWithItems[]>([]);
  const [loading, setLoading] = useState(false);
  const [switchingBoard, setSwitchingBoard] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // View & Print state (100% = Fit Screen, default 140% = Wide Horizontal Scroll)
  const [viewMode, setViewMode] = useState<ViewMode>('edit');
  const [zoomPercent, setZoomPercent] = useState<number>(DEFAULT_BOARD_ZOOM);
  const [columnWidthMode, setColumnWidthMode] = useState<ColumnWidthMode>('auto');

  const handleZoomPercentChange = useCallback(
    (next: number | ((prev: number) => number)) => {
      setZoomPercent((prev) => {
        const resolved = clampBoardZoom(
          typeof next === 'function' ? next(prev) : next
        );
        try {
          window.localStorage.setItem('timeline_board_zoom_v2', String(resolved));
        } catch {
          // ignore storage errors
        }
        return resolved;
      });
    },
    []
  );

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('timeline_board_zoom_v2');
      if (saved) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed)) {
          setZoomPercent(clampBoardZoom(parsed));
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);
  const [paperSize, setPaperSize] = useState<PaperSize>('a3');
  const [printLayoutMode, setPrintLayoutMode] = useState<PrintLayoutMode>('fit1');
  const [fitScale, setFitScale] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [isPrinting, setIsPrinting] = useState(false);

  const handleFitMetricsChange = useCallback(
    ({ fitScale: nextScale, pageCount: nextPages }: { fitScale: number; pageCount: number }) => {
      setFitScale(nextScale);
      setPageCount(nextPages);
    },
    []
  );

  // Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');

  // Modals & busy flags
  const [createBoardModalOpen, setCreateBoardModalOpen] = useState(false);
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectWithItems | null>(null);
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<TimelineItem | null>(null);
  const [defaultItemProjectId, setDefaultItemProjectId] = useState('');
  const [defaultItemMonth, setDefaultItemMonth] = useState(1);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchProjectId, setBatchProjectId] = useState('');
  const [lockModalOpen, setLockModalOpen] = useState(false);
  const [lockBusy, setLockBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [copiedItem, setCopiedItem] = useState<TimelineItem | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const exportTargetsGetterRef = useRef<() => HTMLElement[]>(() => []);
  const registerExportTargets = useCallback((getter: () => HTMLElement[]) => {
    exportTargetsGetterRef.current = getter;
  }, []);

  // Toast notifications
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((kind: 'success' | 'error', text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, kind, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  // Stable refs for mutation callbacks and realtime guards
  const viewRef = useRef<AppView>('hub');
  const activeBoardIdRef = useRef<string>(DEFAULT_BOARD_ID);
  const boardRef = useRef<BoardSettings | null>(null);
  const projectsRef = useRef<ProjectWithItems[]>([]);
  const boardsRef = useRef<BoardSummary[]>([]);
  const copiedItemRef = useRef<TimelineItem | null>(null);
  const projectFilterRef = useRef<string>('all');

  const isLocalDraggingRef = useRef(false);
  const inFlightMutationsRef = useRef(0);
  const pendingRemoteRefreshRef = useRef(false);
  const clientIdRef = useRef<string>('');
  const refreshInProgressRef = useRef(false);
  const fontScaleDebounceRef = useRef<number | null>(null);
  const pendingFontPatchRef = useRef<{
    fontScale?: number;
    projectFontScale?: number;
    headerFontScale?: number;
  }>({});

  // Undo / Redo history stacks (per active board)
  const undoStackRef = useRef<Array<{ board: BoardSettings; projects: ProjectWithItems[] }>>([]);
  const redoStackRef = useRef<Array<{ board: BoardSettings; projects: ProjectWithItems[] }>>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [undoRedoBusy, setUndoRedoBusy] = useState(false);
  const undoRedoBusyRef = useRef(false);
  const stickyChromeRef = useRef<HTMLDivElement | null>(null);
  const [stickyChromeHeight, setStickyChromeHeight] = useState(0);

  useEffect(() => {
    const el = stickyChromeRef.current;
    if (!el || view !== 'board') return;
    const measure = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      setStickyChromeHeight((prev) => (prev === h ? prev : h));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [view, board?.id, board?.isLocked, viewMode, copiedItem]);

  const syncHistoryFlags = useCallback(() => {
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(redoStackRef.current.length > 0);
  }, []);

  const clearHistory = useCallback(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const cloneSnapshot = (
    b: BoardSettings,
    p: ProjectWithItems[]
  ): { board: BoardSettings; projects: ProjectWithItems[] } => ({
    board: {
      ...b,
      months: [...b.months],
      notes: [...b.notes],
      pageBreaks: [...(b.pageBreaks ?? [])],
      titleBox: { ...b.titleBox },
    },
    projects: p.map((proj) => ({
      ...proj,
      items: proj.items.map((item) => ({ ...item })),
    })),
  });

  const pushUndoSnapshot = useCallback(() => {
    const currentBoard = boardRef.current;
    if (!currentBoard) return;
    const snap = cloneSnapshot(currentBoard, projectsRef.current);
    undoStackRef.current = [...undoStackRef.current.slice(-39), snap];
    redoStackRef.current = [];
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  useEffect(() => {
    clearHistory();
  }, [activeBoardId, clearHistory]);

  const clearPendingFontScaleTimer = useCallback(() => {
    if (fontScaleDebounceRef.current !== null) {
      window.clearTimeout(fontScaleDebounceRef.current);
      fontScaleDebounceRef.current = null;
    }
    pendingFontPatchRef.current = {};
  }, []);

  useEffect(() => {
    return () => {
      clearPendingFontScaleTimer();
    };
  }, [clearPendingFontScaleTimer]);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  useEffect(() => {
    boardRef.current = board;
  }, [board]);

  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);

  useEffect(() => {
    boardsRef.current = boards;
  }, [boards]);

  useEffect(() => {
    copiedItemRef.current = copiedItem;
  }, [copiedItem]);

  useEffect(() => {
    projectFilterRef.current = projectFilter;
  }, [projectFilter]);

  /**
   * Updates the browser URL for Hub ('/') or Table ('/?board=<id>').
   * Always retains '?board=default' in Table View so reload stays in the table.
   */
  const syncUrl = useCallback(
    (target: { view: 'hub' } | { view: 'board'; boardId: string }, mode: 'push' | 'replace' = 'push') => {
      if (typeof window === 'undefined') return;
      try {
        const url = new URL(window.location.href);
        if (target.view === 'hub') {
          url.searchParams.delete('board');
        } else {
          url.searchParams.set('board', target.boardId);
        }
        const nextHref = url.toString();
        if (nextHref === window.location.href) return;
        if (mode === 'push') {
          window.history.pushState(target, '', nextHref);
        } else {
          window.history.replaceState(target, '', nextHref);
        }
      } catch {
        // ignore history errors
      }
    },
    []
  );

  const fetchBoardsList = useCallback(async (showSpinner = false): Promise<BoardSummary[]> => {
    if (showSpinner) setHubLoading(true);
    try {
      const res = await fetch('/api/boards', { cache: 'no-store' });
      if (!res.ok) return [];
      const data = (await res.json()) as { boards: BoardSummary[] };
      const list = Array.isArray(data.boards) ? data.boards : [];
      setBoards(list);
      return list;
    } catch {
      return [];
    } finally {
      if (showSpinner) setHubLoading(false);
    }
  }, []);

  const fetchBoard = useCallback(
    async (
      requestedBoardId?: string,
      options?: { isSwitch?: boolean; urlMode?: 'push' | 'replace' | 'none' }
    ) => {
      const targetId = requestedBoardId ?? activeBoardIdRef.current;
      const isSwitch = Boolean(options?.isSwitch && boardRef.current !== null);
      if (isSwitch) {
        setSwitchingBoard(true);
      } else {
        setLoading(true);
      }
      setLoadError(null);
      try {
        const [boardRes, boardsList] = await Promise.all([
          fetch(`/api/board?boardId=${encodeURIComponent(targetId)}`, {
            cache: 'no-store',
          }),
          fetchBoardsList(false),
        ]);
        if (!boardRes.ok) {
          throw new Error(
            await readErrorMessage(boardRes, 'ไม่สามารถโหลดข้อมูลตารางได้')
          );
        }
        const data = (await boardRes.json()) as BoardResponse;
        const resolvedId = data.board.id || targetId;
        activeBoardIdRef.current = resolvedId;
        setActiveBoardId(resolvedId);
        setBoard(data.board);
        setProjects(data.projects);
        if (options?.urlMode !== 'none') {
          syncUrl(
            { view: 'board', boardId: resolvedId },
            options?.urlMode ?? 'replace'
          );
        }
        if (boardsList.length === 0) {
          const nonEmptyMonths = data.board.months
            .map((m) => m.trim())
            .filter(Boolean);
          const monthRange =
            nonEmptyMonths.length === 0
              ? ''
              : nonEmptyMonths.length === 1
                ? nonEmptyMonths[0]
                : `${nonEmptyMonths[0]} – ${nonEmptyMonths[nonEmptyMonths.length - 1]}`;
          setBoards([
            {
              id: resolvedId,
              tabName: data.board.tabName || 'Timeline หลัก',
              title: data.board.title,
              sortOrder: 0,
              updatedAt: data.board.updatedAt,
              projectCount: data.projects.length,
              itemCount: data.projects.reduce((sum, p) => sum + p.items.length, 0),
              previewColors: data.projects
                .map((p) => p.color)
                .filter(Boolean)
                .slice(0, 6),
              monthRange,
              isLocked: Boolean(data.board.isLocked),
            },
          ]);
        }
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการโหลดข้อมูล'
        );
      } finally {
        setLoading(false);
        setSwitchingBoard(false);
      }
    },
    [fetchBoardsList, syncUrl]
  );

  // Initial route hydration: '/' -> Hub View; '/?board=<id>' -> Table View
  useEffect(() => {
    const params =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search)
        : null;
    const fromUrl = params?.get('board')?.trim();
    if (fromUrl) {
      viewRef.current = 'board';
      setView('board');
      setHubLoading(false);
      activeBoardIdRef.current = fromUrl;
      setActiveBoardId(fromUrl);
      void fetchBoard(fromUrl, { isSwitch: false, urlMode: 'replace' });
    } else {
      viewRef.current = 'hub';
      setView('hub');
      void fetchBoardsList(true);
    }
  }, [fetchBoard, fetchBoardsList]);

  // Browser Back / Forward navigation between Hub ('/') and Table ('/?board=<id>')
  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('board')?.trim();
      if (fromUrl) {
        const wasInBoard = viewRef.current === 'board' && boardRef.current !== null;
        viewRef.current = 'board';
        setView('board');
        setSearchQuery('');
        setProjectFilter('all');
        setCopiedItem(null);
        activeBoardIdRef.current = fromUrl;
        setActiveBoardId(fromUrl);
        void fetchBoard(fromUrl, { isSwitch: wasInBoard, urlMode: 'none' });
      } else {
        viewRef.current = 'hub';
        setView('hub');
        setViewMode('edit');
        setCopiedItem(null);
        void fetchBoardsList(false);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [fetchBoard, fetchBoardsList]);

  // Refresh Hub cards when browser tab regains focus while in Hub View
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && viewRef.current === 'hub') {
        void fetchBoardsList(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [fetchBoardsList]);

  const refreshBoardSilently = useCallback(async (targetBoardId?: string) => {
    if (viewRef.current !== 'board') return;
    const idToFetch = targetBoardId ?? activeBoardIdRef.current;
    if (refreshInProgressRef.current) {
      pendingRemoteRefreshRef.current = true;
      return;
    }
    refreshInProgressRef.current = true;
    try {
      const res = await fetch(
        `/api/board?boardId=${encodeURIComponent(idToFetch)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = (await res.json()) as BoardResponse;
      if (idToFetch !== activeBoardIdRef.current || viewRef.current !== 'board') return;
      if (!isLocalDraggingRef.current && inFlightMutationsRef.current === 0) {
        setBoard(data.board);
        setProjects(data.projects);
        setBoards((prev) =>
          prev.map((b) =>
            b.id === data.board.id
              ? { ...b, isLocked: Boolean(data.board.isLocked) }
              : b
          )
        );
      } else {
        pendingRemoteRefreshRef.current = true;
      }
    } catch {
      // ignore transient sync network errors
    } finally {
      refreshInProgressRef.current = false;
    }
  }, []);

  const flushPendingRemoteRefresh = useCallback(() => {
    if (
      viewRef.current === 'board' &&
      pendingRemoteRefreshRef.current &&
      !isLocalDraggingRef.current &&
      inFlightMutationsRef.current === 0
    ) {
      pendingRemoteRefreshRef.current = false;
      void refreshBoardSilently();
    }
  }, [refreshBoardSilently]);

  const handleRemoteBoardUpdated = useCallback(
    (event: BoardUpdatedEvent) => {
      if (
        event.reason.startsWith('boards:') ||
        event.reason === 'board:lock' ||
        event.reason === 'board:unlock'
      ) {
        void fetchBoardsList(false).then((nextList) => {
          if (
            viewRef.current === 'board' &&
            event.reason === 'boards:delete' &&
            event.boardId === activeBoardIdRef.current &&
            nextList.length > 0
          ) {
            const fallbackId = nextList[0].id;
            activeBoardIdRef.current = fallbackId;
            setActiveBoardId(fallbackId);
            syncUrl({ view: 'board', boardId: fallbackId }, 'replace');
            void refreshBoardSilently(fallbackId);
          }
        });
        if (
          event.reason.startsWith('boards:') &&
          (viewRef.current !== 'board' ||
            event.reason !== 'boards:rename' ||
            event.boardId !== activeBoardIdRef.current)
        ) {
          return;
        }
      }

      if (viewRef.current !== 'board') return;
      if (event.boardId && event.boardId !== activeBoardIdRef.current) return;

      if (isLocalDraggingRef.current || inFlightMutationsRef.current > 0) {
        pendingRemoteRefreshRef.current = true;
        return;
      }
      void refreshBoardSilently();
    },
    [fetchBoardsList, refreshBoardSilently, syncUrl]
  );

  const isRealtimePaused =
    view !== 'board' ||
    loading ||
    switchingBoard ||
    Boolean(loadError) ||
    itemModalOpen ||
    projectModalOpen ||
    createBoardModalOpen ||
    Boolean(confirmDialog) ||
    tabBusy;

  const {
    clientId,
    connectionMode: syncMode,
    onlineUsers,
    remoteDrags,
    emitDragMove,
    emitDragEnd,
  } = useRealtimeSync({
    boardId: activeBoardId,
    boardUpdatedAt: board?.updatedAt ?? null,
    isPaused: isRealtimePaused,
    onRemoteBoardUpdated: handleRemoteBoardUpdated,
  });

  useEffect(() => {
    clientIdRef.current = clientId;
  }, [clientId]);

  const handleLocalDragStateChange = useCallback(
    (isDragging: boolean) => {
      isLocalDraggingRef.current = isDragging;
      if (!isDragging) {
        flushPendingRemoteRefresh();
      }
    },
    [flushPendingRemoteRefresh]
  );

  /**
   * Wrapper for mutating API calls:
   * - Attaches x-client-id + x-board-id
   * - Reads x-board-updated-at response header to immediately sync local board.updatedAt
   *   and eliminate self-echo polling reloads!
   */
  const apiFetch = useCallback(
    async (input: string, init: RequestInit = {}): Promise<Response> => {
      const headers = new Headers(init.headers);
      const sentBoardId = headers.get('x-board-id') ?? activeBoardIdRef.current;
      if (clientIdRef.current) {
        headers.set('x-client-id', clientIdRef.current);
      }
      if (sentBoardId && !headers.has('x-board-id')) {
        headers.set('x-board-id', sentBoardId);
      }
      inFlightMutationsRef.current += 1;
      try {
        const res = await fetch(input, { ...init, headers });
        const nextUpdatedAt = res.headers.get('x-board-updated-at');
        if (nextUpdatedAt && sentBoardId === activeBoardIdRef.current) {
          setBoard((prev) =>
            prev && prev.id === sentBoardId
              ? { ...prev, updatedAt: nextUpdatedAt }
              : prev
          );
        }
        return res;
      } finally {
        inFlightMutationsRef.current = Math.max(
          0,
          inFlightMutationsRef.current - 1
        );
        if (inFlightMutationsRef.current === 0) {
          flushPendingRemoteRefresh();
        }
      }
    },
    [flushPendingRemoteRefresh]
  );

  // Navigation Handlers (Hub <-> Table & Tab Switching)
  const handleGoHome = useCallback(() => {
    clearPendingFontScaleTimer();
    viewRef.current = 'hub';
    setView('hub');
    setViewMode('edit');
    setCopiedItem(null);
    syncUrl({ view: 'hub' }, 'push');
    void fetchBoardsList(false);
  }, [clearPendingFontScaleTimer, fetchBoardsList, syncUrl]);

  const handleOpenBoardFromHub = useCallback(
    async (boardId: string) => {
      clearPendingFontScaleTimer();
      viewRef.current = 'board';
      setView('board');
      setViewMode('edit');
      setSearchQuery('');
      setProjectFilter('all');
      setCopiedItem(null);
      activeBoardIdRef.current = boardId;
      setActiveBoardId(boardId);
      syncUrl({ view: 'board', boardId }, 'push');
      const alreadyLoaded = boardRef.current !== null;
      await fetchBoard(boardId, { isSwitch: alreadyLoaded, urlMode: 'none' });
    },
    [clearPendingFontScaleTimer, fetchBoard, syncUrl]
  );

  const handleSelectBoard = useCallback(
    async (nextBoardId: string) => {
      if (nextBoardId === activeBoardIdRef.current && viewRef.current === 'board') {
        return;
      }
      clearPendingFontScaleTimer();
      setSearchQuery('');
      setProjectFilter('all');
      setCopiedItem(null);
      activeBoardIdRef.current = nextBoardId;
      setActiveBoardId(nextBoardId);
      syncUrl({ view: 'board', boardId: nextBoardId }, 'push');
      await fetchBoard(nextBoardId, { isSwitch: true, urlMode: 'none' });
    },
    [clearPendingFontScaleTimer, fetchBoard, syncUrl]
  );

  const createNewBoardTab = useCallback(
    async (payload: {
      mode: CreateBoardMode;
      sourceBoardId?: string;
      name?: string;
      months?: string[];
      successMessage: string;
      openAfterCreate?: boolean;
    }) => {
      setTabBusy(true);
      try {
        const res = await apiFetch('/api/boards', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: payload.mode,
            sourceBoardId: payload.sourceBoardId,
            name: payload.name,
            months: payload.months,
          }),
        });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, 'สร้างหน้า Timeline ใหม่ไม่สำเร็จ'));
        }
        const data = (await res.json()) as { board: BoardSummary };
        const created = data.board;
        setBoards((prev) => [...prev, created]);
        setCreateBoardModalOpen(false);

        if (payload.openAfterCreate !== false) {
          const wasInBoard = viewRef.current === 'board' && boardRef.current !== null;
          viewRef.current = 'board';
          setView('board');
          setViewMode('edit');
          setSearchQuery('');
          setProjectFilter('all');
          setCopiedItem(null);
          activeBoardIdRef.current = created.id;
          setActiveBoardId(created.id);
          syncUrl({ view: 'board', boardId: created.id }, 'push');
          await fetchBoard(created.id, { isSwitch: wasInBoard, urlMode: 'none' });
        }
        pushToast('success', payload.successMessage);
      } catch (err) {
        pushToast(
          'error',
          err instanceof Error ? err.message : 'สร้างหน้า Timeline ใหม่ไม่สำเร็จ'
        );
      } finally {
        setTabBusy(false);
      }
    },
    [apiFetch, fetchBoard, pushToast, syncUrl]
  );

  const handleCreateFromModal = useCallback(
    async (payload: {
      mode: CreateBoardMode;
      name?: string;
      sourceBoardId?: string;
      months?: string[];
    }) => {
      const successMessage =
        payload.mode === 'copy'
          ? 'คัดลอกสร้างหน้า Timeline ใหม่เรียบร้อย'
          : payload.mode === 'seed'
            ? 'สร้างหน้า Timeline ใหม่จากข้อมูลปี 70 เรียบร้อย'
            : 'สร้างหน้า Timeline ว่างใหม่เรียบร้อย';
      await createNewBoardTab({
        ...payload,
        successMessage,
        openAfterCreate: true,
      });
    },
    [createNewBoardTab]
  );

  const handleCreateBlankBoard = useCallback(() => {
    setCreateBoardModalOpen(true);
  }, []);

  const handleCopyBoard = useCallback(
    (sourceBoard: BoardSummary) => {
      void createNewBoardTab({
        mode: 'copy',
        sourceBoardId: sourceBoard.id,
        name: `${sourceBoard.tabName} (สำเนา)`,
        successMessage: `คัดลอก "${sourceBoard.tabName}" สร้างหน้าใหม่เรียบร้อย`,
        openAfterCreate: viewRef.current === 'board',
      });
    },
    [createNewBoardTab]
  );

  const handleCreateSeedBoard = useCallback(() => {
    void createNewBoardTab({
      mode: 'seed',
      successMessage: 'สร้างหน้า Timeline ใหม่จากข้อมูลปี 70 เรียบร้อย',
    });
  }, [createNewBoardTab]);

  const handleRenameBoard = useCallback(
    async (boardId: string, nextName: string) => {
      const targetSummary = boardsRef.current.find((b) => b.id === boardId);
      if (
        targetSummary?.isLocked ||
        (boardRef.current?.id === boardId && boardRef.current?.isLocked)
      ) {
        pushToast('error', 'แท็บนี้ถูกล็อกอยู่ กรุณาปลดล็อกก่อนเปลี่ยนชื่อ');
        return;
      }
      const prevBoards = boardsRef.current;
      const prevBoard = boardRef.current;
      setBoards((prev) =>
        prev.map((b) => (b.id === boardId ? { ...b, tabName: nextName } : b))
      );
      if (prevBoard && prevBoard.id === boardId) {
        setBoard((prev) => (prev ? { ...prev, tabName: nextName } : prev));
      }
      try {
        const res = await apiFetch(`/api/boards/${encodeURIComponent(boardId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tabName: nextName }),
        });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, 'เปลี่ยนชื่อไม่สำเร็จ'));
        }
        const data = (await res.json()) as { board: BoardSummary };
        setBoards((prev) =>
          prev.map((b) => (b.id === boardId ? data.board : b))
        );
        pushToast('success', `เปลี่ยนชื่อเป็น "${data.board.tabName}" แล้ว`);
      } catch (err) {
        setBoards(prevBoards);
        if (prevBoard && prevBoard.id === boardId) {
          setBoard(prevBoard);
        }
        pushToast(
          'error',
          err instanceof Error ? err.message : 'เปลี่ยนชื่อไม่สำเร็จ'
        );
      }
    },
    [apiFetch, pushToast]
  );

  const handleRequestDeleteBoard = useCallback(
    (target: BoardSummary) => {
      if (target.isLocked) {
        pushToast('error', 'แท็บนี้ถูกล็อกอยู่ กรุณาปลดล็อกก่อนลบ');
        return;
      }
      if (boardsRef.current.length <= 1) return;
      setConfirmDialog({
        title: `ลบหน้า Timeline "${target.tabName}"?`,
        description:
          'โครงการและกิจกรรมทั้งหมดในหน้า Timeline นี้จะถูกลบถาวร (หน้าอื่นจะไม่ได้รับผลกระทบ)',
        confirmLabel: 'ลบหน้า Timeline',
        danger: true,
        onConfirm: async () => {
          const res = await apiFetch(
            `/api/boards/${encodeURIComponent(target.id)}`,
            { method: 'DELETE' }
          );
          if (!res.ok) {
            throw new Error(await readErrorMessage(res, 'ลบหน้า Timeline ไม่สำเร็จ'));
          }
          const remaining = boardsRef.current.filter((b) => b.id !== target.id);
          setBoards(remaining);
          if (
            viewRef.current === 'board' &&
            activeBoardIdRef.current === target.id &&
            remaining.length > 0
          ) {
            const nextId = remaining[0].id;
            activeBoardIdRef.current = nextId;
            setActiveBoardId(nextId);
            syncUrl({ view: 'board', boardId: nextId }, 'replace');
            await fetchBoard(nextId, { isSwitch: true, urlMode: 'none' });
          }
          pushToast('success', `ลบหน้า "${target.tabName}" เรียบร้อย`);
        },
      });
    },
    [apiFetch, fetchBoard, pushToast, syncUrl]
  );

  // Clear clipboard on Escape when no modal is open
  useEffect(() => {
    if (!copiedItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !itemModalOpen &&
        !projectModalOpen &&
        !createBoardModalOpen &&
        !confirmDialog
      ) {
        setCopiedItem(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [copiedItem, itemModalOpen, projectModalOpen, createBoardModalOpen, confirmDialog]);

  // Listen to native browser print events (e.g., Cmd+P / Ctrl+P)
  useEffect(() => {
    const onBeforePrint = () => setIsPrinting(true);
    const onAfterPrint = () => setIsPrinting(false);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, []);

  const handlePrint = useCallback(() => {
    setIsPrinting(true);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          window.print();
        });
      });
    });
  }, []);

  const handleExportPdf = useCallback(async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    const prevViewMode = viewMode;
    try {
      if (prevViewMode !== 'preview') {
        setViewMode('preview');
      }
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              window.setTimeout(resolve, 140);
            });
          });
        });
      });

      const targets = exportTargetsGetterRef.current();
      if (!targets.length) {
        throw new Error('ไม่พบหน้ากระดาษสำหรับสร้างไฟล์ PDF');
      }

      await exportSheetsToPdf({
        sheetElements: targets,
        paperSize,
        layoutMode: printLayoutMode,
      });

      pushToast('success', `ดาวน์โหลด PDF (${paperSize.toUpperCase()}) สำเร็จ`);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'ไม่สามารถสร้างไฟล์ PDF ได้'
      );
    } finally {
      if (prevViewMode !== 'preview') {
        setViewMode(prevViewMode);
      }
      setExportingPdf(false);
    }
  }, [exportingPdf, viewMode, paperSize, printLayoutMode, pushToast]);

  // Stats for Toolbar
  const { totalItems, visibleItemsCount } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let total = 0;
    let visible = 0;
    for (const p of projects) {
      total += p.items.length;
      if (projectFilter !== 'all' && p.id !== projectFilter) continue;
      const projMatches = q ? p.title.toLowerCase().includes(q) : false;
      for (const item of p.items) {
        if (
          !q ||
          projMatches ||
          item.title.toLowerCase().includes(q) ||
          item.dateLabel.toLowerCase().includes(q)
        ) {
          visible += 1;
        }
      }
    }
    return { totalItems: total, visibleItemsCount: visible };
  }, [projects, searchQuery, projectFilter]);

  // Stable Board Settings update callback
  const handleUpdateBoard = useCallback(
    async (
      patch: Partial<BoardSettings>,
      options?: { silentToast?: boolean }
    ) => {
      const currentBoard = boardRef.current;
      if (!currentBoard) return;
      pushUndoSnapshot();
      const prevBoard = currentBoard;
      setBoard((prev) =>
        prev
          ? {
              ...prev,
              ...patch,
              titleBox: patch.titleBox
                ? { ...prev.titleBox, ...patch.titleBox }
                : prev.titleBox,
            }
          : prev
      );
      try {
        const res = await apiFetch('/api/board', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, 'บันทึกการตั้งค่าตารางไม่สำเร็จ'));
        }
        const data = (await res.json()) as { board: BoardSettings };
        setBoard(data.board);
        if (!options?.silentToast) {
          pushToast('success', 'บันทึกเรียบร้อย');
        }
      } catch (err) {
        setBoard(prevBoard);
        pushToast(
          'error',
          err instanceof Error ? err.message : 'บันทึกการตั้งค่าตารางไม่สำเร็จ'
        );
      }
    },
    [apiFetch, pushToast, pushUndoSnapshot]
  );

  const handleChangeFontFamily = useCallback(
    (fontFamily: BoardFontId) => {
      const normalized = normalizeBoardFontId(fontFamily);
      void handleUpdateBoard({ fontFamily: normalized });
    },
    [handleUpdateBoard]
  );

  const scheduleDebouncedFontPatch = useCallback(
    (patch: {
      fontScale?: number;
      projectFontScale?: number;
      headerFontScale?: number;
    }) => {
      const targetBoardId = activeBoardIdRef.current;
      // Optimistic immediate UI update (0ms lag)
      setBoard((prev) =>
        prev && prev.id === targetBoardId ? { ...prev, ...patch } : prev
      );
      pendingFontPatchRef.current = {
        ...pendingFontPatchRef.current,
        ...patch,
      };
      if (fontScaleDebounceRef.current !== null) {
        window.clearTimeout(fontScaleDebounceRef.current);
      }
      fontScaleDebounceRef.current = window.setTimeout(() => {
        fontScaleDebounceRef.current = null;
        const mergedPatch = { ...pendingFontPatchRef.current };
        pendingFontPatchRef.current = {};
        if (
          activeBoardIdRef.current !== targetBoardId ||
          Object.keys(mergedPatch).length === 0
        ) {
          return;
        }
        void (async () => {
          try {
            const res = await apiFetch('/api/board', {
              method: 'PATCH',
              headers: {
                'Content-Type': 'application/json',
                'x-board-id': targetBoardId,
              },
              body: JSON.stringify(mergedPatch),
            });
            if (!res.ok) {
              throw new Error(
                await readErrorMessage(res, 'บันทึกขนาดฟอนต์ไม่สำเร็จ')
              );
            }
          } catch (err) {
            pushToast(
              'error',
              err instanceof Error ? err.message : 'บันทึกขนาดฟอนต์ไม่สำเร็จ'
            );
          }
        })();
      }, 250);
    },
    [apiFetch, pushToast]
  );

  const handleChangeFontScale = useCallback(
    (nextScale: number) => {
      scheduleDebouncedFontPatch({
        fontScale: normalizeBoardFontScale(nextScale),
      });
    },
    [scheduleDebouncedFontPatch]
  );

  const handleChangeProjectFontScale = useCallback(
    (nextScale: number) => {
      scheduleDebouncedFontPatch({
        projectFontScale: normalizeBoardFontScale(nextScale),
      });
    },
    [scheduleDebouncedFontPatch]
  );

  const handleChangeHeaderFontScale = useCallback(
    (nextScale: number) => {
      scheduleDebouncedFontPatch({
        headerFontScale: normalizeBoardFontScale(nextScale),
      });
    },
    [scheduleDebouncedFontPatch]
  );

  const handleResetAutoPageBreaks = useCallback(() => {
    void handleUpdateBoard({ pageBreaks: [] });
  }, [handleUpdateBoard]);

  const handleClearCopiedItem = useCallback(() => {
    setCopiedItem(null);
  }, []);

  const handleClearFilters = useCallback(() => {
    setSearchQuery('');
    setProjectFilter('all');
  }, []);

  // Project CRUD & Reorder (stable references)
  const handleOpenAddProject = useCallback(() => {
    setEditingProject(null);
    setProjectModalOpen(true);
  }, []);

  const handleOpenEditProject = useCallback((project: ProjectWithItems) => {
    setEditingProject(project);
    setProjectModalOpen(true);
  }, []);

  const handleSaveProject = useCallback(
    async (payload: {
      title: string;
      color: string;
      asOfDate: string;
      verticalAlign: VerticalAlign;
      textAlign: TextAlign;
      fontScale: number | null;
    }) => {
      setSaving(true);
      try {
        pushUndoSnapshot();
        if (editingProject) {
          const res = await apiFetch(`/api/projects/${editingProject.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (!res.ok) {
            throw new Error(await readErrorMessage(res, 'แก้ไขโครงการไม่สำเร็จ'));
          }
          const data = (await res.json()) as { project: Omit<ProjectWithItems, 'items'> };
          setProjects((prev) =>
            prev.map((p) =>
              p.id === editingProject.id ? { ...p, ...data.project } : p
            )
          );
          pushToast('success', 'บันทึกการแก้ไขโครงการแล้ว');
        } else {
          const res = await apiFetch('/api/projects', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (!res.ok) {
            throw new Error(await readErrorMessage(res, 'เพิ่มโครงการไม่สำเร็จ'));
          }
          const data = (await res.json()) as { project: ProjectWithItems };
          setProjects((prev) => [...prev, data.project]);
          pushToast('success', 'เพิ่มโครงการใหม่เรียบร้อย');
        }
        setProjectModalOpen(false);
      } catch (err) {
        pushToast(
          'error',
          err instanceof Error ? err.message : 'ไม่สามารถบันทึกโครงการได้'
        );
      } finally {
        setSaving(false);
      }
    },
    [apiFetch, editingProject, pushToast, pushUndoSnapshot]
  );

  const handleRequestDeleteProject = useCallback(
    (project: ProjectWithItems) => {
      setProjectModalOpen(false);
      const shortName = project.title.split('\n')[0];
      setConfirmDialog({
        title: 'ยืนยันการลบโครงการ',
        description: `ต้องการลบโครงการ "${shortName}" พร้อมกิจกรรมทั้งหมด ${project.items.length} รายการใช่หรือไม่? การลบนี้ไม่สามารถย้อนกลับได้`,
        confirmLabel: 'ลบโครงการ',
        danger: true,
        onConfirm: async () => {
          pushUndoSnapshot();
          const res = await apiFetch(`/api/projects/${project.id}`, {
            method: 'DELETE',
          });
          if (!res.ok) {
            throw new Error(await readErrorMessage(res, 'ลบโครงการไม่สำเร็จ'));
          }
          setProjects((prev) =>
            prev
              .filter((p) => p.id !== project.id)
              .map((p, idx) => ({ ...p, sortOrder: idx }))
          );
          if (projectFilterRef.current === project.id) setProjectFilter('all');
          pushToast('success', 'ลบโครงการเรียบร้อยแล้ว');
        },
      });
    },
    [apiFetch, pushToast, pushUndoSnapshot]
  );

  const handleMoveProject = useCallback(
    async (index: number, direction: -1 | 1) => {
      const currentProjects = projectsRef.current;
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= currentProjects.length) return;
      pushUndoSnapshot();
      const prevProjects = currentProjects;
      const nextProjects = [...currentProjects];
      const [moved] = nextProjects.splice(index, 1);
      nextProjects.splice(targetIndex, 0, moved);
      const normalized = nextProjects.map((p, i) => ({ ...p, sortOrder: i }));
      setProjects(normalized);

      try {
        const res = await apiFetch('/api/projects/reorder', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderedIds: normalized.map((p) => p.id) }),
        });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, 'จัดลำดับโครงการไม่สำเร็จ'));
        }
      } catch (err) {
        setProjects(prevProjects);
        pushToast(
          'error',
          err instanceof Error ? err.message : 'จัดลำดับโครงการไม่สำเร็จ'
        );
      }
    },
    [apiFetch, pushToast, pushUndoSnapshot]
  );

  const handleUpdateProjectAlign = useCallback(
    async (projectId: string, verticalAlign: VerticalAlign) => {
      pushUndoSnapshot();
      const prevProjects = projectsRef.current;
      setProjects((prev) =>
        prev.map((p) => (p.id === projectId ? { ...p, verticalAlign } : p))
      );
      const label =
        verticalAlign === 'top'
          ? 'ชิดบน'
          : verticalAlign === 'bottom'
            ? 'ชิดล่าง'
            : 'กึ่งกลาง';
      try {
        const res = await apiFetch(`/api/projects/${projectId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ verticalAlign }),
        });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, 'ปรับแนวตั้งโครงการไม่สำเร็จ'));
        }
        pushToast('success', `จัดแนวตั้งโครงการเป็น "${label}" แล้ว`);
      } catch (err) {
        setProjects(prevProjects);
        pushToast(
          'error',
          err instanceof Error ? err.message : 'ปรับแนวตั้งโครงการไม่สำเร็จ'
        );
      }
    },
    [apiFetch, pushToast, pushUndoSnapshot]
  );

  const handleAlignAllProjects = useCallback(
    async (verticalAlign: VerticalAlign) => {
      pushUndoSnapshot();
      const prevProjects = projectsRef.current;
      setProjects((prev) => prev.map((p) => ({ ...p, verticalAlign })));
      const label =
        verticalAlign === 'top'
          ? 'ชิดบน'
          : verticalAlign === 'bottom'
            ? 'ชิดล่าง'
            : 'กึ่งกลาง';
      try {
        const res = await apiFetch('/api/projects/align', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ verticalAlign }),
        });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, 'ปรับแนวตั้งทุกโครงการไม่สำเร็จ'));
        }
        pushToast('success', `จัดแนวตั้งทุกโครงการเป็น "${label}" เรียบร้อย`);
      } catch (err) {
        setProjects(prevProjects);
        pushToast(
          'error',
          err instanceof Error ? err.message : 'ปรับแนวตั้งทุกโครงการไม่สำเร็จ'
        );
      }
    },
    [apiFetch, pushToast, pushUndoSnapshot]
  );

  // Item CRUD + Drag/Drop Move + Span Resize (stable references)
  const handleOpenAddItem = useCallback((projectId: string, month: number) => {
    setEditingItem(null);
    setDefaultItemProjectId(projectId);
    setDefaultItemMonth(month);
    setItemModalOpen(true);
  }, []);

  const handleOpenBatchAdd = useCallback((project: ProjectWithItems) => {
    setBatchProjectId(project.id);
    setBatchModalOpen(true);
  }, []);

  const handleSaveBatchItems = useCallback(
    async (payloads: ItemFormPayload[]) => {
      if (payloads.length === 0) return;
      setSaving(true);
      try {
        pushUndoSnapshot();
        const res = await apiFetch('/api/items/batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: payloads }),
        });
        if (!res.ok) {
          throw new Error(
            await readErrorMessage(res, 'เพิ่มกิจกรรมเป็นชุดไม่สำเร็จ')
          );
        }
        const data = (await res.json()) as { items: TimelineItem[] };
        const createdList = data.items ?? [];
        setProjects((prev) =>
          prev.map((p) => {
            const additions = createdList.filter((i) => i.projectId === p.id);
            if (additions.length === 0) return p;
            return { ...p, items: [...p.items, ...additions] };
          })
        );
        setBatchModalOpen(false);
        pushToast('success', `เพิ่มกิจกรรมเป็นชุดเรียบร้อย (${createdList.length} รายการ)`);
      } catch (err) {
        pushToast(
          'error',
          err instanceof Error ? err.message : 'เพิ่มกิจกรรมเป็นชุดไม่สำเร็จ'
        );
      } finally {
        setSaving(false);
      }
    },
    [apiFetch, pushToast, pushUndoSnapshot]
  );

  const handleOpenEditItem = useCallback((item: TimelineItem) => {
    setEditingItem(item);
    setDefaultItemProjectId(item.projectId);
    setDefaultItemMonth(item.startMonth);
    setItemModalOpen(true);
  }, []);

  const handleSaveItem = useCallback(
    async (payload: ItemFormPayload) => {
      setSaving(true);
      try {
        pushUndoSnapshot();
        if (editingItem) {
          const res = await apiFetch(`/api/items/${editingItem.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (!res.ok) {
            throw new Error(await readErrorMessage(res, 'แก้ไขกิจกรรมไม่สำเร็จ'));
          }
          const data = (await res.json()) as { item: TimelineItem };
          const updated = data.item;
          setProjects((prev) =>
            prev.map((p) => {
              const filtered = p.items.filter((i) => i.id !== updated.id);
              if (p.id === updated.projectId) {
                return { ...p, items: [...filtered, updated] };
              }
              return { ...p, items: filtered };
            })
          );
          pushToast('success', 'บันทึกกิจกรรมเรียบร้อย');
        } else {
          const res = await apiFetch('/api/items', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (!res.ok) {
            throw new Error(await readErrorMessage(res, 'เพิ่มกิจกรรมไม่สำเร็จ'));
          }
          const data = (await res.json()) as { item: TimelineItem };
          const created = data.item;
          setProjects((prev) =>
            prev.map((p) =>
              p.id === created.projectId
                ? { ...p, items: [...p.items, created] }
                : p
            )
          );
          pushToast('success', 'เพิ่มกิจกรรมใหม่เรียบร้อย');
        }
        setItemModalOpen(false);
      } catch (err) {
        pushToast(
          'error',
          err instanceof Error ? err.message : 'ไม่สามารถบันทึกกิจกรรมได้'
        );
      } finally {
        setSaving(false);
      }
    },
    [apiFetch, editingItem, pushToast, pushUndoSnapshot]
  );

  const handleDuplicateItem = useCallback(
    async (item: TimelineItem) => {
      try {
        pushUndoSnapshot();
        const res = await apiFetch('/api/items', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: item.projectId,
            startMonth: item.startMonth,
            endMonth: item.endMonth,
            dateLabel: item.dateLabel,
            title: item.title,
            type: item.type,
            customColor: item.customColor,
            borderColor: item.borderColor ?? null,
            borderWidth: item.borderWidth ?? null,
            textAlign: item.textAlign ?? 'left',
            fontScale: item.fontScale ?? null,
          }),
        });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, 'ทำซ้ำกล่องกิจกรรมไม่สำเร็จ'));
        }
        const data = (await res.json()) as { item: TimelineItem };
        const created = data.item;
        setProjects((prev) =>
          prev.map((p) =>
            p.id === created.projectId
              ? { ...p, items: [...p.items, created] }
              : p
          )
        );
        setItemModalOpen(false);
        pushToast('success', 'ทำซ้ำกล่องกิจกรรมแล้ว');
      } catch (err) {
        pushToast(
          'error',
          err instanceof Error ? err.message : 'ทำซ้ำกล่องกิจกรรมไม่สำเร็จ'
        );
      }
    },
    [apiFetch, pushToast, pushUndoSnapshot]
  );

  const handleCopyItem = useCallback(
    (item: TimelineItem) => {
      setCopiedItem(item);
      pushToast('success', 'คัดลอกกล่องแล้ว คลิก "วาง" ในเดือนที่ต้องการ');
    },
    [pushToast]
  );

  const handlePasteItem = useCallback(
    async (targetProjectId: string, targetMonth: number) => {
      const source = copiedItemRef.current;
      if (!source) return;
      const maxMonth = Math.max(1, boardRef.current?.months.length ?? 12);
      const duration = Math.max(0, source.endMonth - source.startMonth);
      const endMonth = Math.min(maxMonth, targetMonth + duration);
      try {
        pushUndoSnapshot();
        const res = await apiFetch('/api/items', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: targetProjectId,
            startMonth: targetMonth,
            endMonth,
            dateLabel: source.dateLabel,
            title: source.title,
            type: source.type,
            customColor: source.customColor,
            borderColor: source.borderColor ?? null,
            borderWidth: source.borderWidth ?? null,
            textAlign: source.textAlign ?? 'left',
            fontScale: source.fontScale ?? null,
          }),
        });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, 'วางกล่องกิจกรรมไม่สำเร็จ'));
        }
        const data = (await res.json()) as { item: TimelineItem };
        const created = data.item;
        setProjects((prev) =>
          prev.map((p) =>
            p.id === created.projectId
              ? { ...p, items: [...p.items, created] }
              : p
          )
        );
        pushToast('success', 'วางกล่องกิจกรรมเรียบร้อย');
      } catch (err) {
        pushToast(
          'error',
          err instanceof Error ? err.message : 'วางกล่องกิจกรรมไม่สำเร็จ'
        );
      }
    },
    [apiFetch, pushToast, pushUndoSnapshot]
  );

  const handleDeleteItemById = useCallback(
    async (itemId: string) => {
      pushUndoSnapshot();
      const prevProjects = projectsRef.current;
      setProjects((prev) =>
        prev.map((p) => ({
          ...p,
          items: p.items.filter((i) => i.id !== itemId),
        }))
      );
      setItemModalOpen(false);
      try {
        const res = await apiFetch(`/api/items/${itemId}`, {
          method: 'DELETE',
        });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, 'ลบกิจกรรมไม่สำเร็จ'));
        }
        pushToast('success', 'ลบกิจกรรมเรียบร้อย');
      } catch (err) {
        setProjects(prevProjects);
        pushToast(
          'error',
          err instanceof Error ? err.message : 'ลบกิจกรรมไม่สำเร็จ'
        );
      }
    },
    [apiFetch, pushToast, pushUndoSnapshot]
  );

  const handleDeleteItem = useCallback(
    (item: TimelineItem) => {
      void handleDeleteItemById(item.id);
    },
    [handleDeleteItemById]
  );

  const handleMoveItem = useCallback(
    async (req: MoveItemRequest) => {
      pushUndoSnapshot();
      const prevProjects = projectsRef.current;
      setProjects((prev) => applyOptimisticMove(prev, req));

      try {
        const res = await apiFetch('/api/items/move', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(req),
        });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, 'ย้ายกิจกรรมไม่สำเร็จ'));
        }
        const data = (await res.json()) as { item: TimelineItem };
        setProjects((prev) =>
          prev.map((p) => ({
            ...p,
            items: p.items.map((i) => (i.id === data.item.id ? data.item : i)),
          }))
        );
      } catch (err) {
        setProjects(prevProjects);
        pushToast(
          'error',
          err instanceof Error ? err.message : 'ย้ายกิจกรรมไม่สำเร็จ ระบบย้อนกลับข้อมูลเดิมแล้ว'
        );
      }
    },
    [apiFetch, pushToast, pushUndoSnapshot]
  );

  const handleResizeSpan = useCallback(
    (item: TimelineItem, nextEndMonth: number) => {
      const maxMonth = Math.max(1, boardRef.current?.months.length ?? 12);
      const clampedEnd = Math.max(item.startMonth, Math.min(maxMonth, nextEndMonth));
      if (clampedEnd === item.endMonth) return;
      void handleMoveItem({
        itemId: item.id,
        targetProjectId: item.projectId,
        targetStartMonth: item.startMonth,
        targetEndMonth: clampedEnd,
      });
    },
    [handleMoveItem]
  );

  const handleUpdateItemAlign = useCallback(
    async (item: TimelineItem, textAlign: TextAlign) => {
      if ((item.textAlign ?? 'left') === textAlign) return;
      pushUndoSnapshot();
      const prevProjects = projectsRef.current;
      setProjects((prev) =>
        prev.map((p) =>
          p.id === item.projectId
            ? {
                ...p,
                items: p.items.map((i) =>
                  i.id === item.id ? { ...i, textAlign } : i
                ),
              }
            : p
        )
      );
      try {
        const res = await apiFetch(`/api/items/${item.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ textAlign }),
        });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, 'ปรับการจัดแนวข้อความไม่สำเร็จ'));
        }
      } catch (err) {
        setProjects(prevProjects);
        pushToast(
          'error',
          err instanceof Error ? err.message : 'ปรับการจัดแนวข้อความไม่สำเร็จ'
        );
      }
    },
    [apiFetch, pushToast, pushUndoSnapshot]
  );

  // Restore a board snapshot to DB (used by Undo & Redo)
  const restoreBoardSnapshot = useCallback(
    async (
      target: { board: BoardSettings; projects: ProjectWithItems[] },
      direction: 'undo' | 'redo'
    ) => {
      const prevBoard = boardRef.current;
      const prevProjects = projectsRef.current;
      if (!prevBoard) return;

      undoRedoBusyRef.current = true;
      setUndoRedoBusy(true);
      setBoard(target.board);
      setProjects(target.projects);

      try {
        const payload = {
          board: {
            title: target.board.title,
            leftHeader: target.board.leftHeader,
            rightHeader: target.board.rightHeader,
            months: target.board.months,
            notes: target.board.notes,
            titleBox: target.board.titleBox,
            pageBreaks: target.board.pageBreaks,
            fontFamily: target.board.fontFamily,
            fontScale: target.board.fontScale,
            projectFontScale: target.board.projectFontScale,
            headerFontScale: target.board.headerFontScale,
            leftColWidth: target.board.leftColWidth,
          },
          projects: target.projects.map((p, pIdx) => ({
            sortOrder: pIdx,
            title: p.title,
            color: p.color,
            asOfDate: p.asOfDate,
            verticalAlign: p.verticalAlign,
            textAlign: p.textAlign,
            fontScale: p.fontScale,
            items: p.items.map((item, iIdx) => ({
              startMonth: item.startMonth,
              endMonth: item.endMonth,
              sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : iIdx,
              dateLabel: item.dateLabel,
              title: item.title,
              type: item.type,
              customColor: item.customColor,
              borderColor: item.borderColor ?? null,
              borderWidth: item.borderWidth ?? null,
              textAlign: item.textAlign ?? 'left',
              fontScale: item.fontScale ?? null,
            })),
          })),
        };

        const res = await apiFetch('/api/board', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          throw new Error(
            await readErrorMessage(
              res,
              direction === 'undo' ? 'เลิกทำไม่สำเร็จ' : 'ทำซ้ำไม่สำเร็จ'
            )
          );
        }
        const data = (await res.json()) as BoardResponse;
        setBoard(data.board);
        setProjects(data.projects);
        pushToast(
          'success',
          direction === 'undo' ? 'เลิกทำแล้ว (Undo)' : 'ทำซ้ำแล้ว (Redo)'
        );
      } catch (err) {
        setBoard(prevBoard);
        setProjects(prevProjects);
        pushToast(
          'error',
          err instanceof Error
            ? err.message
            : direction === 'undo'
              ? 'เลิกทำไม่สำเร็จ'
              : 'ทำซ้ำไม่สำเร็จ'
        );
      } finally {
        undoRedoBusyRef.current = false;
        setUndoRedoBusy(false);
      }
    },
    [apiFetch, pushToast]
  );

  const handleUndo = useCallback(() => {
    if (undoRedoBusyRef.current) return;
    const currentBoard = boardRef.current;
    if (!currentBoard || undoStackRef.current.length === 0) return;
    const target = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    redoStackRef.current = [
      ...redoStackRef.current.slice(-39),
      cloneSnapshot(currentBoard, projectsRef.current),
    ];
    syncHistoryFlags();
    void restoreBoardSnapshot(target, 'undo');
  }, [restoreBoardSnapshot, syncHistoryFlags]);

  const handleRedo = useCallback(() => {
    if (undoRedoBusyRef.current) return;
    const currentBoard = boardRef.current;
    if (!currentBoard || redoStackRef.current.length === 0) return;
    const target = redoStackRef.current[redoStackRef.current.length - 1];
    redoStackRef.current = redoStackRef.current.slice(0, -1);
    undoStackRef.current = [
      ...undoStackRef.current.slice(-39),
      cloneSnapshot(currentBoard, projectsRef.current),
    ];
    syncHistoryFlags();
    void restoreBoardSnapshot(target, 'redo');
  }, [restoreBoardSnapshot, syncHistoryFlags]);

  const handleSubmitBoardLock = useCallback(
    async (action: 'lock' | 'unlock', passcode: string): Promise<string | null> => {
      const targetBoardId = activeBoardIdRef.current;
      setLockBusy(true);
      try {
        const res = await apiFetch(
          `/api/boards/${encodeURIComponent(targetBoardId)}/lock`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action, passcode }),
          }
        );
        if (!res.ok) {
          return await readErrorMessage(
            res,
            action === 'lock' ? 'ตั้งรหัสล็อกไม่สำเร็จ' : 'ปลดล็อกไม่สำเร็จ'
          );
        }
        const data = (await res.json()) as { board: BoardSettings };
        setBoard(data.board);
        setBoards((prev) =>
          prev.map((b) =>
            b.id === data.board.id
              ? { ...b, isLocked: Boolean(data.board.isLocked) }
              : b
          )
        );
        if (action === 'lock') {
          setCopiedItem(null);
          clearHistory();
        }
        setLockModalOpen(false);
        pushToast(
          'success',
          action === 'lock'
            ? 'ล็อกแท็บด้วยรหัสผ่านเรียบร้อยแล้ว'
            : 'ปลดล็อกแท็บเรียบร้อย สามารถแก้ไขได้แล้ว'
        );
        return null;
      } catch (err) {
        return err instanceof Error
          ? err.message
          : action === 'lock'
            ? 'ตั้งรหัสล็อกไม่สำเร็จ'
            : 'ปลดล็อกไม่สำเร็จ';
      } finally {
        setLockBusy(false);
      }
    },
    [apiFetch, clearHistory, pushToast]
  );

  // Global keyboard shortcuts: Ctrl+Z (Undo), Ctrl+Y / Ctrl+Shift+Z (Redo)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (viewRef.current !== 'board') return;
      if (boardRef.current?.isLocked) return;
      if (
        itemModalOpen ||
        batchModalOpen ||
        lockModalOpen ||
        projectModalOpen ||
        createBoardModalOpen ||
        confirmDialog
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (!mod || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    batchModalOpen,
    confirmDialog,
    createBoardModalOpen,
    handleRedo,
    handleUndo,
    itemModalOpen,
    lockModalOpen,
    projectModalOpen,
  ]);

  // Import Excel
  const handleImportExcel = useCallback(
    async (file: File) => {
      setImporting(true);
      try {
        const formData = new FormData();
        formData.append('file', file);
        const res = await apiFetch('/api/import-excel', {
          method: 'POST',
          body: formData,
        });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, 'นำเข้าไฟล์ Excel ไม่สำเร็จ'));
        }
        const data = (await res.json()) as BoardResponse;
        setBoard(data.board);
        setProjects(data.projects);
        setSearchQuery('');
        setProjectFilter('all');
        const count = data.projects.reduce((sum, p) => sum + p.items.length, 0);
        pushToast(
          'success',
          `นำเข้าไฟล์ Excel สำเร็จ (${data.projects.length} โครงการ · ${count} กิจกรรม)`
        );
      } catch (err) {
        pushToast(
          'error',
          err instanceof Error ? err.message : 'นำเข้าไฟล์ Excel ไม่สำเร็จ'
        );
      } finally {
        setImporting(false);
      }
    },
    [apiFetch, pushToast]
  );

  // Reset FY70 Seed
  const handleRequestReset = useCallback(() => {
    setConfirmDialog({
      title: 'รีเซ็ตกลับเป็นข้อมูลตั้งต้นปีงบประมาณ 70',
      description:
        'การรีเซ็ตจะล้างข้อมูลที่แก้ไขทั้งหมดในหน้านี้และโหลดข้อมูลตั้งต้นปีงบประมาณ 2570 (9 โครงการ 105 กิจกรรม) กลับมาใหม่ ยืนยันหรือไม่?',
      confirmLabel: 'รีเซ็ตข้อมูล',
      danger: true,
      onConfirm: async () => {
        const res = await apiFetch('/api/reset', { method: 'POST' });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, 'รีเซ็ตข้อมูลไม่สำเร็จ'));
        }
        const data = (await res.json()) as BoardResponse;
        setBoard(data.board);
        setProjects(data.projects);
        setSearchQuery('');
        setProjectFilter('all');
        pushToast('success', 'รีเซ็ตกลับเป็นข้อมูลตั้งต้นปีงบประมาณ 70 เรียบร้อย');
      },
    });
  }, [apiFetch, pushToast]);

  const runConfirmDialog = async () => {
    if (!confirmDialog) return;
    setConfirmBusy(true);
    try {
      await confirmDialog.onConfirm();
      setConfirmDialog(null);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'ดำเนินการไม่สำเร็จ'
      );
    } finally {
      setConfirmBusy(false);
    }
  };

  // Shared overlays (CreateBoardModal, ConfirmDialog, Toasts)
  const sharedOverlays = (
    <>
      <CreateBoardModal
        open={createBoardModalOpen}
        boards={boards}
        defaultSourceBoardId={activeBoardId}
        creating={tabBusy}
        onClose={() => setCreateBoardModalOpen(false)}
        onCreate={handleCreateFromModal}
      />

      {confirmDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4 no-print print:hidden"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !confirmBusy) {
              setConfirmDialog(null);
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-slate-200 p-5 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="rounded-full bg-rose-100 p-2 text-rose-600 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {confirmDialog.title}
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {confirmDialog.description}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmDialog(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={runConfirmDialog}
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold text-white shadow-xs disabled:opacity-60 ${
                  confirmDialog.danger
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-sky-600 hover:bg-sky-700'
                }`}
              >
                {confirmBusy ? 'กำลังดำเนินการ...' : confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="no-print print:hidden fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-semibold shadow-lg border ${
              toast.kind === 'success'
                ? 'bg-emerald-900 text-white border-emerald-700'
                : 'bg-rose-900 text-white border-rose-700'
            }`}
          >
            {toast.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 text-rose-300 shrink-0" />
            )}
            <span className="flex-1">{toast.text}</span>
            <button
              type="button"
              onClick={() =>
                setToasts((prev) => prev.filter((t) => t.id !== toast.id))
              }
              className="opacity-70 hover:opacity-100"
              aria-label="ปิดการแจ้งเตือน"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </>
  );

  // =========================================================================
  // View 1: Landing Page — Timeline Card Hub ('/')
  // =========================================================================
  if (view === 'hub') {
    return (
      <>
        <TimelineHub
          boards={boards}
          loading={hubLoading}
          busy={tabBusy}
          syncMode={syncMode}
          onOpenBoard={(id) => void handleOpenBoardFromHub(id)}
          onOpenCreateModal={() => setCreateBoardModalOpen(true)}
          onCopyBoard={handleCopyBoard}
          onRenameBoard={handleRenameBoard}
          onDeleteBoard={handleRequestDeleteBoard}
        />
        {sharedOverlays}
      </>
    );
  }

  // =========================================================================
  // View 2: Table View ('/?board=<id>')
  // =========================================================================

  // Initial Loading Skeleton (only when no board is loaded yet — never on tab switch!)
  if (loading && !board) {
    return (
      <div className="min-h-screen bg-slate-100">
        <div className="h-24 bg-white border-b border-slate-200 px-6 flex items-center justify-between">
          <div className="h-8 w-64 rounded-lg bg-slate-200 animate-pulse" />
          <div className="flex gap-2">
            <div className="h-8 w-28 rounded-lg bg-slate-200 animate-pulse" />
            <div className="h-8 w-36 rounded-lg bg-slate-300 animate-pulse" />
          </div>
        </div>
        <div className="p-4 max-w-[1920px] mx-auto space-y-2">
          <div className="h-10 rounded bg-slate-300/80 animate-pulse" />
          <div className="h-9 rounded bg-slate-200 animate-pulse" />
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded bg-white border border-slate-200 animate-pulse"
            />
          ))}
        </div>
        {sharedOverlays}
      </div>
    );
  }

  // Error State
  if (loadError || !board) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-xl bg-white border border-slate-200 shadow-lg p-6 text-center space-y-3">
          <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="text-base font-bold text-slate-900">
            ไม่สามารถโหลดข้อมูล Timeline ได้
          </h1>
          <p className="text-sm text-slate-600">{loadError || 'ไม่พบข้อมูลบอร์ด'}</p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleGoHome}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              กลับหน้าหลัก
            </button>
            <button
              type="button"
              onClick={() => void fetchBoard(activeBoardIdRef.current)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 px-4 py-2 text-xs font-semibold text-white transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              ลองใหม่อีกครั้ง
            </button>
          </div>
        </div>
        {sharedOverlays}
      </div>
    );
  }

  return (
    <div
      style={
        {
          '--sticky-chrome-height': `${stickyChromeHeight}px`,
        } as React.CSSProperties
      }
      className={`min-h-screen bg-slate-100 print:bg-white ${
        viewMode === 'edit' && !isPrinting && zoomPercent > 100
          ? 'md:min-w-fit'
          : ''
      }`}
    >
      {/* Dynamic @page size injection for A3 Landscape vs A4 Landscape */}
      <style id="dynamic-print-page-size">{`@page { size: ${
        paperSize === 'a4' ? '297mm 210mm' : '420mm 297mm'
      }; margin: 6mm; }`}</style>

      <div
        ref={stickyChromeRef}
        className="no-print print:hidden fixed top-0 left-0 right-0 z-40"
      >
        <TimelineTabsBar
          boards={boards}
          activeBoardId={activeBoardId}
          busy={tabBusy || switchingBoard}
          onGoHome={handleGoHome}
          onSelectBoard={handleSelectBoard}
          onCreateBlankBoard={handleCreateBlankBoard}
          onCopyBoard={handleCopyBoard}
          onCreateSeedBoard={handleCreateSeedBoard}
          onRenameBoard={handleRenameBoard}
          onDeleteBoard={handleRequestDeleteBoard}
        />

        <Toolbar
          activeBoardId={activeBoardId}
          viewMode={viewMode}
          zoomPercent={zoomPercent}
          columnWidthMode={columnWidthMode}
          paperSize={paperSize}
          printLayoutMode={printLayoutMode}
          fitScale={fitScale}
          pageCount={pageCount}
          hasManualPageBreaks={(board.pageBreaks ?? []).length > 0}
          fontFamily={normalizeBoardFontId(board.fontFamily)}
          fontScale={normalizeBoardFontScale(board.fontScale)}
          projectFontScale={normalizeBoardFontScale(board.projectFontScale)}
          headerFontScale={normalizeBoardFontScale(board.headerFontScale)}
          searchQuery={searchQuery}
          projectFilter={projectFilter}
          projects={projects}
          totalItems={totalItems}
          visibleItemsCount={visibleItemsCount}
          importing={importing}
          exportingPdf={exportingPdf}
          copiedItem={copiedItem}
          syncMode={syncMode}
          onlineUsers={onlineUsers}
          isLocked={Boolean(board.isLocked)}
          onOpenLockModal={() => setLockModalOpen(true)}
          canUndo={canUndo}
          canRedo={canRedo}
          undoRedoBusy={undoRedoBusy}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onChangeViewMode={setViewMode}
          onChangeZoomPercent={handleZoomPercentChange}
          onChangeColumnWidthMode={setColumnWidthMode}
          onChangePaperSize={setPaperSize}
          onChangePrintLayoutMode={setPrintLayoutMode}
          onChangeFontFamily={handleChangeFontFamily}
          onChangeFontScale={handleChangeFontScale}
          onChangeProjectFontScale={handleChangeProjectFontScale}
          onChangeHeaderFontScale={handleChangeHeaderFontScale}
          onResetAutoPageBreaks={handleResetAutoPageBreaks}
          onClearCopiedItem={handleClearCopiedItem}
          onExportPdf={handleExportPdf}
          onPrint={handlePrint}
          onAddProject={handleOpenAddProject}
          onSearchChange={setSearchQuery}
          onProjectFilterChange={setProjectFilter}
          onClearFilters={handleClearFilters}
          onImportExcel={handleImportExcel}
          onRequestReset={handleRequestReset}
        />
      </div>

      {/* Subtle thin top loading bar while switching between timeline tabs */}
      {switchingBoard && (
        <div
          data-switching-indicator="true"
          className="no-print print:hidden h-0.5 w-full bg-sky-100 overflow-hidden"
        >
          <div className="h-full w-1/2 bg-sky-500 animate-pulse" />
        </div>
      )}

      <main
        style={
          !isPrinting && stickyChromeHeight > 0
            ? { paddingTop: `${stickyChromeHeight}px` }
            : undefined
        }
        className={
          switchingBoard
            ? 'opacity-60 pointer-events-none transition-opacity duration-150 print:!pt-0'
            : 'transition-opacity duration-150 print:!pt-0'
        }
      >
        {projects.length === 0 ? (
          <div className="max-w-lg mx-auto my-16 rounded-xl bg-white border border-slate-200 shadow-sm p-8 text-center space-y-4 no-print">
            <FolderPlus className="w-12 h-12 text-slate-400 mx-auto" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                ยังไม่มีโครงการในตาราง Timeline
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                เพิ่มโครงการใหม่เพื่อเริ่มวางแผน หรือรีเซ็ตกลับเป็นข้อมูลตั้งต้นปีงบประมาณ 70
              </p>
            </div>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleOpenAddProject}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 px-4 py-2 text-xs font-semibold text-white"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                เพิ่มโครงการแรก
              </button>
              <button
                type="button"
                onClick={handleRequestReset}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                โหลดข้อมูลปี 70
              </button>
            </div>
          </div>
        ) : (
          <TimelineBoard
            board={board}
            projects={projects}
            viewMode={viewMode}
            zoomPercent={zoomPercent}
            columnWidthMode={columnWidthMode}
            paperSize={paperSize}
            printLayoutMode={printLayoutMode}
            isPrinting={isPrinting}
            hasCopiedItem={Boolean(copiedItem)}
            searchQuery={searchQuery}
            projectFilter={projectFilter}
            onFitMetricsChange={handleFitMetricsChange}
            onChangeZoomPercent={handleZoomPercentChange}
            onRegisterExportTargets={registerExportTargets}
            onUpdateBoard={handleUpdateBoard}
            onEditProject={handleOpenEditProject}
            onDeleteProject={handleRequestDeleteProject}
            onMoveProject={handleMoveProject}
            onUpdateProjectAlign={handleUpdateProjectAlign}
            onAlignAllProjects={handleAlignAllProjects}
            onBatchAddItems={handleOpenBatchAdd}
            onAddItem={handleOpenAddItem}
            onPasteItem={handlePasteItem}
            onEditItem={handleOpenEditItem}
            onDuplicateItem={handleDuplicateItem}
            onCopyItem={handleCopyItem}
            onDeleteItem={handleDeleteItem}
            onMoveItem={handleMoveItem}
            onResizeSpan={handleResizeSpan}
            onUpdateItemAlign={handleUpdateItemAlign}
            remoteDrags={remoteDrags}
            onLocalDragStateChange={handleLocalDragStateChange}
            onLocalDragMove={emitDragMove}
            onLocalDragEnd={emitDragEnd}
          />
        )}
      </main>

      {/* Project Create / Edit Modal */}
      <ProjectModal
        open={projectModalOpen}
        project={editingProject}
        saving={saving}
        onClose={() => setProjectModalOpen(false)}
        onSave={handleSaveProject}
        onRequestDelete={handleRequestDeleteProject}
      />

      {/* Event Item Create / Edit Modal */}
      <ItemModal
        open={itemModalOpen}
        item={editingItem}
        defaultProjectId={defaultItemProjectId}
        defaultMonth={defaultItemMonth}
        projects={projects}
        months={board.months}
        saving={saving}
        onClose={() => setItemModalOpen(false)}
        onSave={handleSaveItem}
        onDuplicate={handleDuplicateItem}
        onDelete={handleDeleteItemById}
      />

      {/* Batch Add Items Modal */}
      <BatchItemModal
        open={batchModalOpen}
        defaultProjectId={batchProjectId}
        projects={projects}
        months={board.months}
        saving={saving}
        onClose={() => setBatchModalOpen(false)}
        onSaveBatch={handleSaveBatchItems}
      />

      {/* Per-Tab Passcode Lock / Unlock Modal */}
      <BoardLockModal
        open={lockModalOpen}
        boardName={board.tabName}
        isLocked={Boolean(board.isLocked)}
        busy={lockBusy}
        onClose={() => setLockModalOpen(false)}
        onSubmit={handleSubmitBoardLock}
      />

      {sharedOverlays}
    </div>
  );
}
