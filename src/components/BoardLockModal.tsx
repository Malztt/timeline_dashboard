'use client';

import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, Lock, LockOpen, X } from 'lucide-react';

interface BoardLockModalProps {
  open: boolean;
  boardName: string;
  isLocked: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (action: 'lock' | 'unlock', passcode: string) => Promise<string | null>;
}

export function BoardLockModal({
  open,
  boardName,
  isLocked,
  busy,
  onClose,
  onSubmit,
}: BoardLockModalProps) {
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPasscode('');
    setConfirmPasscode('');
    setShowPasscode(false);
    setError(null);
  }, [open, isLocked]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const trimmed = passcode.trim();
    if (trimmed.length < 4 || trimmed.length > 32) {
      setError('กรุณากรอกรหัสผ่านความยาว 4–32 ตัวอักษร');
      return;
    }
    if (!isLocked && trimmed !== confirmPasscode.trim()) {
      setError('รหัสผ่านทั้ง 2 ช่องไม่ตรงกัน');
      return;
    }
    setError(null);
    const errMsg = await onSubmit(isLocked ? 'unlock' : 'lock', trimmed);
    if (errMsg) {
      setError(errMsg);
    }
  };

  return (
    <div
      className="ui-chrome-font fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4 no-print print:hidden"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="board-lock-modal-title"
        className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between px-5 py-4 border-b ${
            isLocked
              ? 'bg-amber-50 border-amber-200'
              : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`rounded-lg p-2 shrink-0 ${
                isLocked
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-sky-100 text-sky-700'
              }`}
            >
              {isLocked ? (
                <Lock className="w-5 h-5" />
              ) : (
                <LockOpen className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="board-lock-modal-title"
                className="text-base font-bold text-slate-900 truncate"
              >
                {isLocked ? 'ปลดล็อกแท็บนี้' : 'ตั้งรหัสล็อกแท็บนี้'}
              </h2>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                แท็บ: {boardName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="ปิดหน้าต่าง"
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200/80 hover:text-slate-800 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-sm text-slate-600 leading-relaxed">
            {isLocked
              ? 'กรอกรหัสผ่านที่ตั้งไว้เพื่อปลดล็อกให้กลับมาแก้ไข เพิ่ม ลบ หรือย้ายกิจกรรมในแท็บนี้ได้'
              : 'เมื่อล็อกแล้ว ผู้อื่นจะสามารถดู ค้นหา พรีวิว ส่งออก Excel/PDF และพิมพ์ได้เท่านั้น แต่จะไม่สามารถแก้ไขหรือลบข้อมูลในแท็บนี้ได้'}
          </p>

          {/* Passcode Input */}
          <div>
            <label
              htmlFor="board-lock-passcode"
              className="block text-sm font-semibold text-slate-700 mb-1.5"
            >
              {isLocked ? 'รหัสผ่านเพื่อปลดล็อก' : 'ตั้งรหัสผ่าน (4–32 ตัวอักษร)'}
            </label>
            <div className="relative">
              <input
                id="board-lock-passcode"
                type={showPasscode ? 'text' : 'password'}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="กรอกรหัสผ่าน..."
                autoFocus
                autoComplete="off"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
              <button
                type="button"
                onClick={() => setShowPasscode((prev) => !prev)}
                tabIndex={-1}
                aria-label={showPasscode ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              >
                {showPasscode ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {/* Confirm Passcode (Lock mode only) */}
          {!isLocked && (
            <div>
              <label
                htmlFor="board-lock-confirm"
                className="block text-sm font-semibold text-slate-700 mb-1.5"
              >
                ยืนยันรหัสผ่านอีกครั้ง
              </label>
              <input
                id="board-lock-confirm"
                type={showPasscode ? 'text' : 'password'}
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                placeholder="กรอกรหัสผ่านอีกครั้ง..."
                autoComplete="off"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm font-medium text-rose-700">
              {error}
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700 transition-colors"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={busy}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg disabled:opacity-60 text-sm font-semibold text-white shadow-sm transition-colors ${
                isLocked
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-sky-600 hover:bg-sky-700'
              }`}
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isLocked ? (
                <LockOpen className="w-4 h-4" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
              {busy
                ? 'กำลังดำเนินการ...'
                : isLocked
                  ? 'ปลดล็อกแท็บ'
                  : 'ตั้งรหัสล็อกแท็บ'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
