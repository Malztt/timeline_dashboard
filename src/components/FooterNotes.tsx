'use client';

import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';

interface FooterNotesProps {
  notes: string[];
  compact: boolean;
  readOnly: boolean;
  onChangeNotes: (nextNotes: string[]) => Promise<void> | void;
}

export function FooterNotes({
  notes,
  compact,
  readOnly,
  onChangeNotes,
}: FooterNotesProps) {
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [adding, setAdding] = useState(false);
  const [newNote, setNewNote] = useState('');

  const startEdit = (idx: number) => {
    if (readOnly) return;
    setEditingIndex(idx);
    setDraft(notes[idx] ?? '');
  };

  const commitEdit = () => {
    if (editingIndex === null) return;
    const trimmed = draft.trim();
    const current = notes[editingIndex];
    const idx = editingIndex;
    setEditingIndex(null);

    if (!trimmed) {
      // Remove empty line
      const next = notes.filter((_, i) => i !== idx);
      onChangeNotes(next);
      return;
    }
    if (trimmed !== current) {
      const next = notes.map((line, i) => (i === idx ? trimmed : line));
      onChangeNotes(next);
    }
  };

  const handleDeleteNote = (idx: number) => {
    const next = notes.filter((_, i) => i !== idx);
    onChangeNotes(next);
  };

  const commitAdd = () => {
    const trimmed = newNote.trim();
    setAdding(false);
    setNewNote('');
    if (!trimmed) return;
    onChangeNotes([...notes, trimmed]);
  };

  return (
    <div
      className={`footer-notes border-x border-b border-slate-400 bg-white break-inside-avoid ${
        compact ? 'px-2 py-0.5 space-y-0' : 'px-3 py-2 space-y-1'
      }`}
    >
      {notes.map((line, idx) => (
        <div
          key={idx}
          className="group flex items-start gap-1.5"
        >
          {editingIndex === idx ? (
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitEdit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitEdit();
                } else if (e.key === 'Escape') {
                  setEditingIndex(null);
                }
              }}
              autoFocus
              className="flex-1 rounded border border-sky-500 bg-sky-50/40 px-1.5 py-0.5 text-[11px] text-slate-900 focus:outline-none"
            />
          ) : (
            <p
              onClick={() => startEdit(idx)}
              title={readOnly ? undefined : 'คลิกเพื่อแก้ไขหมายเหตุ'}
              style={{
                fontSize: compact
                  ? 'calc(9.5px * var(--board-font-scale, 1))'
                  : 'calc(11px * var(--board-font-scale, 1))',
              }}
              className={`flex-1 leading-snug text-slate-800 ${
                idx === 0 ? 'font-semibold text-rose-700' : 'text-slate-700'
              } ${
                readOnly
                  ? ''
                  : 'cursor-text rounded px-1 -mx-1 hover:bg-sky-50/80 transition-colors'
              }`}
            >
              {line}
            </p>
          )}
          {!readOnly && editingIndex !== idx && (
            <button
              type="button"
              onClick={() => handleDeleteNote(idx)}
              title="ลบหมายเหตุบรรทัดนี้"
              className="no-print print:hidden opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-all shrink-0"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      ))}

      {!readOnly && (
        <div className="no-print print:hidden pt-0.5">
          {adding ? (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                onBlur={commitAdd}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitAdd();
                  } else if (e.key === 'Escape') {
                    setAdding(false);
                    setNewNote('');
                  }
                }}
                placeholder="พิมพ์หมายเหตุเพิ่มเติม แล้วกด Enter..."
                autoFocus
                className="flex-1 rounded border border-sky-500 bg-sky-50/40 px-2 py-0.5 text-[11px] text-slate-900 focus:outline-none"
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-sky-700 hover:bg-sky-50 px-1.5 py-0.5 rounded transition-colors"
            >
              <Plus className="w-3 h-3" />
              เพิ่มหมายเหตุ
            </button>
          )}
        </div>
      )}
    </div>
  );
}
