'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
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
import { ItemModal, type ItemFormPayload } from '@/components/ItemModal';
import { ProjectModal } from '@/components/ProjectModal';
import {
  TimelineBoard,
  type MoveItemRequest,
} from '@/components/TimelineBoard';
import { TimelineTabsBar } from '@/components/TimelineTabsBar';
import {
  Toolbar,
  type DensityMode,
  type ViewMode,
} from '@/components/Toolbar';
import type {
  ColumnWidthMode,
  PaperSize,
  PrintLayoutMode,
} from '@/components/ui-utils';
import { exportSheetsToPdf } from '@/lib/pdf-client';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';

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
      // Re-index source bucket if item was removed from this project
      if (project.id === movedItem!.projectId) {
        return {
          ...project,
          items: reindexSingleMonthBucket(
            withoutMoved,
            movedItem!.startMonth
          ),
        };
      }
      return project;
    }

    // Destination project
    const isSingle = updatedItem.startMonth === updatedItem.endMonth;
    if (!isSingle) {
      return {
        ...project,
        items: [...withoutMoved, { ...updatedItem, sortOrder: 0 }],
      };
    }

    const otherItems = withoutMoved.filter(
      (i) =>
        !(
          i.startMonth === req.targetStartMonth &&
          i.endMonth === req.targetStartMonth
        )
    );
    const targetBucket = withoutMoved
      .filter(
        (i) =>
          i.startMonth === req.targetStartMonth &&
          i.endMonth === req.targetStartMonth
      )
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const insertAt =
      req.targetIndex !== undefined
        ? Math.max(0, Math.min(targetBucket.length, req.targetIndex))
        : targetBucket.length;

    targetBucket.splice(insertAt, 0, updatedItem);
    const reindexedTarget = targetBucket.map((item, idx) => ({
      ...item,
      sortOrder: idx,
    }));

    let combined = [...otherItems, ...reindexedTarget];
    if (
      project.id === movedItem!.projectId &&
      movedItem!.startMonth !== req.targetStartMonth
    ) {
      combined = reindexSingleMonthBucket(combined, movedItem!.startMonth);
    }

    return {
      ...project,
      items: combined,
    };
  });
}

function reindexSingleMonthBucket(
  items: TimelineItem[],
  month: number
): TimelineItem[] {
  const bucket = items
    .filter((i) => i.startMonth === month && i.endMonth === month)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((item, idx) => ({ ...item, sortOrder: idx }));
  const bucketMap = new Map(bucket.map((i) => [i.id, i]));
  return items.map((i) => bucketMap.get(i.id) ?? i);
}

export default function TimelineDashboardPage() {
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [activeBoardId, setActiveBoardId] = useState<string>(DEFAULT_BOARD_ID);
  const [tabBusy, setTabBusy] = useState(false);
  const [board, setBoard] = useState<BoardSettings | null>(null);
  const [projects, setProjects] = useState<ProjectWithItems[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // View & Print state
  const [viewMode, setViewMode] = useState<ViewMode>('edit');
  const [densityMode, setDensityMode] = useState<DensityMode>('autofit');
  const [columnWidthMode, setColumnWidthMode] = useState<ColumnWidthMode>('auto');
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
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectWithItems | null>(null);
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<TimelineItem | null>(null);
  const [defaultItemProjectId, setDefaultItemProjectId] = useState('');
  const [defaultItemMonth, setDefaultItemMonth] = useState(1);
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

  // Real-time sync state & guards to avoid interrupting active drags or in-flight mutations
  const activeBoardIdRef = useRef<string>(DEFAULT_BOARD_ID);
  const isLocalDraggingRef = useRef(false);
  const inFlightMutationsRef = useRef(0);
  const pendingRemoteRefreshRef = useRef(false);
  const clientIdRef = useRef<string>('');
  const refreshInProgressRef = useRef(false);

  const syncUrlBoardParam = useCallback((id: string) => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (id === DEFAULT_BOARD_ID) {
        url.searchParams.delete('board');
      } else {
        url.searchParams.set('board', id);
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore history errors
    }
  }, []);

  const fetchBoardsList = useCallback(async (): Promise<BoardSummary[]> => {
    try {
      const res = await fetch('/api/boards', { cache: 'no-store' });
      if (!res.ok) return [];
      const data = (await res.json()) as { boards: BoardSummary[] };
      const list = Array.isArray(data.boards) ? data.boards : [];
      setBoards(list);
      return list;
    } catch {
      return [];
    }
  }, []);

  const fetchBoard = useCallback(
    async (requestedBoardId?: string) => {
      const targetId = requestedBoardId ?? activeBoardIdRef.current;
      setLoading(true);
      setLoadError(null);
      try {
        const [boardRes, boardsList] = await Promise.all([
          fetch(`/api/board?boardId=${encodeURIComponent(targetId)}`, {
            cache: 'no-store',
          }),
          fetchBoardsList(),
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
        syncUrlBoardParam(resolvedId);
        if (boardsList.length === 0) {
          setBoards([
            {
              id: resolvedId,
              tabName: data.board.tabName || 'Timeline หลัก',
              title: data.board.title,
              sortOrder: 0,
              updatedAt: data.board.updatedAt,
            },
          ]);
        }
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการโหลดข้อมูล'
        );
      } finally {
        setLoading(false);
      }
    },
    [fetchBoardsList, syncUrlBoardParam]
  );

  useEffect(() => {
    let initialId = DEFAULT_BOARD_ID;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('board')?.trim();
      if (fromUrl) initialId = fromUrl;
    }
    activeBoardIdRef.current = initialId;
    setActiveBoardId(initialId);
    void fetchBoard(initialId);
  }, [fetchBoard]);

  const refreshBoardSilently = useCallback(async (targetBoardId?: string) => {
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
      if (idToFetch !== activeBoardIdRef.current) return;
      // Only apply if user hasn't started dragging while the fetch was in flight
      if (!isLocalDraggingRef.current && inFlightMutationsRef.current === 0) {
        setBoard(data.board);
        setProjects(data.projects);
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
      if (event.reason.startsWith('boards:')) {
        void fetchBoardsList().then((nextList) => {
          if (
            event.reason === 'boards:delete' &&
            event.boardId === activeBoardIdRef.current &&
            nextList.length > 0
          ) {
            const fallbackId = nextList[0].id;
            activeBoardIdRef.current = fallbackId;
            setActiveBoardId(fallbackId);
            syncUrlBoardParam(fallbackId);
            void refreshBoardSilently(fallbackId);
          }
        });
        if (event.reason !== 'boards:rename' || event.boardId !== activeBoardIdRef.current) {
          return;
        }
      }

      if (event.boardId && event.boardId !== activeBoardIdRef.current) {
        return;
      }

      if (isLocalDraggingRef.current || inFlightMutationsRef.current > 0) {
        pendingRemoteRefreshRef.current = true;
        return;
      }
      void refreshBoardSilently();
    },
    [fetchBoardsList, refreshBoardSilently, syncUrlBoardParam]
  );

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
    isPaused: loading || Boolean(loadError),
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

  /** Wrapper for mutating API calls: attaches x-client-id + x-board-id and tracks in-flight mutations */
  const apiFetch = useCallback(
    async (input: string, init: RequestInit = {}): Promise<Response> => {
      const headers = new Headers(init.headers);
      if (clientIdRef.current) {
        headers.set('x-client-id', clientIdRef.current);
      }
      if (activeBoardIdRef.current && !headers.has('x-board-id')) {
        headers.set('x-board-id', activeBoardIdRef.current);
      }
      inFlightMutationsRef.current += 1;
      try {
        return await fetch(input, { ...init, headers });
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

  // Multi-Timeline Tab Handlers
  const handleSelectBoard = useCallback(
    async (nextBoardId: string) => {
      if (nextBoardId === activeBoardIdRef.current) return;
      setSearchQuery('');
      setProjectFilter('all');
      setCopiedItem(null);
      activeBoardIdRef.current = nextBoardId;
      setActiveBoardId(nextBoardId);
      syncUrlBoardParam(nextBoardId);
      await fetchBoard(nextBoardId);
    },
    [fetchBoard, syncUrlBoardParam]
  );

  const createNewBoardTab = useCallback(
    async (payload: {
      mode: 'blank' | 'copy' | 'seed';
      sourceBoardId?: string;
      name?: string;
      successMessage: string;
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
          }),
        });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, 'สร้างหน้า Timeline ใหม่ไม่สำเร็จ'));
        }
        const data = (await res.json()) as { board: BoardSummary };
        const created = data.board;
        setBoards((prev) => [...prev, created]);
        setSearchQuery('');
        setProjectFilter('all');
        setCopiedItem(null);
        activeBoardIdRef.current = created.id;
        setActiveBoardId(created.id);
        syncUrlBoardParam(created.id);
        await fetchBoard(created.id);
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
    [apiFetch, fetchBoard, pushToast, syncUrlBoardParam]
  );

  const handleCreateBlankBoard = useCallback(() => {
    void createNewBoardTab({
      mode: 'blank',
      successMessage: 'สร้างหน้า Timeline ว่างใหม่เรียบร้อย',
    });
  }, [createNewBoardTab]);

  const handleCopyBoard = useCallback(
    (sourceBoard: BoardSummary) => {
      void createNewBoardTab({
        mode: 'copy',
        sourceBoardId: sourceBoard.id,
        name: `${sourceBoard.tabName} (สำเนา)`,
        successMessage: `คัดลอก "${sourceBoard.tabName}" สร้างหน้าใหม่เรียบร้อย`,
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
      const prevBoards = boards;
      setBoards((prev) =>
        prev.map((b) => (b.id === boardId ? { ...b, tabName: nextName } : b))
      );
      if (board && board.id === boardId) {
        setBoard({ ...board, tabName: nextName });
      }
      try {
        const res = await apiFetch(`/api/boards/${encodeURIComponent(boardId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tabName: nextName }),
        });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, 'เปลี่ยนชื่อแท็บไม่สำเร็จ'));
        }
        const data = (await res.json()) as { board: BoardSummary };
        setBoards((prev) =>
          prev.map((b) => (b.id === boardId ? data.board : b))
        );
        pushToast('success', `เปลี่ยนชื่อเป็น "${data.board.tabName}" แล้ว`);
      } catch (err) {
        setBoards(prevBoards);
        pushToast(
          'error',
          err instanceof Error ? err.message : 'เปลี่ยนชื่อแท็บไม่สำเร็จ'
        );
      }
    },
    [apiFetch, board, boards, pushToast]
  );

  const handleRequestDeleteBoard = useCallback(
    (target: BoardSummary) => {
      if (boards.length <= 1) return;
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
          const remaining = boards.filter((b) => b.id !== target.id);
          setBoards(remaining);
          if (activeBoardIdRef.current === target.id && remaining.length > 0) {
            const nextId = remaining[0].id;
            activeBoardIdRef.current = nextId;
            setActiveBoardId(nextId);
            syncUrlBoardParam(nextId);
            await fetchBoard(nextId);
          }
          pushToast('success', `ลบหน้า "${target.tabName}" เรียบร้อย`);
        },
      });
    },
    [apiFetch, boards, fetchBoard, pushToast, syncUrlBoardParam]
  );

  // Clear clipboard on Escape when no modal is open
  useEffect(() => {
    if (!copiedItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !itemModalOpen &&
        !projectModalOpen &&
        !confirmDialog
      ) {
        setCopiedItem(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [copiedItem, itemModalOpen, projectModalOpen, confirmDialog]);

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
    // Allow React + layout pass to render discrete per-page A3 sheets and settle measurements before printing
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
      // Ensure preview sheet DOM is mounted and fitScale/pageBreaks have converged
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

      pushToast(
        'success',
        `ดาวน์โหลด PDF (${paperSize.toUpperCase()}) สำเร็จ`
      );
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

  // Update Board Settings (title, headers, months, notes, titleBox)
  const handleUpdateBoard = useCallback(
    async (patch: Partial<BoardSettings>) => {
      if (!board) return;
      const prevBoard = board;
      setBoard({
        ...board,
        ...patch,
        titleBox: patch.titleBox
          ? { ...board.titleBox, ...patch.titleBox }
          : board.titleBox,
      });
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
        pushToast('success', 'บันทึกเรียบร้อย');
      } catch (err) {
        setBoard(prevBoard);
        pushToast(
          'error',
          err instanceof Error ? err.message : 'บันทึกการตั้งค่าตารางไม่สำเร็จ'
        );
      }
    },
    [board, pushToast]
  );

  // Project CRUD & Reorder
  const handleOpenAddProject = () => {
    setEditingProject(null);
    setProjectModalOpen(true);
  };

  const handleOpenEditProject = (project: ProjectWithItems) => {
    setEditingProject(project);
    setProjectModalOpen(true);
  };

  const handleSaveProject = async (payload: {
    title: string;
    color: string;
    asOfDate: string;
    verticalAlign: VerticalAlign;
  }) => {
    setSaving(true);
    try {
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
  };

  const handleRequestDeleteProject = (project: ProjectWithItems) => {
    setProjectModalOpen(false);
    const shortName = project.title.split('\n')[0];
    setConfirmDialog({
      title: 'ยืนยันการลบโครงการ',
      description: `ต้องการลบโครงการ "${shortName}" พร้อมกิจกรรมทั้งหมด ${project.items.length} รายการใช่หรือไม่? การลบนี้ไม่สามารถย้อนกลับได้`,
      confirmLabel: 'ลบโครงการ',
      danger: true,
      onConfirm: async () => {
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
        if (projectFilter === project.id) setProjectFilter('all');
        pushToast('success', 'ลบโครงการเรียบร้อยแล้ว');
      },
    });
  };

  const handleMoveProject = useCallback(
    async (index: number, direction: -1 | 1) => {
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= projects.length) return;
      const prevProjects = projects;
      const nextProjects = [...projects];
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
    [projects, pushToast]
  );

  const handleUpdateProjectAlign = useCallback(
    async (projectId: string, verticalAlign: VerticalAlign) => {
      const prevProjects = projects;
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
    [projects, pushToast]
  );

  const handleAlignAllProjects = useCallback(
    async (verticalAlign: VerticalAlign) => {
      const prevProjects = projects;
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
    [projects, pushToast]
  );

  // Item CRUD + Drag/Drop Move + Span Resize
  const handleOpenAddItem = (projectId: string, month: number) => {
    setEditingItem(null);
    setDefaultItemProjectId(projectId);
    setDefaultItemMonth(month);
    setItemModalOpen(true);
  };

  const handleOpenEditItem = (item: TimelineItem) => {
    setEditingItem(item);
    setDefaultItemProjectId(item.projectId);
    setDefaultItemMonth(item.startMonth);
    setItemModalOpen(true);
  };

  const handleSaveItem = async (payload: ItemFormPayload) => {
    setSaving(true);
    try {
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
  };

  const handleDuplicateItem = useCallback(
    async (item: TimelineItem) => {
      try {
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
            textAlign: item.textAlign ?? 'left',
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
    [pushToast]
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
      if (!copiedItem) return;
      const duration = Math.max(0, copiedItem.endMonth - copiedItem.startMonth);
      const endMonth = Math.min(12, targetMonth + duration);
      try {
        const res = await apiFetch('/api/items', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: targetProjectId,
            startMonth: targetMonth,
            endMonth,
            dateLabel: copiedItem.dateLabel,
            title: copiedItem.title,
            type: copiedItem.type,
            customColor: copiedItem.customColor,
            textAlign: copiedItem.textAlign ?? 'left',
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
    [copiedItem, pushToast]
  );

  const handleDeleteItemById = useCallback(
    async (itemId: string) => {
      const prevProjects = projects;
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
    [projects, pushToast]
  );

  const handleMoveItem = useCallback(
    async (req: MoveItemRequest) => {
      const prevProjects = projects;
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
        // Sync exact returned item values (e.g. sortOrder)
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
    [projects, pushToast]
  );

  const handleResizeSpan = useCallback(
    (item: TimelineItem, nextEndMonth: number) => {
      const clampedEnd = Math.max(item.startMonth, Math.min(12, nextEndMonth));
      if (clampedEnd === item.endMonth) return;
      handleMoveItem({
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
      const prevProjects = projects;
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
    [apiFetch, projects, pushToast]
  );

  // Import Excel
  const handleImportExcel = async (file: File) => {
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
  };

  // Reset FY70 Seed
  const handleRequestReset = () => {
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
  };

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

  // Loading Skeleton
  if (loading) {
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
          <button
            type="button"
            onClick={() => void fetchBoard()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 px-4 py-2 text-xs font-semibold text-white transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            ลองใหม่อีกครั้ง
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      {/* Dynamic @page size injection for A3 Landscape vs A4 Landscape */}
      <style id="dynamic-print-page-size">{`@page { size: ${
        paperSize === 'a4' ? '297mm 210mm' : '420mm 297mm'
      }; margin: 6mm; }`}</style>

      <TimelineTabsBar
        boards={boards}
        activeBoardId={activeBoardId}
        busy={tabBusy}
        onSelectBoard={(id) => void handleSelectBoard(id)}
        onCreateBlankBoard={handleCreateBlankBoard}
        onCopyBoard={handleCopyBoard}
        onCreateSeedBoard={handleCreateSeedBoard}
        onRenameBoard={handleRenameBoard}
        onDeleteBoard={handleRequestDeleteBoard}
      />

      <Toolbar
        activeBoardId={activeBoardId}
        viewMode={viewMode}
        densityMode={densityMode}
        columnWidthMode={columnWidthMode}
        paperSize={paperSize}
        printLayoutMode={printLayoutMode}
        fitScale={fitScale}
        pageCount={pageCount}
        hasManualPageBreaks={(board.pageBreaks ?? []).length > 0}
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
        onChangeViewMode={setViewMode}
        onChangeDensityMode={setDensityMode}
        onChangeColumnWidthMode={setColumnWidthMode}
        onChangePaperSize={setPaperSize}
        onChangePrintLayoutMode={setPrintLayoutMode}
        onResetAutoPageBreaks={() => handleUpdateBoard({ pageBreaks: [] })}
        onClearCopiedItem={() => setCopiedItem(null)}
        onExportPdf={handleExportPdf}
        onPrint={handlePrint}
        onAddProject={handleOpenAddProject}
        onSearchChange={setSearchQuery}
        onProjectFilterChange={setProjectFilter}
        onClearFilters={() => {
          setSearchQuery('');
          setProjectFilter('all');
        }}
        onImportExcel={handleImportExcel}
        onRequestReset={handleRequestReset}
      />

      <main>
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
            densityMode={densityMode}
            columnWidthMode={columnWidthMode}
            paperSize={paperSize}
            printLayoutMode={printLayoutMode}
            isPrinting={isPrinting}
            hasCopiedItem={Boolean(copiedItem)}
            searchQuery={searchQuery}
            typeFilter="all"
            projectFilter={projectFilter}
            onFitMetricsChange={handleFitMetricsChange}
            onRegisterExportTargets={registerExportTargets}
            onUpdateBoard={handleUpdateBoard}
            onEditProject={handleOpenEditProject}
            onDeleteProject={handleRequestDeleteProject}
            onMoveProject={handleMoveProject}
            onUpdateProjectAlign={handleUpdateProjectAlign}
            onAlignAllProjects={handleAlignAllProjects}
            onAddItem={handleOpenAddItem}
            onPasteItem={handlePasteItem}
            onEditItem={handleOpenEditItem}
            onDuplicateItem={handleDuplicateItem}
            onCopyItem={handleCopyItem}
            onDeleteItem={(item) => handleDeleteItemById(item.id)}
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

      {/* Confirmation Dialog */}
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

      {/* Toast Notifications */}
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
    </div>
  );
}
