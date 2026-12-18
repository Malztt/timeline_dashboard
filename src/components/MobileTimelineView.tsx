'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
} from 'lucide-react';
import {
  ITEM_TYPE_STYLES,
  type BoardSettings,
  type ProjectWithItems,
  type TimelineItem,
} from '@/types/timeline';
import { renderRichText } from '@/lib/rich-text';
import { getCardVisualStyle, getContrastTextColor, getSwimlaneTint } from './ui-utils';

interface MobileTimelineViewProps {
  board: BoardSettings;
  filteredProjects: Array<{
    project: ProjectWithItems;
    visibleItems: TimelineItem[];
  }>;
  allProjects: ProjectWithItems[];
}

export function MobileTimelineView({
  board,
  filteredProjects,
  allProjects,
}: MobileTimelineViewProps) {
  const [selectedMonth, setSelectedMonth] = useState<number | 'all'>('all');
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const monthCount = Math.max(1, board.months.length);

  const monthLabel = (m: number): string => {
    const idx = Math.min(monthCount, Math.max(1, m)) - 1;
    return board.months[idx] ?? `เดือน ${m}`;
  };

  const { monthCounts, totalVisible } = useMemo(() => {
    const counts = new Array<number>(monthCount + 1).fill(0);
    let total = 0;
    for (const { visibleItems } of filteredProjects) {
      total += visibleItems.length;
      for (const item of visibleItems) {
        const s = Math.min(monthCount, Math.max(1, item.startMonth));
        const e = Math.min(monthCount, Math.max(s, item.endMonth));
        for (let m = s; m <= e; m++) {
          counts[m] += 1;
        }
      }
    }
    return { monthCounts: counts, totalVisible: total };
  }, [filteredProjects, monthCount]);

  const allCollapsed =
    filteredProjects.length > 0 &&
    filteredProjects.every(({ project }) => Boolean(collapsedIds[project.id]));

  const toggleProject = (projectId: string) => {
    setCollapsedIds((prev) => ({
      ...prev,
      [projectId]: !prev[projectId],
    }));
  };

  const toggleAllProjects = () => {
    if (allCollapsed) {
      setCollapsedIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const { project } of filteredProjects) {
        next[project.id] = true;
      }
      setCollapsedIds(next);
    }
  };

  return (
    <div className="ui-chrome-font w-full max-w-full overflow-x-hidden px-1.5 pb-10 space-y-3.5">
      {/* Hero Header Card */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-sky-950 text-white p-4 shadow-md border border-slate-700/60">
        {board.title.trim() && (
          <h1 className="text-sm font-bold leading-snug whitespace-pre-line">
            {board.title}
          </h1>
        )}
        <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-slate-300">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-white/10 px-2.5 py-0.5 font-semibold text-white">
              {filteredProjects.length} โครงการ
            </span>
            <span className="inline-flex items-center rounded-full bg-sky-500/20 px-2.5 py-0.5 font-semibold text-sky-200">
              {totalVisible} กิจกรรม
            </span>
          </div>

          {filteredProjects.length > 1 && (
            <button
              type="button"
              onClick={toggleAllProjects}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors"
            >
              {allCollapsed ? (
                <>
                  <ChevronsUpDown className="w-3.5 h-3.5" />
                  ขยายทั้งหมด
                </>
              ) : (
                <>
                  <ChevronsDownUp className="w-3.5 h-3.5" />
                  ย่อทั้งหมด
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Horizontal Month Filter Strip (clean hidden scrollbar) */}
      <div className="w-full max-w-full flex items-center gap-1.5 overflow-x-auto pb-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
        <button
          type="button"
          onClick={() => setSelectedMonth('all')}
          className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
            selectedMonth === 'all'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white text-slate-700 border border-slate-200 hover:border-slate-300'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          ทุกเดือน
        </button>
        {board.months.map((label, idx) => {
          const m = idx + 1;
          const active = selectedMonth === m;
          const cnt = monthCounts[m] ?? 0;
          return (
            <button
              key={`${label}-${m}`}
              type="button"
              onClick={() => setSelectedMonth(m)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all ${
                active
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'bg-white text-slate-700 border border-slate-200 hover:border-sky-300'
              }`}
            >
              <span>{label}</span>
              {cnt > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                    active
                      ? 'bg-white/25 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {cnt}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Project Accordion Timeline Cards (Read-only on Mobile) */}
      {filteredProjects.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-12 px-4 text-center text-sm text-slate-500 shadow-xs">
          ไม่พบโครงการหรือกิจกรรมที่ตรงกับเงื่อนไขการค้นหา
        </div>
      ) : (
        filteredProjects.map(({ project, visibleItems }) => {
          const realIndex = allProjects.findIndex((p) => p.id === project.id);
          const headerText = getContrastTextColor(project.color);
          const softTint = getSwimlaneTint(project.color, 0.82);
          const isCollapsed = Boolean(collapsedIds[project.id]);

          const monthFiltered = visibleItems
            .filter((item) => {
              if (selectedMonth === 'all') return true;
              return (
                selectedMonth >= item.startMonth &&
                selectedMonth <= item.endMonth
              );
            })
            .sort((a, b) => {
              if (a.startMonth !== b.startMonth) {
                return a.startMonth - b.startMonth;
              }
              return a.sortOrder - b.sortOrder;
            });

          return (
            <section
              key={project.id}
              className="rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/90 overflow-hidden"
            >
              {/* Colored Accent Header (Tap to Expand / Collapse) */}
              <button
                type="button"
                onClick={() => toggleProject(project.id)}
                className="w-full text-left px-4 py-3.5 select-none flex items-start justify-between gap-2.5"
                style={{
                  background: `linear-gradient(135deg, ${project.color} 0%, ${project.color}ee 100%)`,
                  color: headerText,
                }}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center rounded-full bg-black/15 px-2 py-0.5 text-[10px] font-bold tracking-wide">
                      #{realIndex + 1}
                    </span>
                    <span className="text-[11px] font-semibold opacity-90">
                      {monthFiltered.length} กิจกรรม
                      {selectedMonth !== 'all'
                        ? ` · ${monthLabel(selectedMonth)}`
                        : ''}
                    </span>
                  </div>
                  <div className="text-sm font-bold whitespace-pre-line leading-snug mt-1">
                    {renderRichText(project.title)}
                  </div>
                </div>

                <span className="p-1.5 rounded-xl bg-black/15 shrink-0 mt-0.5">
                  <ChevronDown
                    className={`w-4 h-4 transition-transform duration-200 ${
                      isCollapsed ? '-rotate-90' : ''
                    }`}
                  />
                </span>
              </button>

              {/* Vertical Timeline Body */}
              {!isCollapsed && (
                <div
                  className="p-3.5"
                  style={{ backgroundColor: softTint }}
                >
                  {monthFiltered.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300/80 bg-white/80 py-5 text-center text-xs text-slate-400">
                      ยังไม่มีกิจกรรม
                      {selectedMonth !== 'all'
                        ? `ในเดือน ${monthLabel(selectedMonth)}`
                        : ''}
                    </div>
                  ) : (
                    <div className="relative pl-5 space-y-2.5">
                      {/* Vertical Timeline Rail */}
                      <div
                        aria-hidden="true"
                        className="absolute left-[7px] top-3 bottom-3 w-[2px] rounded-full opacity-45"
                        style={{ backgroundColor: project.color }}
                      />

                      {monthFiltered.map((item) => {
                        const style = getCardVisualStyle(item);
                        const isSpanning = item.endMonth > item.startMonth;
                        const isMeeting = item.type === 'meeting';

                        return (
                          <div key={item.id} className="relative">
                            {/* Timeline Node Dot */}
                            <span
                              aria-hidden="true"
                              className={`absolute -left-5 top-3.5 rounded-full ring-2 ring-white shadow-2xs ${
                                isSpanning
                                  ? 'w-3.5 h-3.5 -ml-[2px]'
                                  : 'w-2.5 h-2.5 ml-[1px]'
                              }`}
                              style={{
                                backgroundColor: isMeeting
                                  ? '#EA580C'
                                  : project.color,
                              }}
                            />

                            {/* Read-only Activity Card */}
                            <div
                              style={{
                                backgroundColor: style.bg,
                                borderColor: style.border,
                                color: style.text,
                                borderWidth: `${Math.max(1, style.borderWidth)}px`,
                                borderStyle: 'solid',
                              }}
                              className="rounded-xl px-3.5 py-2.5 shadow-2xs space-y-1"
                            >
                              {/* Top Meta Row: Month Pill + Type Pill */}
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold"
                                  style={{
                                    backgroundColor: isMeeting
                                      ? 'rgba(154,52,18,0.12)'
                                      : 'rgba(15,23,42,0.08)',
                                  }}
                                >
                                  {monthLabel(item.startMonth)}
                                  {isSpanning && (
                                    <>
                                      <ArrowRight className="w-3 h-3 opacity-70" />
                                      {monthLabel(item.endMonth)}
                                    </>
                                  )}
                                </span>

                                {isMeeting && (
                                  <span className="inline-flex items-center rounded-md bg-amber-900/15 px-1.5 py-0.5 text-[10px] font-bold">
                                    {ITEM_TYPE_STYLES.meeting.label}
                                  </span>
                                )}
                                {isSpanning && !isMeeting && (
                                  <span className="inline-flex items-center rounded-md bg-sky-600/10 text-sky-800 px-1.5 py-0.5 text-[10px] font-bold">
                                    ข้าม {item.endMonth - item.startMonth + 1} เดือน
                                  </span>
                                )}
                              </div>

                              {/* Date & Title */}
                              {item.dateLabel && (
                                <div className="text-xs font-extrabold tracking-tight">
                                  {renderRichText(item.dateLabel)}
                                </div>
                              )}
                              {item.title && (
                                <div className="text-[13px] whitespace-pre-line break-words leading-snug opacity-95">
                                  {renderRichText(item.title)}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
