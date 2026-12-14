'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  GripHorizontal,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
} from 'lucide-react';
import {
  DEFAULT_TITLE_BOX,
  type TitleBoxConfig,
} from '@/types/timeline';
import { getContrastTextColor, isValidHexColor } from './ui-utils';

interface FloatingTitleBoxProps {
  title: string;
  titleBox: TitleBoxConfig;
  boardCanvasRef?: React.RefObject<HTMLDivElement | null>;
  isPrinting: boolean;
  onUpdate: (patch: { title?: string; titleBox?: TitleBoxConfig }) => void;
}

const BG_PRESETS: Array<{ label: string; bg: string; text: string }> = [
  { label: 'เข้ม', bg: '#0F172A', text: '#FFFFFF' },
  { label: 'น้ำเงิน', bg: '#1E3A8A', text: '#FFFFFF' },
  { label: 'ขาว', bg: '#FFFFFF', text: '#0F172A' },
  { label: 'อ่อน', bg: '#F8FAFC', text: '#0F172A' },
];

const CENTER_SNAP_THRESHOLD_PCT = 1.8;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function normalizeBox(box: TitleBoxConfig): TitleBoxConfig {
  const width = round2(clamp(box.width, 15, 100));
  const maxX = Math.max(0, 100 - width);
  const x = round2(clamp(box.x, 0, Math.min(95, maxX)));
  return {
    ...box,
    x,
    y: 0,
    width,
  };
}

export function FloatingTitleBox({
  title,
  titleBox,
  isPrinting,
  onUpdate,
}: FloatingTitleBoxProps) {
  const safeBox = normalizeBox({
    ...DEFAULT_TITLE_BOX,
    ...titleBox,
  });

  const [localBox, setLocalBox] = useState<TitleBoxConfig>(safeBox);
  const [selected, setSelected] = useState(false);
  const [editing, setEditing] = useState(false);
  const [textDraft, setTextDraft] = useState(title);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [snappedCenter, setSnappedCenter] = useState(false);

  const bandRef = useRef<HTMLDivElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    mode: 'drag' | 'resize';
    startClientX: number;
    startX: number;
    startWidth: number;
    bandWidth: number;
    moved: boolean;
  } | null>(null);
  const latestBoxRef = useRef<TitleBoxConfig>(safeBox);

  // Sync external prop updates when not actively dragging/resizing
  useEffect(() => {
    if (!isDragging && !isResizing) {
      const merged = normalizeBox({ ...DEFAULT_TITLE_BOX, ...titleBox });
      setLocalBox(merged);
      latestBoxRef.current = merged;
    }
  }, [titleBox, isDragging, isResizing]);

  // Deselect when clicking outside the title box
  useEffect(() => {
    if (!selected) return;
    const onPointerDownOutside = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setSelected(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDownOutside);
    return () => window.removeEventListener('pointerdown', onPointerDownOutside);
  }, [selected]);

  const commitBox = (next: TitleBoxConfig) => {
    const normalized = normalizeBox(next);
    setLocalBox(normalized);
    latestBoxRef.current = normalized;
    onUpdate({ titleBox: normalized });
  };

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPrinting || editing) return;
    const target = e.target as HTMLElement;
    if (
      target.closest(
        'button, input, textarea, label, [data-resize-handle="true"], [data-title-toolbar="true"]'
      )
    ) {
      return;
    }

    const band = bandRef.current;
    if (!band) return;
    const rect = band.getBoundingClientRect();
    if (rect.width <= 0) return;

    e.stopPropagation();
    setSelected(true);
    e.currentTarget.setPointerCapture(e.pointerId);

    dragStateRef.current = {
      mode: 'drag',
      startClientX: e.clientX,
      startX: localBox.x,
      startWidth: localBox.width,
      bandWidth: rect.width,
      moved: false,
    };
    setIsDragging(true);
  };

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPrinting) return;
    const band = bandRef.current;
    if (!band) return;
    const rect = band.getBoundingClientRect();
    if (rect.width <= 0) return;

    e.stopPropagation();
    e.preventDefault();
    setSelected(true);
    e.currentTarget.setPointerCapture(e.pointerId);

    dragStateRef.current = {
      mode: 'resize',
      startClientX: e.clientX,
      startX: localBox.x,
      startWidth: localBox.width,
      bandWidth: rect.width,
      moved: false,
    };
    setIsResizing(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state) return;

    const dxPx = e.clientX - state.startClientX;
    if (!state.moved && Math.abs(dxPx) < 4) return;
    state.moved = true;

    if (state.mode === 'drag') {
      const dxPct = (dxPx / state.bandWidth) * 100;
      const maxX = Math.max(0, 100 - state.startWidth);
      const centerX = round2(maxX / 2);
      let nextX = round2(clamp(state.startX + dxPct, 0, Math.min(95, maxX)));

      // Magnetic snap to exact horizontal center
      if (Math.abs(nextX - centerX) <= CENTER_SNAP_THRESHOLD_PCT) {
        nextX = centerX;
        setSnappedCenter(true);
      } else {
        setSnappedCenter(false);
      }

      const nextBox: TitleBoxConfig = {
        ...latestBoxRef.current,
        x: nextX,
        y: 0,
      };
      latestBoxRef.current = nextBox;
      setLocalBox(nextBox);
    } else if (state.mode === 'resize') {
      const dxPct = (dxPx / state.bandWidth) * 100;
      const maxWidth = Math.max(15, 100 - state.startX);
      const nextWidth = round2(clamp(state.startWidth + dxPct, 15, maxWidth));
      const nextBox: TitleBoxConfig = {
        ...latestBoxRef.current,
        width: nextWidth,
        y: 0,
      };
      latestBoxRef.current = nextBox;
      setLocalBox(nextBox);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state) return;
    dragStateRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsDragging(false);
    setIsResizing(false);
    setSnappedCenter(false);

    if (state.moved) {
      onUpdate({ titleBox: latestBoxRef.current });
    }
  };

  const startTextEdit = () => {
    if (isPrinting) return;
    setTextDraft(title);
    setEditing(true);
    setSelected(true);
  };

  const commitTextEdit = () => {
    setEditing(false);
    const trimmed = textDraft.trim();
    if (trimmed !== title) {
      onUpdate({ title: trimmed });
    }
  };

  const bgColor = isValidHexColor(localBox.bgColor) ? localBox.bgColor : '#0F172A';
  const textColor = isValidHexColor(localBox.textColor)
    ? localBox.textColor
    : getContrastTextColor(bgColor);

  const isLightBg = getContrastTextColor(bgColor) === '#0F172A';

  const maxX = Math.max(0, 100 - localBox.width);
  const centerX = round2(maxX / 2);
  const hasHorizontalRoom = maxX >= 1;
  const isAtLeft = hasHorizontalRoom && localBox.x <= 0.5;
  const isAtCenter = hasHorizontalRoom && Math.abs(localBox.x - centerX) <= 0.6;
  const isAtRight = hasHorizontalRoom && Math.abs(localBox.x - maxX) <= 0.5;

  const snapBoxPosition = (pos: 'left' | 'center' | 'right') => {
    const targetWidth =
      localBox.width >= 95 ? DEFAULT_TITLE_BOX.width : localBox.width;
    const targetMaxX = Math.max(0, 100 - targetWidth);
    const targetX =
      pos === 'left'
        ? 0
        : pos === 'right'
          ? round2(targetMaxX)
          : round2(targetMaxX / 2);
    commitBox({
      ...localBox,
      width: targetWidth,
      x: targetX,
      y: 0,
    });
  };

  if (isPrinting && !title.trim()) {
    return null;
  }

  return (
    <div
      ref={bandRef}
      data-floating-title-box="true"
      className="relative w-full pt-0.5 pb-2.5"
    >
      {/* Subtle center snap guide line while dragging horizontally */}
      {!isPrinting && isDragging && (
        <div
          aria-hidden="true"
          className={`no-print print:hidden pointer-events-none absolute top-0 bottom-2 left-1/2 -translate-x-1/2 w-px transition-colors ${
            snappedCenter ? 'bg-sky-500' : 'bg-slate-300/70'
          }`}
        />
      )}

      <div
        ref={boxRef}
        onPointerDown={startDrag}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{
          marginLeft: `${localBox.x}%`,
          width: `${localBox.width}%`,
          backgroundColor: bgColor,
          color: textColor,
          textAlign: localBox.align,
        }}
        className={`group/titlebox relative rounded-lg px-4 py-1.5 select-none transition-shadow ${
          isLightBg
            ? 'border border-slate-300 shadow-sm'
            : 'border border-slate-900/20 shadow-md'
        } ${
          isPrinting
            ? ''
            : isDragging || isResizing
              ? 'ring-2 ring-sky-500 shadow-xl cursor-grabbing'
              : selected
                ? 'ring-2 ring-sky-500/80 cursor-grab'
                : 'hover:ring-2 hover:ring-sky-400/70 cursor-grab'
        }`}
      >
        {/* Styling & Position Mini-Toolbar (hidden on print, pt-1.5 bridges hover gap cleanly) */}
        {!isPrinting && (
          <div
            data-title-toolbar="true"
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.preventDefault()}
            className={`no-print print:hidden absolute left-1/2 -translate-x-1/2 top-full pt-1.5 z-40 ${
              selected || editing
                ? 'block'
                : 'hidden group-hover/titlebox:block'
            }`}
          >
            <div className="flex items-center gap-1 rounded-lg bg-slate-900/95 px-2.5 py-1 text-white shadow-lg border border-slate-700 whitespace-nowrap">
              <span
                title="ลากกล่องหัวกระดาษเลื่อนซ้าย-ขวาได้ (ไม่ทับตาราง)"
                className="inline-flex items-center gap-1 text-[11px] text-slate-300 pr-1.5 border-r border-slate-700"
              >
                <GripHorizontal className="w-3 h-3 text-sky-400" />
                เลื่อนซ้าย-ขวา
              </span>

              {/* Quick Position on Header Band: Left / Center / Right */}
              <div className="inline-flex items-center rounded bg-slate-800 p-0.5 gap-0.5">
                <button
                  type="button"
                  onClick={() => snapBoxPosition('left')}
                  title="วางหัวกระดาษชิดซ้าย"
                  className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition-colors ${
                    isAtLeft
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  ซ้าย
                </button>
                <button
                  type="button"
                  onClick={() => snapBoxPosition('center')}
                  title="วางหัวกระดาษกึ่งกลางหน้าพอดี"
                  className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition-colors ${
                    isAtCenter
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  กลาง
                </button>
                <button
                  type="button"
                  onClick={() => snapBoxPosition('right')}
                  title="วางหัวกระดาษชิดขวา"
                  className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition-colors ${
                    isAtRight
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  ขวา
                </button>
              </div>

            {!editing && (
              <>
                <span className="w-px h-3.5 bg-slate-700 mx-0.5" />
                <button
                  type="button"
                  onClick={startTextEdit}
                  title="แก้ไขข้อความหัวกระดาษ"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-sky-300"
                >
                  <Pencil className="w-3 h-3" />
                  แก้ไข
                </button>
              </>
            )}

            <span className="w-px h-3.5 bg-slate-700 mx-0.5" />

            {/* Font size - / + */}
            <button
              type="button"
              onClick={() =>
                commitBox({
                  ...localBox,
                  fontSize: clamp(localBox.fontSize - 1, 11, 32),
                })
              }
              disabled={localBox.fontSize <= 11}
              title="ลดขนาดตัวอักษร"
              className="p-0.5 rounded hover:bg-slate-700 disabled:opacity-35"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="text-[11px] font-mono w-5 text-center">
              {localBox.fontSize}
            </span>
            <button
              type="button"
              onClick={() =>
                commitBox({
                  ...localBox,
                  fontSize: clamp(localBox.fontSize + 1, 11, 32),
                })
              }
              disabled={localBox.fontSize >= 32}
              title="เพิ่มขนาดตัวอักษร"
              className="p-0.5 rounded hover:bg-slate-700 disabled:opacity-35"
            >
              <Plus className="w-3 h-3" />
            </button>

            <span className="w-px h-3.5 bg-slate-700 mx-0.5" />

            {/* Text Alignment inside box */}
            {(
              [
                { align: 'left', icon: AlignLeft, label: 'ข้อความชิดซ้าย' },
                { align: 'center', icon: AlignCenter, label: 'ข้อความกึ่งกลาง' },
                { align: 'right', icon: AlignRight, label: 'ข้อความชิดขวา' },
              ] as const
            ).map(({ align, icon: Icon, label }) => (
              <button
                key={align}
                type="button"
                onClick={() => commitBox({ ...localBox, align })}
                title={label}
                className={`p-0.5 rounded transition-colors ${
                  localBox.align === align
                    ? 'bg-sky-600 text-white'
                    : 'hover:bg-slate-700 text-slate-300'
                }`}
              >
                <Icon className="w-3 h-3" />
              </button>
            ))}

            <span className="w-px h-3.5 bg-slate-700 mx-0.5" />

            {/* Background Presets */}
            {BG_PRESETS.map((preset) => (
              <button
                key={preset.bg}
                type="button"
                onClick={() =>
                  commitBox({
                    ...localBox,
                    bgColor: preset.bg,
                    textColor: preset.text,
                  })
                }
                title={`สีพื้นหลัง: ${preset.label}`}
                className={`w-3.5 h-3.5 rounded-sm border transition-transform hover:scale-110 ${
                  bgColor.toUpperCase() === preset.bg
                    ? 'ring-2 ring-sky-400 border-white'
                    : 'border-slate-500'
                }`}
                style={{ backgroundColor: preset.bg }}
              />
            ))}

            {/* Custom Color Picker */}
            <label
              title="เลือกสีพื้นหลังเอง"
              className="relative w-4 h-4 rounded-sm overflow-hidden border border-slate-500 cursor-pointer flex items-center justify-center"
              style={{ backgroundColor: bgColor }}
            >
              <input
                type="color"
                value={bgColor}
                onChange={(e) => {
                  const nextBg = e.target.value.toUpperCase();
                  commitBox({
                    ...localBox,
                    bgColor: nextBg,
                    textColor: getContrastTextColor(nextBg),
                  });
                }}
                className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
              />
            </label>

            <span className="w-px h-3.5 bg-slate-700 mx-0.5" />

              {/* Reset Position & Style */}
              <button
                type="button"
                onClick={() => commitBox({ ...DEFAULT_TITLE_BOX })}
                title="รีเซ็ตกลับกลางบนและสไตล์เริ่มต้น"
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                รีเซ็ต
              </button>
            </div>
          </div>
        )}

        {/* Title Content / Inline Editor */}
        {editing ? (
          <textarea
            value={textDraft}
            onChange={(e) => setTextDraft(e.target.value)}
            onBlur={commitTextEdit}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setEditing(false);
              } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                commitTextEdit();
              }
            }}
            rows={Math.max(1, textDraft.split('\n').length)}
            autoFocus
            style={{
              fontSize: `${localBox.fontSize}px`,
              textAlign: localBox.align,
              color: textColor,
            }}
            className="w-full resize-none rounded bg-black/10 px-1.5 py-0.5 font-bold leading-snug focus:outline-none focus:ring-1 focus:ring-sky-400"
          />
        ) : (
          <div
            onDoubleClick={startTextEdit}
            onClick={(e) => {
              if (isPrinting) return;
              if (!dragStateRef.current?.moved && selected) {
                e.stopPropagation();
                startTextEdit();
              }
            }}
            title={
              isPrinting
                ? undefined
                : 'ลากซ้าย-ขวาเพื่อเลื่อนตำแหน่ง · ดับเบิลคลิกเพื่อแก้ไขข้อความ'
            }
            style={{
              fontSize: `${localBox.fontSize}px`,
            }}
            className="font-bold leading-snug tracking-wide whitespace-pre-line break-words"
          >
            {title.trim() || (
              <span className="no-print print:hidden opacity-60 font-normal text-xs">
                + ดับเบิลคลิกเพื่อเพิ่มหัวกระดาษ
              </span>
            )}
          </div>
        )}

        {/* Right-Edge Width Resize Handle (hidden on print) */}
        {!isPrinting && (
          <div
            data-resize-handle="true"
            onPointerDown={startResize}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            title="ลากขอบขวาเพื่อปรับความกว้างกล่องหัวกระดาษ"
            className={`no-print print:hidden absolute top-1/2 -right-1.5 -translate-y-1/2 w-3 h-7 rounded-full bg-sky-500 border-2 border-white shadow cursor-ew-resize transition-opacity ${
              selected || isResizing
                ? 'opacity-100'
                : 'opacity-0 group-hover/titlebox:opacity-100'
            }`}
          />
        )}
      </div>
    </div>
  );
}
