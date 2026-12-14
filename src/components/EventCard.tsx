'use client';

import React from 'react';
import { useDraggable } from '@dnd-kit/core';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ChevronLeft,
  ChevronRight,
  Copy,
  CopyPlus,
  GripVertical,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { TextAlign, TimelineItem } from '@/types/timeline';
import { getCardVisualStyle } from './ui-utils';

interface EventCardContentProps {
  item: TimelineItem;
  compact: boolean;
  maxMonth?: number;
  readOnly?: boolean;
  floating?: boolean;
  isOverlay?: boolean;
  isDragging?: boolean;
  dragHandleProps?: React.HTMLAttributes<HTMLSpanElement>;
  onClick?: () => void;
  onResizeSpan?: (item: TimelineItem, nextEndMonth: number) => void;
  onUpdateAlign?: (item: TimelineItem, textAlign: TextAlign) => void;
  onDuplicate?: (item: TimelineItem) => void;
  onCopy?: (item: TimelineItem) => void;
  onDelete?: (item: TimelineItem) => void;
}

export function EventCardContent({
  item,
  compact,
  maxMonth = 12,
  readOnly = false,
  floating = false,
  isOverlay = false,
  isDragging = false,
  dragHandleProps,
  onClick,
  onResizeSpan,
  onUpdateAlign,
  onDuplicate,
  onCopy,
  onDelete,
}: EventCardContentProps) {
  const style = getCardVisualStyle(item);
  const isMultiMonth = item.endMonth > item.startMonth;
  const canShrink = isMultiMonth;
  const canExpand = item.endMonth < maxMonth;
  const textAlign: TextAlign = item.textAlign ?? 'left';
  const alignClass =
    textAlign === 'center'
      ? 'text-center'
      : textAlign === 'right'
        ? 'text-right'
        : 'text-left';
  const borderColor = isMultiMonth
    ? item.type === 'meeting'
      ? '#9A3412'
      : '#1E293B'
    : style.border;

  return (
    <div
      onClick={readOnly ? undefined : onClick}
      className={`group/card relative select-none transition-shadow ${
        floating ? 'rounded-[4px] shadow-md' : 'rounded-[3px]'
      } ${
        compact ? 'px-1 py-[1px] leading-[1.12]' : 'px-1.5 py-1 leading-[1.25]'
      } ${
        isOverlay
          ? 'shadow-xl ring-2 ring-sky-500 scale-[1.02] cursor-grabbing'
          : isDragging
            ? 'opacity-35'
            : readOnly
              ? ''
              : 'cursor-pointer hover:ring-1 hover:ring-sky-500/80 hover:shadow-md'
      }`}
      style={{
        backgroundColor: style.bg,
        borderColor,
        color: style.text,
        borderWidth: isMultiMonth ? '2px' : '1px',
        borderStyle: 'solid',
      }}
    >
      {/* Hover Quick Actions (Edit Mode only, never printed) */}
      {!readOnly && !isOverlay && (
        <div
          className="no-print print:hidden absolute -top-2.5 right-0.5 z-20 hidden group-hover/card:flex items-center gap-0.5 rounded bg-slate-900/90 px-1 py-0.5 text-white shadow-md"
          onClick={(e) => e.stopPropagation()}
        >
          <span
            {...dragHandleProps}
            title="ลากเพื่อย้าย"
            className="cursor-grab active:cursor-grabbing p-0.5 hover:text-sky-300"
          >
            <GripVertical className="w-2.5 h-2.5" />
          </span>
          {onUpdateAlign && (
            <span className="inline-flex items-center border-x border-slate-700 px-0.5 gap-0.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateAlign(item, 'left');
                }}
                title="จัดข้อความชิดซ้าย"
                aria-label="จัดข้อความชิดซ้าย"
                className={`p-0.5 rounded-xs ${
                  textAlign === 'left'
                    ? 'bg-sky-500 text-white'
                    : 'hover:text-sky-300'
                }`}
              >
                <AlignLeft className="w-2.5 h-2.5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateAlign(item, 'center');
                }}
                title="จัดข้อความกึ่งกลาง"
                aria-label="จัดข้อความกึ่งกลาง"
                className={`p-0.5 rounded-xs ${
                  textAlign === 'center'
                    ? 'bg-sky-500 text-white'
                    : 'hover:text-sky-300'
                }`}
              >
                <AlignCenter className="w-2.5 h-2.5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateAlign(item, 'right');
                }}
                title="จัดข้อความชิดขวา"
                aria-label="จัดข้อความชิดขวา"
                className={`p-0.5 rounded-xs ${
                  textAlign === 'right'
                    ? 'bg-sky-500 text-white'
                    : 'hover:text-sky-300'
                }`}
              >
                <AlignRight className="w-2.5 h-2.5" />
              </button>
            </span>
          )}
          {onResizeSpan && (
            <>
              <button
                type="button"
                disabled={!canShrink}
                onClick={(e) => {
                  e.stopPropagation();
                  if (canShrink) onResizeSpan(item, item.endMonth - 1);
                }}
                title="ลดช่วงเดือน (-1)"
                className="p-0.5 hover:text-sky-300 disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-2.5 h-2.5" />
              </button>
              <button
                type="button"
                disabled={!canExpand}
                onClick={(e) => {
                  e.stopPropagation();
                  if (canExpand) onResizeSpan(item, item.endMonth + 1);
                }}
                title="ขยายช่วงเดือน (+1)"
                className="p-0.5 hover:text-sky-300 disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-2.5 h-2.5" />
              </button>
            </>
          )}
          {onDuplicate && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDuplicate(item);
              }}
              title="ทำซ้ำกล่องนี้"
              aria-label="ทำซ้ำกล่องนี้"
              className="p-0.5 hover:text-emerald-300"
            >
              <CopyPlus className="w-2.5 h-2.5" />
            </button>
          )}
          {onCopy && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCopy(item);
              }}
              title="คัดลอกกล่องเพื่อไปวางช่องอื่น"
              aria-label="คัดลอกกล่อง"
              className="p-0.5 hover:text-sky-300"
            >
              <Copy className="w-2.5 h-2.5" />
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClick?.();
            }}
            title="แก้ไขกิจกรรม"
            className="p-0.5 hover:text-amber-300"
          >
            <Pencil className="w-2.5 h-2.5" />
          </button>
          {onDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(item);
              }}
              title="ลบกิจกรรม"
              className="p-0.5 hover:text-rose-300"
            >
              <Trash2 className="w-2.5 h-2.5" />
            </button>
          )}
        </div>
      )}

      {/* Card Body */}
      <div
        className={alignClass}
        style={{
          fontSize: compact
            ? `calc(9px * var(--board-font-scale, 1) * ${(item.fontScale ?? 100) / 100})`
            : `calc(10.5px * var(--board-font-scale, 1) * ${(item.fontScale ?? 100) / 100})`,
        }}
      >
        {item.dateLabel && (
          <div className="font-bold break-words">{item.dateLabel}</div>
        )}
        {item.title && (
          <div className="whitespace-pre-line break-words font-normal">
            {item.title}
          </div>
        )}
      </div>
    </div>
  );
}

interface EventCardProps {
  item: TimelineItem;
  compact: boolean;
  maxMonth?: number;
  readOnly: boolean;
  spanning?: boolean;
  onEdit: (item: TimelineItem) => void;
  onResizeSpan: (item: TimelineItem, nextEndMonth: number) => void;
  onUpdateAlign?: (item: TimelineItem, textAlign: TextAlign) => void;
  onDuplicate?: (item: TimelineItem) => void;
  onCopy?: (item: TimelineItem) => void;
  onDelete: (item: TimelineItem) => void;
}

export function SortableEventCard({
  item,
  compact,
  maxMonth = 12,
  readOnly,
  onEdit,
  onResizeSpan,
  onUpdateAlign,
  onDuplicate,
  onCopy,
  onDelete,
}: EventCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: item.id,
    disabled: readOnly,
    data: {
      type: 'item',
      item,
    },
  });

  const dragStyle: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={dragStyle}
      {...(readOnly ? {} : attributes)}
      {...(readOnly ? {} : listeners)}
    >
      <EventCardContent
        item={item}
        compact={compact}
        maxMonth={maxMonth}
        readOnly={readOnly}
        isDragging={isDragging}
        onClick={() => onEdit(item)}
        onResizeSpan={onResizeSpan}
        onUpdateAlign={onUpdateAlign}
        onDuplicate={onDuplicate}
        onCopy={onCopy}
        onDelete={onDelete}
      />
    </div>
  );
}

export function SpanningEventCard({
  item,
  compact,
  maxMonth = 12,
  readOnly,
  onEdit,
  onResizeSpan,
  onUpdateAlign,
  onDuplicate,
  onCopy,
  onDelete,
}: EventCardProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: item.id,
      disabled: readOnly,
      data: {
        type: 'item',
        item,
      },
    });

  const dragStyle: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
  };

  return (
    <div
      ref={setNodeRef}
      style={dragStyle}
      {...(readOnly ? {} : attributes)}
      {...(readOnly ? {} : listeners)}
    >
      <EventCardContent
        item={item}
        compact={compact}
        maxMonth={maxMonth}
        readOnly={readOnly}
        floating
        isDragging={isDragging}
        onClick={() => onEdit(item)}
        onResizeSpan={onResizeSpan}
        onUpdateAlign={onUpdateAlign}
        onDuplicate={onDuplicate}
        onCopy={onCopy}
        onDelete={onDelete}
      />
    </div>
  );
}
