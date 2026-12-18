'use client';

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  closestCenter,
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  ArrowDown,
  ArrowUp,
  LayoutGrid,
  Scissors,
  Table2,
  X,
} from 'lucide-react';
import {
  DEFAULT_TITLE_BOX,
  type BoardSettings,
  type ProjectWithItems,
  type TextAlign,
  type TimelineItem,
  type VerticalAlign,
} from '@/types/timeline';
import {
  DEFAULT_LEFT_COL_WIDTH,
  getBoardFontOption,
  normalizeBoardFontScale,
  normalizeLeftColWidth,
} from '@/lib/fonts';
import { stripRichText } from '@/lib/rich-text';
import type {
  LocalDragBroadcastPayload,
  RemoteDragState,
} from '@/types/realtime';
import { EventCardContent } from './EventCard';
import { FloatingTitleBox } from './FloatingTitleBox';
import { FooterNotes } from './FooterNotes';
import { MobileTimelineView } from './MobileTimelineView';
import {
  ProjectRow,
  sortProjectItemsUnified,
  type DropIndicatorState,
} from './ProjectRow';
import type { ViewMode } from './Toolbar';
import {
  BOARD_ZOOM_STEP,
  PAPER_METRICS,
  buildMonthGridTemplate,
  clampBoardZoom,
  computeMonthColumnWeights,
  parseCellDroppableId,
  type ColumnWidthMode,
  type PaperSize,
  type PrintLayoutMode,
} from './ui-utils';

export interface MoveItemRequest {
  itemId: string;
  targetProjectId: string;
  targetStartMonth: number;
  targetEndMonth: number;
  targetIndex?: number;
}

interface TimelineBoardProps {
  board: BoardSettings;
  projects: ProjectWithItems[];
  viewMode: ViewMode;
  zoomPercent: number;
  columnWidthMode: ColumnWidthMode;
  paperSize: PaperSize;
  printLayoutMode: PrintLayoutMode;
  isPrinting: boolean;
  hasCopiedItem: boolean;
  searchQuery: string;
  projectFilter: string;
  onFitMetricsChange: (metrics: { fitScale: number; pageCount: number }) => void;
  onChangeZoomPercent?: (updater: number | ((prev: number) => number)) => void;
  onRegisterExportTargets?: (getter: () => HTMLElement[]) => void;
  onUpdateBoard: (patch: Partial<BoardSettings>) => Promise<void> | void;
  onEditProject: (project: ProjectWithItems) => void;
  onDeleteProject: (project: ProjectWithItems) => void;
  onMoveProject: (index: number, direction: -1 | 1) => void;
  onUpdateProjectAlign: (projectId: string, verticalAlign: VerticalAlign) => void;
  onAlignAllProjects: (verticalAlign: VerticalAlign) => void;
  onBatchAddItems?: (project: ProjectWithItems) => void;
  onAddItem: (projectId: string, month: number) => void;
  onPasteItem: (projectId: string, month: number) => void;
  onEditItem: (item: TimelineItem) => void;
  onDuplicateItem: (item: TimelineItem) => void;
  onCopyItem: (item: TimelineItem) => void;
  onDeleteItem: (item: TimelineItem) => void;
  onMoveItem: (req: MoveItemRequest) => Promise<void> | void;
  onResizeSpan: (item: TimelineItem, nextEndMonth: number) => void;
  onUpdateItemAlign?: (item: TimelineItem, textAlign: TextAlign) => void;
  remoteDrags?: RemoteDragState[];
  onLocalDragStateChange?: (isDragging: boolean) => void;
  onLocalDragMove?: (payload: LocalDragBroadcastPayload) => void;
  onLocalDragEnd?: () => void;
}

type EditingHeaderKey =
  | null
  | { kind: 'leftHeader' }
  | { kind: 'month'; index: number };

interface FilteredProjectEntry {
  project: ProjectWithItems;
  visibleItems: TimelineItem[];
}

interface PageGroup {
  pageNumber: number;
  startIndex: number;
  breakProjectId: string | null;
  entries: FilteredProjectEntry[];
}

const gridCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  if (pointerCollisions.length > 0) {
    const itemHit = pointerCollisions.find(
      (c) => !String(c.id).startsWith('cell::')
    );
    return itemHit ? [itemHit] : [pointerCollisions[0]];
  }
  return closestCenter(args);
};

/**
 * Rough initial height estimate (in px at 1542px compact A3 width) used only
 * before actual DOM row heights are measured on first layout pass.
 */
function estimateCompactRowHeight(
  entry: FilteredProjectEntry,
  monthCount: number
): number {
  const safeCount = Math.max(1, monthCount);
  const counts = new Array<number>(safeCount).fill(0);
  let hasSpan = false;
  for (const item of entry.visibleItems) {
    if (item.endMonth > item.startMonth) {
      hasSpan = true;
    } else {
      const m = Math.min(safeCount, Math.max(1, item.startMonth)) - 1;
      counts[m] += 1;
    }
  }
  const maxSingle = Math.max(1, ...counts);
  return 16 + maxSingle * 26 + (hasSpan ? 30 : 0);
}

interface PageBreakControlBarProps {
  pageNumber: number;
  breakProjectId: string;
  breakIndex: number;
  isAutoMode: boolean;
  allEntries: FilteredProjectEntry[];
  prevBreakIndex: number;
  nextBreakIndex: number;
  onShift: (breakProjectId: string, delta: -1 | 1) => void;
  onMoveToProject: (oldProjectId: string, newProjectId: string) => void;
  onRemove: (breakProjectId: string) => void;
}

function PageBreakControlBar({
  pageNumber,
  breakProjectId,
  breakIndex,
  isAutoMode,
  allEntries,
  prevBreakIndex,
  nextBreakIndex,
  onShift,
  onMoveToProject,
  onRemove,
}: PageBreakControlBarProps) {
  const targetEntry = allEntries[breakIndex];
  const shortTitle =
    stripRichText(targetEntry?.project.title ?? '').split('\n')[0]?.slice(0, 42) ?? 'โครงการ';
  const canMoveUp = breakIndex > Math.max(1, prevBreakIndex + 1);
  const canMoveDown = breakIndex < Math.min(allEntries.length - 1, nextBreakIndex - 1);

  return (
    <div
      data-page-break-bar={breakProjectId}
      className="no-print print:hidden my-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-rose-400 bg-rose-50/95 px-3 py-1.5 text-xs text-rose-900 shadow-xs"
    >
      <div className="flex items-center gap-2 min-w-0">
        <Scissors className="w-3.5 h-3.5 text-rose-600 shrink-0" />
        <span className="font-bold truncate">
          จุดแบ่งหน้า: ขึ้นแผ่นที่ {pageNumber} ก่อน &ldquo;{shortTitle}&rdquo;
        </span>
        {isAutoMode && (
          <span className="rounded-full bg-rose-100 border border-rose-300 px-2 py-0.5 text-[10px] font-semibold text-rose-700 shrink-0">
            อัตโนมัติ
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={!canMoveUp}
          onClick={() => onShift(breakProjectId, -1)}
          title="เลื่อนจุดแบ่งหน้าขึ้น 1 โครงการ (ย้ายโครงการก่อนหน้าไปขึ้นแผ่นใหม่)"
          className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-white hover:bg-rose-100 disabled:opacity-40 disabled:cursor-not-allowed px-2 py-1 text-[11px] font-semibold text-rose-800 transition-colors"
        >
          <ArrowUp className="w-3 h-3" />
          เลื่อนขึ้น
        </button>

        <button
          type="button"
          disabled={!canMoveDown}
          onClick={() => onShift(breakProjectId, 1)}
          title="เลื่อนจุดแบ่งหน้าลง 1 โครงการ (ดึงโครงการแรกของแผ่นนี้กลับขึ้นแผ่นก่อนหน้า)"
          className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-white hover:bg-rose-100 disabled:opacity-40 disabled:cursor-not-allowed px-2 py-1 text-[11px] font-semibold text-rose-800 transition-colors"
        >
          <ArrowDown className="w-3 h-3" />
          เลื่อนลง
        </button>

        <select
          value={breakProjectId}
          onChange={(e) => onMoveToProject(breakProjectId, e.target.value)}
          aria-label="ย้ายจุดแบ่งหน้าไปก่อนโครงการ"
          className="max-w-[190px] rounded-md border border-rose-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 focus:border-rose-500 focus:outline-none"
        >
          {allEntries.map((entry, idx) => {
            if (idx === 0) return null;
            const disabled =
              idx <= prevBreakIndex || idx >= nextBreakIndex;
            return (
              <option key={entry.project.id} value={entry.project.id} disabled={disabled}>
                ก่อน: {idx + 1}. {stripRichText(entry.project.title).split('\n')[0]}
              </option>
            );
          })}
        </select>

        <button
          type="button"
          onClick={() => onRemove(breakProjectId)}
          title="ลบจุดแบ่งหน้านี้ (รวมกลับเป็นหน้าเดียว)"
          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 transition-colors"
        >
          <X className="w-3 h-3" />
          รวมหน้านี้
        </button>
      </div>
    </div>
  );
}

export function TimelineBoard({
  board,
  projects,
  viewMode,
  zoomPercent,
  columnWidthMode,
  paperSize,
  printLayoutMode,
  isPrinting,
  hasCopiedItem,
  searchQuery,
  projectFilter,
  onFitMetricsChange,
  onChangeZoomPercent,
  onRegisterExportTargets,
  onUpdateBoard,
  onEditProject,
  onDeleteProject,
  onMoveProject,
  onUpdateProjectAlign,
  onAlignAllProjects,
  onBatchAddItems,
  onAddItem,
  onPasteItem,
  onEditItem,
  onDuplicateItem,
  onCopyItem,
  onDeleteItem,
  onMoveItem,
  onResizeSpan,
  onUpdateItemAlign,
  remoteDrags = [],
  onLocalDragStateChange,
  onLocalDragMove,
  onLocalDragEnd,
}: TimelineBoardProps) {
  const [editingHeader, setEditingHeader] = useState<EditingHeaderKey>(null);
  const [headerDraft, setHeaderDraft] = useState('');
  const [activeDragItem, setActiveDragItem] = useState<TimelineItem | null>(null);
  const [dropIndicator, setDropIndicator] = useState<DropIndicatorState | null>(null);
  const latestDropTargetRef = useRef<DropIndicatorState | null>(null);
  const [mobileLayout, setMobileLayout] = useState<'cards' | 'table'>('cards');
  const [draftLeftColWidth, setDraftLeftColWidth] = useState<number | null>(null);
  const leftColResizeRef = useRef<{
    startX: number;
    startWidthPct: number;
    canvasWidthPx: number;
    latestWidthPct: number;
  } | null>(null);

  // Refs for Edit canvas, A3/A4 Preview viewport, Page 1 FloatingTitleBox canvas, Fit-1-Page, and sheet measurement
  const editCanvasRef = useRef<HTMLDivElement | null>(null);
  const page1CanvasRef = useRef<HTMLDivElement | null>(null);
  const fitOneFrameRef = useRef<HTMLElement | null>(null);
  const fitOneInnerRef = useRef<HTMLDivElement | null>(null);
  const fitOneContentRef = useRef<HTMLDivElement | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const sheetContentRefs = useRef<Array<HTMLDivElement | null>>([]);
  const fitOneScaleRef = useRef(1);
  const [fitOneScale, setFitOneScale] = useState(1);
  const [viewportScale, setViewportScale] = useState(1);

  const paper = PAPER_METRICS[paperSize];

  // Measured per-row heights & per-sheet heights in compact A3 mode (native 1542px width)
  const [measuredRowHeights, setMeasuredRowHeights] = useState<Record<string, number>>({});
  const [measuredHeaderHeight, setMeasuredHeaderHeight] = useState(32);
  const [measuredFooterHeight, setMeasuredFooterHeight] = useState(46);
  const [sheetHeights, setSheetHeights] = useState<number[]>([]);

  const isPreview = viewMode === 'preview';
  const isLocked = Boolean(board.isLocked);
  const compact = isPreview || isPrinting;
  const readOnly = isPreview || isPrinting || isLocked;

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    })
  );

  // Filter projects & items
  const filteredProjects = useMemo<FilteredProjectEntry[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects
      .filter((p) => projectFilter === 'all' || p.id === projectFilter)
      .map((project) => {
        const projectTitleMatches = q
          ? stripRichText(project.title).toLowerCase().includes(q)
          : false;
        const visibleItems = project.items.filter((item) => {
          if (!q) return true;
          if (projectTitleMatches) return true;
          return (
            stripRichText(item.title).toLowerCase().includes(q) ||
            stripRichText(item.dateLabel).toLowerCase().includes(q)
          );
        });
        return { project, visibleItems };
      })
      .filter(({ project, visibleItems }) => {
        if (!q) return true;
        if (stripRichText(project.title).toLowerCase().includes(q)) {
          return true;
        }
        return visibleItems.length > 0;
      });
  }, [projects, searchQuery, projectFilter]);

  const handleChangeNotes = useCallback(
    (nextNotes: string[]) => onUpdateBoard({ notes: nextNotes }),
    [onUpdateBoard]
  );

  const monthCount = Math.max(1, board.months.length);
  const fontOption = getBoardFontOption(board.fontFamily);
  const fontScalePct = normalizeBoardFontScale(board.fontScale);
  const fontScaleFactor = fontScalePct / 100;
  const projectFontScalePct = normalizeBoardFontScale(board.projectFontScale);
  const projectFontScaleFactor = projectFontScalePct / 100;
  const headerFontScalePct = normalizeBoardFontScale(board.headerFontScale);
  const headerFontScaleFactor = headerFontScalePct / 100;
  const persistedLeftColWidth = normalizeLeftColWidth(board.leftColWidth);
  const effectiveLeftColWidth = draftLeftColWidth ?? persistedLeftColWidth;
  const normalizedZoom = clampBoardZoom(zoomPercent);
  const zoomFactor = normalizedZoom / 100;
  // 100% = Fit to screen width; >100% = Wide horizontal scroll with frozen left column
  const isWideScrollMode = !compact && normalizedZoom > 100;
  const editCanvasWidthCss =
    normalizedZoom > 100
      ? `calc((100vw - 3rem) * ${zoomFactor})`
      : normalizedZoom < 100
        ? `${normalizedZoom}%`
        : undefined;
  const fontKey = `${fontOption.id}:${fontScalePct}:${projectFontScalePct}:${headerFontScalePct}:${effectiveLeftColWidth}:${normalizedZoom}`;
  const boardFontStyle = useMemo(
    () =>
      ({
        fontFamily: fontOption.cssFamily,
        '--board-font-scale': compact
          ? String(fontScaleFactor)
          : `calc(${fontScaleFactor} * var(--screen-fit-boost, 1) * ${zoomFactor})`,
        '--board-project-font-scale': compact
          ? String(projectFontScaleFactor)
          : `calc(${projectFontScaleFactor} * var(--screen-fit-boost, 1) * ${zoomFactor})`,
        '--board-header-font-scale': compact
          ? String(headerFontScaleFactor)
          : `calc(${headerFontScaleFactor} * var(--screen-fit-boost, 1) * ${zoomFactor})`,
      }) as React.CSSProperties,
    [
      fontOption.cssFamily,
      fontScaleFactor,
      projectFontScaleFactor,
      headerFontScaleFactor,
      compact,
      zoomFactor,
    ]
  );

  // Smooth Ctrl/Cmd + Wheel (and trackpad pinch-to-zoom) support in Edit Mode
  const wheelZoomAccumRef = useRef(0);
  useEffect(() => {
    if (compact || !onChangeZoomPercent) return;
    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      wheelZoomAccumRef.current += -e.deltaY;
      if (Math.abs(wheelZoomAccumRef.current) >= 24) {
        const direction = wheelZoomAccumRef.current > 0 ? 1 : -1;
        wheelZoomAccumRef.current = 0;
        onChangeZoomPercent((prev) =>
          clampBoardZoom(prev + direction * BOARD_ZOOM_STEP)
        );
      }
    };
    window.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      window.removeEventListener('wheel', handleWheel);
      wheelZoomAccumRef.current = 0;
    };
  }, [compact, onChangeZoomPercent]);

  // Draggable resize handlers for the leftmost Timeline column (10%..30%, double-click resets to 15%)
  const handleLeftColResizePointerDown = (
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (readOnly) return;
    e.preventDefault();
    e.stopPropagation();
    const canvasWidthPx =
      editCanvasRef.current?.getBoundingClientRect().width ?? 1280;
    if (canvasWidthPx <= 0) return;
    leftColResizeRef.current = {
      startX: e.clientX,
      startWidthPct: persistedLeftColWidth,
      canvasWidthPx,
      latestWidthPct: persistedLeftColWidth,
    };
    setDraftLeftColWidth(persistedLeftColWidth);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture errors in synthetic events
    }
  };

  const handleLeftColResizePointerMove = (
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    const drag = leftColResizeRef.current;
    if (!drag) return;
    e.preventDefault();
    const deltaPct = ((e.clientX - drag.startX) / drag.canvasWidthPx) * 100;
    const nextWidth = normalizeLeftColWidth(drag.startWidthPct + deltaPct);
    drag.latestWidthPct = nextWidth;
    setDraftLeftColWidth(nextWidth);
  };

  const finishLeftColResize = (
    e: React.PointerEvent<HTMLDivElement>,
    commit: boolean
  ) => {
    const drag = leftColResizeRef.current;
    if (!drag) return;
    leftColResizeRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore pointer capture release errors
    }
    const finalWidth = drag.latestWidthPct;
    setDraftLeftColWidth(null);
    if (commit && finalWidth !== persistedLeftColWidth) {
      void onUpdateBoard({ leftColWidth: finalWidth });
    }
  };

  const handleLeftColResizeDoubleClick = (
    e: React.MouseEvent<HTMLDivElement>
  ) => {
    if (readOnly) return;
    e.preventDefault();
    e.stopPropagation();
    leftColResizeRef.current = null;
    setDraftLeftColWidth(null);
    if (persistedLeftColWidth !== DEFAULT_LEFT_COL_WIDTH) {
      void onUpdateBoard({ leftColWidth: DEFAULT_LEFT_COL_WIDTH });
    }
  };

  // Compute shared dynamic month CSS Grid template (auto-fit by longest text or equal)
  const monthGridTemplate = useMemo(() => {
    const weights = computeMonthColumnWeights(
      filteredProjects,
      board.months,
      columnWidthMode
    );
    return buildMonthGridTemplate(weights);
  }, [filteredProjects, board.months, columnWidthMode]);

  // Fast lookup map of all items by ID for DnD
  const itemsById = useMemo(() => {
    const map = new Map<string, TimelineItem>();
    for (const p of projects) {
      for (const item of p.items) {
        map.set(item.id, item);
      }
    }
    return map;
  }, [projects]);

  // Determine manual vs auto page break indices
  const manualBreakSet = useMemo(
    () => new Set(board.pageBreaks ?? []),
    [board.pageBreaks]
  );

  const validManualBreakIndices = useMemo(() => {
    const indices: number[] = [];
    filteredProjects.forEach((entry, idx) => {
      if (idx > 0 && manualBreakSet.has(entry.project.id)) {
        indices.push(idx);
      }
    });
    return indices;
  }, [filteredProjects, manualBreakSet]);

  const isAutoBreakMode = validManualBreakIndices.length === 0;

  // Smart auto-computed breaks between whole project rows (zero mid-row slicing)
  const autoBreakIndices = useMemo(() => {
    if (!isAutoBreakMode || filteredProjects.length <= 1) return [];
    const PAGE1_TITLE_PAD = 48;
    const budget = paper.safeHeightPx;
    const breaks: number[] = [];

    let used = PAGE1_TITLE_PAD + measuredHeaderHeight;
    let countOnPage = 0;

    for (let i = 0; i < filteredProjects.length; i++) {
      const entry = filteredProjects[i];
      const rowH =
        measuredRowHeights[entry.project.id] ??
        estimateCompactRowHeight(entry, monthCount);
      const isLast = i === filteredProjects.length - 1;
      const neededWithFooter = rowH + (isLast ? measuredFooterHeight : 0);

      if (countOnPage > 0 && used + neededWithFooter > budget) {
        breaks.push(i);
        used = measuredHeaderHeight + rowH;
        countOnPage = 1;
      } else {
        used += rowH;
        countOnPage += 1;
      }
    }

    return breaks;
  }, [
    isAutoBreakMode,
    filteredProjects,
    measuredRowHeights,
    measuredHeaderHeight,
    measuredFooterHeight,
    paper.safeHeightPx,
    monthCount,
  ]);

  const effectiveBreakIndices = isAutoBreakMode
    ? autoBreakIndices
    : validManualBreakIndices;

  const effectiveBreakIds = useMemo(
    () =>
      effectiveBreakIndices
        .map((idx) => filteredProjects[idx]?.project.id)
        .filter((id): id is string => Boolean(id)),
    [effectiveBreakIndices, filteredProjects]
  );

  // Split filteredProjects into discrete A3 page groups
  const pageGroups = useMemo<PageGroup[]>(() => {
    if (filteredProjects.length === 0) {
      return [
        {
          pageNumber: 1,
          startIndex: 0,
          breakProjectId: null,
          entries: [],
        },
      ];
    }

    const groups: PageGroup[] = [];
    const cutPoints = [0, ...effectiveBreakIndices, filteredProjects.length];

    for (let g = 0; g < cutPoints.length - 1; g++) {
      const start = cutPoints[g];
      const end = cutPoints[g + 1];
      if (start >= end) continue;
      groups.push({
        pageNumber: groups.length + 1,
        startIndex: start,
        breakProjectId: start > 0 ? filteredProjects[start].project.id : null,
        entries: filteredProjects.slice(start, end),
      });
    }

    return groups;
  }, [filteredProjects, effectiveBreakIndices]);

  // Fit-on-1-Page ("พอดี 1 ใบ") binary-search solver:
  // Finds the largest scale s in [0.30, 1.00] where pre-scale width = paper.widthPx / s
  // produces scrollHeight * s <= paper.safeHeightPx (100% edge-to-edge width, strictly 1 page).
  useLayoutEffect(() => {
    if (!compact || printLayoutMode !== 'fit1') return;
    const innerEl = fitOneInnerRef.current;
    const contentEl = fitOneContentRef.current;
    if (!innerEl || !contentEl) return;

    const solveFitOne = () => {
      const MIN_SCALE = 0.3;
      const TOLERANCE = 0.005;
      const MAX_ITERATIONS = 9;

      // Check s = 1.0 first
      innerEl.style.width = `${paper.widthPx}px`;
      const heightAtOne = contentEl.scrollHeight;
      let best = 1;

      if (heightAtOne > paper.safeHeightPx) {
        let lo = MIN_SCALE;
        let hi = 1;
        best = MIN_SCALE;

        for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
          if (hi - lo < TOLERANCE) break;
          const mid = (lo + hi) / 2;
          innerEl.style.width = `${Math.ceil(paper.widthPx / mid)}px`;
          const h = contentEl.scrollHeight;
          if (h * mid <= paper.safeHeightPx) {
            best = mid;
            lo = mid;
          } else {
            hi = mid;
          }
        }
      }

      const finalized = Math.max(
        MIN_SCALE,
        Math.min(1, Math.floor(best * 1000) / 1000)
      );
      innerEl.style.width = `${Math.ceil(paper.widthPx / finalized)}px`;

      if (Math.abs(finalized - fitOneScaleRef.current) >= 0.003) {
        fitOneScaleRef.current = finalized;
        setFitOneScale(finalized);
        onFitMetricsChange({ fitScale: finalized, pageCount: 1 });
      } else {
        onFitMetricsChange({ fitScale: fitOneScaleRef.current, pageCount: 1 });
      }
    };

    solveFitOne();

    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) solveFitOne();
      });
    }

    return () => {
      cancelled = true;
    };
  }, [
    compact,
    printLayoutMode,
    paper.widthPx,
    paper.safeHeightPx,
    board,
    filteredProjects,
    monthGridTemplate,
    isPrinting,
    onFitMetricsChange,
  onChangeZoomPercent,
  ]);

  // Measure actual rendered row heights & per-sheet heights in Multi-Page compact mode
  useLayoutEffect(() => {
    if (!compact || printLayoutMode !== 'multipage') return;

    const measure = () => {
      const nextRowHeights: Record<string, number> = {};
      const nextSheetHeights: number[] = [];
      let headerH = measuredHeaderHeight;
      let footerH = measuredFooterHeight;

      sheetContentRefs.current.forEach((sheetEl, idx) => {
        if (!sheetEl || idx >= pageGroups.length) return;
        nextSheetHeights[idx] = Math.ceil(sheetEl.offsetHeight);

        const headerEl = sheetEl.querySelector<HTMLElement>('[data-table-header="true"]');
        if (headerEl && headerEl.offsetHeight > 0) {
          headerH = Math.ceil(headerEl.offsetHeight);
        }

        const footerEl = sheetEl.querySelector<HTMLElement>('.footer-notes');
        if (footerEl && footerEl.offsetHeight > 0) {
          footerH = Math.ceil(footerEl.offsetHeight);
        }

        const rows = sheetEl.querySelectorAll<HTMLElement>('[data-project-row-id]');
        rows.forEach((rowEl) => {
          const id = rowEl.dataset.projectRowId;
          if (id) {
            nextRowHeights[id] = Math.ceil(rowEl.offsetHeight);
          }
        });
      });

      setMeasuredHeaderHeight((prev) => (Math.abs(prev - headerH) > 2 ? headerH : prev));
      setMeasuredFooterHeight((prev) => (Math.abs(prev - footerH) > 2 ? footerH : prev));

      setMeasuredRowHeights((prev) => {
        const keys = Object.keys(nextRowHeights);
        if (
          keys.length === Object.keys(prev).length &&
          keys.every((k) => Math.abs((prev[k] ?? 0) - nextRowHeights[k]) <= 2)
        ) {
          return prev;
        }
        return { ...prev, ...nextRowHeights };
      });

      setSheetHeights((prev) => {
        if (
          prev.length === nextSheetHeights.length &&
          prev.every((h, i) => Math.abs(h - nextSheetHeights[i]) <= 2)
        ) {
          return prev;
        }
        return nextSheetHeights;
      });
    };

    measure();

    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) measure();
      });
    }

    return () => {
      cancelled = true;
    };
  }, [
    compact,
    printLayoutMode,
    paperSize,
    board,
    filteredProjects,
    monthGridTemplate,
    pageGroups,
    measuredHeaderHeight,
    measuredFooterHeight,
  ]);

  // Report native 100% scale + actual pageCount to Toolbar when in multipage mode
  useEffect(() => {
    if (printLayoutMode === 'multipage') {
      onFitMetricsChange({
        fitScale: 1,
        pageCount: pageGroups.length,
      });
    }
  }, [printLayoutMode, pageGroups.length, onFitMetricsChange]);

  // Register getter for unscaled A3/A4 sheet elements used by direct PDF export
  useEffect(() => {
    if (!onRegisterExportTargets) return;
    onRegisterExportTargets(() => {
      if (printLayoutMode === 'fit1') {
        return fitOneFrameRef.current ? [fitOneFrameRef.current] : [];
      }
      return sheetContentRefs.current
        .slice(0, pageGroups.length)
        .filter((el): el is HTMLDivElement => Boolean(el));
    });
  }, [onRegisterExportTargets, printLayoutMode, pageGroups.length]);

  // Reset horizontal scroll when switching viewMode or mobile layout
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ left: 0 });
    }
  }, [viewMode, mobileLayout]);

  // Measure preview viewport width so A3/A4 sheets scale cleanly to fit laptop & mobile screens
  useEffect(() => {
    if (!isPreview) {
      setViewportScale(1);
      return;
    }
    const container = previewContainerRef.current;
    if (!container) return;

    const updateViewportScale = () => {
      const viewportWidth =
        typeof window !== 'undefined' ? window.innerWidth : container.clientWidth;
      const available = Math.min(container.clientWidth, viewportWidth) - 24;
      if (available <= 0) return;
      setViewportScale(Math.min(1, available / paper.widthPx));
    };

    updateViewportScale();
    const ro = new ResizeObserver(updateViewportScale);
    ro.observe(container);
    window.addEventListener('resize', updateViewportScale);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateViewportScale);
    };
  }, [isPreview, paper.widthPx, printLayoutMode]);

  // Page Break mutation helpers (materialize auto breaks into explicit pageBreaks when edited)
  const commitPageBreaks = (nextIds: string[]) => {
    // Keep ordered by project appearance & exclude index 0
    const allowedSet = new Set(nextIds);
    const ordered = projects
      .filter((p, idx) => idx > 0 && allowedSet.has(p.id))
      .map((p) => p.id);
    onUpdateBoard({ pageBreaks: ordered });
  };

  const handleTogglePageBreak = (projectId: string) => {
    const base = isAutoBreakMode ? [...effectiveBreakIds] : [...(board.pageBreaks ?? [])];
    if (base.includes(projectId)) {
      commitPageBreaks(base.filter((id) => id !== projectId));
    } else {
      commitPageBreaks([...base, projectId]);
    }
  };

  const handleShiftPageBreak = (breakProjectId: string, delta: -1 | 1) => {
    const currentIdx = filteredProjects.findIndex(
      (e) => e.project.id === breakProjectId
    );
    if (currentIdx < 0) return;
    const nextIdx = currentIdx + delta;
    if (nextIdx <= 0 || nextIdx >= filteredProjects.length) return;
    const nextProjectId = filteredProjects[nextIdx].project.id;

    const base = isAutoBreakMode ? [...effectiveBreakIds] : [...(board.pageBreaks ?? [])];
    const replaced = base.map((id) => (id === breakProjectId ? nextProjectId : id));
    commitPageBreaks(replaced);
  };

  const handleMoveBreakToProject = (oldProjectId: string, newProjectId: string) => {
    if (oldProjectId === newProjectId) return;
    const base = isAutoBreakMode ? [...effectiveBreakIds] : [...(board.pageBreaks ?? [])];
    const replaced = base.map((id) => (id === oldProjectId ? newProjectId : id));
    commitPageBreaks(replaced);
  };

  const handleRemovePageBreak = (breakProjectId: string) => {
    const base = isAutoBreakMode ? [...effectiveBreakIds] : [...(board.pageBreaks ?? [])];
    commitPageBreaks(base.filter((id) => id !== breakProjectId));
  };

  // Inline header edit helpers
  const startHeaderEdit = (key: EditingHeaderKey, initialValue: string) => {
    if (readOnly || !key) return;
    setEditingHeader(key);
    setHeaderDraft(initialValue);
  };

  const commitHeaderEdit = () => {
    if (!editingHeader) return;
    const key = editingHeader;
    const trimmed = headerDraft.trim();
    setEditingHeader(null);

    if (key.kind === 'leftHeader') {
      if (trimmed && trimmed !== board.leftHeader) {
        onUpdateBoard({ leftHeader: trimmed });
      }
    } else if (key.kind === 'month') {
      if (trimmed && trimmed !== board.months[key.index]) {
        const nextMonths = board.months.map((m, i) =>
          i === key.index ? trimmed : m
        );
        onUpdateBoard({ months: nextMonths });
      }
    }
  };

  const broadcastDragPosition = (
    item: TimelineItem,
    translatedRect: { left: number; top: number; width: number; height: number } | null | undefined,
    overId?: string | null
  ) => {
    if (!onLocalDragMove || !translatedRect || !editCanvasRef.current) return;
    const canvasRect = editCanvasRef.current.getBoundingClientRect();
    if (canvasRect.width <= 0 || canvasRect.height <= 0) return;

    const centerX = translatedRect.left + translatedRect.width / 2;
    const centerY = translatedRect.top + translatedRect.height / 2;
    const xPct = Math.max(
      0,
      Math.min(100, ((centerX - canvasRect.left) / canvasRect.width) * 100)
    );
    const yPct = Math.max(
      0,
      Math.min(100, ((centerY - canvasRect.top) / canvasRect.height) * 100)
    );

    let targetProjectId: string | undefined;
    let targetMonth: number | undefined;
    if (overId) {
      const cellTarget = parseCellDroppableId(overId);
      if (cellTarget) {
        targetProjectId = cellTarget.projectId;
        targetMonth = cellTarget.month;
      } else {
        const overItem = itemsById.get(overId);
        if (overItem) {
          targetProjectId = overItem.projectId;
          targetMonth = overItem.startMonth;
        }
      }
    }

    onLocalDragMove({
      boardId: board.id,
      itemId: item.id,
      itemTitle: item.title,
      itemDateLabel: item.dateLabel,
      itemType: item.type,
      itemCustomColor: item.customColor,
      itemTextAlign: item.textAlign,
      xPct: Math.round(xPct * 100) / 100,
      yPct: Math.round(yPct * 100) / 100,
      targetProjectId,
      targetMonth,
    });
  };

  const computeDropTarget = useCallback(
    (
      activeItem: TimelineItem,
      over: DragMoveEvent['over'] | DragEndEvent['over'],
      translatedRect: { left: number; top: number; width: number; height: number } | null | undefined
    ): DropIndicatorState | null => {
      if (!over) return null;
      const overId = String(over.id);
      const cellTarget = parseCellDroppableId(overId);
      const pointerX = translatedRect
        ? translatedRect.left + translatedRect.width / 2
        : null;
      const pointerY = translatedRect
        ? translatedRect.top + translatedRect.height / 2
        : null;

      if (cellTarget) {
        const targetProject = projects.find((p) => p.id === cellTarget.projectId);
        const withoutActive = sortProjectItemsUnified(
          targetProject?.items ?? []
        ).filter((i) => i.id !== activeItem.id);

        if (withoutActive.length === 0) {
          return {
            projectId: cellTarget.projectId,
            month: cellTarget.month,
            index: 0,
            edge: 'top',
          };
        }

        const isNearTop = pointerY !== null && pointerY < over.rect.top + 24;
        return {
          projectId: cellTarget.projectId,
          month: cellTarget.month,
          index: isNearTop ? 0 : withoutActive.length,
          edge: isNearTop ? 'top' : 'bottom',
        };
      }

      const overItem = itemsById.get(overId);
      if (!overItem) return null;

      const targetProjectId = overItem.projectId;
      const targetProject = projects.find((p) => p.id === targetProjectId);
      const unifiedAll = sortProjectItemsUnified(targetProject?.items ?? []);

      // Determine target month:
      // - If dragging a card onto a spanning card, keep its own month if already overlapping,
      //   or map horizontal pointer position across the spanning card's months.
      let targetMonth = overItem.startMonth;
      if (overItem.endMonth > overItem.startMonth) {
        if (
          activeItem.projectId === targetProjectId &&
          activeItem.startMonth >= overItem.startMonth &&
          activeItem.startMonth <= overItem.endMonth
        ) {
          targetMonth = activeItem.startMonth;
        } else if (pointerX !== null && over.rect.width > 0) {
          const spanLen = overItem.endMonth - overItem.startMonth + 1;
          const frac = Math.max(
            0,
            Math.min(0.999, (pointerX - over.rect.left) / over.rect.width)
          );
          targetMonth = overItem.startMonth + Math.floor(frac * spanLen);
        }
      } else if (
        activeItem.endMonth > activeItem.startMonth &&
        activeItem.projectId === targetProjectId &&
        overItem.startMonth >= activeItem.startMonth &&
        overItem.startMonth <= activeItem.endMonth
      ) {
        // Dragging a spanning card vertically over a single-month card within its own span:
        // keep the spanning card's horizontal startMonth unchanged!
        targetMonth = activeItem.startMonth;
      }

      if (overItem.id === activeItem.id) {
        const ownIdx = unifiedAll.findIndex((i) => i.id === activeItem.id);
        return {
          projectId: targetProjectId,
          month: activeItem.startMonth,
          index: ownIdx >= 0 ? ownIdx : 0,
        };
      }

      const withoutActive = unifiedAll.filter((i) => i.id !== activeItem.id);
      const overIdx = withoutActive.findIndex((i) => i.id === overItem.id);
      if (overIdx < 0) {
        return {
          projectId: targetProjectId,
          month: targetMonth,
          index: withoutActive.length,
        };
      }

      const overMidY = over.rect.top + over.rect.height / 2;
      const insertAfter = pointerY !== null && pointerY >= overMidY;
      return {
        projectId: targetProjectId,
        month: targetMonth,
        index: insertAfter ? overIdx + 1 : overIdx,
        overItemId: overItem.id,
        position: insertAfter ? 'after' : 'before',
      };
    },
    [itemsById, projects]
  );

  // DnD handlers
  const handleDragStart = (event: DragStartEvent) => {
    const item = itemsById.get(String(event.active.id)) ?? null;
    setActiveDragItem(item);
    setDropIndicator(null);
    latestDropTargetRef.current = null;
    onLocalDragStateChange?.(true);
    if (item) {
      broadcastDragPosition(
        item,
        event.active.rect.current.translated ?? event.active.rect.current.initial,
        null
      );
    }
  };

  const handleDragMove = (event: DragMoveEvent) => {
    const item = itemsById.get(String(event.active.id));
    if (!item) return;
    const translated = event.active.rect.current.translated;
    const nextDrop = computeDropTarget(item, event.over, translated);
    latestDropTargetRef.current = nextDrop;
    setDropIndicator((prev) => {
      if (
        prev?.projectId === nextDrop?.projectId &&
        prev?.month === nextDrop?.month &&
        prev?.index === nextDrop?.index &&
        prev?.overItemId === nextDrop?.overItemId &&
        prev?.position === nextDrop?.position &&
        prev?.edge === nextDrop?.edge
      ) {
        return prev;
      }
      return nextDrop;
    });

    broadcastDragPosition(
      item,
      translated,
      event.over ? String(event.over.id) : null
    );
  };

  const handleDragCancel = () => {
    setActiveDragItem(null);
    setDropIndicator(null);
    latestDropTargetRef.current = null;
    onLocalDragStateChange?.(false);
    onLocalDragEnd?.();
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const lastIndicator = latestDropTargetRef.current;
    setActiveDragItem(null);
    setDropIndicator(null);
    latestDropTargetRef.current = null;
    onLocalDragStateChange?.(false);
    onLocalDragEnd?.();
    const { active, over } = event;
    if (!over) return;

    const activeItem = itemsById.get(String(active.id));
    if (!activeItem) return;

    const isSingleMonth = activeItem.startMonth === activeItem.endMonth;
    const computed =
      computeDropTarget(activeItem, over, active.rect.current.translated) ??
      lastIndicator;

    let targetProjectId: string;
    let targetStartMonth: number;
    let targetIndex: number | undefined;

    if (computed) {
      targetProjectId = computed.projectId;
      targetStartMonth = computed.month;
      targetIndex = computed.index;
    } else {
      const overId = String(over.id);
      const cellTarget = parseCellDroppableId(overId);
      if (cellTarget) {
        targetProjectId = cellTarget.projectId;
        targetStartMonth = cellTarget.month;
        targetIndex = undefined;
      } else {
        const overItem = itemsById.get(overId);
        if (!overItem) return;
        targetProjectId = overItem.projectId;
        targetStartMonth = overItem.startMonth;
        targetIndex = undefined;
      }
    }

    const duration = Math.max(0, activeItem.endMonth - activeItem.startMonth);
    const targetEndMonth = Math.min(monthCount, targetStartMonth + duration);

    if (
      activeItem.projectId === targetProjectId &&
      activeItem.startMonth === targetStartMonth &&
      activeItem.endMonth === targetEndMonth
    ) {
      if (targetIndex === undefined) return;
      const targetProject = projects.find((p) => p.id === targetProjectId);
      const unifiedAll = sortProjectItemsUnified(targetProject?.items ?? []);
      const currentIdx = unifiedAll.findIndex((i) => i.id === activeItem.id);
      if (currentIdx === targetIndex) {
        return;
      }
    }

    onMoveItem({
      itemId: activeItem.id,
      targetProjectId,
      targetStartMonth,
      targetEndMonth,
      targetIndex,
    });
  };

  // Reusable 13-Column Table Header Row (used on Edit Mode and repeated on EVERY A3 Page!)
  const renderTableHeaderRow = (allowEdit: boolean, stickyHeader = false) => (
    <div
      data-table-header="true"
      style={
        stickyHeader
          ? { top: 'var(--sticky-chrome-height, 0px)' }
          : undefined
      }
      className={`flex items-stretch border border-slate-400 bg-slate-200 text-slate-900 font-bold ${
        stickyHeader
          ? 'sticky z-[25] border-b-2 border-b-slate-500/80 shadow-[0_2px_6px_-1px_rgba(15,23,42,0.16)] print:static print:border-b print:border-b-slate-400 print:shadow-none'
          : ''
      }`}
    >
      {/* Left Header (dynamic leftColWidth%) + 1-click Bulk Vertical Align + Draggable Resizer */}
      <div
        style={{
          width: `${effectiveLeftColWidth}%`,
          fontSize: compact
            ? 'calc(10.5px * var(--board-header-font-scale, 1))'
            : 'calc(12px * var(--board-header-font-scale, 1))',
        }}
        className={`group/lefthead shrink-0 border-r border-slate-400 flex items-center justify-center text-center ${
          stickyHeader && isWideScrollMode
            ? 'sticky left-0 z-[30] bg-slate-200 shadow-[2px_0_5px_-2px_rgba(15,23,42,0.18)] print:static print:shadow-none'
            : 'relative'
        } ${compact ? 'px-1 py-1' : 'px-2 py-2'}`}
      >
        {allowEdit && editingHeader?.kind === 'leftHeader' ? (
          <input
            type="text"
            value={headerDraft}
            onChange={(e) => setHeaderDraft(e.target.value)}
            onBlur={commitHeaderEdit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitHeaderEdit();
              } else if (e.key === 'Escape') {
                setEditingHeader(null);
              }
            }}
            autoFocus
            className="w-full rounded border border-sky-500 bg-white px-1 py-0.5 text-center text-xs font-bold text-slate-900 focus:outline-none"
          />
        ) : (
          <span
            onClick={
              allowEdit
                ? () => startHeaderEdit({ kind: 'leftHeader' }, board.leftHeader)
                : undefined
            }
            title={allowEdit ? 'คลิกเพื่อแก้ไขหัวคอลัมน์' : undefined}
            className={
              allowEdit
                ? 'cursor-text rounded px-1.5 py-0.5 hover:bg-white/70 transition-colors'
                : ''
            }
          >
            {board.leftHeader}
          </span>
        )}

        {allowEdit && editingHeader?.kind !== 'leftHeader' && (
          <div
            data-bulk-align-controls="true"
            className="no-print print:hidden absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5 rounded bg-white/85 border border-slate-300/80 px-0.5 py-0.5 shadow-2xs opacity-75 group-hover/lefthead:opacity-100 transition-opacity"
          >
            <button
              type="button"
              onClick={() => onAlignAllProjects('top')}
              title="จัดทุกโครงการชิดบน"
              aria-label="จัดทุกโครงการชิดบน"
              className="p-0.5 rounded text-slate-600 hover:bg-sky-100 hover:text-sky-800 transition-colors"
            >
              <AlignVerticalJustifyStart className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onAlignAllProjects('middle')}
              title="จัดทุกโครงการกึ่งกลาง"
              aria-label="จัดทุกโครงการกึ่งกลาง"
              className="p-0.5 rounded text-slate-600 hover:bg-sky-100 hover:text-sky-800 transition-colors"
            >
              <AlignVerticalJustifyCenter className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onAlignAllProjects('bottom')}
              title="จัดทุกโครงการชิดล่าง"
              aria-label="จัดทุกโครงการชิดล่าง"
              className="p-0.5 rounded text-slate-600 hover:bg-sky-100 hover:text-sky-800 transition-colors"
            >
              <AlignVerticalJustifyEnd className="w-3 h-3" />
            </button>
          </div>
        )}
        {allowEdit && (
          <div
            data-left-col-resizer="true"
            role="separator"
            aria-orientation="vertical"
            aria-label="ลากเพื่อปรับความกว้างช่อง Timeline (ดับเบิลคลิกเพื่อรีเซ็ต 15%)"
            title="ลากซ้าย–ขวาเพื่อปรับความกว้างช่อง Timeline (10%–30%) · ดับเบิลคลิกเพื่อรีเซ็ต 15%"
            onPointerDown={handleLeftColResizePointerDown}
            onPointerMove={handleLeftColResizePointerMove}
            onPointerUp={(e) => finishLeftColResize(e, true)}
            onPointerCancel={(e) => finishLeftColResize(e, false)}
            onDoubleClick={handleLeftColResizeDoubleClick}
            className="no-print print:hidden group/resizer absolute top-0 -right-1 bottom-0 z-30 w-2 cursor-col-resize select-none touch-none flex items-center justify-center"
          >
            <span
              className={`block h-full w-[3px] rounded-full transition-colors ${
                draftLeftColWidth !== null
                  ? 'bg-sky-500'
                  : 'bg-transparent group-hover/resizer:bg-sky-500'
              }`}
            />
            {draftLeftColWidth !== null && (
              <span className="pointer-events-none absolute top-full mt-1 left-1/2 -translate-x-1/2 rounded bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-md whitespace-nowrap">
                {draftLeftColWidth}%
              </span>
            )}
          </div>
        )}
      </div>

      {/* Dynamic Month Headers (100 - leftColWidth%, shared gridTemplateColumns) */}
      <div
        className="shrink-0 grid"
        style={{
          width: `${100 - effectiveLeftColWidth}%`,
          gridTemplateColumns: monthGridTemplate,
        }}
      >
        {board.months.map((monthLabel, idx) => {
          const isEditingThis =
            allowEdit &&
            editingHeader?.kind === 'month' &&
            editingHeader.index === idx;
          return (
            <div
              key={idx}
              style={{
                fontSize: compact
                  ? 'calc(10.5px * var(--board-header-font-scale, 1))'
                  : 'calc(12px * var(--board-header-font-scale, 1))',
              }}
              className={`border-r border-slate-400/80 last:border-r-0 flex items-center justify-center text-center ${
                compact ? 'px-0.5 py-1' : 'px-1 py-2'
              }`}
            >
              {isEditingThis ? (
                <input
                  type="text"
                  value={headerDraft}
                  onChange={(e) => setHeaderDraft(e.target.value)}
                  onBlur={commitHeaderEdit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitHeaderEdit();
                    } else if (e.key === 'Escape') {
                      setEditingHeader(null);
                    }
                  }}
                  autoFocus
                  className="w-full rounded border border-sky-500 bg-white px-0.5 py-0.5 text-center text-xs font-bold text-slate-900 focus:outline-none"
                />
              ) : (
                <span
                  onClick={
                    allowEdit
                      ? () =>
                          startHeaderEdit({ kind: 'month', index: idx }, monthLabel)
                      : undefined
                  }
                  title={allowEdit ? 'คลิกเพื่อแก้ไขชื่อเดือน' : undefined}
                  className={
                    allowEdit
                      ? 'cursor-text rounded px-1 py-0.5 hover:bg-white/70 transition-colors'
                      : ''
                  }
                >
                  {monthLabel}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  // =========================================================================
  // Preview & Real Print Mode — Fit-on-1-Page ("พอดี 1 ใบ") OR Multi-Page ("แยกหน้า")
  // =========================================================================
  if (isPreview || isPrinting) {
    const effectivePreviewScale = isPrinting ? 1 : viewportScale;
    const scaledSheetWidth = Math.round(paper.widthPx * effectivePreviewScale);
    const scaledFitOneHeight = Math.round(
      paper.heightPx * effectivePreviewScale
    );

    // ----- Mode A: Fit-on-1-Page ("พอดี 1 ใบ") -----
    if (printLayoutMode === 'fit1') {
      return (
        <div
          ref={previewContainerRef}
          className="a3-print-outer w-full max-w-[100vw] overflow-x-auto min-h-[calc(100vh-100px)] bg-slate-300/75 py-5 px-3 sm:px-4"
        >
          {/* Top Info Strip + Print Dialog Reminder (hidden on print) */}
          <div className="no-print print:hidden mb-3 flex flex-col items-center gap-1 text-center">
            <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-slate-800 font-medium">
              <span>
                จำลองหน้ากระดาษ <strong>{paper.label}</strong>
              </span>
              <span className="text-slate-400">|</span>
              <span>
                โหมด <strong>พอดี 1 ใบ (เต็มความกว้าง 100%)</strong> · สเกล{' '}
                <strong>{Math.round(fitOneScale * 100)}%</strong>
              </span>
            </div>
            <div className="text-[11px] text-slate-600">
              คำแนะนำตอนพิมพ์: เลือกกระดาษ <strong>{paper.shortLabel}</strong> ·{' '}
              <strong>แนวนอน (Landscape)</strong> · สัดส่วน <strong>100%</strong> ·
              เปิด <strong>กราฟิกพื้นหลัง</strong> · <strong>พอดี 1 แผ่น</strong>
            </div>
          </div>

          {/* Screen-only viewport-fitted wrapper (reset to 100% width / transform:none on @media print) */}
          <div
            className="a3-print-sheet relative mx-auto bg-white shadow-2xl border border-slate-400/60 overflow-hidden"
            style={
              isPrinting
                ? undefined
                : {
                    width: `${scaledSheetWidth}px`,
                    height: `${scaledFitOneHeight}px`,
                  }
            }
          >
            <div
              className="a3-viewport-wrapper relative"
              style={
                isPrinting
                  ? undefined
                  : {
                      width: `${paper.widthPx}px`,
                      height: `${paper.heightPx}px`,
                      transformOrigin: 'top left',
                      transform: `scale(${effectivePreviewScale})`,
                    }
              }
            >
              {/* Single 1-Page Frame: position:absolute inner prevents document-flow overflow & double-shrinking */}
              <section
                ref={fitOneFrameRef}
                data-fit-one-page="true"
                data-paper-size={paperSize}
                className="fit-one-page-frame relative bg-white overflow-hidden"
                style={
                  {
                    width: isPrinting ? '100%' : `${paper.widthPx}px`,
                    height: isPrinting
                      ? `${paper.safePrintHeightMm}mm`
                      : `${paper.heightPx}px`,
                    '--fit-one-scale': String(fitOneScale),
                  } as React.CSSProperties
                }
              >
                <div
                  ref={fitOneInnerRef}
                  className="fit-one-page-inner"
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: `${Math.ceil(paper.widthPx / fitOneScale)}px`,
                    transformOrigin: 'top left',
                    transform: `scale(${fitOneScale})`,
                  }}
                >
                  <div
                    ref={fitOneContentRef}
                    data-board-font={fontOption.id}
                    data-board-font-scale={fontScalePct}
                    data-board-project-font-scale={projectFontScalePct}
                    data-left-col-width={effectiveLeftColWidth}
                    style={boardFontStyle}
                    className="relative w-full bg-white text-slate-900"
                  >
                    <FloatingTitleBox
                      title={board.title}
                      titleBox={board.titleBox ?? DEFAULT_TITLE_BOX}
                      boardCanvasRef={fitOneContentRef}
                      isPrinting={isPrinting || isLocked}
                      onUpdate={(patch) => onUpdateBoard(patch)}
                    />

                    {renderTableHeaderRow(false)}

                    {filteredProjects.length === 0 ? (
                      <div className="border-x border-b border-slate-400 py-14 text-center text-sm text-slate-500 bg-white">
                        ไม่พบโครงการหรือกิจกรรมที่ตรงกับเงื่อนไขการค้นหา
                      </div>
                    ) : (
                      filteredProjects.map(({ project, visibleItems }) => {
                        const realIndex = projects.findIndex(
                          (p) => p.id === project.id
                        );
                        return (
                          <ProjectRow
                            key={project.id}
                            project={project}
                            visibleItems={visibleItems}
                            monthGridTemplate={monthGridTemplate}
                            monthCount={monthCount}
                            leftColWidth={effectiveLeftColWidth}
                            fontKey={fontKey}
                            index={realIndex}
                            totalProjects={projects.length}
                            compact={true}
                            readOnly={true}
                            hasPageBreakBefore={manualBreakSet.has(project.id)}
                            onEditProject={onEditProject}
                            onDeleteProject={onDeleteProject}
                            onMoveProject={onMoveProject}
                            onUpdateProjectAlign={onUpdateProjectAlign}
                            onTogglePageBreak={handleTogglePageBreak}
                            onAddItem={onAddItem}
                            onEditItem={onEditItem}
                            onResizeSpan={onResizeSpan}
                            onDeleteItem={onDeleteItem}
                          />
                        );
                      })
                    )}

                    <FooterNotes
                      notes={board.notes}
                      compact={true}
                      readOnly={true}
                      onChangeNotes={(nextNotes) =>
                        onUpdateBoard({ notes: nextNotes })
                      }
                    />
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      );
    }

    // ----- Mode B: Multi-Page ("แยกหน้า") — Discrete Native 100%-Width Per-Page Sheets -----
    return (
      <div
        ref={previewContainerRef}
        className="a3-print-outer w-full max-w-[100vw] overflow-x-auto min-h-[calc(100vh-100px)] bg-slate-300/75 py-5 px-3 sm:px-4"
      >
        {/* Top Info Strip + Helpful Print Dialog Reminder (hidden on print) */}
        <div className="no-print print:hidden mb-3 flex flex-col items-center gap-1 text-center">
          <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-slate-800 font-medium">
            <span>
              จำลองหน้ากระดาษ <strong>{paper.label}</strong>
            </span>
            <span className="text-slate-400">|</span>
            <span>
              ขนาดพิมพ์จริง <strong>100% เต็มหน้า</strong> · รวม{' '}
              <strong>
                {pageGroups.length} แผ่น {paper.shortLabel}
              </strong>{' '}
              ({isAutoBreakMode ? 'แบ่งหน้าอัตโนมัติไม่ตัดกลางแถว' : 'แบ่งหน้าแบบกำหนดเอง'})
            </span>
          </div>
          <div className="text-[11px] text-slate-600">
            คำแนะนำตอนพิมพ์: เลือกกระดาษ <strong>{paper.shortLabel}</strong> ·{' '}
            <strong>แนวนอน (Landscape)</strong> · สัดส่วน <strong>100%</strong> ·
            เปิด <strong>กราฟิกพื้นหลัง</strong> · <strong>พิมพ์หน้าเดียว (1-sided)</strong>
          </div>
        </div>

        {/* Render each sheet cleanly */}
        <div className="min-w-fit mx-auto flex flex-col items-center gap-4 print:block print:gap-0">
          {pageGroups.map((group, pageIdx) => {
            const isFirstPage = pageIdx === 0;
            const isLastPage = pageIdx === pageGroups.length - 1;
            const measuredH = sheetHeights[pageIdx] ?? 0;
            const usagePct =
              measuredH > 0
                ? Math.round((measuredH / paper.heightPx) * 100)
                : 0;
            const isOverflow = usagePct > 100;
            const displayHeightPx = Math.max(paper.heightPx, measuredH);
            const scaledHeightPx = Math.round(
              displayHeightPx * effectivePreviewScale
            );

            const breakPositionInList = effectiveBreakIndices.indexOf(group.startIndex);
            const prevBreakIndex =
              breakPositionInList > 0
                ? effectiveBreakIndices[breakPositionInList - 1]
                : 0;
            const nextBreakIndex =
              breakPositionInList >= 0 &&
              breakPositionInList < effectiveBreakIndices.length - 1
                ? effectiveBreakIndices[breakPositionInList + 1]
                : filteredProjects.length;

            return (
              <React.Fragment key={group.pageNumber}>
                {/* Movable Page Break Control Bar between sheets (hidden on print) */}
                {!isFirstPage && group.breakProjectId && (
                  <div
                    className="no-print print:hidden w-full"
                    style={{ maxWidth: `${scaledSheetWidth}px` }}
                  >
                    <PageBreakControlBar
                      pageNumber={group.pageNumber}
                      breakProjectId={group.breakProjectId}
                      breakIndex={group.startIndex}
                      isAutoMode={isAutoBreakMode}
                      allEntries={filteredProjects}
                      prevBreakIndex={prevBreakIndex}
                      nextBreakIndex={nextBreakIndex}
                      onShift={handleShiftPageBreak}
                      onMoveToProject={handleMoveBreakToProject}
                      onRemove={handleRemovePageBreak}
                    />
                  </div>
                )}

                {/* Per-Sheet Fit Status Badge above each sheet (hidden on print) */}
                <div
                  className="no-print print:hidden w-full flex items-center justify-between text-xs -mb-2.5"
                  style={{ maxWidth: `${scaledSheetWidth}px` }}
                >
                  <span
                    data-sheet-status-badge={group.pageNumber}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                      isOverflow
                        ? 'bg-rose-50 text-rose-700 border-rose-300'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-300'
                    }`}
                  >
                    {isOverflow
                      ? `แผ่นที่ ${group.pageNumber} / ${pageGroups.length} · ล้นแผ่น ${usagePct}% — กด ▲ เลื่อนจุดแบ่งหน้าขึ้น`
                      : `แผ่นที่ ${group.pageNumber} / ${pageGroups.length} · ใช้พื้นที่ ${usagePct || '—'}% (พอดีแผ่น)`}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {group.entries.length} โครงการ
                  </span>
                </div>

                {/* Explicit Page Sheet (100% native width on print, viewport-fitted on screen) */}
                <section
                  data-a3-page={group.pageNumber}
                  data-paper-size={paperSize}
                  className="a3-page-sheet relative bg-white shadow-2xl border border-slate-400/60 overflow-visible"
                  style={
                    isPrinting
                      ? undefined
                      : {
                          width: `${scaledSheetWidth}px`,
                          height: `${scaledHeightPx}px`,
                        }
                  }
                >
                  <div
                    className="a3-viewport-wrapper relative"
                    style={
                      isPrinting
                        ? undefined
                        : {
                            width: `${paper.widthPx}px`,
                            minHeight: `${paper.heightPx}px`,
                            transformOrigin: 'top left',
                            transform: `scale(${effectivePreviewScale})`,
                          }
                    }
                  >
                    <div
                      ref={(el) => {
                        sheetContentRefs.current[pageIdx] = el;
                        if (isFirstPage) {
                          page1CanvasRef.current = el;
                        }
                      }}
                      data-board-font={fontOption.id}
                      data-board-font-scale={fontScalePct}
                      data-board-project-font-scale={projectFontScalePct}
                      data-left-col-width={effectiveLeftColWidth}
                      style={boardFontStyle}
                      className="relative w-full bg-white text-slate-900"
                    >
                      {/* Page 1: Fixed Centered Title Header */}
                      {isFirstPage && (
                        <FloatingTitleBox
                          title={board.title}
                          titleBox={board.titleBox ?? DEFAULT_TITLE_BOX}
                          boardCanvasRef={page1CanvasRef}
                          isPrinting={isPrinting || isLocked}
                          onUpdate={(patch) => onUpdateBoard(patch)}
                        />
                      )}

                      {/* Repeated 13-Column Table Header Row on EVERY A3 Sheet */}
                      {renderTableHeaderRow(false)}

                      {/* Projects belonging to this A3 sheet */}
                      {group.entries.length === 0 ? (
                        <div className="border-x border-b border-slate-400 py-14 text-center text-sm text-slate-500 bg-white">
                          ไม่พบโครงการหรือกิจกรรมที่ตรงกับเงื่อนไขการค้นหา
                        </div>
                      ) : (
                        group.entries.map(({ project, visibleItems }) => {
                          const realIndex = projects.findIndex(
                            (p) => p.id === project.id
                          );
                          return (
                            <ProjectRow
                              key={project.id}
                              project={project}
                              visibleItems={visibleItems}
                              monthGridTemplate={monthGridTemplate}
                              monthCount={monthCount}
                              leftColWidth={effectiveLeftColWidth}
                              fontKey={fontKey}
                              index={realIndex}
                              totalProjects={projects.length}
                              compact={true}
                              readOnly={true}
                              hasPageBreakBefore={manualBreakSet.has(project.id)}
                              onEditProject={onEditProject}
                              onDeleteProject={onDeleteProject}
                              onMoveProject={onMoveProject}
                              onUpdateProjectAlign={onUpdateProjectAlign}
                              onTogglePageBreak={handleTogglePageBreak}
                              onAddItem={onAddItem}
                              onEditItem={onEditItem}
                              onResizeSpan={onResizeSpan}
                              onDeleteItem={onDeleteItem}
                            />
                          );
                        })
                      )}

                      {/* Last Page: Footer Notes */}
                      {isLastPage && (
                        <FooterNotes
                          notes={board.notes}
                          compact={true}
                          readOnly={true}
                          onChangeNotes={(nextNotes) =>
                            onUpdateBoard({ notes: nextNotes })
                          }
                        />
                      )}
                    </div>
                  </div>
                </section>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    );
  }

  // =========================================================================
  // Interactive Edit Mode with Drag & Drop + Inline Manual Page Break Bars
  // =========================================================================
  return (
    <div className="a3-print-outer w-full max-w-[100vw] overflow-x-hidden md:max-w-none md:overflow-x-visible p-2 sm:p-4">
      {/* Mobile-only Layout Switcher (Cards vs 12-Month Table) */}
      <div className="md:hidden ui-chrome-font no-print print:hidden mb-3 flex items-center justify-between gap-2 px-1">
        <div className="inline-flex rounded-lg bg-white p-1 border border-slate-200 shadow-2xs w-full">
          <button
            type="button"
            onClick={() => setMobileLayout('cards')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors ${
              mobileLayout === 'cards'
                ? 'bg-sky-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            มุมมองการ์ด (มือถือ)
          </button>
          <button
            type="button"
            onClick={() => setMobileLayout('table')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors ${
              mobileLayout === 'table'
                ? 'bg-sky-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            มุมมองตาราง 12 เดือน
          </button>
        </div>
      </div>

      {/* Mobile Card View (< md when mobileLayout === 'cards') */}
      {mobileLayout === 'cards' && (
        <div className="md:hidden">
          <MobileTimelineView
            board={board}
            filteredProjects={filteredProjects}
            allProjects={projects}
          />
        </div>
      )}

      {/* Desktop/Tablet 12-Month Table (always shown on md+, or on mobile when mobileLayout === 'table') */}
      <div
        className={`${
          mobileLayout === 'cards'
            ? 'hidden md:block'
            : 'block overflow-x-auto md:overflow-visible'
        }`}
      >
        <div
          style={
            editCanvasWidthCss ? { width: editCanvasWidthCss } : undefined
          }
          className={`a3-print-sheet mx-auto shadow-md rounded-md overflow-visible bg-white ${
            editCanvasWidthCss ? '' : 'w-full'
          }`}
        >
        <div className="a3-print-scaler">
          <DndContext
            sensors={sensors}
            collisionDetection={gridCollisionDetection}
            onDragStart={handleDragStart}
            onDragMove={handleDragMove}
            onDragCancel={handleDragCancel}
            onDragEnd={handleDragEnd}
          >
            <div
              ref={editCanvasRef}
              data-board-font={fontOption.id}
              data-board-font-scale={fontScalePct}
              data-board-project-font-scale={projectFontScalePct}
              data-left-col-width={effectiveLeftColWidth}
              style={boardFontStyle}
              className="relative w-full bg-white text-slate-900 pt-2"
            >
              {/* Fixed Centered Title Header */}
              <FloatingTitleBox
                title={board.title}
                titleBox={board.titleBox ?? DEFAULT_TITLE_BOX}
                boardCanvasRef={editCanvasRef}
                isPrinting={isLocked}
                onUpdate={(patch) => onUpdateBoard(patch)}
              />

              {/* 13-Column Table Header Row */}
              {renderTableHeaderRow(!isLocked, true)}

              {/* Project Swimlanes with inline Page Break Control Bars */}
              {filteredProjects.length === 0 ? (
                <div className="border-x border-b border-slate-400 py-14 text-center text-sm text-slate-500 bg-white">
                  ไม่พบโครงการหรือกิจกรรมที่ตรงกับเงื่อนไขการค้นหา
                </div>
              ) : (
                filteredProjects.map(({ project, visibleItems }, visibleIdx) => {
                  const realIndex = projects.findIndex((p) => p.id === project.id);
                  const breakPos = validManualBreakIndices.indexOf(visibleIdx);
                  const hasManualBreak = breakPos >= 0;
                  const prevBreakIndex =
                    breakPos > 0 ? validManualBreakIndices[breakPos - 1] : 0;
                  const nextBreakIndex =
                    breakPos >= 0 && breakPos < validManualBreakIndices.length - 1
                      ? validManualBreakIndices[breakPos + 1]
                      : filteredProjects.length;

                  return (
                    <React.Fragment key={project.id}>
                      {!isLocked && hasManualBreak && (
                        <div className="px-2 bg-slate-100/80 border-x border-b border-slate-400">
                          <PageBreakControlBar
                            pageNumber={breakPos + 2}
                            breakProjectId={project.id}
                            breakIndex={visibleIdx}
                            isAutoMode={false}
                            allEntries={filteredProjects}
                            prevBreakIndex={prevBreakIndex}
                            nextBreakIndex={nextBreakIndex}
                            onShift={handleShiftPageBreak}
                            onMoveToProject={handleMoveBreakToProject}
                            onRemove={handleRemovePageBreak}
                          />
                        </div>
                      )}
                      <ProjectRow
                        project={project}
                        visibleItems={visibleItems}
                        monthGridTemplate={monthGridTemplate}
                        monthCount={monthCount}
                        leftColWidth={effectiveLeftColWidth}
                        fontKey={fontKey}
                        index={realIndex}
                        totalProjects={projects.length}
                        compact={false}
                        readOnly={isLocked}
                        freezeLeftCol={isWideScrollMode}
                        hasPageBreakBefore={hasManualBreak}
                        hasCopiedItem={hasCopiedItem}
                        activeDragItemId={activeDragItem?.id ?? null}
                        dropIndicator={dropIndicator}
                        onEditProject={onEditProject}
                        onDeleteProject={onDeleteProject}
                        onMoveProject={onMoveProject}
                        onUpdateProjectAlign={onUpdateProjectAlign}
                        onTogglePageBreak={handleTogglePageBreak}
                        onBatchAddItems={onBatchAddItems}
                        onAddItem={onAddItem}
                        onPasteItem={onPasteItem}
                        onEditItem={onEditItem}
                        onResizeSpan={onResizeSpan}
                        onUpdateItemAlign={onUpdateItemAlign}
                        onDuplicateItem={onDuplicateItem}
                        onCopyItem={onCopyItem}
                        onDeleteItem={onDeleteItem}
                      />
                    </React.Fragment>
                  );
                })
              )}

              {/* Footer Notes */}
              <FooterNotes
                notes={board.notes}
                compact={false}
                readOnly={isLocked}
                onChangeNotes={handleChangeNotes}
              />

              {/* Live Remote Drag Ghost Overlays (hidden during print) */}
              {remoteDrags.map((drag) => {
                const ghostItem: TimelineItem = {
                  id: drag.itemId,
                  projectId: drag.targetProjectId ?? '',
                  startMonth: drag.targetMonth ?? 1,
                  endMonth: drag.targetMonth ?? 1,
                  sortOrder: 0,
                  dateLabel: drag.itemDateLabel,
                  title: drag.itemTitle,
                  type: drag.itemType,
                  customColor: drag.itemCustomColor,
                  textAlign: drag.itemTextAlign,
                };
                return (
                  <div
                    key={drag.clientId}
                    className="no-print print:hidden pointer-events-none absolute z-40 w-44 -translate-x-1/2 -translate-y-1/2 transition-[left,top] duration-75 ease-out"
                    style={{
                      left: `${drag.xPct}%`,
                      top: `${drag.yPct}%`,
                    }}
                  >
                    <div
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold text-white shadow-sm mb-1"
                      style={{ backgroundColor: drag.userColor }}
                    >
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                      {drag.userName} กำลังย้าย
                    </div>
                    <div
                      className="rounded-md shadow-xl ring-2 bg-white/95 opacity-95"
                      style={{
                        borderColor: drag.userColor,
                        boxShadow: `0 10px 25px -5px rgba(15,23,42,0.22), 0 0 0 2px ${drag.userColor}`,
                      }}
                    >
                      <EventCardContent item={ghostItem} compact={false} isOverlay />
                    </div>
                  </div>
                );
              })}
            </div>

            <DragOverlay dropAnimation={null}>
              {activeDragItem ? (
                <div
                  className="w-40 pointer-events-none"
                  data-board-font={fontOption.id}
                  data-board-font-scale={fontScalePct}
                  style={boardFontStyle}
                >
                  <EventCardContent
                    item={activeDragItem}
                    compact={false}
                    isOverlay
                  />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
          </div>
        </div>
      </div>
    </div>
  );
}
