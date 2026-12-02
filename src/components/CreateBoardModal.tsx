'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarRange,
  CopyPlus,
  FilePlus2,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import type { BoardSummary } from '@/types/timeline';
import {
  THAI_MONTH_FULL,
  THAI_MONTH_SHORT,
  generateThaiMonthLabels,
} from '@/lib/thai-months';

export type CreateBoardMode = 'blank' | 'copy' | 'seed';

interface CreateBoardModalProps {
  open: boolean;
  boards: BoardSummary[];
  defaultSourceBoardId?: string;
  defaultMode?: CreateBoardMode;
  creating: boolean;
  onClose: () => void;
  onCreate: (payload: {
    mode: CreateBoardMode;
    name?: string;
    sourceBoardId?: string;
    months?: string[];
  }) => Promise<void>;
}

const BE_YEAR_OPTIONS = Array.from({ length: 12 }, (_, idx) => 2567 + idx);

const QUICK_PRESETS = [
  {
    id: 'fy70',
    label: 'ปีงบฯ 70 (ต.ค.69–ก.ย.70)',
    startMonth: 10,
    startYearBE: 2569,
  },
  {
    id: 'fy71',
    label: 'ปีงบฯ 71 (ต.ค.70–ก.ย.71)',
    startMonth: 10,
    startYearBE: 2570,
  },
  {
    id: 'cal70',
    label: 'ปีปฏิทิน 70 (ม.ค.70–ธ.ค.70)',
    startMonth: 1,
    startYearBE: 2570,
  },
  {
    id: 'cal71',
    label: 'ปีปฏิทิน 71 (ม.ค.71–ธ.ค.71)',
    startMonth: 1,
    startYearBE: 2571,
  },
] as const;

/**
 * Computes the 12th month (endMonth, endYearBE) starting from (startMonth, startYearBE).
 */
function computeEndOfTwelveMonths(
  startMonth: number,
  startYearBE: number
): { endMonth: number; endYearBE: number } {
  if (startMonth === 1) {
    return { endMonth: 12, endYearBE: startYearBE };
  }
  return { endMonth: startMonth - 1, endYearBE: startYearBE + 1 };
}

export function CreateBoardModal({
  open,
  boards,
  defaultSourceBoardId,
  defaultMode = 'blank',
  creating,
  onClose,
  onCreate,
}: CreateBoardModalProps) {
  const [name, setName] = useState('');
  const [mode, setMode] = useState<CreateBoardMode>(defaultMode);
  const [sourceBoardId, setSourceBoardId] = useState('');

  // Start Month / BE Year state — always counts 12 months forward automatically
  const [startMonth, setStartMonth] = useState(10);
  const [startYearBE, setStartYearBE] = useState(2569);
  const [overrideCopyMonths, setOverrideCopyMonths] = useState(false);
  const [overrideSeedMonths, setOverrideSeedMonths] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName('');
    setMode(defaultMode);
    setStartMonth(10);
    setStartYearBE(2569);
    setOverrideCopyMonths(false);
    setOverrideSeedMonths(false);
    const fallbackSource =
      (defaultSourceBoardId &&
        boards.some((b) => b.id === defaultSourceBoardId) &&
        defaultSourceBoardId) ||
      boards[0]?.id ||
      '';
    setSourceBoardId(fallbackSource);
  }, [open, boards, defaultSourceBoardId, defaultMode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !creating) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, creating, onClose]);

  const { endMonth, endYearBE } = useMemo(
    () => computeEndOfTwelveMonths(startMonth, startYearBE),
    [startMonth, startYearBE]
  );

  const generatedMonths = useMemo(
    () => generateThaiMonthLabels(startMonth, startYearBE, endMonth, endYearBE),
    [startMonth, startYearBE, endMonth, endYearBE]
  );

  if (!open) return null;

  const isRangeActive =
    mode === 'blank' ||
    (mode === 'copy' && overrideCopyMonths) ||
    (mode === 'seed' && overrideSeedMonths);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    await onCreate({
      mode,
      name: name.trim() || undefined,
      sourceBoardId: mode === 'copy' ? sourceBoardId || boards[0]?.id : undefined,
      months: isRangeActive ? generatedMonths : undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4 no-print print:hidden"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !creating) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-board-modal-title"
        className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50 shrink-0">
          <h2
            id="create-board-modal-title"
            className="text-base font-bold text-slate-900"
          >
            สร้าง Timeline ใหม่
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={creating}
            aria-label="ปิดหน้าต่าง"
            className="p-1 rounded-md text-slate-500 hover:bg-slate-200 hover:text-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Name Input */}
          <div>
            <label
              htmlFor="create-board-name"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              ชื่อ Timeline{' '}
              <span className="text-slate-400 font-normal">(ไม่บังคับ)</span>
            </label>
            <input
              id="create-board-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="เช่น แผนงานปีงบประมาณ 71"
              autoFocus
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </div>

          {/* Mode Selection */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700">
              รูปแบบเริ่มต้น
            </div>

            {/* Option 1: Blank */}
            <button
              type="button"
              onClick={() => setMode('blank')}
              className={`w-full flex items-start gap-3 rounded-lg border p-3 text-left transition-all ${
                mode === 'blank'
                  ? 'border-sky-500 bg-sky-50/70 ring-2 ring-sky-500/20'
                  : 'border-slate-200 hover:border-slate-300 bg-white'
              }`}
            >
              <FilePlus2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-bold text-slate-900">
                  สร้างหน้าว่างใหม่
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  เลือกเดือน–ปี พ.ศ. เริ่มต้น แล้วรันคอลัมน์ให้อัตโนมัติครบ 12 เดือน
                </div>
              </div>
            </button>

            {/* Option 2: Copy */}
            <div
              className={`rounded-lg border transition-all ${
                mode === 'copy'
                  ? 'border-sky-500 bg-sky-50/70 ring-2 ring-sky-500/20'
                  : 'border-slate-200 hover:border-slate-300 bg-white'
              }`}
            >
              <button
                type="button"
                disabled={boards.length === 0}
                onClick={() => setMode('copy')}
                className="w-full flex items-start gap-3 p-3 text-left disabled:opacity-50"
              >
                <CopyPlus className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    คัดลอกจาก Timeline ที่มีอยู่
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    ทำสำเนาโครงการ กิจกรรม สี และหัวข้อจากหน้าเดิม
                  </div>
                </div>
              </button>
              {mode === 'copy' && boards.length > 0 && (
                <div className="px-3 pb-3 pt-0.5 space-y-2">
                  <select
                    value={sourceBoardId}
                    onChange={(e) => setSourceBoardId(e.target.value)}
                    aria-label="เลือก Timeline ต้นฉบับ"
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
                  >
                    {boards.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.tabName} ({b.projectCount} โครงการ · {b.itemCount}{' '}
                        กิจกรรม)
                      </option>
                    ))}
                  </select>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={overrideCopyMonths}
                      onChange={(e) => setOverrideCopyMonths(e.target.checked)}
                      className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    กำหนดเดือน–ปี พ.ศ. เริ่มต้นใหม่แทนของเดิม (12 เดือน)
                  </label>
                </div>
              )}
            </div>

            {/* Option 3: Seed */}
            <div
              className={`rounded-lg border transition-all ${
                mode === 'seed'
                  ? 'border-sky-500 bg-sky-50/70 ring-2 ring-sky-500/20'
                  : 'border-slate-200 hover:border-slate-300 bg-white'
              }`}
            >
              <button
                type="button"
                onClick={() => setMode('seed')}
                className="w-full flex items-start gap-3 p-3 text-left"
              >
                <Sparkles className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    ใช้ข้อมูลตั้งต้นปีงบประมาณ 70
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    9 โครงการ 105 กิจกรรม พร้อมตัวอย่างครบ 12 เดือน
                  </div>
                </div>
              </button>
              {mode === 'seed' && (
                <div className="px-3 pb-3 pt-0.5">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={overrideSeedMonths}
                      onChange={(e) => setOverrideSeedMonths(e.target.checked)}
                      className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    ปรับเดือน–ปี พ.ศ. เริ่มต้นใหม่ (12 เดือน)
                  </label>
                </div>
              )}
            </div>
          </div>

          {/* Start Month / BE Year Selector (Auto-counts 12 months) */}
          {isRangeActive && (
            <div
              data-month-range-section="true"
              className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <CalendarRange className="w-3.5 h-3.5 text-sky-600" />
                  เลือกเดือน–ปี พ.ศ. เริ่มต้น
                </div>
                <span className="text-[11px] font-semibold text-sky-700">
                  นับต่อไปอัตโนมัติ 12 เดือน
                </span>
              </div>

              {/* Quick Preset Buttons */}
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PRESETS.map((preset) => {
                  const isActive =
                    startMonth === preset.startMonth &&
                    startYearBE === preset.startYearBE;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setStartMonth(preset.startMonth);
                        setStartYearBE(preset.startYearBE);
                      }}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        isActive
                          ? 'border-sky-500 bg-sky-600 text-white shadow-2xs'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-sky-400 hover:bg-sky-50 hover:text-sky-800'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {/* Start Picker + Auto-computed End Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] items-center gap-2">
                <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-600">
                    เริ่มต้น (เดือน / พ.ศ.)
                  </div>
                  <div className="grid grid-cols-[1fr_auto] gap-1.5">
                    <select
                      value={startMonth}
                      onChange={(e) => setStartMonth(Number(e.target.value))}
                      aria-label="เดือนเริ่มต้น"
                      className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-900 focus:border-sky-500 focus:outline-none"
                    >
                      {THAI_MONTH_SHORT.map((shortName, idx) => (
                        <option key={shortName} value={idx + 1}>
                          {shortName} ({THAI_MONTH_FULL[idx]})
                        </option>
                      ))}
                    </select>
                    <select
                      value={startYearBE}
                      onChange={(e) => setStartYearBE(Number(e.target.value))}
                      aria-label="ปี พ.ศ. เริ่มต้น"
                      className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-900 focus:border-sky-500 focus:outline-none"
                    >
                      {BE_YEAR_OPTIONS.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <ArrowRight className="hidden sm:block w-4 h-4 text-slate-400 shrink-0" />

                <div
                  data-auto-end-summary="true"
                  className="rounded-lg border border-sky-200 bg-sky-50/60 px-3 py-2.5 text-left sm:min-w-[140px]"
                >
                  <div className="text-[11px] font-semibold text-sky-700">
                    สิ้นสุดอัตโนมัติ (12 เดือน)
                  </div>
                  <div className="text-xs font-bold text-slate-900 mt-1">
                    {THAI_MONTH_SHORT[endMonth - 1]} ({THAI_MONTH_FULL[endMonth - 1]}){' '}
                    {endYearBE}
                  </div>
                </div>
              </div>

              {/* Live 12-Column Header Preview */}
              <div
                data-month-preview="true"
                className="rounded-lg border border-sky-200/80 bg-white p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-bold text-sky-800">
                    รันชื่อคอลัมน์อัตโนมัติ · 12 เดือน
                  </span>
                  <span className="text-[11px] font-medium text-slate-500">
                    {generatedMonths[0]} – {generatedMonths[generatedMonths.length - 1]}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {generatedMonths.map((label, idx) => (
                    <span
                      key={`${label}-${idx}`}
                      className="inline-flex items-center rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800"
                    >
                      {label}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={creating}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-white shadow-xs transition-colors"
            >
              {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {creating ? 'กำลังสร้าง...' : 'สร้าง Timeline'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
