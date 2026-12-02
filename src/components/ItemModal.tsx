'use client';

import React, { useEffect, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  CopyPlus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  ITEM_TYPE_STYLES,
  type ItemType,
  type ProjectWithItems,
  type TextAlign,
  type TimelineItem,
} from '@/types/timeline';
import { getCardVisualStyle, isValidHexColor } from './ui-utils';

export interface ItemFormPayload {
  projectId: string;
  startMonth: number;
  endMonth: number;
  dateLabel: string;
  title: string;
  type: ItemType;
  customColor: string | null;
  textAlign: TextAlign;
}

interface ItemModalProps {
  open: boolean;
  item: TimelineItem | null;
  defaultProjectId: string;
  defaultMonth: number;
  projects: ProjectWithItems[];
  months: string[];
  saving: boolean;
  onClose: () => void;
  onSave: (payload: ItemFormPayload) => Promise<void>;
  onDuplicate?: (item: TimelineItem) => Promise<void>;
  onDelete?: (itemId: string) => Promise<void>;
}

const ITEM_TYPES: ItemType[] = ['normal', 'range', 'meeting'];

export function ItemModal({
  open,
  item,
  defaultProjectId,
  defaultMonth,
  projects,
  months,
  saving,
  onClose,
  onSave,
  onDuplicate,
  onDelete,
}: ItemModalProps) {
  const [projectId, setProjectId] = useState(defaultProjectId);
  const [startMonth, setStartMonth] = useState(defaultMonth);
  const [endMonth, setEndMonth] = useState(defaultMonth);
  const [dateLabel, setDateLabel] = useState('');
  const [title, setTitle] = useState('');
  const [type, setType] = useState<ItemType>('normal');
  const [textAlign, setTextAlign] = useState<TextAlign>('left');
  const [useCustomColor, setUseCustomColor] = useState(false);
  const [customColor, setCustomColor] = useState('#E0F2FE');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (item) {
      setProjectId(item.projectId);
      setStartMonth(item.startMonth);
      setEndMonth(item.endMonth);
      setDateLabel(item.dateLabel);
      setTitle(item.title);
      setType(item.type);
      setTextAlign(item.textAlign ?? 'left');
      if (item.customColor && isValidHexColor(item.customColor)) {
        setUseCustomColor(true);
        setCustomColor(item.customColor);
      } else {
        setUseCustomColor(false);
        setCustomColor('#E0F2FE');
      }
    } else {
      setProjectId(defaultProjectId || projects[0]?.id || '');
      const maxMonth = Math.max(1, months.length);
      const m = Math.min(maxMonth, Math.max(1, defaultMonth || 1));
      setStartMonth(m);
      setEndMonth(m);
      setDateLabel('');
      setTitle('');
      setType('normal');
      setTextAlign('left');
      setUseCustomColor(false);
      setCustomColor('#E0F2FE');
    }
    setError(null);
  }, [open, item, defaultProjectId, defaultMonth, projects, months.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  const handleStartMonthChange = (nextStart: number) => {
    setStartMonth(nextStart);
    const effectiveEnd = endMonth < nextStart ? nextStart : endMonth;
    if (endMonth < nextStart) {
      setEndMonth(nextStart);
    }
    if (effectiveEnd > nextStart && type === 'normal') {
      setType('range');
    } else if (effectiveEnd === nextStart && type === 'range') {
      setType('normal');
    }
  };

  const handleEndMonthChange = (nextEnd: number) => {
    setEndMonth(nextEnd);
    if (nextEnd > startMonth && type === 'normal') {
      setType('range');
    } else if (nextEnd === startMonth && type === 'range') {
      setType('normal');
    }
  };

  const isMultiMonth = endMonth > startMonth;
  const previewStyle = getCardVisualStyle({
    type,
    customColor: useCustomColor && isValidHexColor(customColor) ? customColor : null,
  });
  const previewBorderColor = isMultiMonth
    ? type === 'meeting'
      ? '#9A3412'
      : '#1E293B'
    : previewStyle.border;
  const previewAlignClass =
    textAlign === 'center'
      ? 'text-center'
      : textAlign === 'right'
        ? 'text-right'
        : 'text-left';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) {
      setError('กรุณาเลือกโครงการ');
      return;
    }
    if (!dateLabel.trim() && !title.trim()) {
      setError('กรุณากรอกวันที่หรือรายละเอียดกิจกรรมอย่างน้อย 1 ช่อง');
      return;
    }
    if (endMonth < startMonth) {
      setError('เดือนสิ้นสุดต้องมากกว่าหรือเท่ากับเดือนเริ่มต้น');
      return;
    }
    if (useCustomColor && !isValidHexColor(customColor.trim())) {
      setError('รหัสสีที่กำหนดเองต้องอยู่ในรูปแบบ #RRGGBB');
      return;
    }
    setError(null);
    await onSave({
      projectId,
      startMonth,
      endMonth,
      dateLabel: dateLabel.trim(),
      title: title.trim(),
      type,
      customColor: useCustomColor ? customColor.trim().toUpperCase() : null,
      textAlign,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4 no-print print:hidden"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="item-modal-title"
        className="w-full max-w-lg rounded-xl bg-white shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <h2 id="item-modal-title" className="text-base font-bold text-slate-900">
            {item ? 'แก้ไขกิจกรรม / กำหนดการ' : 'เพิ่มกิจกรรมใหม่'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="p-1 rounded-md text-slate-500 hover:bg-slate-200 hover:text-slate-800 transition-colors"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Card Preview */}
          <div className="rounded-lg bg-slate-100 p-3 border border-slate-200">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] text-slate-500">ตัวอย่างการ์ดกิจกรรม</span>
              <div className="inline-flex rounded-md bg-white p-0.5 border border-slate-200">
                {(
                  [
                    { value: 'left', label: 'ชิดซ้าย', Icon: AlignLeft },
                    { value: 'center', label: 'กึ่งกลาง', Icon: AlignCenter },
                    { value: 'right', label: 'ชิดขวา', Icon: AlignRight },
                  ] as const
                ).map(({ value, label, Icon }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setTextAlign(value)}
                    title={`จัดข้อความ${label}`}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${
                      textAlign === value
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div
              className={`rounded px-2.5 py-1.5 text-xs leading-snug ${previewAlignClass} ${
                isMultiMonth ? 'shadow-md' : 'shadow-xs'
              }`}
              style={{
                backgroundColor: previewStyle.bg,
                borderColor: previewBorderColor,
                color: previewStyle.text,
                borderWidth: isMultiMonth ? '2px' : '1px',
                borderStyle: 'solid',
              }}
            >
              {dateLabel.trim() && (
                <div className="font-bold">{dateLabel.trim()}</div>
              )}
              <div className="whitespace-pre-line">
                {title.trim() || (!dateLabel.trim() ? 'ตัวอย่างรายละเอียดกิจกรรม' : '')}
              </div>
            </div>
          </div>

          {/* Project Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">โครงการ</label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title.split('\n')[0]}
                </option>
              ))}
            </select>
          </div>

          {/* Month Range */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                เดือนเริ่มต้น
              </label>
              <select
                value={startMonth}
                onChange={(e) => handleStartMonthChange(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              >
                {months.map((label, idx) => (
                  <option key={idx} value={idx + 1}>
                    เดือน {idx + 1} — {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                เดือนสิ้นสุด {endMonth > startMonth ? `(ข้าม ${endMonth - startMonth + 1} เดือน)` : ''}
              </label>
              <select
                value={endMonth}
                onChange={(e) => handleEndMonthChange(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              >
                {months.map((label, idx) => {
                  const m = idx + 1;
                  return (
                    <option key={idx} value={m} disabled={m < startMonth}>
                      เดือน {m} — {label}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Date Label */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              วันที่ / ช่วงเวลา (แสดงตัวหนาด้านบน)
            </label>
            <input
              type="text"
              value={dateLabel}
              onChange={(e) => setDateLabel(e.target.value)}
              placeholder="เช่น 27 ต.ค.69 – 22 พ.ย.69 หรือ 5 ธ.ค."
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              autoFocus
            />
          </div>

          {/* Title */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              รายละเอียดกิจกรรม (รองรับหลายบรรทัด)
            </label>
            <textarea
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              rows={3}
              placeholder="เช่น รับสมัครทาง INTERNET"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </div>

          {/* Type Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              ประเภทกิจกรรม
            </label>
            <div className="grid grid-cols-3 gap-2">
              {ITEM_TYPES.map((t) => {
                const st = ITEM_TYPE_STYLES[t];
                const active = type === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setType(t)}
                    className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium border transition-all ${
                      active
                        ? 'ring-2 ring-sky-500 border-sky-500 bg-sky-50/50 text-slate-900'
                        : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded shrink-0"
                      style={{
                        backgroundColor: st.bg,
                        border: `${t === 'range' ? '2px' : '1px'} solid ${st.border}`,
                      }}
                    />
                    <span className="truncate">{st.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Custom Color */}
          <div className="rounded-lg border border-slate-200 p-3 bg-slate-50/60">
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useCustomColor}
                  onChange={(e) => setUseCustomColor(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                กำหนดสีพื้นหลังเอง (แทนสีตามประเภท)
              </label>
              {useCustomColor && (
                <button
                  type="button"
                  onClick={() => setUseCustomColor(false)}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800"
                >
                  <RotateCcw className="w-3 h-3" />
                  ใช้สีเริ่มต้น
                </button>
              )}
            </div>
            {useCustomColor && (
              <div className="flex items-center gap-2 mt-2.5">
                <input
                  type="color"
                  value={isValidHexColor(customColor) ? customColor : '#E0F2FE'}
                  onChange={(e) => setCustomColor(e.target.value.toUpperCase())}
                  className="w-8 h-8 rounded border border-slate-300 cursor-pointer p-0.5 bg-white"
                />
                <input
                  type="text"
                  value={customColor}
                  onChange={(e) => setCustomColor(e.target.value)}
                  maxLength={7}
                  className="w-28 rounded-md border border-slate-300 px-2 py-1 text-xs font-mono uppercase bg-white"
                />
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-between pt-2 border-t border-slate-200 gap-2">
            <div className="flex items-center gap-1.5">
              {item && onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(item.id)}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  ลบกิจกรรม
                </button>
              )}
              {item && onDuplicate && (
                <button
                  type="button"
                  onClick={() => onDuplicate(item)}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  ทำซ้ำกล่องนี้
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-xs font-semibold text-white shadow-sm transition-colors"
              >
                {saving ? 'กำลังบันทึก...' : item ? 'บันทึกการแก้ไข' : 'เพิ่มกิจกรรม'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
