'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  CopyPlus,
  Italic,
  RotateCcw,
  Trash2,
  Underline,
  X,
} from 'lucide-react';
import {
  ITEM_TYPE_STYLES,
  type ItemType,
  type ProjectWithItems,
  type TextAlign,
  type TimelineItem,
} from '@/types/timeline';
import {
  htmlElementToRichText,
  richTextToHtml,
  stripRichText,
} from '@/lib/rich-text';
import { getCardVisualStyle, isValidHexColor } from './ui-utils';

export interface ItemFormPayload {
  projectId: string;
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
const BORDER_WIDTH_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0, label: 'ไม่มีขอบ' },
  { value: 1, label: 'บาง (1px)' },
  { value: 2, label: 'กลาง (2px)' },
  { value: 3, label: 'หนา (3px)' },
];
const BORDER_COLOR_PRESETS: Array<{ label: string; color: string }> = [
  { label: 'เทาอ่อน', color: '#CBD5E1' },
  { label: 'เข้ม', color: '#0F172A' },
  { label: 'น้ำเงิน', color: '#0284C7' },
  { label: 'แดง', color: '#DC2626' },
  { label: 'เขียว', color: '#059669' },
  { label: 'ส้ม', color: '#D97706' },
];
const MIN_ITEM_FONT_SCALE = 60;
const MAX_ITEM_FONT_SCALE = 200;
const ITEM_FONT_SCALE_STEP = 10;
const ITEM_FONT_SCALE_OPTIONS = Array.from(
  {
    length:
      Math.floor((MAX_ITEM_FONT_SCALE - MIN_ITEM_FONT_SCALE) / ITEM_FONT_SCALE_STEP) + 1,
  },
  (_, idx) => MIN_ITEM_FONT_SCALE + idx * ITEM_FONT_SCALE_STEP
);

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
  const [fontScale, setFontScale] = useState<number>(100);
  const [useCustomColor, setUseCustomColor] = useState(false);
  const [customColor, setCustomColor] = useState('#E0F2FE');
  const [useCustomBorder, setUseCustomBorder] = useState(false);
  const [borderColor, setBorderColor] = useState('#334155');
  const [borderWidth, setBorderWidth] = useState<number>(1);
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
      setFontScale(
        typeof item.fontScale === 'number' && Number.isFinite(item.fontScale)
          ? Math.min(MAX_ITEM_FONT_SCALE, Math.max(MIN_ITEM_FONT_SCALE, Math.round(item.fontScale)))
          : 100
      );
      if (item.customColor && isValidHexColor(item.customColor)) {
        setUseCustomColor(true);
        setCustomColor(item.customColor);
      } else {
        setUseCustomColor(false);
        setCustomColor('#E0F2FE');
      }
      const hasCustomBorderColor = Boolean(
        item.borderColor && isValidHexColor(item.borderColor)
      );
      const hasCustomBorderWidth =
        typeof item.borderWidth === 'number' &&
        Number.isFinite(item.borderWidth) &&
        item.borderWidth !== 1;
      if (hasCustomBorderColor || hasCustomBorderWidth) {
        setUseCustomBorder(true);
        setBorderColor(
          hasCustomBorderColor ? item.borderColor!.toUpperCase() : '#334155'
        );
        setBorderWidth(
          typeof item.borderWidth === 'number' && Number.isFinite(item.borderWidth)
            ? Math.min(3, Math.max(0, Math.round(item.borderWidth)))
            : 1
        );
      } else {
        setUseCustomBorder(false);
        setBorderColor('#334155');
        setBorderWidth(1);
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
      setFontScale(100);
      setUseCustomColor(false);
      setCustomColor('#E0F2FE');
      setUseCustomBorder(false);
      setBorderColor('#334155');
      setBorderWidth(1);
    }
    setError(null);
  }, [open, item, defaultProjectId, defaultMonth, projects, months.length]);

  const dateEditorRef = useRef<HTMLDivElement | null>(null);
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
      const inDate = Boolean(anchor && dateEditorRef.current?.contains(anchor));
      const inTitle = Boolean(anchor && titleEditorRef.current?.contains(anchor));
      if (!inDate && !inTitle) {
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

  // Initialize WYSIWYG contentEditable innerHTML when modal opens or switches item
  useEffect(() => {
    if (!open) return;
    const initDate = item ? item.dateLabel : '';
    const initTitle = item ? item.title : '';
    if (dateEditorRef.current) {
      dateEditorRef.current.innerHTML = richTextToHtml(initDate, {
        defaultBold: true,
      });
    }
    if (titleEditorRef.current) {
      titleEditorRef.current.innerHTML = richTextToHtml(initTitle);
    }
    // Focus date editor on open
    requestAnimationFrame(() => {
      dateEditorRef.current?.focus();
    });
  }, [open, item]);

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

  const syncEditorsToState = useCallback(() => {
    if (dateEditorRef.current) {
      setDateLabel(
        htmlElementToRichText(dateEditorRef.current, {
          singleLine: true,
          defaultBold: true,
        })
      );
    }
    if (titleEditorRef.current) {
      setTitle(htmlElementToRichText(titleEditorRef.current));
    }
  }, []);

  const applyRichFormat = (command: 'bold' | 'italic' | 'underline') => {
    const sel = window.getSelection();
    const anchor = sel?.anchorNode ?? null;
    const inDate = Boolean(anchor && dateEditorRef.current?.contains(anchor));
    const inTitle = Boolean(anchor && titleEditorRef.current?.contains(anchor));

    if (!inDate && !inTitle) {
      // If neither editor is focused, focus description editor and select all text
      const target = titleEditorRef.current;
      if (!target) return;
      target.focus();
      const range = document.createRange();
      range.selectNodeContents(target);
      sel?.removeAllRanges();
      sel?.addRange(range);
    }

    document.execCommand(command, false);
    syncEditorsToState();
    syncActiveFormats();
  };

  const handlePlainPaste = (
    e: React.ClipboardEvent<HTMLDivElement>,
    singleLine: boolean
  ) => {
    e.preventDefault();
    const raw = e.clipboardData.getData('text/plain');
    const clean = singleLine ? raw.replace(/\r?\n/g, ' ') : raw;
    document.execCommand('insertText', false, clean);
    syncEditorsToState();
  };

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

  const previewStyle = getCardVisualStyle({
    type,
    customColor: useCustomColor && isValidHexColor(customColor) ? customColor : null,
    borderColor: useCustomBorder && isValidHexColor(borderColor) ? borderColor : null,
    borderWidth: useCustomBorder ? borderWidth : null,
  });
  const previewAlignClass =
    textAlign === 'center'
      ? 'text-center'
      : textAlign === 'right'
        ? 'text-right'
        : 'text-left';
  const fontScaleOptions = ITEM_FONT_SCALE_OPTIONS.includes(fontScale)
    ? ITEM_FONT_SCALE_OPTIONS
    : [...ITEM_FONT_SCALE_OPTIONS, fontScale].sort((a, b) => a - b);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) {
      setError('กรุณาเลือกโครงการ');
      return;
    }
    const latestDate = dateEditorRef.current
      ? htmlElementToRichText(dateEditorRef.current, {
          singleLine: true,
          defaultBold: true,
        })
      : dateLabel;
    const latestTitle = titleEditorRef.current
      ? htmlElementToRichText(titleEditorRef.current)
      : title;
    if (!stripRichText(latestDate).trim() && !stripRichText(latestTitle).trim()) {
      setError('กรุณากรอกวันที่หรือรายละเอียดกิจกรรมอย่างน้อย 1 ช่อง');
      return;
    }
    if (endMonth < startMonth) {
      setError('เดือนสิ้นสุดต้องมากกว่าหรือเท่ากับเดือนเริ่มต้น');
      return;
    }
    if (useCustomColor && !isValidHexColor(customColor.trim())) {
      setError('รหัสสีพื้นหลังต้องอยู่ในรูปแบบ #RRGGBB');
      return;
    }
    if (useCustomBorder && borderWidth > 0 && !isValidHexColor(borderColor.trim())) {
      setError('รหัสสีเส้นขอบต้องอยู่ในรูปแบบ #RRGGBB');
      return;
    }
    setError(null);
    await onSave({
      projectId,
      startMonth,
      endMonth,
      dateLabel: latestDate.trim(),
      title: latestTitle.trim(),
      type,
      customColor: useCustomColor ? customColor.trim().toUpperCase() : null,
      borderColor:
        useCustomBorder && borderWidth > 0
          ? borderColor.trim().toUpperCase()
          : null,
      borderWidth:
        useCustomBorder ? (borderWidth === 1 ? null : borderWidth) : null,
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
        aria-labelledby="item-modal-title"
        className="w-full max-w-xl rounded-xl bg-white shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
          <h2 id="item-modal-title" className="text-lg font-bold text-slate-900">
            {item ? 'แก้ไขกิจกรรม / กำหนดการ' : 'เพิ่มกิจกรรมใหม่'}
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
          {/* Card Preview + Alignment + Per-Card Font Size */}
          <div className="rounded-lg bg-slate-100 p-3.5 border border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">
                ตัวอย่างการ์ดกิจกรรม{' '}
                <span className="font-normal text-slate-400">
                  (คลิกพิมพ์แก้ไขในการ์ดได้เลย)
                </span>
              </span>

              <div className="flex flex-wrap items-center gap-2">
                {/* Inline Text Formatting: Bold, Italic, Underline */}
                <div
                  data-rich-text-toolbar="true"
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

                {/* Per-Card Font Scale */}
                <div className="inline-flex items-center rounded-md border border-slate-300 bg-white overflow-hidden">
                  <button
                    type="button"
                    disabled={fontScale <= MIN_ITEM_FONT_SCALE}
                    onClick={() =>
                      setFontScale((prev) =>
                        Math.max(MIN_ITEM_FONT_SCALE, prev - ITEM_FONT_SCALE_STEP)
                      )
                    }
                    title="ลดขนาดฟอนต์การ์ดนี้"
                    className="px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 border-r border-slate-200"
                  >
                    A-
                  </button>
                  <select
                    value={fontScale}
                    onChange={(e) => setFontScale(Number(e.target.value))}
                    aria-label="ขนาดฟอนต์การ์ดกิจกรรมนี้"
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
                    disabled={fontScale >= MAX_ITEM_FONT_SCALE}
                    onClick={() =>
                      setFontScale((prev) =>
                        Math.min(MAX_ITEM_FONT_SCALE, prev + ITEM_FONT_SCALE_STEP)
                      )
                    }
                    title="เพิ่มขนาดฟอนต์การ์ดนี้"
                    className="px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 border-l border-slate-200"
                  >
                    A+
                  </button>
                </div>

                {fontScale !== 100 && (
                  <button
                    type="button"
                    onClick={() => setFontScale(100)}
                    title="รีเซ็ตขนาดฟอนต์การ์ดเป็น 100%"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 px-2 py-1 text-xs font-medium text-slate-600"
                  >
                    <RotateCcw className="w-3 h-3" />
                    100%
                  </button>
                )}

                {/* Alignment */}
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
              className={`rounded px-3 py-2 leading-snug shadow-xs space-y-0.5 focus-within:ring-2 focus-within:ring-sky-500/70 transition-shadow ${previewAlignClass}`}
              style={{
                backgroundColor: previewStyle.bg,
                borderColor: previewStyle.border,
                color: previewStyle.text,
                borderWidth: `${previewStyle.borderWidth}px`,
                borderStyle: previewStyle.borderWidth > 0 ? 'solid' : 'none',
                fontSize: `${Math.round(13 * (fontScale / 100) * 10) / 10}px`,
              }}
            >
              <div
                ref={dateEditorRef}
                contentEditable
                suppressContentEditableWarning
                role="textbox"
                aria-label="วันที่ / ช่วงเวลา (แสดงตัวหนาด้านบน)"
                data-placeholder="วันที่ / ช่วงเวลา (ตัวหนา) เช่น 27 ต.ค.69 – 22 พ.ย.69"
                onInput={syncEditorsToState}
                onKeyUp={syncActiveFormats}
                onMouseUp={syncActiveFormats}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    titleEditorRef.current?.focus();
                  }
                }}
                onPaste={(e) => handlePlainPaste(e, true)}
                className={`block w-full min-h-[1.35em] font-normal outline-none break-words empty:before:content-[attr(data-placeholder)] empty:before:opacity-45 empty:before:font-bold empty:before:pointer-events-none ${previewAlignClass}`}
              />
              <div
                ref={titleEditorRef}
                contentEditable
                suppressContentEditableWarning
                role="textbox"
                aria-multiline="true"
                aria-label="รายละเอียดกิจกรรม (รองรับหลายบรรทัด)"
                data-placeholder="พิมพ์รายละเอียดกิจกรรมที่นี่ (ลากคลุมเพื่อทำตัวหนา/เอียง/ขีดเส้นใต้ หรือกด Enter ขึ้นบรรทัดใหม่)"
                onInput={syncEditorsToState}
                onKeyUp={syncActiveFormats}
                onMouseUp={syncActiveFormats}
                onPaste={(e) => handlePlainPaste(e, false)}
                className={`block w-full min-h-[2.7em] outline-none whitespace-pre-wrap break-words leading-snug empty:before:content-[attr(data-placeholder)] empty:before:opacity-45 empty:before:pointer-events-none ${previewAlignClass}`}
              />
            </div>
          </div>

          {/* Project Selector */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">
              โครงการ
            </label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {stripRichText(p.title).split('\n')[0]}
                </option>
              ))}
            </select>
          </div>

          {/* Month Range */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                เดือนเริ่มต้น
              </label>
              <select
                value={startMonth}
                onChange={(e) => handleStartMonthChange(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              >
                {months.map((label, idx) => (
                  <option key={idx} value={idx + 1}>
                    เดือน {idx + 1} — {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                เดือนสิ้นสุด {endMonth > startMonth ? `(ข้าม ${endMonth - startMonth + 1} เดือน)` : ''}
              </label>
              <select
                value={endMonth}
                onChange={(e) => handleEndMonthChange(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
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

          {/* Type Selector */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">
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
                    className={`flex items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-medium border transition-all ${
                      active
                        ? 'ring-2 ring-sky-500 border-sky-500 bg-sky-50/50 text-slate-900'
                        : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded shrink-0"
                      style={{
                        backgroundColor: st.bg,
                        border: `1px solid ${st.border}`,
                      }}
                    />
                    <span className="truncate">{st.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Custom Color */}
          <div className="rounded-lg border border-slate-200 p-3.5 bg-slate-50/60">
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useCustomColor}
                  onChange={(e) => setUseCustomColor(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                กำหนดสีพื้นหลังเอง (แทนสีตามประเภท)
              </label>
              {useCustomColor && (
                <button
                  type="button"
                  onClick={() => setUseCustomColor(false)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  ใช้สีเริ่มต้น
                </button>
              )}
            </div>
            {useCustomColor && (
              <div className="flex items-center gap-2.5 mt-2.5">
                <input
                  type="color"
                  value={isValidHexColor(customColor) ? customColor : '#E0F2FE'}
                  onChange={(e) => setCustomColor(e.target.value.toUpperCase())}
                  className="w-9 h-9 rounded border border-slate-300 cursor-pointer p-0.5 bg-white"
                />
                <input
                  type="text"
                  value={customColor}
                  onChange={(e) => setCustomColor(e.target.value)}
                  maxLength={7}
                  className="w-32 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-mono uppercase bg-white"
                />
              </div>
            )}
          </div>

          {/* Optional Custom Border */}
          <div className="rounded-lg border border-slate-200 p-3.5 bg-slate-50/60">
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useCustomBorder}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseCustomBorder(checked);
                    if (checked && borderWidth === 1 && borderColor === '#334155') {
                      setBorderWidth(2);
                    }
                  }}
                  className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                กำหนดเส้นขอบกล่องเอง (Border)
              </label>
              {useCustomBorder && (
                <button
                  type="button"
                  onClick={() => {
                    setUseCustomBorder(false);
                    setBorderColor('#334155');
                    setBorderWidth(1);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  ใช้ขอบเริ่มต้น
                </button>
              )}
            </div>
            {useCustomBorder && (
              <div className="mt-3 space-y-2.5">
                {/* Border Thickness */}
                <div className="grid grid-cols-4 gap-1.5">
                  {BORDER_WIDTH_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setBorderWidth(opt.value)}
                      className={`rounded-md border px-2 py-1.5 text-xs font-semibold transition-colors ${
                        borderWidth === opt.value
                          ? 'border-sky-500 bg-sky-50 text-sky-900 ring-1 ring-sky-500/30'
                          : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Border Color */}
                {borderWidth > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {BORDER_COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset.color}
                        type="button"
                        onClick={() => setBorderColor(preset.color)}
                        title={`สีขอบ: ${preset.label}`}
                        className={`w-6 h-6 rounded-md border transition-transform hover:scale-105 ${
                          borderColor.toUpperCase() === preset.color
                            ? 'ring-2 ring-sky-500 border-white'
                            : 'border-slate-300'
                        }`}
                        style={{ backgroundColor: preset.color }}
                      />
                    ))}
                    <input
                      type="color"
                      value={isValidHexColor(borderColor) ? borderColor : '#334155'}
                      onChange={(e) => setBorderColor(e.target.value.toUpperCase())}
                      title="เลือกสีเส้นขอบเอง"
                      className="w-8 h-8 rounded border border-slate-300 cursor-pointer p-0.5 bg-white"
                    />
                    <input
                      type="text"
                      value={borderColor}
                      onChange={(e) => setBorderColor(e.target.value)}
                      maxLength={7}
                      className="w-28 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-mono uppercase bg-white"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm font-medium text-rose-700">
              {error}
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-between pt-3 border-t border-slate-200 gap-2">
            <div className="flex items-center gap-2">
              {item && onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(item.id)}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold text-rose-600 hover:bg-rose-50 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  ลบกิจกรรม
                </button>
              )}
              {item && onDuplicate && (
                <button
                  type="button"
                  onClick={() => onDuplicate(item)}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700 transition-colors"
                >
                  <CopyPlus className="w-4 h-4" />
                  ทำซ้ำกล่องนี้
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
                {saving ? 'กำลังบันทึก...' : item ? 'บันทึกการแก้ไข' : 'เพิ่มกิจกรรม'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
