'use client';

import React, { useRef } from 'react';
import {
  Download,
  Edit3,
  FileDown,
  FileSpreadsheet,
  Filter,
  Loader2,
  Plus,
  Printer,
  RotateCcw,
  Scissors,
  Search,
  Type,
  Upload,
  X,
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
import type {
  ProjectWithItems,
  TimelineItem,
} from '@/types/timeline';
import type { PresenceUser, SyncConnectionMode } from '@/types/realtime';
import type {
  BoardWidthMode,
  ColumnWidthMode,
  PaperSize,
  PrintLayoutMode,
} from './ui-utils';

export type ViewMode = 'edit' | 'preview';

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
  boardWidthMode: BoardWidthMode;
  columnWidthMode: ColumnWidthMode;
  paperSize: PaperSize;
  printLayoutMode: PrintLayoutMode;
  fitScale: number;
  pageCount: number;
  hasManualPageBreaks: boolean;
  fontFamily: BoardFontId;
  fontScale: number;
  projectFontScale: number;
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
  onChangeViewMode: (mode: ViewMode) => void;
  onChangeBoardWidthMode: (mode: BoardWidthMode) => void;
  onChangeColumnWidthMode: (mode: ColumnWidthMode) => void;
  onChangePaperSize: (paper: PaperSize) => void;
  onChangePrintLayoutMode: (mode: PrintLayoutMode) => void;
  onChangeFontFamily: (fontFamily: BoardFontId) => void;
  onChangeFontScale: (fontScale: number) => void;
  onChangeProjectFontScale: (projectFontScale: number) => void;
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
  boardWidthMode,
  columnWidthMode,
  paperSize,
  printLayoutMode,
  fitScale,
  pageCount,
  hasManualPageBreaks,
  fontFamily,
  fontScale,
  projectFontScale,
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
  onChangeViewMode,
  onChangeBoardWidthMode,
  onChangeColumnWidthMode,
  onChangePaperSize,
  onChangePrintLayoutMode,
  onChangeFontFamily,
  onChangeFontScale,
  onChangeProjectFontScale,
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
  const scalePercent = Math.round(fitScale * 100);
  const paperLabel = paperSize.toUpperCase();
  const normalizedFontId = normalizeBoardFontId(fontFamily);
  const normalizedFontScale = normalizeBoardFontScale(fontScale);
  const normalizedProjectFontScale = normalizeBoardFontScale(projectFontScale);
  const scaleSelectOptions = FONT_SCALE_OPTIONS.includes(normalizedFontScale)
    ? FONT_SCALE_OPTIONS
    : [...FONT_SCALE_OPTIONS, normalizedFontScale].sort((a, b) => a - b);
  const projectScaleSelectOptions = FONT_SCALE_OPTIONS.includes(
    normalizedProjectFontScale
  )
    ? FONT_SCALE_OPTIONS
    : [...FONT_SCALE_OPTIONS, normalizedProjectFontScale].sort((a, b) => a - b);
  const hasActiveFilter =
    searchQuery.trim().length > 0 || projectFilter !== 'all';

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportExcel(file);
    }
    // Reset so selecting the same file again still triggers onChange
    e.target.value = '';
  };

  return (
    <header
      data-timeline-toolbar="true"
      className="no-print print:hidden sticky left-0 z-30 max-w-[100vw] shrink-0 bg-white/95 backdrop-blur border-b border-slate-200 shadow-xs"
    >
      {/* Row 1: Primary Actions */}
      <div className="max-w-[1920px] mx-auto px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        {/* Left: Mode Switch + A3 Scale Badge */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => onChangeViewMode('edit')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                viewMode === 'edit'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              โหมดแก้ไข (เต็มจอ)
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('preview')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                viewMode === 'preview'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              พรีวิว {paperLabel} (PDF)
            </button>
          </div>

          {/* Paper Size Selector: A3 Landscape | A4 Landscape */}
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => onChangePaperSize('a3')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                paperSize === 'a3'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="กระดาษ A3 แนวนอน (420 × 297 มม.)"
            >
              A3 แนวนอน
            </button>
            <button
              type="button"
              onClick={() => onChangePaperSize('a4')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                paperSize === 'a4'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="กระดาษ A4 แนวนอน (297 × 210 มม.)"
            >
              A4 แนวนอน
            </button>
          </div>

          {/* Print Layout Mode Selector: Fit-on-1-Page | Multi-Page */}
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => onChangePrintLayoutMode('fit1')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                printLayoutMode === 'fit1'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="ย่อพอดี 1 แผ่นกระดาษเต็มความกว้าง (ไม่ตัดขึ้นแผ่นที่ 2)"
            >
              พอดี 1 ใบ
            </button>
            <button
              type="button"
              onClick={() => onChangePrintLayoutMode('multipage')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                printLayoutMode === 'multipage'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="แยกหลายแผ่นขนาด 100% พร้อมเลื่อนจุดแบ่งหน้าได้เอง"
            >
              แยกหน้า
            </button>
          </div>

          {/* Board Width Mode Toggle (Edit Mode only): Wide Horizontal Scroll vs Fit Screen */}
          {viewMode === 'edit' && (
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
              <button
                type="button"
                onClick={() => onChangeBoardWidthMode('scroll')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                  boardWidthMode === 'scroll'
                    ? 'bg-white text-sky-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="ขยายตารางกว้างและตัวอักษรใหญ่ขึ้น เลื่อนซ้าย-ขวาดูแต่ละเดือนได้ (ตรึงชื่อโครงการและหัวเดือนไว้)"
              >
                ขยายกว้าง (เลื่อนซ้าย-ขวา)
              </button>
              <button
                type="button"
                onClick={() => onChangeBoardWidthMode('fit')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                  boardWidthMode === 'fit'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="ย่อให้เห็นครบทุกเดือนในหน้าจอเดียว"
              >
                พอดีจอ
              </button>
            </div>
          )}

          {/* Column Width Mode Toggle: Auto-Fit by Content vs Equal */}
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => onChangeColumnWidthMode('auto')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                columnWidthMode === 'auto'
                  ? 'bg-white text-sky-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="ปรับความกว้างแต่ละเดือนอัตโนมัติตามข้อความที่ยาวที่สุดในเดือนนั้น"
            >
              คอลัมน์ตามข้อความ
            </button>
            <button
              type="button"
              onClick={() => onChangeColumnWidthMode('equal')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                columnWidthMode === 'equal'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="แบ่งความกว้างทั้ง 12 เดือนเท่ากัน"
            >
              คอลัมน์เท่ากัน
            </button>
          </div>

          {viewMode === 'preview' && (
            <div className="flex items-center gap-1.5">
              <span
                data-preview-status-badge="true"
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold border ${
                  printLayoutMode === 'fit1'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : pageCount > 1
                      ? 'bg-sky-50 text-sky-800 border-sky-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                {printLayoutMode === 'fit1'
                  ? `${paperLabel} พอดี 1 ใบ · สเกล ${scalePercent}%`
                  : `${paperLabel} แยกหน้า · ${pageCount} แผ่น${hasManualPageBreaks ? ' (กำหนดเอง)' : ''}`}
              </span>

              {printLayoutMode === 'multipage' && hasManualPageBreaks && (
                <button
                  type="button"
                  onClick={onResetAutoPageBreaks}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 text-[11px] font-semibold text-rose-800 transition-colors"
                  title="ล้างจุดแบ่งหน้าที่กำหนดเอง กลับไปแบ่งหน้าอัตโนมัติ"
                >
                  <Scissors className="w-3 h-3" />
                  แบ่งหน้าอัตโนมัติ
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right: Sync Badge + Primary Print + Project + Excel + Reset */}
        <div className="flex flex-wrap items-center gap-1.5">
          {syncMode === 'pusher' ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800"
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
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600"
              title="กำลังเชื่อมต่อระบบซิงก์เรียลไทม์..."
            >
              <span className="inline-block h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
              กำลังเชื่อมต่อ...
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-800"
              title="ซิงก์อัตโนมัติทุก 2.5 วินาที (ตั้งค่า Pusher Key ใน Vercel เพื่อเปิดโหมด Live Drag แบบทันที)"
            >
              <span className="inline-block h-2 w-2 rounded-full bg-sky-500" />
              Auto-sync
            </span>
          )}

          <button
            type="button"
            onClick={onAddProject}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 px-3 py-1.5 text-xs font-semibold text-sky-800 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            เพิ่มโครงการ
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors"
            title="นำเข้าข้อมูลจากไฟล์ Excel (.xlsx)"
          >
            <Upload className="w-3.5 h-3.5" />
            {importing ? 'กำลังนำเข้า...' : 'นำเข้า Excel (.xlsx)'}
          </button>

          <a
            href={`/api/export-excel?paper=${paperSize}&boardId=${encodeURIComponent(activeBoardId)}`}
            download={`Timeline-Dashboard-${paperLabel}.xlsx`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 transition-colors"
            title={`ดาวน์โหลดไฟล์ Excel ตั้งค่าหน้ากระดาษ ${paperLabel} แนวนอน`}
          >
            <Download className="w-3.5 h-3.5" />
            ส่งออก Excel ({paperLabel})
          </a>

          <button
            type="button"
            onClick={onRequestReset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition-colors"
            title="รีเซ็ตข้อมูลกลับเป็นข้อมูลตั้งต้นปีงบประมาณ 70"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            รีเซ็ตข้อมูลปี 70
          </button>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={onExportPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition-colors"
            title={`ดาวน์โหลดไฟล์ PDF ขนาด ${paperLabel} แนวนอนทันที`}
          >
            {exportingPdf ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                กำลังสร้าง PDF...
              </>
            ) : (
              <>
                <FileDown className="w-3.5 h-3.5" />
                ดาวน์โหลด PDF ({paperLabel})
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onPrint}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-colors"
            title={`สั่งพิมพ์กระดาษ ${paperLabel} แนวนอน`}
          >
            <Printer className="w-3.5 h-3.5" />
            พิมพ์ ({paperLabel})
          </button>
        </div>
      </div>

      {/* Row 2: Search & Filter Bar */}
      <div className="border-t border-slate-100 bg-slate-50/80">
        <div className="max-w-[1920px] mx-auto px-3 sm:px-4 py-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="ค้นหากิจกรรม, วันที่, โครงการ..."
                className="w-56 sm:w-64 rounded-lg border border-slate-300 bg-white pl-8 pr-7 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="ล้างคำค้นหา"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Project Filter */}
            <select
              value={projectFilter}
              onChange={(e) => onProjectFilterChange(e.target.value)}
              aria-label="กรองตามโครงการ"
              className="max-w-[200px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700 focus:border-sky-500 focus:outline-none"
            >
              <option value="all">ทุกโครงการ ({projects.length})</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title.split('\n')[0]}
                </option>
              ))}
            </select>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={onClearFilters}
                className="inline-flex items-center gap-1 rounded-md bg-amber-100 hover:bg-amber-200 px-2 py-1 text-[11px] font-semibold text-amber-900 transition-colors"
              >
                <Filter className="w-3 h-3" />
                กำลังกรองอยู่ · ล้างตัวกรอง
              </button>
            )}

            {/* Divider */}
            <span className="hidden sm:inline-block h-4 w-px bg-slate-300 mx-0.5" />

            {/* Font Family Selector */}
            <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white pl-2 pr-1 py-0.5 focus-within:border-sky-500 focus-within:ring-2 focus-within:ring-sky-500/20">
              <Type className="w-3.5 h-3.5 text-slate-500 shrink-0 mr-1" />
              <select
                value={normalizedFontId}
                onChange={(e) => onChangeFontFamily(e.target.value as BoardFontId)}
                aria-label="เลือกแบบฟอนต์"
                title="เลือกแบบฟอนต์ของตาราง Timeline"
                className="bg-transparent text-xs font-medium text-slate-800 py-0.5 pr-1 focus:outline-none cursor-pointer"
              >
                {BOARD_FONT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Timeline Column Font Size Stepper (ช่อง Timeline) */}
            <div
              className="inline-flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden"
              title="ปรับขนาดฟอนต์เฉพาะช่อง Timeline ด้านซ้าย (75%–150%)"
            >
              <span className="px-1.5 py-1 text-[10.5px] font-semibold text-slate-500 bg-slate-50 border-r border-slate-200 select-none">
                ช่อง Timeline
              </span>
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
                title={`ลดขนาดฟอนต์ช่อง Timeline (-${BOARD_FONT_SCALE_STEP}%)`}
                className="px-1.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed border-r border-slate-200 transition-colors"
              >
                A-
              </button>
              <select
                value={normalizedProjectFontScale}
                onChange={(e) => onChangeProjectFontScale(Number(e.target.value))}
                aria-label="ขนาดฟอนต์ช่อง Timeline"
                title="เลือกขนาดฟอนต์ช่อง Timeline (75%–150%)"
                className="bg-transparent px-1 py-1 text-[11px] font-semibold text-slate-800 focus:outline-none cursor-pointer text-center"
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
                title={`เพิ่มขนาดฟอนต์ช่อง Timeline (+${BOARD_FONT_SCALE_STEP}%)`}
                className="px-1.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed border-l border-slate-200 transition-colors"
              >
                A+
              </button>
            </div>

            {/* Event/Month Cells Font Size Stepper (ช่องกิจกรรม) */}
            <div
              className="inline-flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden"
              title="ปรับขนาดฟอนต์ช่องกิจกรรม หัวเดือน และหมายเหตุ (75%–150%)"
            >
              <span className="px-1.5 py-1 text-[10.5px] font-semibold text-slate-500 bg-slate-50 border-r border-slate-200 select-none">
                ช่องกิจกรรม
              </span>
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
                title={`ลดขนาดฟอนต์ช่องกิจกรรม (-${BOARD_FONT_SCALE_STEP}%)`}
                className="px-1.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed border-r border-slate-200 transition-colors"
              >
                A-
              </button>
              <select
                value={normalizedFontScale}
                onChange={(e) => onChangeFontScale(Number(e.target.value))}
                aria-label="ขนาดฟอนต์ช่องกิจกรรม"
                title="เลือกขนาดฟอนต์ช่องกิจกรรม (75%–150%)"
                className="bg-transparent px-1 py-1 text-[11px] font-semibold text-slate-800 focus:outline-none cursor-pointer text-center"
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
                title={`เพิ่มขนาดฟอนต์ช่องกิจกรรม (+${BOARD_FONT_SCALE_STEP}%)`}
                className="px-1.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed border-l border-slate-200 transition-colors"
              >
                A+
              </button>
            </div>
          </div>

          <div className="text-[11px] text-slate-500 font-medium">
            แสดง {visibleItemsCount} / {totalItems} กิจกรรม · {projects.length} โครงการ
            {viewMode === 'edit' && (
              <span className="hidden lg:inline text-slate-400">
                {' '}
                · คลิกข้อความเพื่อแก้ไข หรือลากการ์ดย้ายเดือน/โครงการได้อิสระ
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Active Clipboard Banner (hidden on print) */}
      {copiedItem && (
        <div
          data-clipboard-banner="true"
          className="no-print print:hidden border-t border-sky-200 bg-sky-50/95"
        >
          <div className="max-w-[1920px] mx-auto px-3 sm:px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-sky-950">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-bold truncate">
                📋 คัดลอกอยู่: &ldquo;
                {[copiedItem.dateLabel, copiedItem.title.split('\n')[0]]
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
              className="inline-flex items-center gap-1 rounded-md border border-sky-300 bg-white hover:bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-900 transition-colors shrink-0"
            >
              <X className="w-3 h-3" />
              ล้าง
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
