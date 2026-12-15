'use client';

import React, { useEffect, useState } from 'react';
import { ListPlus, Plus, Trash2, X } from 'lucide-react';
import {
  ITEM_TYPE_STYLES,
  type ItemType,
  type ProjectWithItems,
  type TextAlign,
} from '@/types/timeline';
import type { ItemFormPayload } from './ItemModal';

interface DraftBatchRow {
  uid: string;
  selected: boolean;
  startMonth: number;
  endMonth: number;
  dateLabel: string;
  title: string;
  type: ItemType;
  customColor: string | null;
  borderColor: string | null;
  borderWidth: number | null;
  textAlign: TextAlign;
  fontScale: number | null;
}

let rowSeq = 1;
function nextUid(): string {
  rowSeq += 1;
  return `batch-row-${rowSeq}`;
}

function clampMonth(month: number, maxMonth: number): number {
  return Math.min(maxMonth, Math.max(1, month));
}

function makeEmptyRow(defaultMonth = 1): DraftBatchRow {
  return {
    uid: nextUid(),
    selected: true,
    startMonth: defaultMonth,
    endMonth: defaultMonth,
    dateLabel: '',
    title: '',
    type: 'normal',
    customColor: null,
    borderColor: null,
    borderWidth: null,
    textAlign: 'left',
    fontScale: null,
  };
}

interface BatchItemModalProps {
  open: boolean;
  defaultProjectId: string;
  projects: ProjectWithItems[];
  months: string[];
  saving: boolean;
  onClose: () => void;
  onSaveBatch: (items: ItemFormPayload[]) => Promise<void>;
}

export function BatchItemModal({
  open,
  defaultProjectId,
  projects,
  months,
  saving,
  onClose,
  onSaveBatch,
}: BatchItemModalProps) {
  const maxMonth = Math.max(1, months.length);
  const [projectId, setProjectId] = useState(defaultProjectId);
  const [rows, setRows] = useState<DraftBatchRow[]>(() => [
    makeEmptyRow(1),
    makeEmptyRow(1),
    makeEmptyRow(1),
  ]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setProjectId(defaultProjectId || projects[0]?.id || '');
    setRows([makeEmptyRow(1), makeEmptyRow(1), makeEmptyRow(1)]);
    setError(null);
  }, [open, defaultProjectId, projects]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  const updateRow = (uid: string, patch: Partial<DraftBatchRow>) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.uid !== uid) return row;
        const next = { ...row, ...patch };
        if (next.endMonth < next.startMonth) {
          next.endMonth = next.startMonth;
        }
        if (patch.startMonth !== undefined || patch.endMonth !== undefined) {
          if (next.endMonth > next.startMonth && next.type === 'normal') {
            next.type = 'range';
          } else if (next.endMonth === next.startMonth && next.type === 'range') {
            next.type = 'normal';
          }
        }
        return next;
      })
    );
  };

  const removeRow = (uid: string) => {
    setRows((prev) => prev.filter((r) => r.uid !== uid));
  };

  const addRows = (count: number) => {
    setRows((prev) => {
      const lastMonth = prev.length > 0 ? prev[prev.length - 1].startMonth : 1;
      const additions = Array.from({ length: count }, () =>
        makeEmptyRow(lastMonth)
      );
      return [...prev, ...additions];
    });
  };

  const shiftAllMonths = (delta: number) => {
    setRows((prev) =>
      prev.map((row) => {
        const span = Math.max(0, row.endMonth - row.startMonth);
        const nextStart = clampMonth(row.startMonth + delta, maxMonth);
        const nextEnd = clampMonth(nextStart + span, maxMonth);
        return {
          ...row,
          startMonth: nextStart,
          endMonth: nextEnd,
        };
      })
    );
  };

  const toggleAllSelected = (checked: boolean) => {
    setRows((prev) => prev.map((r) => ({ ...r, selected: checked })));
  };

  const validSelectedRows = rows.filter(
    (r) => r.selected && (r.dateLabel.trim().length > 0 || r.title.trim().length > 0)
  );
  const allChecked = rows.length > 0 && rows.every((r) => r.selected);
  const selectedProject = projects.find((p) => p.id === projectId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) {
      setError('กรุณาเลือกโครงการปลายทาง');
      return;
    }
    if (validSelectedRows.length === 0) {
      setError('กรุณากรอกวันที่หรือรายละเอียดกิจกรรมอย่างน้อย 1 รายการ (และติ๊กเลือกแถว)');
      return;
    }
    setError(null);
    const payloads: ItemFormPayload[] = validSelectedRows.map((row) => ({
      projectId,
      startMonth: clampMonth(row.startMonth, maxMonth),
      endMonth: clampMonth(Math.max(row.startMonth, row.endMonth), maxMonth),
      dateLabel: row.dateLabel.trim(),
      title: row.title.trim(),
      type: row.type,
      customColor: row.customColor,
      borderColor: row.borderColor,
      borderWidth: row.borderWidth,
      textAlign: row.textAlign,
      fontScale: row.fontScale,
    }));
    await onSaveBatch(payloads);
  };

  return (
    <div
      className="ui-chrome-font fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4 no-print print:hidden"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="batch-item-modal-title"
        className="w-full max-w-4xl rounded-xl bg-white shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50 gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="rounded-lg bg-sky-100 p-2 text-sky-700 shrink-0">
              <ListPlus className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="batch-item-modal-title"
                className="text-lg font-bold text-slate-900 leading-tight"
              >
                เพิ่มกิจกรรมเป็นชุด
              </h2>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                กรอกหลายกำหนดการพร้อมกันในครั้งเดียว (กด Ctrl+Z ย้อนกลับได้ทั้งชุด)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200 hover:text-slate-800 transition-colors shrink-0"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Target Project Bar */}
        <div className="px-5 py-3 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-semibold text-slate-700 shrink-0">
              โครงการปลายทาง:
            </span>
            <div className="flex items-center gap-2">
              {selectedProject && (
                <span
                  className="w-4 h-4 rounded-sm border border-slate-300 shrink-0"
                  style={{ backgroundColor: selectedProject.color }}
                />
              )}
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="max-w-[340px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 focus:border-sky-500 focus:outline-none"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title.split('\n')[0]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {rows.length > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-slate-500">
                เลื่อนเดือนทุกแถว:
              </span>
              <button
                type="button"
                onClick={() => shiftAllMonths(-1)}
                className="rounded-md border border-slate-300 bg-white hover:bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700"
              >
                -1 เดือน
              </button>
              <button
                type="button"
                onClick={() => shiftAllMonths(1)}
                className="rounded-md border border-slate-300 bg-white hover:bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700"
              >
                +1 เดือน
              </button>
            </div>
          )}
        </div>

        {/* Editable Batch Table */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto px-5 py-3.5">
            <div className="rounded-lg border border-slate-200 overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200 text-xs font-bold text-slate-600">
                    <th className="w-9 py-2.5 px-2 text-center">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={(e) => toggleAllSelected(e.target.checked)}
                        title="เลือก/ยกเลิกทั้งหมด"
                        className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                      />
                    </th>
                    <th className="w-32 py-2.5 px-2 text-left">เดือนเริ่ม</th>
                    <th className="w-32 py-2.5 px-2 text-left">เดือนสิ้นสุด</th>
                    <th className="w-40 py-2.5 px-2 text-left">วันที่ / ช่วงเวลา</th>
                    <th className="py-2.5 px-2 text-left">รายละเอียดกิจกรรม</th>
                    <th className="w-32 py-2.5 px-2 text-left">ประเภท</th>
                    <th className="w-10 py-2.5 px-2 text-center">ลบ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-8 text-center text-sm text-slate-400"
                      >
                        ยังไม่มีรายการ กดปุ่ม &ldquo;+ เพิ่มแถวใหม่&rdquo; ด้านล่าง
                      </td>
                    </tr>
                  ) : (
                    rows.map((row, idx) => (
                      <tr
                        key={row.uid}
                        className={
                          row.selected
                            ? 'hover:bg-slate-50/70'
                            : 'bg-slate-50/80 opacity-50'
                        }
                      >
                        <td className="py-1.5 px-2 text-center">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) =>
                              updateRow(row.uid, { selected: e.target.checked })
                            }
                            className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                          />
                        </td>
                        <td className="py-1.5 px-1.5">
                          <select
                            value={row.startMonth}
                            onChange={(e) =>
                              updateRow(row.uid, {
                                startMonth: Number(e.target.value),
                              })
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-900 focus:border-sky-500 focus:outline-none"
                          >
                            {months.map((label, mIdx) => (
                              <option key={mIdx} value={mIdx + 1}>
                                {mIdx + 1}. {label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-1.5">
                          <select
                            value={row.endMonth}
                            onChange={(e) =>
                              updateRow(row.uid, {
                                endMonth: Number(e.target.value),
                              })
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-900 focus:border-sky-500 focus:outline-none"
                          >
                            {months.map((label, mIdx) => {
                              const m = mIdx + 1;
                              return (
                                <option
                                  key={mIdx}
                                  value={m}
                                  disabled={m < row.startMonth}
                                >
                                  {m}. {label}
                                </option>
                              );
                            })}
                          </select>
                        </td>
                        <td className="py-1.5 px-1.5">
                          <input
                            type="text"
                            value={row.dateLabel}
                            onChange={(e) =>
                              updateRow(row.uid, { dateLabel: e.target.value })
                            }
                            placeholder="เช่น 5 ธ.ค."
                            className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-1.5">
                          <input
                            type="text"
                            value={row.title}
                            onChange={(e) =>
                              updateRow(row.uid, { title: e.target.value })
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && idx === rows.length - 1) {
                                e.preventDefault();
                                addRows(1);
                              }
                            }}
                            placeholder="รายละเอียดกิจกรรม..."
                            className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-1.5">
                          <select
                            value={row.type}
                            onChange={(e) =>
                              updateRow(row.uid, {
                                type: e.target.value as ItemType,
                              })
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-900 focus:border-sky-500 focus:outline-none"
                          >
                            {(['normal', 'range', 'meeting'] as ItemType[]).map(
                              (t) => (
                                <option key={t} value={t}>
                                  {ITEM_TYPE_STYLES[t].label}
                                </option>
                              )
                            )}
                          </select>
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeRow(row.uid)}
                            title="ลบแถวนี้"
                            className="p-1 rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Table Quick Actions */}
            <div className="flex items-center gap-2 mt-3">
              <button
                type="button"
                onClick={() => addRows(1)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-sky-400 bg-sky-50/70 hover:bg-sky-100 px-3 py-1.5 text-xs font-semibold text-sky-800 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                เพิ่มแถวใหม่
              </button>
              <button
                type="button"
                onClick={() => addRows(5)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors"
              >
                + เพิ่ม 5 แถว
              </button>
            </div>

            {error && (
              <div className="mt-3 rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2 text-sm font-medium text-rose-700">
                {error}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between px-5 py-3.5 border-t border-slate-200 bg-slate-50 gap-3">
            <div className="text-sm text-slate-600">
              พร้อมเพิ่ม{' '}
              <span className="font-bold text-sky-700">
                {validSelectedRows.length}
              </span>{' '}
              รายการ
              {rows.length > validSelectedRows.length && (
                <span className="text-xs text-slate-400 ml-1.5">
                  (ข้ามแถวที่ว่างหรือไม่ได้ติ๊ก)
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700 transition-colors"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving || validSelectedRows.length === 0}
                className="inline-flex items-center gap-1.5 px-4.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-sm font-semibold text-white shadow-sm transition-colors"
              >
                <ListPlus className="w-4 h-4" />
                {saving
                  ? 'กำลังบันทึกทั้งชุด...'
                  : `เพิ่มทั้ง ${validSelectedRows.length} รายการ`}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
