'use client';

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import {
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  ListPlus,
  Pencil,
  Plus,
  Scissors,
  Trash2,
} from 'lucide-react';
import type {
  ProjectWithItems,
  TextAlign,
  TimelineItem,
  VerticalAlign,
} from '@/types/timeline';
import { SortableEventCard, SpanningEventCard } from './EventCard';
import {
  getContrastTextColor,
  getSwimlaneTint,
  makeCellDroppableId,
} from './ui-utils';

interface MonthCellProps {
  projectId: string;
  month: number;
  maxMonth: number;
  items: TimelineItem[];
  topClearancePx: number;
  compact: boolean;
  readOnly: boolean;
  hasCopiedItem: boolean;
  onAddItem: (projectId: string, month: number) => void;
  onPasteItem?: (projectId: string, month: number) => void;
  onEditItem: (item: TimelineItem) => void;
  onResizeSpan: (item: TimelineItem, nextEndMonth: number) => void;
  onUpdateItemAlign?: (item: TimelineItem, textAlign: TextAlign) => void;
  onDuplicateItem?: (item: TimelineItem) => void;
  onCopyItem?: (item: TimelineItem) => void;
  onDeleteItem: (item: TimelineItem) => void;
}

const MonthCell = React.memo(function MonthCell({
  projectId,
  month,
  maxMonth,
  items,
  topClearancePx,
  compact,
  readOnly,
  hasCopiedItem,
  onAddItem,
  onPasteItem,
  onEditItem,
  onResizeSpan,
  onUpdateItemAlign,
  onDuplicateItem,
  onCopyItem,
  onDeleteItem,
}: MonthCellProps) {
  const droppableId = makeCellDroppableId(projectId, month);
  const { setNodeRef, isOver } = useDroppable({
    id: droppableId,
    disabled: readOnly,
    data: {
      type: 'cell',
      projectId,
      month,
    },
  });

  const itemIds = useMemo(() => items.map((i) => i.id), [items]);

  return (
    <div
      ref={setNodeRef}
      style={
        topClearancePx > 0
          ? { paddingTop: `${topClearancePx}px` }
          : undefined
      }
      className={`group/cell relative flex flex-col border-r border-slate-400/70 last:border-r-0 transition-colors ${
        compact ? 'p-[1.5px] gap-[1px] min-h-[14px]' : 'p-1 gap-1 min-h-[42px]'
      } ${
        isOver
          ? 'bg-sky-200/75 ring-2 ring-inset ring-sky-600 z-20'
          : ''
      }`}
    >
      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        {items.map((item) => (
          <SortableEventCard
            key={item.id}
            item={item}
            compact={compact}
            maxMonth={maxMonth}
            readOnly={readOnly}
            onEdit={onEditItem}
            onResizeSpan={onResizeSpan}
            onUpdateAlign={onUpdateItemAlign}
            onDuplicate={onDuplicateItem}
            onCopy={onCopyItem}
            onDelete={onDeleteItem}
          />
        ))}
      </SortableContext>

      {!readOnly && (
        <div
          className={`no-print print:hidden mt-auto flex items-center gap-1 transition-opacity ${
            hasCopiedItem
              ? 'opacity-80 group-hover/cell:opacity-100'
              : 'opacity-0 group-hover/cell:opacity-100 focus-within:opacity-100'
          }`}
        >
          <button
            type="button"
            onClick={() => onAddItem(projectId, month)}
            title={`เพิ่มกิจกรรมในเดือนที่ ${month}`}
            className="flex-1 flex items-center justify-center gap-0.5 rounded border border-dashed border-slate-500/50 bg-white/70 hover:bg-white py-0.5 text-[10px] font-medium text-slate-600 hover:text-sky-700 transition-all"
          >
            <Plus className="w-2.5 h-2.5" />
          </button>
          {hasCopiedItem && onPasteItem && (
            <button
              type="button"
              onClick={() => onPasteItem(projectId, month)}
              title={`วางกล่องกิจกรรมที่คัดลอกไว้ในเดือนที่ ${month}`}
              aria-label={`วางกล่องกิจกรรมในเดือนที่ ${month}`}
              className="flex-1 flex items-center justify-center gap-0.5 rounded border border-sky-400 bg-sky-50 hover:bg-sky-100 py-0.5 px-1 text-[10px] font-semibold text-sky-800 transition-all"
            >
              <ClipboardPaste className="w-2.5 h-2.5" />
              วาง
            </button>
          )}
        </div>
      )}
    </div>
  );
});

/**
 * Packs multi-month spanning items into minimal non-overlapping track rows
 * so two spanning cards in the same project never collide visually.
 */
function packSpanningRows(items: TimelineItem[]): TimelineItem[][] {
  const sorted = [...items].sort((a, b) => {
    if (a.startMonth !== b.startMonth) return a.startMonth - b.startMonth;
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return b.endMonth - a.endMonth;
  });

  const rows: TimelineItem[][] = [];
  for (const item of sorted) {
    let placed = false;
    for (const row of rows) {
      const overlaps = row.some(
        (existing) =>
          !(item.endMonth < existing.startMonth || item.startMonth > existing.endMonth)
      );
      if (!overlaps) {
        row.push(item);
        placed = true;
        break;
      }
    }
    if (!placed) {
      rows.push([item]);
    }
  }
  return rows;
}

interface ProjectRowProps {
  project: ProjectWithItems;
  visibleItems: TimelineItem[];
  monthGridTemplate: string;
  monthCount?: number;
  leftColWidth?: number;
  fontKey?: string;
  index: number;
  totalProjects: number;
  compact: boolean;
  readOnly: boolean;
  freezeLeftCol?: boolean;
  hasPageBreakBefore?: boolean;
  hasCopiedItem?: boolean;
  onEditProject: (project: ProjectWithItems) => void;
  onDeleteProject: (project: ProjectWithItems) => void;
  onMoveProject: (index: number, direction: -1 | 1) => void;
  onUpdateProjectAlign: (projectId: string, verticalAlign: VerticalAlign) => void;
  onTogglePageBreak?: (projectId: string) => void;
  onBatchAddItems?: (project: ProjectWithItems) => void;
  onAddItem: (projectId: string, month: number) => void;
  onPasteItem?: (projectId: string, month: number) => void;
  onEditItem: (item: TimelineItem) => void;
  onResizeSpan: (item: TimelineItem, nextEndMonth: number) => void;
  onUpdateItemAlign?: (item: TimelineItem, textAlign: TextAlign) => void;
  onDuplicateItem?: (item: TimelineItem) => void;
  onCopyItem?: (item: TimelineItem) => void;
  onDeleteItem: (item: TimelineItem) => void;
}

export const ProjectRow = React.memo(function ProjectRow({
  project,
  visibleItems,
  monthGridTemplate,
  monthCount = 12,
  leftColWidth = 15,
  fontKey,
  index,
  totalProjects,
  compact,
  readOnly,
  freezeLeftCol = false,
  hasPageBreakBefore = false,
  hasCopiedItem = false,
  onEditProject,
  onDeleteProject,
  onMoveProject,
  onUpdateProjectAlign,
  onTogglePageBreak,
  onBatchAddItems,
  onAddItem,
  onPasteItem,
  onEditItem,
  onResizeSpan,
  onUpdateItemAlign,
  onDuplicateItem,
  onCopyItem,
  onDeleteItem,
}: ProjectRowProps) {
  const safeMonthCount = Math.max(1, monthCount);
  const monthNumbers = useMemo(
    () => Array.from({ length: safeMonthCount }, (_, i) => i + 1),
    [safeMonthCount]
  );

  const contrastText = getContrastTextColor(project.color);
  const laneBg = getSwimlaneTint(project.color, 0.28);

  const trackRowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [trackHeights, setTrackHeights] = useState<number[]>([]);

  const { spanningRows, singleByMonth, maxTrackDepthByMonth } = useMemo(() => {
    const spanning: TimelineItem[] = [];
    const byMonth: Record<number, TimelineItem[]> = {};
    for (const m of monthNumbers) byMonth[m] = [];

    for (const item of visibleItems) {
      if (item.endMonth > item.startMonth) {
        spanning.push(item);
      } else {
        const m = Math.min(safeMonthCount, Math.max(1, item.startMonth));
        byMonth[m].push(item);
      }
    }

    for (const m of monthNumbers) {
      byMonth[m].sort((a, b) => a.sortOrder - b.sortOrder);
    }

    const packed = packSpanningRows(spanning);
    const depthByMonth: Record<number, number> = {};
    for (const m of monthNumbers) depthByMonth[m] = 0;

    packed.forEach((rowItems, rowIdx) => {
      for (const item of rowItems) {
        const clampedStart = Math.min(safeMonthCount, Math.max(1, item.startMonth));
        const clampedEnd = Math.min(safeMonthCount, Math.max(clampedStart, item.endMonth));
        for (let m = clampedStart; m <= clampedEnd; m++) {
          if (rowIdx + 1 > depthByMonth[m]) {
            depthByMonth[m] = rowIdx + 1;
          }
        }
      }
    });

    return {
      spanningRows: packed,
      singleByMonth: byMonth,
      maxTrackDepthByMonth: depthByMonth,
    };
  }, [visibleItems, monthNumbers, safeMonthCount]);

  // Measure actual rendered heights of floating spanning track rows
  // so underlying month cells reserve exact top clearance with zero collision.
  useLayoutEffect(() => {
    if (spanningRows.length === 0) {
      setTrackHeights((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    const measure = () => {
      const nextHeights = spanningRows.map((_, idx) => {
        const el = trackRowRefs.current[idx];
        return el ? Math.ceil(el.offsetHeight) : compact ? 26 : 38;
      });
      setTrackHeights((prev) => {
        if (
          prev.length === nextHeights.length &&
          prev.every((v, i) => Math.abs(v - nextHeights[i]) <= 1)
        ) {
          return prev;
        }
        return nextHeights;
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
  }, [spanningRows, compact, monthGridTemplate, fontKey, leftColWidth]);

  const fallbackTrackHeight = compact ? 28 : 40;
  const trackGapPx = compact ? 2 : 4;
  const overlayPadTopPx = compact ? 2 : 4;

  const getMonthTopClearance = (month: number): number => {
    const depth = maxTrackDepthByMonth[month] ?? 0;
    if (depth === 0) return 0;
    let total = overlayPadTopPx;
    for (let i = 0; i < depth; i++) {
      total += (trackHeights[i] ?? fallbackTrackHeight) + trackGapPx;
    }
    return total + (compact ? 2 : 4);
  };

  const verticalAlign: VerticalAlign = project.verticalAlign ?? 'middle';
  const justifyClass =
    verticalAlign === 'top'
      ? 'justify-start'
      : verticalAlign === 'bottom'
        ? 'justify-end'
        : 'justify-center';

  return (
    <div
      data-project-row-id={project.id}
      className="project-row flex items-stretch border-x border-b border-slate-400 break-inside-avoid"
    >
      {/* Left Project Cell (dynamic leftColWidth%) */}
      <div
        data-vertical-align={verticalAlign}
        className={`group/proj shrink-0 border-r border-slate-400 flex flex-col ${justifyClass} ${
          freezeLeftCol
            ? 'sticky left-0 z-[22] shadow-[2px_0_5px_-2px_rgba(15,23,42,0.18)] print:static print:shadow-none'
            : 'relative'
        } ${compact ? 'px-1.5 py-0.5' : 'px-2.5 py-2'}`}
        style={{
          width: `${leftColWidth}%`,
          backgroundColor: project.color,
          color: contrastText,
        }}
      >
        <div
          onClick={readOnly ? undefined : () => onEditProject(project)}
          title={readOnly ? undefined : 'คลิกเพื่อแก้ไขชื่อและสีโครงการ'}
          style={{
            fontSize: compact
              ? 'calc(9.5px * var(--board-project-font-scale, 1))'
              : 'calc(11.5px * var(--board-project-font-scale, 1))',
          }}
          className={`whitespace-pre-line font-bold break-words ${
            compact ? 'leading-[1.18]' : 'leading-snug'
          } ${readOnly ? '' : 'cursor-pointer hover:underline decoration-current/40'}`}
        >
          {project.title}
        </div>

        {/* Hover Controls (Edit Mode only) */}
        {!readOnly && (
          <div className="no-print print:hidden absolute top-1 right-1 opacity-0 group-hover/proj:opacity-100 focus-within:opacity-100 flex items-center gap-0.5 rounded bg-slate-900/90 px-1 py-0.5 text-white shadow transition-opacity z-20">
            {/* Vertical Alignment Switcher (บน / กลาง / ล่าง) */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onUpdateProjectAlign(project.id, 'top');
              }}
              title="จัดข้อความชิดบน"
              aria-label="จัดข้อความชิดบน"
              className={`p-0.5 rounded transition-colors ${
                verticalAlign === 'top'
                  ? 'bg-sky-500 text-white'
                  : 'hover:text-sky-300 text-slate-200'
              }`}
            >
              <AlignVerticalJustifyStart className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onUpdateProjectAlign(project.id, 'middle');
              }}
              title="จัดข้อความกึ่งกลาง"
              aria-label="จัดข้อความกึ่งกลาง"
              className={`p-0.5 rounded transition-colors ${
                verticalAlign === 'middle'
                  ? 'bg-sky-500 text-white'
                  : 'hover:text-sky-300 text-slate-200'
              }`}
            >
              <AlignVerticalJustifyCenter className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onUpdateProjectAlign(project.id, 'bottom');
              }}
              title="จัดข้อความชิดล่าง"
              aria-label="จัดข้อความชิดล่าง"
              className={`p-0.5 rounded transition-colors ${
                verticalAlign === 'bottom'
                  ? 'bg-sky-500 text-white'
                  : 'hover:text-sky-300 text-slate-200'
              }`}
            >
              <AlignVerticalJustifyEnd className="w-3 h-3" />
            </button>
            <span className="w-px h-3 bg-slate-600 mx-0.5" />
            {index > 0 && onTogglePageBreak && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePageBreak(project.id);
                }}
                title={
                  hasPageBreakBefore
                    ? 'ยกเลิกแบ่งหน้าก่อนโครงการนี้'
                    : 'แบ่งขึ้นหน้าใหม่ก่อนโครงการนี้'
                }
                aria-label={
                  hasPageBreakBefore
                    ? 'ยกเลิกแบ่งหน้าก่อนโครงการนี้'
                    : 'แบ่งขึ้นหน้าใหม่ก่อนโครงการนี้'
                }
                className={`p-0.5 rounded transition-colors ${
                  hasPageBreakBefore
                    ? 'bg-rose-500 text-white'
                    : 'hover:text-rose-300 text-slate-200'
                }`}
              >
                <Scissors className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              disabled={index === 0}
              onClick={() => onMoveProject(index, -1)}
              title="เลื่อนโครงการขึ้น"
              className="p-0.5 hover:text-sky-300 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              disabled={index === totalProjects - 1}
              onClick={() => onMoveProject(index, 1)}
              title="เลื่อนโครงการลง"
              className="p-0.5 hover:text-sky-300 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onEditProject(project)}
              title="แก้ไขโครงการ"
              className="p-0.5 hover:text-amber-300"
            >
              <Pencil className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteProject(project)}
              title="ลบโครงการ"
              className="p-0.5 hover:text-rose-300"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Batch Add Items Quick Button (Edit Mode only, bottom-right on hover) */}
        {!readOnly && onBatchAddItems && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onBatchAddItems(project);
            }}
            title="เพิ่มกิจกรรมเป็นชุดเข้าโครงการนี้"
            className="no-print print:hidden ui-chrome-font absolute bottom-1 right-1 opacity-0 group-hover/proj:opacity-100 focus:opacity-100 inline-flex items-center gap-1 rounded-md bg-slate-900/90 hover:bg-sky-600 px-2 py-0.5 text-[11px] font-semibold text-white shadow transition-all z-20"
          >
            <ListPlus className="w-3 h-3" />
            เพิ่มเป็นชุด
          </button>
        )}
      </div>

      {/* Uniform Month Grid Area (100 - leftColWidth%) with Floating Spanning Overlay */}
      <div
        className="relative shrink-0"
        style={{ width: `${100 - leftColWidth}%`, backgroundColor: laneBg }}
      >
        {/* Continuous month grid (full-height vertical borders) */}
        <div
          className="grid h-full"
          style={{ gridTemplateColumns: monthGridTemplate }}
        >
          {monthNumbers.map((m) => (
            <MonthCell
              key={m}
              projectId={project.id}
              month={m}
              maxMonth={safeMonthCount}
              items={singleByMonth[m] ?? []}
              topClearancePx={getMonthTopClearance(m)}
              compact={compact}
              readOnly={readOnly}
              hasCopiedItem={hasCopiedItem}
              onAddItem={onAddItem}
              onPasteItem={onPasteItem}
              onEditItem={onEditItem}
              onResizeSpan={onResizeSpan}
              onUpdateItemAlign={onUpdateItemAlign}
              onDuplicateItem={onDuplicateItem}
              onCopyItem={onCopyItem}
              onDeleteItem={onDeleteItem}
            />
          ))}
        </div>

        {/* Floating Multi-Month Spanning Boxes Layer (above uniform grid) */}
        {spanningRows.length > 0 && (
          <div
            className={`pointer-events-none absolute inset-x-0 top-0 z-10 ${
              compact ? 'pt-[2px] space-y-[2px]' : 'pt-1 space-y-1'
            }`}
          >
            {spanningRows.map((rowItems, rowIdx) => (
              <div
                key={rowIdx}
                ref={(el) => {
                  trackRowRefs.current[rowIdx] = el;
                }}
                className="grid items-start"
                style={{ gridTemplateColumns: monthGridTemplate }}
              >
                {rowItems.map((item) => {
                  const clampedStart = Math.min(safeMonthCount, Math.max(1, item.startMonth));
                  const clampedEnd = Math.min(safeMonthCount, Math.max(clampedStart, item.endMonth));
                  return (
                    <div
                      key={item.id}
                      style={{
                        gridColumn: `${clampedStart} / ${clampedEnd + 1}`,
                      }}
                      className={`pointer-events-auto ${
                        compact ? 'px-[3px]' : 'px-1.5'
                      }`}
                    >
                      <SpanningEventCard
                        item={item}
                        compact={compact}
                        maxMonth={safeMonthCount}
                        readOnly={readOnly}
                        spanning
                        onEdit={onEditItem}
                        onResizeSpan={onResizeSpan}
                        onUpdateAlign={onUpdateItemAlign}
                        onDuplicate={onDuplicateItem}
                        onCopy={onCopyItem}
                        onDelete={onDeleteItem}
                      />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
});
