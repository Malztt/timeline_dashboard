'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  Bold,
  Italic,
  Palette,
  RotateCcw,
  Trash2,
  Underline,
  X,
} from 'lucide-react';
import {
  PROJECT_COLOR_PRESETS,
  type ProjectWithItems,
  type TextAlign,
  type VerticalAlign,
} from '@/types/timeline';
import {
  htmlElementToRichText,
  richTextToHtml,
  stripRichText,
} from '@/lib/rich-text';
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
    textAlign: TextAlign;
    fontScale: number | null;
  }) => Promise<void>;
  onRequestDelete?: (project: ProjectWithItems) => void;
}

const PROJECT_FONT_SCALE_OPTIONS = [60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 180, 200];
const MIN_PROJECT_FONT_SCALE = 60;
const MAX_PROJECT_FONT_SCALE = 200;
const PROJECT_FONT_SCALE_STEP = 10;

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
  const [textAlign, setTextAlign] = useState<TextAlign>('left');
  const [fontScale, setFontScale] = useState<number>(100);
  const [error, setError] = useState<string | null>(null);
  const titleEditorRef = useRef<HTMLDivElement | null>(null);
  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
  });

  const syncActiveFormats = useCallback(() => {
    if (typeof document === 'undefined') return;
    try {
      const sel = window.getSelection();
      const anchor = sel?.anchorNode ?? null;
      if (!anchor || !titleEditorRef.current?.contains(anchor)) {
        setActiveFormats({ bold: false, italic: false, underline: false });
        return;
      }
      setActiveFormats({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
      });
    } catch {
      // ignore queryCommandState errors
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    if (project) {
      setTitle(project.title);
      setColor(project.color || '#329EC6');
      setVerticalAlign(project.verticalAlign ?? 'middle');
      setTextAlign(project.textAlign ?? 'left');
      setFontScale(
        typeof project.fontScale === 'number' && Number.isFinite(project.fontScale)
          ? Math.min(MAX_PROJECT_FONT_SCALE, Math.max(MIN_PROJECT_FONT_SCALE, Math.round(project.fontScale)))
          : 100
      );
    } else {
      setTitle('');
      setColor(PROJECT_COLOR_PRESETS[0]);
      setVerticalAlign('middle');
      setTextAlign('left');
      setFontScale(100);
    }
    setError(null);
  }, [open, project]);

  useEffect(() => {
    if (!open) return;
    const initTitle = project ? project.title : '';
    if (titleEditorRef.current) {
      titleEditorRef.current.innerHTML = richTextToHtml(initTitle, {
        defaultBold: true,
      });
    }
    requestAnimationFrame(() => {
      titleEditorRef.current?.focus();
    });
  }, [open, project]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    const onSelectionChange = () => syncActiveFormats();
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('selectionchange', onSelectionChange);
    };
  }, [open, saving, onClose, syncActiveFormats]);

  const syncEditorToState = useCallback(() => {
    if (titleEditorRef.current) {
      setTitle(
        htmlElementToRichText(titleEditorRef.current, { defaultBold: true })
      );
    }
  }, []);

  const applyRichFormat = (command: 'bold' | 'italic' | 'underline') => {
    const sel = window.getSelection();
    const anchor = sel?.anchorNode ?? null;
    const inEditor = Boolean(anchor && titleEditorRef.current?.contains(anchor));

    if (!inEditor) {
      const target = titleEditorRef.current;
      if (!target) return;
      target.focus();
      const range = document.createRange();
      range.selectNodeContents(target);
      sel?.removeAllRanges();
      sel?.addRange(range);
    }

    document.execCommand(command, false);
    syncEditorToState();
    syncActiveFormats();
  };

  const handlePlainPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const raw = e.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, raw);
    syncEditorToState();
  };

  if (!open) return null;

  const normalizedColor = isValidHexColor(color) ? color.toUpperCase() : '#329EC6';
  const previewText = getContrastTextColor(normalizedColor);
  const previewAlignClass =
    textAlign === 'center'
      ? 'text-center'
      : textAlign === 'right'
        ? 'text-right'
        : 'text-left';
  const fontScaleOptions = PROJECT_FONT_SCALE_OPTIONS.includes(fontScale)
    ? PROJECT_FONT_SCALE_OPTIONS
    : [...PROJECT_FONT_SCALE_OPTIONS, fontScale].sort((a, b) => a - b);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const latestTitle = titleEditorRef.current
      ? htmlElementToRichText(titleEditorRef.current, { defaultBold: true })
      : title;
    const trimmedTitle = latestTitle.trim();
    if (!stripRichText(trimmedTitle).trim()) {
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
      textAlign,
      fontScale: fontScale === 100 ? null : fontScale,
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
          {/* Live WYSIWYG Preview + B/I/U Formatting Toolbar */}
          <div className="rounded-lg bg-slate-100 p-3.5 border border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">
                ตัวอย่างแถบโครงการ{' '}
                <span className="font-normal text-slate-400">
                  (คลิกพิมพ์แก้ไขในแถบได้เลย)
                </span>
              </span>

              <div className="flex flex-wrap items-center gap-2">
                {/* Inline Text Formatting: Bold, Italic, Underline */}
                <div
                  data-project-rich-text-toolbar="true"
                  className="inline-flex rounded-md bg-white p-0.5 border border-slate-300"
                >
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyRichFormat('bold')}
                    title="ตัวหนา (Ctrl+B) · ลากคลุมข้อความแล้วกด"
                    aria-label="ตัวหนา"
                    className={`p-1 rounded transition-colors ${
                      activeFormats.bold
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyRichFormat('italic')}
                    title="ตัวเอียง (Ctrl+I) · ลากคลุมข้อความแล้วกด"
                    aria-label="ตัวเอียง"
                    className={`p-1 rounded transition-colors ${
                      activeFormats.italic
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyRichFormat('underline')}
                    title="ขีดเส้นใต้ (Ctrl+U) · ลากคลุมข้อความแล้วกด"
                    aria-label="ขีดเส้นใต้"
                    className={`p-1 rounded transition-colors ${
                      activeFormats.underline
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Underline className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Per-Project Font Scale */}
                <div className="inline-flex items-center rounded-md border border-slate-300 bg-white overflow-hidden">
                  <button
                    type="button"
                    disabled={fontScale <= MIN_PROJECT_FONT_SCALE}
                    onClick={() =>
                      setFontScale((prev) =>
                        Math.max(MIN_PROJECT_FONT_SCALE, prev - PROJECT_FONT_SCALE_STEP)
                      )
                    }
                    title="ลดขนาดฟอนต์โครงการนี้"
                    className="px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 border-r border-slate-200"
                  >
                    A-
                  </button>
                  <select
                    value={fontScale}
                    onChange={(e) => setFontScale(Number(e.target.value))}
                    aria-label="ขนาดฟอนต์โครงการนี้"
                    className="bg-transparent px-1.5 py-1 text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer text-center"
                  >
                    {fontScaleOptions.map((pct) => (
                      <option key={pct} value={pct}>
                        {pct}%
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={fontScale >= MAX_PROJECT_FONT_SCALE}
                    onClick={() =>
                      setFontScale((prev) =>
                        Math.min(MAX_PROJECT_FONT_SCALE, prev + PROJECT_FONT_SCALE_STEP)
                      )
                    }
                    title="เพิ่มขนาดฟอนต์โครงการนี้"
                    className="px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 border-l border-slate-200"
                  >
                    A+
                  </button>
                </div>

                {fontScale !== 100 && (
                  <button
                    type="button"
                    onClick={() => setFontScale(100)}
                    title="รีเซ็ตขนาดฟอนต์โครงการเป็น 100%"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 px-2 py-1 text-xs font-medium text-slate-600"
                  >
                    <RotateCcw className="w-3 h-3" />
                    100%
                  </button>
                )}

                {/* Horizontal Text Alignment */}
                <div className="inline-flex rounded-md bg-white p-0.5 border border-slate-300">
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
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold transition-colors ${
                        textAlign === value
                          ? 'bg-sky-600 text-white'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div
              className={`rounded-lg p-3.5 min-h-[96px] flex flex-col border border-slate-300/70 transition-all focus-within:ring-2 focus-within:ring-sky-500/70 ${previewAlignClass} ${
                verticalAlign === 'top'
                  ? 'justify-start'
                  : verticalAlign === 'bottom'
                    ? 'justify-end'
                    : 'justify-center'
              }`}
              style={{
                backgroundColor: normalizedColor,
                color: previewText,
                fontSize: `${Math.round(14 * (fontScale / 100) * 10) / 10}px`,
              }}
            >
              <div
                ref={titleEditorRef}
                contentEditable
                suppressContentEditableWarning
                role="textbox"
                aria-multiline="true"
                aria-label="ชื่อโครงการ / รายละเอียด"
                data-placeholder="พิมพ์ชื่อโครงการและรายละเอียดที่นี่ (กด Enter ขึ้นบรรทัดใหม่ หรือลากคลุมเพื่อทำตัวหนา/เอียง/ขีดเส้นใต้)"
                onInput={syncEditorToState}
                onKeyUp={syncActiveFormats}
                onMouseUp={syncActiveFormats}
                onPaste={handlePlainPaste}
                className={`block w-full min-h-[2.7em] font-normal outline-none whitespace-pre-wrap break-words leading-snug empty:before:content-[attr(data-placeholder)] empty:before:opacity-55 empty:before:pointer-events-none ${previewAlignClass}`}
              />
            </div>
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
