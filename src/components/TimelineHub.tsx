'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  CopyPlus,
  FolderKanban,
  LayoutGrid,
  ListChecks,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { BoardSummary } from '@/types/timeline';
import type { SyncConnectionMode } from '@/types/realtime';

interface TimelineHubProps {
  boards: BoardSummary[];
  loading: boolean;
  busy?: boolean;
  syncMode?: SyncConnectionMode;
  onOpenBoard: (boardId: string) => void;
  onOpenCreateModal: () => void;
  onCopyBoard: (sourceBoard: BoardSummary) => void;
  onRenameBoard: (boardId: string, nextName: string) => Promise<void> | void;
  onDeleteBoard: (board: BoardSummary) => void;
}

const THAI_SHORT_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

function formatThaiUpdatedAt(iso: string): string {
  if (!iso) return 'ยังไม่ระบุเวลา';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'ยังไม่ระบุเวลา';

  const diffMs = Date.now() - date.getTime();
  if (diffMs >= 0 && diffMs < 60_000) return 'เมื่อสักครู่';
  if (diffMs >= 60_000 && diffMs < 3_600_000) {
    return `${Math.floor(diffMs / 60_000)} นาทีที่แล้ว`;
  }
  if (diffMs >= 3_600_000 && diffMs < 86_400_000) {
    return `${Math.floor(diffMs / 3_600_000)} ชม. ที่แล้ว`;
  }

  const d = date.getDate();
  const m = THAI_SHORT_MONTHS[date.getMonth()] ?? '';
  const beShort = String(date.getFullYear() + 543).slice(-2);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${d} ${m} ${beShort} ${hh}:${mm}`;
}

export function TimelineHub({
  boards,
  loading,
  busy = false,
  syncMode = 'polling',
  onOpenBoard,
  onOpenCreateModal,
  onCopyBoard,
  onRenameBoard,
  onDeleteBoard,
}: TimelineHubProps) {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  const filteredBoards = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return boards;
    return boards.filter(
      (b) =>
        b.tabName.toLowerCase().includes(q) ||
        b.title.toLowerCase().includes(q) ||
        (b.monthRange && b.monthRange.toLowerCase().includes(q))
    );
  }, [boards, search]);

  const startRename = (board: BoardSummary) => {
    if (board.isLocked) return;
    setEditingId(board.id);
    setDraftName(board.tabName);
  };

  const commitRename = async () => {
    if (!editingId) return;
    const targetId = editingId;
    const trimmed = draftName.trim();
    setEditingId(null);
    if (!trimmed) return;
    const current = boards.find((b) => b.id === targetId);
    if (current && current.tabName === trimmed) return;
    await onRenameBoard(targetId, trimmed);
  };

  return (
    <div
      data-timeline-hub="true"
      className="min-h-screen bg-slate-50 text-slate-900 flex flex-col"
    >
      {/* Compact Top Bar */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200/90">
        <div className="max-w-[110rem] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 sm:py-4 flex flex-wrap items-center justify-between gap-4">
          {/* Brand + Subtitle */}
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-sky-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <LayoutGrid className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight truncate">
                  Timeline Dashboard
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs sm:text-sm font-semibold border ${
                    syncMode === 'pusher'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : syncMode === 'connecting'
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-sky-50 text-sky-700 border-sky-200'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      syncMode === 'pusher'
                        ? 'bg-emerald-500'
                        : syncMode === 'connecting'
                          ? 'bg-amber-500 animate-pulse'
                          : 'bg-sky-500'
                    }`}
                  />
                  {syncMode === 'pusher'
                    ? 'Live'
                    : syncMode === 'connecting'
                      ? 'กำลังเชื่อมต่อ'
                      : 'Auto-sync'}
                </span>
              </div>
              <p className="text-sm sm:text-base text-slate-500 truncate">
                เลือกหน้า Timeline ที่ต้องการเปิด หรือสร้างใหม่
              </p>
            </div>
          </div>

          {/* Search + Create CTA */}
          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหา Timeline..."
                aria-label="ค้นหา Timeline"
                className="w-full sm:w-72 rounded-lg border border-slate-300 bg-white pl-9 pr-8 py-2 text-sm sm:text-base text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="ล้างคำค้นหา"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={onOpenCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 px-4 py-2 text-sm sm:text-base font-semibold text-white shadow-xs transition-colors shrink-0"
            >
              <Plus className="w-4 h-4" />
              สร้าง Timeline ใหม่
            </button>
          </div>
        </div>
      </header>

      {/* Main Hub Grid */}
      <main className="flex-1 max-w-[110rem] w-full mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-8">
        <div className="flex items-center justify-between mb-5">
          <div className="text-sm sm:text-base font-semibold text-slate-600">
            {loading
              ? 'กำลังโหลดรายการ Timeline...'
              : search.trim()
                ? `พบ ${filteredBoards.length} จาก ${boards.length} รายการ`
                : `Timeline ทั้งหมด (${boards.length})`}
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5 sm:gap-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="rounded-xl bg-white border border-slate-200 overflow-hidden shadow-2xs animate-pulse"
              >
                <div className="h-2.5 bg-slate-200" />
                <div className="p-5 sm:p-6 space-y-3.5">
                  <div className="h-5 w-3/4 rounded bg-slate-200" />
                  <div className="h-4 w-full rounded bg-slate-100" />
                  <div className="flex gap-2">
                    <div className="h-6 w-20 rounded-full bg-slate-100" />
                    <div className="h-6 w-20 rounded-full bg-slate-100" />
                  </div>
                  <div className="pt-3 border-t border-slate-100 flex justify-between">
                    <div className="h-4 w-28 rounded bg-slate-100" />
                    <div className="h-5 w-16 rounded bg-slate-100" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : filteredBoards.length === 0 && search.trim() ? (
          <div className="rounded-xl bg-white border border-slate-200 p-12 text-center space-y-3.5">
            <p className="text-base sm:text-lg font-medium text-slate-600">
              ไม่พบ Timeline ที่ตรงกับ &ldquo;{search.trim()}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => setSearch('')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2 text-sm sm:text-base font-semibold text-slate-700"
            >
              ล้างคำค้นหา
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5 sm:gap-6">
            {filteredBoards.map((board) => {
              const isEditing = editingId === board.id;
              const showSubtitle =
                board.title.trim().length > 0 &&
                board.title.trim() !== board.tabName.trim();
              const colors = board.previewColors ?? [];

              return (
                <article
                  key={board.id}
                  data-hub-card={board.id}
                  onClick={() => {
                    if (!isEditing && !busy) {
                      onOpenBoard(board.id);
                    }
                  }}
                  className="group relative flex flex-col rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:border-sky-400 hover:shadow-md transition-all cursor-pointer overflow-hidden"
                >
                  {/* Top Segmented Project Color Strip */}
                  <div className="h-2.5 w-full flex overflow-hidden bg-slate-100">
                    {colors.length > 0 ? (
                      colors.map((color, idx) => (
                        <div
                          key={`${board.id}-c-${idx}`}
                          className="flex-1 h-full"
                          style={{ backgroundColor: color }}
                        />
                      ))
                    ) : (
                      <div className="w-full h-full bg-gradient-to-r from-sky-400 via-cyan-400 to-emerald-400" />
                    )}
                  </div>

                  {/* Card Body */}
                  <div className="flex-1 p-5 sm:p-6 flex flex-col">
                    {isEditing ? (
                      <div
                        className="flex items-center gap-1.5 mb-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          onBlur={() => void commitRename()}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void commitRename();
                            } else if (e.key === 'Escape') {
                              setEditingId(null);
                            }
                          }}
                          autoFocus
                          className="flex-1 min-w-0 rounded-md border border-sky-500 bg-white px-2.5 py-1 text-base sm:text-lg font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                        />
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => void commitRename()}
                          title="บันทึกชื่อ"
                          className="p-1.5 rounded text-emerald-600 hover:bg-emerald-50"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setEditingId(null)}
                          title="ยกเลิก"
                          className="p-1.5 rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <h2
                          className="inline-flex items-center gap-1.5 text-lg sm:text-xl font-bold text-slate-900 truncate group-hover:text-sky-700 transition-colors"
                          title={board.tabName}
                        >
                          {board.isLocked && (
                            <Lock
                              className="w-4 h-4 text-amber-600 shrink-0"
                              aria-label="ล็อกด้วยรหัสผ่าน"
                            />
                          )}
                          <span className="truncate">{board.tabName}</span>
                        </h2>
                        <ArrowRight className="w-5 h-5 text-sky-500 shrink-0 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all mt-1" />
                      </div>
                    )}

                    {showSubtitle && (
                      <p className="mt-1.5 text-sm sm:text-base text-slate-500 line-clamp-2 leading-relaxed">
                        {board.title}
                      </p>
                    )}

                    {/* Stat Pills */}
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      {board.monthRange && (
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 text-xs sm:text-sm font-medium text-slate-700">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          {board.monthRange}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-sky-50 px-2.5 py-1 text-xs sm:text-sm font-semibold text-sky-800">
                        <FolderKanban className="w-3.5 h-3.5 text-sky-500" />
                        {board.projectCount} โครงการ
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2.5 py-1 text-xs sm:text-sm font-semibold text-emerald-800">
                        <ListChecks className="w-3.5 h-3.5 text-emerald-500" />
                        {board.itemCount} กิจกรรม
                      </span>
                    </div>

                    {/* Footer Row */}
                    <div
                      className="mt-auto pt-3.5 mt-4 border-t border-slate-100 flex items-center justify-between gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="text-xs sm:text-sm text-slate-400 truncate">
                        อัปเดต {formatThaiUpdatedAt(board.updatedAt)}
                      </span>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onCopyBoard(board)}
                          title="คัดลอก Timeline นี้"
                          aria-label={`คัดลอก ${board.tabName}`}
                          className="p-2 rounded-md text-slate-400 hover:bg-sky-50 hover:text-sky-700 disabled:opacity-40 transition-colors"
                        >
                          <CopyPlus className="w-4 h-4" />
                        </button>
                        {!board.isLocked && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => startRename(board)}
                            title="เปลี่ยนชื่อ Timeline"
                            aria-label={`เปลี่ยนชื่อ ${board.tabName}`}
                            className="p-2 rounded-md text-slate-400 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-40 transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {boards.length > 1 && !board.isLocked && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onDeleteBoard(board)}
                            title="ลบ Timeline นี้"
                            aria-label={`ลบ ${board.tabName}`}
                            className="p-2 rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}

            {/* Create New Timeline Card */}
            <button
              type="button"
              disabled={busy}
              onClick={onOpenCreateModal}
              data-hub-create-card="true"
              className="group flex flex-col items-center justify-center gap-3 min-h-[210px] rounded-xl border-2 border-dashed border-slate-300 bg-white/60 hover:border-sky-400 hover:bg-sky-50/60 disabled:opacity-50 p-6 text-center transition-all cursor-pointer"
            >
              <div className="w-12 h-12 rounded-full bg-slate-100 group-hover:bg-sky-100 text-slate-500 group-hover:text-sky-600 flex items-center justify-center transition-colors">
                <Plus className="w-6 h-6" />
              </div>
              <div>
                <div className="text-base sm:text-lg font-bold text-slate-700 group-hover:text-sky-800 transition-colors">
                  สร้าง Timeline ใหม่
                </div>
                <div className="text-xs sm:text-sm text-slate-400 mt-1">
                  หน้าว่าง · คัดลอกจากเดิม · ข้อมูลปี 70
                </div>
              </div>
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
