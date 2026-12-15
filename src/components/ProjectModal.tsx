'use client';

import React, { useEffect, useState } from 'react';
import {
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  Palette,
  Trash2,
  X,
} from 'lucide-react';
import {
  PROJECT_COLOR_PRESETS,
  type ProjectWithItems,
  type VerticalAlign,
} from '@/types/timeline';
import {
  getContrastTextColor,
  isValidHexColor,
} from './ui-utils';

interface ProjectModalProps {
  open: boolean;
  project: ProjectWithItems | null;
  saving: boolean;
  onClose: () => void;
  onSave: (payload: {
    title: string;
    color: string;
    asOfDate: string;
    verticalAlign: VerticalAlign;
  }) => Promise<void>;
  onRequestDelete?: (project: ProjectWithItems) => void;
}

const ALIGN_OPTIONS: Array<{
  value: VerticalAlign;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: 'top', label: 'ชิดบน', icon: AlignVerticalJustifyStart },
  { value: 'middle', label: 'กึ่งกลาง', icon: AlignVerticalJustifyCenter },
  { value: 'bottom', label: 'ชิดล่าง', icon: AlignVerticalJustifyEnd },
];

export function ProjectModal({
  open,
  project,
  saving,
  onClose,
  onSave,
  onRequestDelete,
}: ProjectModalProps) {
  const [title, setTitle] = useState('');
  const [color, setColor] = useState('#329EC6');
  const [verticalAlign, setVerticalAlign] = useState<VerticalAlign>('middle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (project) {
      setTitle(project.title);
      setColor(project.color || '#329EC6');
      setVerticalAlign(project.verticalAlign ?? 'middle');
    } else {
      setTitle('');
      setColor(PROJECT_COLOR_PRESETS[0]);
      setVerticalAlign('middle');
    }
    setError(null);
  }, [open, project]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  const normalizedColor = isValidHexColor(color) ? color.toUpperCase() : '#329EC6';
  const previewText = getContrastTextColor(normalizedColor);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('กรุณากรอกชื่อโครงการ');
      return;
    }
    if (!isValidHexColor(color.trim())) {
      setError('รหัสสีต้องอยู่ในรูปแบบ #RRGGBB เช่น #329EC6');
      return;
    }
    setError(null);
    await onSave({
      title: trimmedTitle,
      color: color.trim().toUpperCase(),
      asOfDate: project?.asOfDate ?? '',
      verticalAlign,
    });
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
        aria-labelledby="project-modal-title"
        className="w-full max-w-xl rounded-xl bg-white shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
          <h2 id="project-modal-title" className="text-lg font-bold text-slate-900">
            {project ? 'แก้ไขโครงการ' : 'เพิ่มโครงการใหม่'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200 hover:text-slate-800 transition-colors"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Live Preview */}
          <div
            className={`rounded-lg p-4 min-h-[96px] flex flex-col border border-slate-300/70 transition-colors ${
              verticalAlign === 'top'
                ? 'justify-start'
                : verticalAlign === 'bottom'
                  ? 'justify-end'
                  : 'justify-center'
            }`}
            style={{ backgroundColor: normalizedColor, color: previewText }}
          >
            <div className="text-xs opacity-80 mb-1">ตัวอย่างแถบโครงการ</div>
            <div className="text-sm font-bold whitespace-pre-line leading-snug">
              {title.trim() || 'ชื่อโครงการและจำนวนรับสมัคร (รองรับหลายบรรทัด)'}
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">
              ชื่อโครงการ / รายละเอียด <span className="text-rose-600">*</span>
            </label>
            <textarea
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              rows={3}
              placeholder={'เช่น การสอบคัดเลือกโครงการช้างเผือก\nประจำปีการศึกษา 2570\n(จำนวน 30 คน)'}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              autoFocus
            />
          </div>

          {/* Color Swatches + Custom Hex */}
          <div>
            <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 mb-2">
              <Palette className="w-4 h-4 text-slate-500" />
              สีประจำโครงการ
            </label>
            <div className="flex flex-wrap gap-2 mb-3">
              {PROJECT_COLOR_PRESETS.map((preset) => {
                const active = color.toUpperCase() === preset.toUpperCase();
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setColor(preset)}
                    title={preset}
                    className={`w-8 h-8 rounded-md border transition-transform ${
                      active
                        ? 'ring-2 ring-offset-2 ring-slate-900 scale-105 border-slate-900'
                        : 'border-slate-300 hover:scale-105'
                    }`}
                    style={{ backgroundColor: preset }}
                  />
                );
              })}
            </div>
            <div className="flex items-center gap-2.5">
              <input
                type="color"
                value={normalizedColor}
                onChange={(e) => setColor(e.target.value.toUpperCase())}
                className="w-10 h-10 rounded border border-slate-300 cursor-pointer p-0.5 bg-white"
                aria-label="เลือกสีแบบกำหนดเอง"
              />
              <input
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="#329EC6"
                maxLength={7}
                className="w-32 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
              <span className="text-xs text-slate-500">เลือกจากสีแนะนำหรือกรอกรหัส Hex</span>
            </div>
          </div>

          {/* Vertical Alignment Selector */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">
              ตำแหน่งข้อความแนวตั้ง (บน / กลาง / ล่าง)
            </label>
            <div className="grid grid-cols-3 gap-2">
              {ALIGN_OPTIONS.map(({ value, label, icon: Icon }) => {
                const active = verticalAlign === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setVerticalAlign(value)}
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-sm font-semibold border transition-all ${
                      active
                        ? 'ring-2 ring-sky-500 border-sky-500 bg-sky-50 text-sky-900'
                        : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm font-medium text-rose-700">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-between pt-3 border-t border-slate-200">
            <div>
              {project && onRequestDelete && (
                <button
                  type="button"
                  onClick={() => onRequestDelete(project)}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold text-rose-600 hover:bg-rose-50 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  ลบโครงการ
                </button>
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
                disabled={saving}
                className="px-4.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-sm font-semibold text-white shadow-sm transition-colors"
              >
                {saving ? 'กำลังบันทึก...' : project ? 'บันทึกการแก้ไข' : 'เพิ่มโครงการ'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
