import React, { useMemo, useState } from 'react';
import { ArrowLeft, Award, BarChart3, CheckCircle2, Clock, Search, X } from 'lucide-react';
import type { CivicReport, Lang, Lgu } from '../lib/types';
import { CATEGORIES, getCategoryLabel } from '../lib/categories';

interface StatsModalProps {
  lang: Lang;
  lgus: Lgu[];
  reports: CivicReport[];
  initialTab?: 'overview' | 'coverage';
  onBackToMenu: () => void;
  onClose: () => void;
  onSelectLgu: (lgu: Lgu) => void;
}

export const StatsModal: React.FC<StatsModalProps> = ({
  lang,
  lgus,
  reports,
  initialTab = 'overview',
  onBackToMenu,
  onClose,
  onSelectLgu,
}) => {
  const pick = (m: Record<Lang, string>) => m[lang];
  const [subTab, setSubTab] = useState<'overview' | 'coverage'>(initialTab);
  const [lguQuery, setLguQuery] = useState('');

  const stats = useMemo(() => {
    const activeLgus = lgus.filter((l) => l.admin_status === 'active').length;
    const total = reports.length;
    const resolved = reports.filter((r) => r.official_status === 'resolved').length;
    const inProgress = reports.filter((r) => r.official_status === 'in_progress' || r.official_status === 'assigned').length;
    const open = reports.filter((r) => r.official_status === 'submitted' || r.official_status === 'awaiting_lgu_rep').length;
    const resolutionRate = total > 0 ? Math.round((resolved / total) * 100) : 0;

    // Top resolving LGUs
    const byLgu = new Map<string, { lgu: Lgu; total: number; resolved: number }>();
    for (const r of reports) {
      const lgu = lgus.find((l) => l.id === r.lgu_id);
      if (!lgu) continue;
      const entry = byLgu.get(r.lgu_id) || { lgu, total: 0, resolved: 0 };
      entry.total += 1;
      if (r.official_status === 'resolved') entry.resolved += 1;
      byLgu.set(r.lgu_id, entry);
    }
    const topLgus = Array.from(byLgu.values())
      .sort((a, b) => b.resolved - a.resolved || b.total - a.total)
      .slice(0, 6);

    const activeList = lgus.filter((l) => l.admin_status === 'active');
    const awaitingList = lgus.filter((l) => l.admin_status !== 'active');

    // Category breakdown
    const byCat = CATEGORIES.map((cat) => {
      const count = reports.filter((r) => r.category_id === cat.id).length;
      return {
        cat,
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0,
      };
    }).sort((a, b) => b.count - a.count);

    return { activeLgus, total, resolved, inProgress, open, resolutionRate, topLgus, byCat, activeList, awaitingList };
  }, [lgus, reports]);

  const filteredCoverage = useMemo(() => {
    const q = lguQuery.trim().toLowerCase();
    const sorted = [...lgus].sort(
      (a, b) => (a.admin_status === 'active' ? -1 : 1) - (b.admin_status === 'active' ? -1 : 1) || a.name.localeCompare(b.name)
    );
    if (!q) return sorted.slice(0, 60);
    return sorted
      .filter((l) => l.name.toLowerCase().includes(q) || l.province.toLowerCase().includes(q) || l.region.toLowerCase().includes(q))
      .slice(0, 60);
  }, [lgus, lguQuery]);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#F6F5F1] sm:bg-black/45 sm:backdrop-blur-[2px] p-0 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Transparency Stats"
        onClick={(e) => e.stopPropagation()}
        className="w-full h-[100dvh] rounded-none sm:h-auto sm:max-w-[680px] sm:max-h-[92dvh] sm:rounded-3xl bg-[#F6F5F1] border-0 sm:border sm:border-[#15171A]/12 sm:shadow-2xl flex flex-col overflow-hidden animate-page-in"
      >
        {/* Header */}
        <div className="shrink-0 bg-gradient-to-br from-[#C81E28] via-[#B41922] to-[#8F121B] text-white">
          <div className="flex items-start justify-between gap-3 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-4 sm:pt-4">
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={onBackToMenu}
                aria-label="Back to menu"
                className="hidden sm:flex press shrink-0 mt-0.5 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 items-center justify-center text-white cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h2 className="font-head font-bold text-[21px] leading-tight text-white">
                  {pick({
                    tl: 'Transparency Stats',
                    en: 'Transparency Stats',
                    il: 'Transparency Stats',
                    bi: 'Transparency Stats',
                  })}
                </h2>
                <p className="text-[13px] text-white/80 mt-0.5">
                  {pick({
                    tl: 'Open data sa performance ng mga LGU sa buong Pilipinas',
                    en: 'Open nationwide civic reporting & LGU resolution data',
                    il: 'Open data iti performance dagiti LGU iti Pilipinas',
                    bi: 'Open data sa performance sa mga LGU sa tibuok Pilipinas',
                  })}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="hidden sm:flex press shrink-0 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 items-center justify-center text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Unified Stats / Coverage Sub-tabs */}
          <div className="grid grid-cols-2 border-t border-white/15 bg-black/10 px-2">
            {(
              [
                ['overview', pick({ tl: 'Overview', en: 'Overview', il: 'Overview', bi: 'Overview' })],
                [
                  'coverage',
                  pick({
                    tl: `LGU Coverage (${stats.activeLgus}/${lgus.length})`,
                    en: `LGU Coverage (${stats.activeLgus}/${lgus.length})`,
                    il: `LGU Coverage (${stats.activeLgus}/${lgus.length})`,
                    bi: `LGU Coverage (${stats.activeLgus}/${lgus.length})`,
                  }),
                ],
              ] as const
            ).map(([key, label]) => {
              const active = subTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSubTab(key)}
                  className={`relative py-2.5 text-[13px] text-center transition-colors cursor-pointer ${
                    active ? 'font-bold text-white' : 'font-medium text-white/75 hover:text-white'
                  }`}
                >
                  {label}
                  {active && (
                    <span className="absolute bottom-0 left-6 right-6 h-[2.5px] rounded-full bg-white" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto sheet-scroll p-5 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:pb-5 space-y-4">
          {subTab === 'coverage' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-white rounded-2xl border border-[#15171A]/10 p-3.5 text-center">
                  <div className="font-head font-bold tabular text-[26px] text-[#166534]">{stats.activeList.length}</div>
                  <div className="text-[12px] text-[#5F5C55]">
                    {pick({ tl: 'Active LGU Reps', en: 'Active LGU Reps', il: 'Active LGU Reps', bi: 'Active LGU Reps' })}
                  </div>
                </div>
                <div className="bg-white rounded-2xl border border-[#15171A]/10 p-3.5 text-center">
                  <div className="font-head font-bold tabular text-[26px] text-[#9A3412]">{stats.awaitingList.length}</div>
                  <div className="text-[12px] text-[#5F5C55]">
                    {pick({ tl: 'Naghihintay ng Rep', en: 'Awaiting Rep', il: 'Ur-urayen ti Rep', bi: 'Naghuwat og Rep' })}
                  </div>
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-[#5F5C55] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={lguQuery}
                  onChange={(e) => setLguQuery(e.target.value)}
                  placeholder={pick({
                    tl: 'Hanapin ang lungsod o bayan...',
                    en: 'Search city or municipality...',
                    il: 'Biroken ti siudad wenno ili...',
                    bi: 'Pangita og syudad o lungsod...',
                  })}
                  className="w-full rounded-xl bg-white border border-[#15171A]/10 pl-9 pr-3 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-[#C81E28]/25"
                />
              </div>

              <div className="space-y-1.5">
                {filteredCoverage.map((lgu) => (
                  <button
                    key={lgu.id}
                    type="button"
                    onClick={() => {
                      onSelectLgu(lgu);
                      onClose();
                    }}
                    className="press w-full flex items-center justify-between gap-2 p-3 rounded-2xl bg-white border border-[#15171A]/8 hover:border-[#C81E28]/35 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[14.5px] text-[#15171A] truncate">{lgu.name}</div>
                      <div className="text-[12px] text-[#5F5C55] truncate">
                        {lgu.province} · {lgu.region}
                      </div>
                    </div>
                    {lgu.admin_status === 'active' ? (
                      <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-[#166534] bg-[#DCFCE7] px-2.5 py-0.5 rounded-full">
                        <CheckCircle2 className="w-3 h-3" /> Active
                      </span>
                    ) : (
                      <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-[#9A3412] bg-[#FFEDD5] px-2.5 py-0.5 rounded-full">
                        <Clock className="w-3 h-3" /> Awaiting
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          ) : (
          <>
          {/* KPI Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-white rounded-2xl border border-[#15171A]/10 p-3.5 text-center">
              <div className="font-head font-bold tabular text-[26px] text-[#15171A]">{stats.total}</div>
              <div className="text-[12px] text-[#5F5C55]">
                {pick({ tl: 'Total Reports', en: 'Total Reports', il: 'Amin a Report', bi: 'Tanang Report' })}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-[#15171A]/10 p-3.5 text-center">
              <div className="font-head font-bold tabular text-[26px] text-[#166534]">{stats.resolutionRate}%</div>
              <div className="text-[12px] text-[#5F5C55]">
                {pick({ tl: 'Resolution Rate', en: 'Resolution Rate', il: 'Resolution Rate', bi: 'Resolution Rate' })}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-[#15171A]/10 p-3.5 text-center">
              <div className="font-head font-bold tabular text-[26px] text-[#075985]">{stats.inProgress}</div>
              <div className="text-[12px] text-[#5F5C55]">
                {pick({ tl: 'Inaaksyunan', en: 'In Progress', il: 'Matartarimaan', bi: 'Giatiman' })}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-[#15171A]/10 p-3.5 text-center">
              <div className="font-head font-bold tabular text-[26px] text-[#C81E28]">
                {stats.activeLgus}/{lgus.length}
              </div>
              <div className="text-[12px] text-[#5F5C55]">
                {pick({ tl: 'Active LGUs', en: 'Active LGUs', il: 'Active LGUs', bi: 'Active LGUs' })}
              </div>
            </div>
          </div>

          {/* Status Breakdown Bar */}
          <div className="bg-white rounded-2xl border border-[#15171A]/10 p-4 space-y-2.5">
            <div className="flex items-center gap-2 font-semibold text-[14.5px] text-[#15171A]">
              <BarChart3 className="w-4 h-4 text-[#C81E28]" />
              <span>
                {pick({
                  tl: 'Breakdown ayon sa Status',
                  en: 'Status Breakdown',
                  il: 'Status Breakdown',
                  bi: 'Status Breakdown',
                })}
              </span>
            </div>
            <div className="h-3.5 rounded-full overflow-hidden flex bg-[#F0EEE8]">
              {stats.total > 0 && (
                <>
                  <div
                    style={{ width: `${(stats.resolved / stats.total) * 100}%` }}
                    className="bg-[#16A34A]"
                    title={`Resolved: ${stats.resolved}`}
                  />
                  <div
                    style={{ width: `${(stats.inProgress / stats.total) * 100}%` }}
                    className="bg-[#0284C7]"
                    title={`In Progress: ${stats.inProgress}`}
                  />
                  <div
                    style={{ width: `${(stats.open / stats.total) * 100}%` }}
                    className="bg-[#C81E28]"
                    title={`Open: ${stats.open}`}
                  />
                </>
              )}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[#5F5C55]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" />
                {pick({ tl: 'Naayos', en: 'Resolved', il: 'Nasimpa', bi: 'Naayo' })}: <strong className="tabular text-[#15171A]">{stats.resolved}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0284C7]" />
                {pick({ tl: 'Inaaksyunan', en: 'In Progress', il: 'Matartarimaan', bi: 'Giatiman' })}: <strong className="tabular text-[#15171A]">{stats.inProgress}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#C81E28]" />
                Open: <strong className="tabular text-[#15171A]">{stats.open}</strong>
              </span>
            </div>
          </div>

          {/* Category Breakdown */}
          <div className="bg-white rounded-2xl border border-[#15171A]/10 p-4 space-y-3">
            <h3 className="font-semibold text-[14.5px] text-[#15171A]">
              {pick({
                tl: 'Mga Pinaka-nirereport na Isyu',
                en: 'Most Reported Categories',
                il: 'Kaaduan a Mai-report',
                bi: 'Kasagarang Gi-report',
              })}
            </h3>
            <div className="space-y-2.5">
              {stats.byCat.map(({ cat, count, pct }) => (
                <div key={cat.id} className="space-y-1">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="font-medium text-[#15171A]">{getCategoryLabel(cat.id, lang)}</span>
                    <span className="text-[#5F5C55] tabular">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#F0EEE8] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: cat.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Top Resolving LGUs */}
          <div className="bg-white rounded-2xl border border-[#15171A]/10 overflow-hidden">
            <div className="flex items-center gap-2 px-4 py-3 border-b border-[#15171A]/8 font-semibold text-[14.5px] text-[#15171A]">
              <Award className="w-4 h-4 text-[#B45309]" />
              <span>
                {pick({
                  tl: 'Pinakamabilis Mag-ayos',
                  en: 'Top Resolving LGUs',
                  il: 'Kapardasan a Mangsimpa',
                  bi: 'Pinakapaspas Mo-ayo',
                })}
              </span>
            </div>
            {stats.topLgus.length === 0 ? (
              <p className="p-4 text-[13.5px] text-[#5F5C55]">
                {pick({
                  tl: 'Wala pang sapat na report data sa ngayon.',
                  en: 'Not enough report data yet.',
                  il: 'Awan pay umdas a data ita.',
                  bi: 'Wala pay igo nga data karon.',
                })}
              </p>
            ) : (
              <div className="divide-y divide-[#15171A]/8">
                {stats.topLgus.map(({ lgu, total, resolved }) => {
                  const pct = total > 0 ? Math.round((resolved / total) * 100) : 0;
                  return (
                    <button
                      key={lgu.id}
                      type="button"
                      onClick={() => {
                        onSelectLgu(lgu);
                        onClose();
                      }}
                      className="press w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#F6F5F1] cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[14px] text-[#15171A] truncate">{lgu.name}</div>
                        <div className="text-[12px] text-[#5F5C55]">
                          {lgu.province} · {resolved}/{total}{' '}
                          {pick({ tl: 'naayos', en: 'resolved', il: 'nasimpa', bi: 'naayo' })}
                        </div>
                      </div>
                      <span className="shrink-0 inline-flex items-center gap-1 text-[11.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] tabular">
                        {lgu.admin_status === 'active' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {pct}%
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          </>
          )}
        </div>
      </div>
    </div>
  );
};
