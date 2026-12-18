'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Columns3,
  Download,
  Edit3,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileText,
  Filter,
  Loader2,
  Lock,
  LockOpen,
  MoreHorizontal,
  Palette,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  Scissors,
  Search,
  Sparkles,
  Type,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BOARD_FONT_OPTIONS,
  BOARD_FONT_SCALE_STEP,
  MAX_BOARD_FONT_SCALE,
  MIN_BOARD_FONT_SCALE,
  normalizeBoardFontId,
  normalizeBoardFontScale,
  type BoardFontId,
} from '@/lib/fonts';
import { stripRichText } from '@/lib/rich-text';
import type {
  ProjectWithItems,
  TimelineItem,
} from '@/types/timeline';
import type { PresenceUser, SyncConnectionMode } from '@/types/realtime';
import {
  BOARD_ZOOM_PRESETS,
  BOARD_ZOOM_STEP,
  MAX_BOARD_ZOOM,
  MIN_BOARD_ZOOM,
  clampBoardZoom,
  type ColumnWidthMode,
  type PaperSize,
  type PrintLayoutMode,
} from './ui-utils';

export type ViewMode = 'edit' | 'preview';

type OpenPopover = null | 'search' | 'view' | 'data' | 'more';

const FONT_SCALE_OPTIONS = Array.from(
  {
    length:
      Math.floor((MAX_BOARD_FONT_SCALE - MIN_BOARD_FONT_SCALE) / BOARD_FONT_SCALE_STEP) + 1,
  },
  (_, idx) => MIN_BOARD_FONT_SCALE + idx * BOARD_FONT_SCALE_STEP
);

interface ToolbarProps {
  activeBoardId: string;
  viewMode: ViewMode;
  zoomPercent: number;
  columnWidthMode: ColumnWidthMode;
  paperSize: PaperSize;
  printLayoutMode: PrintLayoutMode;
  fitScale: number;
  pageCount: number;
  hasManualPageBreaks: boolean;
  fontFamily: BoardFontId;
  fontScale: number;
  projectFontScale: number;
  headerFontScale: number;
  searchQuery: string;
  projectFilter: string;
  projects: ProjectWithItems[];
  totalItems: number;
  visibleItemsCount: number;
  importing: boolean;
  exportingPdf: boolean;
  copiedItem: TimelineItem | null;
  syncMode?: SyncConnectionMode;
  onlineUsers?: PresenceUser[];
  isLocked?: boolean;
  onOpenLockModal?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  undoRedoBusy?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onChangeViewMode: (mode: ViewMode) => void;
  onChangeZoomPercent: (zoom: number) => void;
  onChangeColumnWidthMode: (mode: ColumnWidthMode) => void;
  onChangePaperSize: (paper: PaperSize) => void;
  onChangePrintLayoutMode: (mode: PrintLayoutMode) => void;
  onChangeFontFamily: (fontFamily: BoardFontId) => void;
  onChangeFontScale: (fontScale: number) => void;
  onChangeProjectFontScale: (projectFontScale: number) => void;
  onChangeHeaderFontScale: (headerFontScale: number) => void;
  onResetAutoPageBreaks: () => void;
  onClearCopiedItem: () => void;
  onExportPdf: () => void;
  onPrint: () => void;
  onAddProject: () => void;
  onSearchChange: (q: string) => void;
  onProjectFilterChange: (projectId: string) => void;
  onClearFilters: () => void;
  onImportExcel: (file: File) => void;
  onRequestReset: () => void;
}

export function Toolbar({
  activeBoardId,
  viewMode,
  zoomPercent,
  columnWidthMode,
  paperSize,
  printLayoutMode,
  fitScale,
  pageCount,
  hasManualPageBreaks,
  fontFamily,
  fontScale,
  projectFontScale,
  headerFontScale,
  searchQuery,
  projectFilter,
  projects,
  totalItems,
  visibleItemsCount,
  importing,
  exportingPdf,
  copiedItem,
  syncMode = 'polling',
  onlineUsers = [],
  isLocked = false,
  onOpenLockModal,
  canUndo = false,
  canRedo = false,
  undoRedoBusy = false,
  onUndo,
  onRedo,
  onChangeViewMode,
  onChangeZoomPercent,
  onChangeColumnWidthMode,
  onChangePaperSize,
  onChangePrintLayoutMode,
  onChangeFontFamily,
  onChangeFontScale,
  onChangeProjectFontScale,
  onChangeHeaderFontScale,
  onResetAutoPageBreaks,
  onClearCopiedItem,
  onExportPdf,
  onPrint,
  onAddProject,
  onSearchChange,
  onProjectFilterChange,
  onClearFilters,
  onImportExcel,
  onRequestReset,
}: ToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const menusContainerRef = useRef<HTMLDivElement | null>(null);
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);

  const scalePercent = Math.round(fitScale * 100);
  const paperLabel = paperSize.toUpperCase();
  const layoutShortLabel = printLayoutMode === 'fit1' ? '1 แผ่น' : 'แยกหน้า';
  const normalizedFontId = normalizeBoardFontId(fontFamily);
  const normalizedFontScale = normalizeBoardFontScale(fontScale);
  const normalizedProjectFontScale = normalizeBoardFontScale(projectFontScale);
  const normalizedHeaderFontScale = normalizeBoardFontScale(headerFontScale);
  const scaleSelectOptions = FONT_SCALE_OPTIONS.includes(normalizedFontScale)
    ? FONT_SCALE_OPTIONS
    : [...FONT_SCALE_OPTIONS, normalizedFontScale].sort((a, b) => a - b);
  const projectScaleSelectOptions = FONT_SCALE_OPTIONS.includes(
    normalizedProjectFontScale
  )
    ? FONT_SCALE_OPTIONS
    : [...FONT_SCALE_OPTIONS, normalizedProjectFontScale].sort((a, b) => a - b);
  const headerScaleSelectOptions = FONT_SCALE_OPTIONS.includes(
    normalizedHeaderFontScale
  )
    ? FONT_SCALE_OPTIONS
    : [...FONT_SCALE_OPTIONS, normalizedHeaderFontScale].sort((a, b) => a - b);
  const normalizedZoom = clampBoardZoom(zoomPercent);
  const zoomSelectOptions = BOARD_ZOOM_PRESETS.includes(normalizedZoom)
    ? BOARD_ZOOM_PRESETS
    : [...BOARD_ZOOM_PRESETS, normalizedZoom].sort((a, b) => a - b);
  const hasActiveFilter =
    searchQuery.trim().length > 0 || projectFilter !== 'all';

  useEffect(() => {
    if (!openPopover) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        menusContainerRef.current &&
        !menusContainerRef.current.contains(e.target as Node)
      ) {
        setOpenPopover(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenPopover(null);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openPopover]);

  const togglePopover = (target: Exclude<OpenPopover, null>) => {
    setOpenPopover((prev) => (prev === target ? null : target));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportExcel(file);
    }
    e.target.value = '';
  };

  return (
    <header
      data-timeline-toolbar="true"
      className="no-print print:hidden ui-chrome-font relative z-30 w-full shrink-0 bg-white/95 backdrop-blur border-b border-slate-200 shadow-xs"
    >
      {/* Hidden Excel File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Single Clean Action Bar */}
      <div
        ref={menusContainerRef}
        className="max-w-[2200px] mx-auto px-2.5 sm:px-5 py-2 flex items-center justify-between gap-2"
      >
        {/* Left: Preview Exit + Sync Status */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
          {viewMode === 'preview' && (
            <>
              <button
                type="button"
                onClick={() => onChangeViewMode('edit')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 px-3 py-1.5 text-xs sm:text-sm font-semibold text-white shadow-xs transition-colors shrink-0"
              >
                <Edit3 className="w-4 h-4" />
                <span>กลับโหมดแก้ไข</span>
              </button>

              <div className="hidden md:flex items-center gap-2">
                <span
                  data-preview-status-badge="true"
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold border ${
                    printLayoutMode === 'fit1'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : pageCount > 1
                        ? 'bg-sky-50 text-sky-800 border-sky-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {printLayoutMode === 'fit1'
                    ? `${paperLabel} พอดี 1 แผ่น · สเกล ${scalePercent}%`
                    : `${paperLabel} แยกหน้า · ${pageCount} แผ่น${hasManualPageBreaks ? ' (กำหนดเอง)' : ''}`}
                </span>

                {printLayoutMode === 'multipage' && hasManualPageBreaks && (
                  <button
                    type="button"
                    onClick={onResetAutoPageBreaks}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 px-3 py-1.5 text-sm font-semibold text-rose-800 transition-colors"
                    title="ล้างจุดแบ่งหน้าที่กำหนดเอง กลับไปแบ่งหน้าอัตโนมัติ"
                  >
                    <Scissors className="w-4 h-4" />
                    แบ่งหน้าอัตโนมัติ
                  </button>
                )}
              </div>
            </>
          )}

          {/* Sync Status Pill (hidden on very small phones to save space) */}
          {syncMode === 'pusher' ? (
            <span
              className="hidden sm:inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 shrink-0"
              title={
                onlineUsers.length > 0
                  ? `ซิงก์แบบเรียลไทม์ (Live) · ออนไลน์ ${onlineUsers.length} คน: ${onlineUsers.map((u) => u.name).join(', ')}`
                  : 'ซิงก์แบบเรียลไทม์ (Live)'
              }
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              <span>
                Live{onlineUsers.length > 0 ? ` · ${onlineUsers.length} คน` : ''}
              </span>
              {onlineUsers.length > 0 && (
                <span className="inline-flex items-center -space-x-1 ml-0.5">
                  {onlineUsers.slice(0, 4).map((u) => (
                    <span
                      key={u.id}
                      className="inline-block h-2.5 w-2.5 rounded-full ring-1 ring-white"
                      style={{ backgroundColor: u.color }}
                      title={u.name}
                    />
                  ))}
                </span>
              )}
            </span>
          ) : syncMode === 'connecting' ? (
            <span
              className="hidden sm:inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-600 shrink-0"
              title="กำลังเชื่อมต่อระบบซิงก์เรียลไทม์..."
            >
              <span className="inline-block h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
              <span className="hidden lg:inline">กำลังเชื่อมต่อ...</span>
            </span>
          ) : (
            <span
              className="hidden sm:inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-800 shrink-0"
              title="ซิงก์ข้อมูลอัตโนมัติทุก 2.5 วินาที"
            >
              <span className="inline-block h-2 w-2 rounded-full bg-sky-500" />
              <span className="hidden lg:inline">Auto-sync</span>
            </span>
          )}
        </div>

        {/* Right: Clear Grouped Menus + Primary Export/Print Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Zoom Controls (Edit Mode: 100% = Fit Screen, >100% = Wide Horizontal Scroll) */}
          {viewMode === 'edit' && (
            <div
              data-zoom-controls="true"
              className="hidden md:inline-flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden"
              title="ซูมเข้า-ออกตาราง (100% = พอดีหน้าจอ · >100% = ขยายกว้างเลื่อนซ้าย-ขวา · รองรับ Ctrl/Cmd + ล้อเมาส์)"
            >
              <button
                type="button"
                disabled={normalizedZoom <= MIN_BOARD_ZOOM}
                onClick={() =>
                  onChangeZoomPercent(
                    clampBoardZoom(normalizedZoom - BOARD_ZOOM_STEP)
                  )
                }
                aria-label="ซูมออก"
                title={`ซูมออก (-${BOARD_ZOOM_STEP}%)`}
                className="inline-flex items-center justify-center px-2 py-2 text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent border-r border-slate-200 transition-colors"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <select
                value={normalizedZoom}
                onChange={(e) =>
                  onChangeZoomPercent(clampBoardZoom(Number(e.target.value)))
                }
                aria-label="ระดับการซูม"
                title="เลือกระดับการซูม (100% = พอดีหน้าจอ)"
                className="bg-transparent px-1.5 py-1.5 text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none cursor-pointer text-center"
              >
                {zoomSelectOptions.map((pct) => (
                  <option key={pct} value={pct}>
                    {pct === 100 ? '100% (พอดีจอ)' : `${pct}%`}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={normalizedZoom >= MAX_BOARD_ZOOM}
                onClick={() =>
                  onChangeZoomPercent(
                    clampBoardZoom(normalizedZoom + BOARD_ZOOM_STEP)
                  )
                }
                aria-label="ซูมเข้า"
                title={`ซูมเข้า (+${BOARD_ZOOM_STEP}%)`}
                className="inline-flex items-center justify-center px-2 py-2 text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent border-l border-slate-200 transition-colors"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              {normalizedZoom !== 100 && (
                <button
                  type="button"
                  onClick={() => onChangeZoomPercent(100)}
                  aria-label="พอดีหน้าจอ (100%)"
                  title="ตั้งเป็น 100% (พอดีหน้าจอ เห็นครบทุกเดือน)"
                  className="px-2 py-2 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border-l border-slate-200 transition-colors whitespace-nowrap"
                >
                  พอดีจอ
                </button>
              )}
            </div>
          )}

          {/* 0. Undo / Redo (hidden when tab is locked) */}
          {!isLocked && (onUndo || onRedo) && (
            <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden">
              <button
                type="button"
                disabled={!canUndo || undoRedoBusy}
                onClick={onUndo}
                title="เลิกทำ (Ctrl+Z)"
                aria-label="เลิกทำ (Ctrl+Z)"
                className="inline-flex items-center justify-center px-2.5 py-2 text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent transition-colors border-r border-slate-200"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={!canRedo || undoRedoBusy}
                onClick={onRedo}
                title="ทำซ้ำ (Ctrl+Y)"
                aria-label="ทำซ้ำ (Ctrl+Y)"
                className="inline-flex items-center justify-center px-2.5 py-2 text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent transition-colors"
              >
                <Redo2 className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Compact Search & Filter Icon Button + Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => togglePopover('search')}
              aria-expanded={openPopover === 'search'}
              aria-label="ค้นหาและกรองโครงการ"
              title="ค้นหาและกรองโครงการ"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-sm font-semibold transition-colors ${
                openPopover === 'search'
                  ? 'border-sky-400 bg-sky-50 text-sky-900'
                  : hasActiveFilter
                    ? 'border-amber-400 bg-amber-50 text-amber-900'
                    : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              <Search className="w-4 h-4" />
              {hasActiveFilter && (
                <span className="text-xs font-bold">
                  {visibleItemsCount}/{totalItems}
                </span>
              )}
            </button>

            {openPopover === 'search' && (
              <div className="fixed sm:absolute left-2.5 right-2.5 sm:left-auto sm:right-0 top-[96px] sm:top-full sm:mt-2 z-50 sm:w-96 rounded-xl border border-slate-200 bg-white shadow-xl p-3.5 space-y-3">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wide">
                  ค้นหา &amp; กรองโครงการ
                </div>

                {/* Search Input */}
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder="ค้นหากิจกรรม, วันที่, โครงการ..."
                    autoFocus
                    className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-8 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => onSearchChange('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      aria-label="ล้างคำค้นหา"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Project Filter */}
                <select
                  value={projectFilter}
                  onChange={(e) => onProjectFilterChange(e.target.value)}
                  aria-label="กรองตามโครงการ"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-sky-500 focus:outline-none"
                >
                  <option value="all">ทุกโครงการ ({projects.length})</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {stripRichText(p.title).split('\n')[0]}
                    </option>
                  ))}
                </select>

                {hasActiveFilter && (
                  <div className="flex items-center justify-end pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={onClearFilters}
                      className="inline-flex items-center gap-1 rounded-md bg-amber-100 hover:bg-amber-200 px-2.5 py-1 text-xs font-semibold text-amber-900 transition-colors"
                    >
                      <Filter className="w-3.5 h-3.5" />
                      ล้างตัวกรอง
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Lock / Unlock Tab Button */}
          {onOpenLockModal && (
            <button
              type="button"
              onClick={onOpenLockModal}
              title={
                isLocked
                  ? 'แท็บนี้ถูกล็อกอยู่ · คลิกเพื่อใส่รหัสผ่านปลดล็อก'
                  : 'ตั้งรหัสผ่านล็อกแท็บนี้ไม่ให้แก้ไข'
              }
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                isLocked
                  ? 'border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-900'
                  : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              {isLocked ? (
                <>
                  <Lock className="w-4 h-4 text-amber-600" />
                  <span className="hidden sm:inline">ล็อกอยู่</span>
                </>
              ) : (
                <>
                  <LockOpen className="w-4 h-4 text-slate-500" />
                  <span className="hidden xl:inline">ล็อก</span>
                </>
              )}
            </button>
          )}

          {/* 1. Add Project (Primary Edit Action — hidden when locked) */}
          {!isLocked && (
            <button
              type="button"
              onClick={onAddProject}
              title="เพิ่มโครงการใหม่"
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-sky-800 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden md:inline">เพิ่มโครงการ</span>
            </button>
          )}

          {/* 2. Unified Table Formatting, Fonts & Paper Setup Popover (shown on lg+) */}
          <div className="relative hidden lg:block">
            <button
              type="button"
              onClick={() => togglePopover('view')}
              aria-expanded={openPopover === 'view'}
              title="ปรับฟอนต์ คอลัมน์ ขนาดกระดาษ และพรีวิวพิมพ์"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${
                openPopover === 'view'
                  ? 'border-violet-400 bg-violet-50 text-violet-900'
                  : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              <Palette className="w-4 h-4 text-violet-500" />
              <span>รูปแบบ &amp; กระดาษ</span>
              <span className="rounded-md bg-violet-100/80 px-1.5 py-0.5 text-[11px] font-bold text-violet-700">
                {paperLabel}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 transition-transform ${
                  openPopover === 'view' ? 'rotate-180' : ''
                }`}
              />
            </button>

            {openPopover === 'view' && (
              <div className="absolute right-0 top-full mt-2 z-50 w-80 sm:w-[410px] max-h-[82vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl p-4 space-y-4">
                <div
                  className={`space-y-3 ${
                    isLocked ? 'opacity-55 pointer-events-none' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 uppercase tracking-wide">
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-violet-100 text-violet-600">
                        <Sparkles className="w-3.5 h-3.5" />
                      </span>
                      จัดรูปแบบตาราง &amp; ฟอนต์
                    </span>
                    {isLocked && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                        <Lock className="w-3 h-3" />
                        ล็อกอยู่
                      </span>
                    )}
                  </div>

                  {/* Month Column Width */}
                  <div>
                    <div className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 mb-1.5">
                      <Columns3 className="w-3.5 h-3.5 text-sky-500" />
                      ความกว้างคอลัมน์เดือน
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => onChangeColumnWidthMode('auto')}
                        className={`rounded-lg border p-2 text-left transition-all ${
                          columnWidthMode === 'auto'
                            ? 'border-sky-500 bg-sky-50 text-sky-900 ring-1 ring-sky-500/30'
                            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <div className="text-sm font-semibold">ปรับตามเนื้อหา</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          เดือนที่ข้อความยาวจะกว้างกว่า
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => onChangeColumnWidthMode('equal')}
                        className={`rounded-lg border p-2 text-left transition-all ${
                          columnWidthMode === 'equal'
                            ? 'border-sky-500 bg-sky-50 text-sky-900 ring-1 ring-sky-500/30'
                            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <div className="text-sm font-semibold">กว้างเท่ากัน</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          แบ่ง 12 เดือนเท่ากันทุกช่อง
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Font Family */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-700 inline-flex items-center gap-1.5">
                      <Type className="w-4 h-4 text-slate-400" />
                      แบบฟอนต์
                    </span>
                    <select
                      value={normalizedFontId}
                      onChange={(e) =>
                        onChangeFontFamily(e.target.value as BoardFontId)
                      }
                      aria-label="เลือกแบบฟอนต์"
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-800 focus:border-sky-500 focus:outline-none cursor-pointer"
                    >
                      {BOARD_FONT_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Header Row Font Scale */}
                  <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-medium text-slate-700">
                          แถวหัวตาราง
                        </div>
                        <div className="text-xs text-slate-400">
                          หัวคอลัมน์ Timeline และชื่อเดือนทั้งหมด
                        </div>
                      </div>
                      <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden">
                        <button
                          type="button"
                          disabled={normalizedHeaderFontScale <= MIN_BOARD_FONT_SCALE}
                          onClick={() =>
                            onChangeHeaderFontScale(
                              Math.max(
                                MIN_BOARD_FONT_SCALE,
                                normalizedHeaderFontScale - BOARD_FONT_SCALE_STEP
                              )
                            )
                          }
                          aria-label="ลดขนาดฟอนต์แถวหัวตาราง"
                          className="px-2.5 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 border-r border-slate-200"
                        >
                          A-
                        </button>
                        <select
                          value={normalizedHeaderFontScale}
                          onChange={(e) =>
                            onChangeHeaderFontScale(Number(e.target.value))
                          }
                          aria-label="ขนาดฟอนต์แถวหัวตาราง"
                          className="bg-transparent px-2 py-1.5 text-sm font-semibold text-slate-800 focus:outline-none cursor-pointer text-center"
                        >
                          {headerScaleSelectOptions.map((pct) => (
                            <option key={pct} value={pct}>
                              {pct}%
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={normalizedHeaderFontScale >= MAX_BOARD_FONT_SCALE}
                          onClick={() =>
                            onChangeHeaderFontScale(
                              Math.min(
                                MAX_BOARD_FONT_SCALE,
                                normalizedHeaderFontScale + BOARD_FONT_SCALE_STEP
                              )
                            )
                          }
                          aria-label="เพิ่มขนาดฟอนต์แถวหัวตาราง"
                          className="px-2.5 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 border-l border-slate-200"
                        >
                          A+
                        </button>
                      </div>
                    </div>

                    {/* Project Column Font Scale */}
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-medium text-slate-700">
                          ชื่อโครงการ
                        </div>
                        <div className="text-xs text-slate-400">
                          เฉพาะแถวชื่อโครงการด้านซ้าย
                        </div>
                      </div>
                    <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden">
                      <button
                        type="button"
                        disabled={normalizedProjectFontScale <= MIN_BOARD_FONT_SCALE}
                        onClick={() =>
                          onChangeProjectFontScale(
                            Math.max(
                              MIN_BOARD_FONT_SCALE,
                              normalizedProjectFontScale - BOARD_FONT_SCALE_STEP
                            )
                          )
                        }
                        aria-label="ลดขนาดฟอนต์ช่อง Timeline"
                        className="px-2.5 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 border-r border-slate-200"
                      >
                        A-
                      </button>
                      <select
                        value={normalizedProjectFontScale}
                        onChange={(e) =>
                          onChangeProjectFontScale(Number(e.target.value))
                        }
                        aria-label="ขนาดฟอนต์ช่อง Timeline"
                        className="bg-transparent px-2 py-1.5 text-sm font-semibold text-slate-800 focus:outline-none cursor-pointer text-center"
                      >
                        {projectScaleSelectOptions.map((pct) => (
                          <option key={pct} value={pct}>
                            {pct}%
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={normalizedProjectFontScale >= MAX_BOARD_FONT_SCALE}
                        onClick={() =>
                          onChangeProjectFontScale(
                            Math.min(
                              MAX_BOARD_FONT_SCALE,
                              normalizedProjectFontScale + BOARD_FONT_SCALE_STEP
                            )
                          )
                        }
                        aria-label="เพิ่มขนาดฟอนต์ช่อง Timeline"
                        className="px-2.5 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 border-l border-slate-200"
                      >
                        A+
                      </button>
                    </div>
                  </div>

                  {/* Event Cells Font Scale */}
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium text-slate-700">
                        ข้อความกิจกรรม
                      </div>
                      <div className="text-xs text-slate-400">
                        การ์ดกิจกรรมในเดือน และหมายเหตุ
                      </div>
                    </div>
                    <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden">
                      <button
                        type="button"
                        disabled={normalizedFontScale <= MIN_BOARD_FONT_SCALE}
                        onClick={() =>
                          onChangeFontScale(
                            Math.max(
                              MIN_BOARD_FONT_SCALE,
                              normalizedFontScale - BOARD_FONT_SCALE_STEP
                            )
                          )
                        }
                        aria-label="ลดขนาดฟอนต์ช่องกิจกรรม"
                        className="px-2.5 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 border-r border-slate-200"
                      >
                        A-
                      </button>
                      <select
                        value={normalizedFontScale}
                        onChange={(e) => onChangeFontScale(Number(e.target.value))}
                        aria-label="ขนาดฟอนต์ช่องกิจกรรม"
                        className="bg-transparent px-2 py-1.5 text-sm font-semibold text-slate-800 focus:outline-none cursor-pointer text-center"
                      >
                        {scaleSelectOptions.map((pct) => (
                          <option key={pct} value={pct}>
                            {pct}%
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={normalizedFontScale >= MAX_BOARD_FONT_SCALE}
                        onClick={() =>
                          onChangeFontScale(
                            Math.min(
                              MAX_BOARD_FONT_SCALE,
                              normalizedFontScale + BOARD_FONT_SCALE_STEP
                            )
                          )
                        }
                        aria-label="เพิ่มขนาดฟอนต์ช่องกิจกรรม"
                        className="px-2.5 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 border-l border-slate-200"
                      >
                        A+
                      </button>
                    </div>
                  </div>
                </div>

                {/* Paper Setup & Print Preview Section (merged) */}
                <div className="border-t border-slate-100 pt-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 uppercase tracking-wide">
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-emerald-100 text-emerald-600">
                        <FileText className="w-3.5 h-3.5" />
                      </span>
                      หน้ากระดาษ &amp; การพิมพ์
                    </span>
                    <span className="text-[11px] font-semibold text-slate-400">
                      {paperLabel} · {layoutShortLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onChangePaperSize('a3')}
                      className={`rounded-lg border p-2 text-left transition-all ${
                        paperSize === 'a3'
                          ? 'border-sky-500 bg-sky-50 text-sky-900 ring-1 ring-sky-500/30'
                          : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <div className="text-sm font-semibold">A3 แนวนอน</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        420 × 297 มม.
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangePaperSize('a4')}
                      className={`rounded-lg border p-2 text-left transition-all ${
                        paperSize === 'a4'
                          ? 'border-sky-500 bg-sky-50 text-sky-900 ring-1 ring-sky-500/30'
                          : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <div className="text-sm font-semibold">A4 แนวนอน</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        297 × 210 มม.
                      </div>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onChangePrintLayoutMode('fit1')}
                      className={`rounded-lg border p-2 text-left transition-all ${
                        printLayoutMode === 'fit1'
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-500/30'
                          : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <div className="text-sm font-semibold">พอดี 1 แผ่น</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        ย่อรวมทุกโครงการในหน้าเดียว
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangePrintLayoutMode('multipage')}
                      className={`rounded-lg border p-2 text-left transition-all ${
                        printLayoutMode === 'multipage'
                          ? 'border-sky-500 bg-sky-50 text-sky-900 ring-1 ring-sky-500/30'
                          : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <div className="text-sm font-semibold">แยกหลายแผ่น</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        พิมพ์ขนาด 100% แบ่งหน้าเองได้
                      </div>
                    </button>
                  </div>

                  {/* Preview Print Toggle */}
                  <button
                    type="button"
                    onClick={() => {
                      onChangeViewMode(viewMode === 'preview' ? 'edit' : 'preview');
                      setOpenPopover(null);
                    }}
                    className={`w-full inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
                      viewMode === 'preview'
                        ? 'border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800'
                        : 'bg-sky-600 hover:bg-sky-700 text-white shadow-xs'
                    }`}
                  >
                    {viewMode === 'preview' ? (
                      <>
                        <Edit3 className="w-4 h-4" />
                        กลับโหมดแก้ไขตาราง
                      </>
                    ) : (
                      <>
                        <Eye className="w-4 h-4" />
                        พรีวิวพิมพ์ ({paperLabel})
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 3. Export Data Popover (1. Excel, 2. PDF, 3. Print) */}
          <div className="relative hidden lg:block">
            <button
              type="button"
              onClick={() => togglePopover('data')}
              aria-expanded={openPopover === 'data'}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors ${
                openPopover === 'data'
                  ? 'border-sky-400 bg-sky-50 text-sky-900'
                  : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              {exportingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin text-rose-600" />
              ) : (
                <Download className="w-4 h-4 text-sky-600" />
              )}
              ส่งออกข้อมูล
              <ChevronDown
                className={`w-4 h-4 text-slate-400 transition-transform ${
                  openPopover === 'data' ? 'rotate-180' : ''
                }`}
              />
            </button>

            {openPopover === 'data' && (
              <div className="absolute right-0 top-full mt-2 z-50 w-72 rounded-xl border border-slate-200 bg-white shadow-xl py-1.5">
                <a
                  href={`/api/export-excel?paper=${paperSize}&boardId=${encodeURIComponent(activeBoardId)}`}
                  download={`Timeline-Dashboard-${paperLabel}.xlsx`}
                  onClick={() => setOpenPopover(null)}
                  className="w-full flex items-start gap-3 px-4 py-2.5 text-left hover:bg-emerald-50 transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      Excel ({paperLabel})
                    </div>
                    <div className="text-xs text-slate-500">
                      ดาวน์โหลดตารางเป็นไฟล์ .xlsx
                    </div>
                  </div>
                </a>

                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={() => {
                    setOpenPopover(null);
                    onExportPdf();
                  }}
                  className="w-full flex items-start gap-3 px-4 py-2.5 text-left hover:bg-rose-50 disabled:opacity-60 transition-colors"
                >
                  {exportingPdf ? (
                    <Loader2 className="w-4 h-4 text-rose-600 animate-spin shrink-0 mt-0.5" />
                  ) : (
                    <FileDown className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {exportingPdf ? 'กำลังสร้าง PDF...' : `PDF (${paperLabel})`}
                    </div>
                    <div className="text-xs text-slate-500">
                      ดาวน์โหลดไฟล์ PDF ขนาด {paperLabel} แนวนอน
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover(null);
                    onPrint();
                  }}
                  className="w-full flex items-start gap-3 px-4 py-2.5 text-left hover:bg-slate-50 transition-colors"
                >
                  <Printer className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      พิมพ์ ({paperLabel})
                    </div>
                    <div className="text-xs text-slate-500">
                      สั่งพิมพ์กระดาษ {paperLabel} แนวนอน
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* Compact More Menu (shown on < lg screens so Toolbar stays 1 clean row!) */}
          <div className="relative lg:hidden">
            <button
              type="button"
              onClick={() => togglePopover('more')}
              aria-expanded={openPopover === 'more'}
              aria-label="เมนูเพิ่มเติม"
              title="ตั้งค่ามุมมอง กระดาษ และส่งออกข้อมูล"
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-2 text-sm font-semibold transition-colors ${
                openPopover === 'more'
                  ? 'border-sky-400 bg-sky-50 text-sky-900'
                  : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {openPopover === 'more' && (
              <div className="fixed sm:absolute left-2.5 right-2.5 sm:left-auto sm:right-0 top-[96px] sm:top-full sm:mt-2 z-50 sm:w-80 max-h-[75vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl p-3.5 space-y-3.5 text-sm">
                {/* Paper & Layout + Preview Print (before Export) */}
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 uppercase tracking-wide">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-emerald-100 text-emerald-600">
                      <FileText className="w-3.5 h-3.5" />
                    </span>
                    กระดาษ &amp; การจัดหน้า
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onChangePaperSize('a3')}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                        paperSize === 'a3'
                          ? 'border-sky-500 bg-sky-50 text-sky-900'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      A3 แนวนอน
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangePaperSize('a4')}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                        paperSize === 'a4'
                          ? 'border-sky-500 bg-sky-50 text-sky-900'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      A4 แนวนอน
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangePrintLayoutMode('fit1')}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                        printLayoutMode === 'fit1'
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      พอดี 1 แผ่น
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangePrintLayoutMode('multipage')}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                        printLayoutMode === 'multipage'
                          ? 'border-sky-500 bg-sky-50 text-sky-900'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      แยกหลายแผ่น
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeViewMode(viewMode === 'preview' ? 'edit' : 'preview');
                      setOpenPopover(null);
                    }}
                    className={`w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                      viewMode === 'preview'
                        ? 'border border-slate-300 bg-slate-100 text-slate-800'
                        : 'bg-sky-600 hover:bg-sky-700 text-white'
                    }`}
                  >
                    {viewMode === 'preview' ? (
                      <>
                        <Edit3 className="w-3.5 h-3.5" />
                        กลับโหมดแก้ไขตาราง
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        พรีวิวพิมพ์ ({paperLabel})
                      </>
                    )}
                  </button>
                </div>

                {/* Export Data: 1. Excel, 2. PDF, 3. Print */}
                <div className="border-t border-slate-100 pt-3 space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 uppercase tracking-wide">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-sky-100 text-sky-600">
                      <Download className="w-3.5 h-3.5" />
                    </span>
                    ส่งออกข้อมูล
                  </div>
                  <div className="space-y-1">
                    <a
                      href={`/api/export-excel?paper=${paperSize}&boardId=${encodeURIComponent(activeBoardId)}`}
                      download={`Timeline-Dashboard-${paperLabel}.xlsx`}
                      onClick={() => setOpenPopover(null)}
                      className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-800 hover:bg-emerald-50"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                      Excel ({paperLabel})
                    </a>
                    <button
                      type="button"
                      disabled={exportingPdf}
                      onClick={() => {
                        setOpenPopover(null);
                        onExportPdf();
                      }}
                      className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-800 hover:bg-rose-50 disabled:opacity-60"
                    >
                      {exportingPdf ? (
                        <Loader2 className="w-4 h-4 text-rose-600 animate-spin" />
                      ) : (
                        <FileDown className="w-4 h-4 text-rose-600" />
                      )}
                      {exportingPdf ? 'กำลังสร้าง PDF...' : `PDF (${paperLabel})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenPopover(null);
                        onPrint();
                      }}
                      className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                    >
                      <Printer className="w-4 h-4 text-slate-700" />
                      พิมพ์ ({paperLabel})
                    </button>
                  </div>
                </div>

                {/* Whole-Board Formatting (hidden on mobile < md) */}
                <div
                  className={`hidden md:block border-t border-slate-100 pt-3 space-y-2.5 ${
                    isLocked ? 'opacity-55 pointer-events-none' : ''
                  }`}
                >
                  <div className="text-xs font-bold text-slate-500 uppercase tracking-wide">
                    รูปแบบตาราง
                  </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => onChangeColumnWidthMode('auto')}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                          columnWidthMode === 'auto'
                            ? 'border-sky-500 bg-sky-50 text-sky-900'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        คอลัมน์ตามเนื้อหา
                      </button>
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => onChangeColumnWidthMode('equal')}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                          columnWidthMode === 'equal'
                            ? 'border-sky-500 bg-sky-50 text-sky-900'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        คอลัมน์เท่ากัน
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-600">แบบฟอนต์</span>
                      <select
                        disabled={isLocked}
                        value={normalizedFontId}
                        onChange={(e) =>
                          onChangeFontFamily(e.target.value as BoardFontId)
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800"
                      >
                        {BOARD_FONT_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-600">แถวหัวตาราง</span>
                      <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden">
                        <button
                          type="button"
                          disabled={isLocked || normalizedHeaderFontScale <= MIN_BOARD_FONT_SCALE}
                          onClick={() =>
                            onChangeHeaderFontScale(
                              Math.max(
                                MIN_BOARD_FONT_SCALE,
                                normalizedHeaderFontScale - BOARD_FONT_SCALE_STEP
                              )
                            )
                          }
                          aria-label="ลดขนาดฟอนต์แถวหัวตาราง"
                          className="px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 border-r border-slate-200"
                        >
                          A-
                        </button>
                        <span className="px-2 py-1 text-xs font-semibold text-slate-800">
                          {normalizedHeaderFontScale}%
                        </span>
                        <button
                          type="button"
                          disabled={isLocked || normalizedHeaderFontScale >= MAX_BOARD_FONT_SCALE}
                          onClick={() =>
                            onChangeHeaderFontScale(
                              Math.min(
                                MAX_BOARD_FONT_SCALE,
                                normalizedHeaderFontScale + BOARD_FONT_SCALE_STEP
                              )
                            )
                          }
                          aria-label="เพิ่มขนาดฟอนต์แถวหัวตาราง"
                          className="px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 border-l border-slate-200"
                        >
                          A+
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-600">ชื่อโครงการ</span>
                      <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden">
                        <button
                          type="button"
                          disabled={isLocked || normalizedProjectFontScale <= MIN_BOARD_FONT_SCALE}
                          onClick={() =>
                            onChangeProjectFontScale(
                              Math.max(
                                MIN_BOARD_FONT_SCALE,
                                normalizedProjectFontScale - BOARD_FONT_SCALE_STEP
                              )
                            )
                          }
                          aria-label="ลดขนาดฟอนต์ชื่อโครงการ"
                          className="px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 border-r border-slate-200"
                        >
                          A-
                        </button>
                        <span className="px-2 py-1 text-xs font-semibold text-slate-800">
                          {normalizedProjectFontScale}%
                        </span>
                        <button
                          type="button"
                          disabled={isLocked || normalizedProjectFontScale >= MAX_BOARD_FONT_SCALE}
                          onClick={() =>
                            onChangeProjectFontScale(
                              Math.min(
                                MAX_BOARD_FONT_SCALE,
                                normalizedProjectFontScale + BOARD_FONT_SCALE_STEP
                              )
                            )
                          }
                          aria-label="เพิ่มขนาดฟอนต์ชื่อโครงการ"
                          className="px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 border-l border-slate-200"
                        >
                          A+
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-600">ข้อความกิจกรรม</span>
                      <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden">
                        <button
                          type="button"
                          disabled={isLocked || normalizedFontScale <= MIN_BOARD_FONT_SCALE}
                          onClick={() =>
                            onChangeFontScale(
                              Math.max(
                                MIN_BOARD_FONT_SCALE,
                                normalizedFontScale - BOARD_FONT_SCALE_STEP
                              )
                            )
                          }
                          aria-label="ลดขนาดฟอนต์ข้อความกิจกรรม"
                          className="px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 border-r border-slate-200"
                        >
                          A-
                        </button>
                        <span className="px-2 py-1 text-xs font-semibold text-slate-800">
                          {normalizedFontScale}%
                        </span>
                        <button
                          type="button"
                          disabled={isLocked || normalizedFontScale >= MAX_BOARD_FONT_SCALE}
                          onClick={() =>
                            onChangeFontScale(
                              Math.min(
                                MAX_BOARD_FONT_SCALE,
                                normalizedFontScale + BOARD_FONT_SCALE_STEP
                              )
                            )
                          }
                          aria-label="เพิ่มขนาดฟอนต์ข้อความกิจกรรม"
                          className="px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 border-l border-slate-200"
                        >
                          A+
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
            )}
          </div>
        </div>
      </div>

      {/* Locked Read-Only Banner (hidden on print) */}
      {isLocked && (
        <div
          data-locked-banner="true"
          className="no-print print:hidden border-t border-amber-200 bg-amber-50/95"
        >
          <div className="max-w-[2200px] mx-auto px-3 sm:px-5 py-1.5 flex items-center justify-between gap-2 text-xs sm:text-sm text-amber-950">
            <div className="flex items-center gap-2 min-w-0">
              <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="font-semibold truncate">
                แท็บนี้ถูกล็อกด้วยรหัสผ่าน (โหมดดูอย่างเดียว)
              </span>
            </div>
            {onOpenLockModal && (
              <button
                type="button"
                onClick={onOpenLockModal}
                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white hover:bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 transition-colors shrink-0"
              >
                <LockOpen className="w-3.5 h-3.5" />
                ปลดล็อก
              </button>
            )}
          </div>
        </div>
      )}

      {/* Active Clipboard Banner (hidden on print) */}
      {copiedItem && (
        <div
          data-clipboard-banner="true"
          className="no-print print:hidden border-t border-sky-200 bg-sky-50/95"
        >
          <div className="max-w-[2200px] mx-auto px-4 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-sm text-sky-950">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-bold truncate">
                📋 คัดลอกอยู่: &ldquo;
                {[
                  stripRichText(copiedItem.dateLabel),
                  stripRichText(copiedItem.title).split('\n')[0],
                ]
                  .filter(Boolean)
                  .join(' ')
                  .slice(0, 60)}
                &rdquo;
              </span>
              <span className="text-sky-700 hidden sm:inline">
                — คลิกปุ่ม &ldquo;วาง&rdquo; ในเดือนที่ต้องการ (กด Esc เพื่อยกเลิก)
              </span>
            </div>
            <button
              type="button"
              onClick={onClearCopiedItem}
              className="inline-flex items-center gap-1 rounded-md border border-sky-300 bg-white hover:bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-900 transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              ล้าง
            </button>
          </div>
        </div>
      )}
    </header>
  );
}

