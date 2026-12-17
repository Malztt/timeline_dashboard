'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CopyPlus,
  FilePlus2,
  Home,
  Lock,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { BoardSummary } from '@/types/timeline';

interface TimelineTabsBarProps {
  boards: BoardSummary[];
  activeBoardId: string;
  busy?: boolean;
  onGoHome: () => void;
  onSelectBoard: (boardId: string) => void;
  onCreateBlankBoard: () => void;
  onCopyBoard: (sourceBoard: BoardSummary) => void;
  onCreateSeedBoard: () => void;
  onRenameBoard: (boardId: string, nextName: string) => Promise<void> | void;
  onDeleteBoard: (board: BoardSummary) => void;
}

export function TimelineTabsBar({
  boards,
  activeBoardId,
  busy = false,
  onGoHome,
  onSelectBoard,
  onCreateBlankBoard,
  onCopyBoard,
  onCreateSeedBoard,
  onRenameBoard,
  onDeleteBoard,
}: TimelineTabsBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const menuRef = useRef<HTMLDivElement | null>(null);

  const activeBoard =
    boards.find((b) => b.id === activeBoardId) ?? boards[0] ?? null;

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [menuOpen]);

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
    <div className="no-print print:hidden ui-chrome-font relative z-40 w-full shrink-0 bg-slate-100 border-b border-slate-200">
      <div className="max-w-[2200px] mx-auto px-2.5 sm:px-5 pt-1.5 sm:pt-2 flex items-end gap-1 sm:gap-1.5">
        <div className="flex items-center gap-1.5 pb-1.5 pr-2 sm:pr-3 mr-0.5 sm:mr-1 border-r border-slate-300 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={onGoHome}
            data-go-home="true"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-sky-50 hover:border-sky-300 hover:text-sky-800 disabled:opacity-50 px-2.5 sm:px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-slate-700 shadow-2xs transition-colors"
            title="กลับไปหน้าหลักเลือก Timeline"
          >
            <ArrowLeft className="w-4 h-4" />
            <Home className="w-4 h-4 hidden sm:inline" />
            <span className="hidden sm:inline">หน้าหลัก</span>
          </button>
        </div>

        {/* Timeline Tabs (horizontally scrollable without clipping dropdown) */}
        <div className="flex items-end gap-1.5 min-w-0 overflow-x-auto">
          {boards.map((board) => {
            const isActive = board.id === activeBoardId;
            const isEditing = editingId === board.id;

            return (
              <div
                key={board.id}
                className={`group relative flex items-center gap-2 rounded-t-lg border border-b-0 px-4 py-2 text-sm transition-colors shrink-0 ${
                  isActive
                    ? 'bg-white border-slate-300 text-slate-900 font-bold shadow-2xs -mb-px z-10'
                    : 'bg-slate-200/70 border-transparent text-slate-600 hover:bg-slate-200 hover:text-slate-900 font-medium'
                }`}
              >
                {isEditing ? (
                  <div className="flex items-center gap-1.5">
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
                      className="w-44 rounded border border-sky-500 bg-white px-2 py-0.5 text-sm font-semibold text-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => void commitRename()}
                      className="p-1 text-emerald-600 hover:text-emerald-700"
                      title="บันทึกชื่อแท็บ"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setEditingId(null)}
                      className="p-1 text-slate-400 hover:text-slate-700"
                      title="ยกเลิก"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onSelectBoard(board.id)}
                      onDoubleClick={() => {
                        if (!board.isLocked) startRename(board);
                      }}
                      className="inline-flex items-center gap-1.5 max-w-[240px] text-left focus:outline-none"
                      title={
                        board.isLocked
                          ? `${board.tabName} (ล็อกด้วยรหัสผ่าน)`
                          : `${board.tabName} (ดับเบิลคลิกเพื่อเปลี่ยนชื่อ)`
                      }
                    >
                      {board.isLocked && (
                        <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      )}
                      <span className="truncate">{board.tabName}</span>
                    </button>

                    <div
                      className={`inline-flex items-center gap-1 ml-0.5 ${
                        isActive
                          ? 'opacity-80 group-hover:opacity-100'
                          : 'opacity-0 group-hover:opacity-100'
                      } transition-opacity`}
                    >
                      <button
                        type="button"
                        disabled={busy}
                        onClick={(e) => {
                          e.stopPropagation();
                          onCopyBoard(board);
                        }}
                        title="คัดลอกหน้านี้ไปสร้างหน้า Timeline ใหม่"
                        aria-label={`คัดลอก ${board.tabName}`}
                        className="p-1 rounded hover:bg-sky-100 hover:text-sky-700 text-slate-500"
                      >
                        <CopyPlus className="w-3.5 h-3.5" />
                      </button>
                      {!board.isLocked && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={(e) => {
                            e.stopPropagation();
                            startRename(board);
                          }}
                          title="เปลี่ยนชื่อแท็บ"
                          aria-label={`เปลี่ยนชื่อ ${board.tabName}`}
                          className="p-1 rounded hover:bg-amber-100 hover:text-amber-700 text-slate-500"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {boards.length > 1 && !board.isLocked && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteBoard(board);
                          }}
                          title="ลบหน้า Timeline นี้"
                          aria-label={`ลบ ${board.tabName}`}
                          className="p-1 rounded hover:bg-rose-100 hover:text-rose-700 text-slate-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>

        {/* Add New Timeline Button + Popover Menu */}
        <div ref={menuRef} className="relative pb-1.5 ml-1 sm:ml-1.5 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-sky-50 hover:border-sky-300 hover:text-sky-800 disabled:opacity-50 px-2.5 sm:px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-slate-700 shadow-2xs transition-colors"
            title="สร้างหน้า Timeline ใหม่ หรือคัดลอกจากหน้าเดิม"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">สร้างหน้าใหม่</span>
          </button>

          {menuOpen && (
            <div className="absolute right-0 sm:left-0 sm:right-auto top-full mt-1.5 z-50 w-72 rounded-xl border border-slate-200 bg-white shadow-xl py-1.5 text-sm">
              {activeBoard && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onCopyBoard(activeBoard);
                  }}
                  className="w-full flex items-start gap-3 px-3.5 py-2.5 text-left hover:bg-sky-50 transition-colors"
                >
                  <CopyPlus className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-slate-900">
                      คัดลอกจากหน้าปัจจุบัน
                    </div>
                    <div className="text-xs text-slate-500 truncate max-w-[210px]">
                      ก๊อปปี้ &ldquo;{activeBoard.tabName}&rdquo; ทั้งหมดไปสร้างแท็บใหม่
                    </div>
                  </div>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onCreateBlankBoard();
                }}
                className="w-full flex items-start gap-3 px-3.5 py-2.5 text-left hover:bg-slate-50 transition-colors"
              >
                <FilePlus2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-slate-900">
                    สร้างหน้าว่างใหม่
                  </div>
                  <div className="text-xs text-slate-500">
                    เลือกช่วงเดือน–ปี พ.ศ. แล้วรันชื่อคอลัมน์อัตโนมัติ
                  </div>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
