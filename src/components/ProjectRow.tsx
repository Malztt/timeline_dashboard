'use client';

import React, { useMemo } from 'react';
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

export interface DropIndicatorState {
  projectId: string;
  month: number;
  /** Unified insertion index inside the target project's sorted items (excluding active item) */
  index: number;
  /** When hovering directly over a card, anchor the blue insertion bar above/below that card */
  overItemId?: string;
  position?: 'before' | 'after';
  /** When hovering an empty cell or edge of a cell */
  edge?: 'top' | 'bottom';
}

export function sortProjectItemsUnified(items: TimelineItem[]): TimelineItem[] {
  return [...items].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    const aSpan = a.endMonth > a.startMonth ? 0 : 1;
    const bSpan = b.endMonth > b.startMonth ? 0 : 1;
    if (aSpan !== bSpan) return aSpan - bSpan;
    if (a.startMonth !== b.startMonth) return a.startMonth - b.startMonth;
    return a.id.localeCompare(b.id);
  });
}

interface PlacedItem {
  item: TimelineItem;
  startCol: number; // 1-based CSS grid column start
  endCol: number; // 1-based inclusive month end
  row: number; // 1-based CSS grid row
}

/**
 * Places BOTH single-month and multi-month items onto a single unified CSS Grid.
 * Tracks the last placed row per month so a higher-sortOrder item never jumps
 * above a lower-sortOrder item in any overlapping month, while non-overlapping
 * months still pack tightly from row 1.
 */
function packUnifiedGridItems(
  items: TimelineItem[],
  monthCount: number
): { placed: PlacedItem[]; totalRows: number } {
  const sorted = sortProjectItemsUnified(items);
  const lastRowByMonth = new Array<number>(monthCount + 1).fill(0);
  const placed: PlacedItem[] = [];
  let maxRow = 0;

  for (const item of sorted) {
    const startCol = Math.min(monthCount, Math.max(1, item.startMonth));
    const endCol = Math.min(monthCount, Math.max(startCol, item.endMonth));

    let prevMax = 0;
    for (let m = startCol; m <= endCol; m++) {
      if (lastRowByMonth[m] > prevMax) {
        prevMax = lastRowByMonth[m];
      }
    }
    const row = prevMax + 1;
    for (let m = startCol; m <= endCol; m++) {
      lastRowByMonth[m] = row;
    }
    if (row > maxRow) maxRow = row;

    placed.push({ item, startCol, endCol, row });
  }

  return { placed, totalRows: maxRow };
}

interface MonthBackdropCellProps {
  projectId: string;
  month: number;
  compact: boolean;
  readOnly: boolean;
  hasCopiedItem: boolean;
  isDropTarget: boolean;
  edgeIndicator?: 'top' | 'bottom' | null;
  onAddItem: (projectId: string, month: number) => void;
  onPasteItem?: (projectId: string, month: number) => void;
}

const MonthBackdropCell = React.memo(function MonthBackdropCell({
  projectId,
  month,
  compact,
  readOnly,
  hasCopiedItem,
  isDropTarget,
  edgeIndicator = null,
  onAddItem,
  onPasteItem,
}: MonthBackdropCellProps) {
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

  const dropBar = (
    <div
      aria-hidden="true"
      className="no-print print:hidden pointer-events-none relative mx-1 flex items-center"
    >
      <span className="w-2 h-2 rounded-full bg-sky-500 ring-2 ring-white shrink-0 -ml-0.5 shadow" />
      <span className="h-[3px] flex-1 rounded-full bg-sky-500 shadow-[0_0_6px_rgba(14,165,233,0.75)]" />
    </div>
  );

  return (
    <div
      ref={setNodeRef}
      className={`group/cell relative flex flex-col justify-between border-r border-slate-400/70 last:border-r-0 transition-colors ${
        compact ? 'min-h-[18px]' : 'min-h-[48px]'
      } ${
        isOver || isDropTarget
          ? 'bg-sky-200/55 ring-2 ring-inset ring-sky-500/80 z-[5]'
          : ''
      }`}
    >
      <div>{edgeIndicator === 'top' && <div className="pt-1">{dropBar}</div>}</div>

      <div>
        {edgeIndicator === 'bottom' && <div className="pb-1">{dropBar}</div>}
        {!readOnly && (
          <div
            className={`no-print print:hidden p-1 flex items-center gap-1 transition-opacity ${
              hasCopiedItem
                ? 'opacity-80 group-hover/cell:opacity-100'
                : 'opacity-0 group-hover/cell:opacity-100 focus-within:opacity-100'
            }`}
          >
            <button
              type="button"
              onClick={() => onAddItem(projectId, month)}
              title={`เพิ่มกิจกรรมในเดือนที่ ${month}`}
              className="flex-1 flex items-center justify-center gap-0.5 rounded border border-dashed border-slate-500/50 bg-white/75 hover:bg-white py-0.5 text-[10px] font-medium text-slate-600 hover:text-sky-700 transition-all"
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
    </div>
  );
});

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
  activeDragItemId?: string | null;
  dropIndicator?: DropIndicatorState | null;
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
  index,
  totalProjects,
  compact,
  readOnly,
  freezeLeftCol = false,
  hasPageBreakBefore = false,
  hasCopiedItem = false,
  dropIndicator = null,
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

  const { placed } = useMemo(
    () => packUnifiedGridItems(visibleItems, safeMonthCount),
    [visibleItems, safeMonthCount]
  );

  const allItemIds = useMemo(() => placed.map((p) => p.item.id), [placed]);

  const verticalAlign: VerticalAlign = project.verticalAlign ?? 'middle';
  const justifyClass =
    verticalAlign === 'top'
      ? 'justify-start'
      : verticalAlign === 'bottom'
        ? 'justify-end'
        : 'justify-center';

  const cardDropBar = (
    <div
      aria-hidden="true"
      className="no-print print:hidden pointer-events-none relative my-0.5 flex items-center z-30"
    >
      <span className="w-2 h-2 rounded-full bg-sky-500 ring-2 ring-white shrink-0 -ml-0.5 shadow" />
      <span className="h-[3px] flex-1 rounded-full bg-sky-500 shadow-[0_0_6px_rgba(14,165,233,0.8)]" />
    </div>
  );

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

      {/* Unified Month Grid Area: Backdrop Droppable Columns + Foreground Unified Cards Grid */}
      <div
        className="relative shrink-0"
        style={{ width: `${100 - leftColWidth}%`, backgroundColor: laneBg }}
      >
        {/* Background Month Columns (full-height vertical borders + drop targets + add buttons) */}
        <div
          className="absolute inset-0 grid"
          style={{ gridTemplateColumns: monthGridTemplate }}
        >
          {monthNumbers.map((m) => {
            const isTargetCell = Boolean(
              dropIndicator &&
                dropIndicator.projectId === project.id &&
                dropIndicator.month === m
            );
            const edgeIndicator =
              isTargetCell && !dropIndicator?.overItemId
                ? (dropIndicator?.edge ?? null)
                : null;
            return (
              <MonthBackdropCell
                key={m}
                projectId={project.id}
                month={m}
                compact={compact}
                readOnly={readOnly}
                hasCopiedItem={hasCopiedItem}
                isDropTarget={isTargetCell}
                edgeIndicator={edgeIndicator}
                onAddItem={onAddItem}
                onPasteItem={onPasteItem}
              />
            );
          })}
        </div>

        {/* Foreground Unified Cards Grid (both single-month & multi-month share the same vertical rows!) */}
        <div
          className={`relative z-10 pointer-events-none grid items-start ${
            compact
              ? 'py-[2px] gap-y-[2px] min-h-[18px]'
              : 'pt-1 pb-7 gap-y-1 min-h-[48px]'
          }`}
          style={{ gridTemplateColumns: monthGridTemplate }}
        >
          <SortableContext
            items={allItemIds}
            strategy={verticalListSortingStrategy}
          >
            {placed.map(({ item, startCol, endCol, row }) => {
              const isSpanning = endCol > startCol;
              const isOverThisCard =
                dropIndicator?.projectId === project.id &&
                dropIndicator?.overItemId === item.id;
              const showBefore =
                isOverThisCard && dropIndicator?.position === 'before';
              const showAfter =
                isOverThisCard && dropIndicator?.position === 'after';

              return (
                <div
                  key={item.id}
                  style={{
                    gridColumn: `${startCol} / ${endCol + 1}`,
                    gridRow: row,
                  }}
                  className={`pointer-events-auto ${
                    compact ? 'px-[1.5px]' : 'px-1'
                  }`}
                >
                  {showBefore && cardDropBar}
                  {isSpanning ? (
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
                  ) : (
                    <SortableEventCard
                      item={item}
                      compact={compact}
                      maxMonth={safeMonthCount}
                      readOnly={readOnly}
                      onEdit={onEditItem}
                      onResizeSpan={onResizeSpan}
                      onUpdateAlign={onUpdateItemAlign}
                      onDuplicate={onDuplicateItem}
                      onCopy={onCopyItem}
                      onDelete={onDeleteItem}
                    />
                  )}
                  {showAfter && cardDropBar}
                </div>
              );
            })}
          </SortableContext>
        </div>
      </div>
    </div>
  );
});
