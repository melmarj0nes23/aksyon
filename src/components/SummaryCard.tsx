import React from 'react';
import { AlertCircle, ChevronRight } from 'lucide-react';
import type { CivicReport, Lang, Lgu } from '../lib/types';
import { t } from '../lib/i18n';

interface SummaryCardProps {
  lgu: Lgu;
  reports: CivicReport[];
  lang: Lang;
  onChangeLgu: () => void;
  onOpenProgress: () => void;
}

export const SummaryCard: React.FC<SummaryCardProps> = ({
  lgu,
  reports,
  lang,
  onOpenProgress,
}) => {
  const total = reports.length;
  const resolved = reports.filter((r) => r.official_status === 'resolved').length;
  const inProgress = reports.filter((r) => r.official_status === 'in_progress' || r.official_status === 'assigned').length;
  const open = reports.filter((r) => r.official_status === 'submitted' || r.official_status === 'awaiting_lgu_rep').length;

  const pctResolved = total > 0 ? Math.round((resolved / total) * 100) : 0;
  const pctInProgress = total > 0 ? Math.round((inProgress / total) * 100) : 0;
  const pctOpen = total > 0 ? Math.max(0, 100 - pctResolved - pctInProgress) : 0;
  const totalUpvotes = reports.reduce((acc, r) => acc + r.upvote_count, 0);

  return (
    <div className="bg-white rounded-2xl border border-[#15171A]/10 p-4 shadow-[0_2px_10px_rgba(17,20,24,0.03)]">
      {lgu.admin_status !== 'active' && (
        <div className="flex items-start gap-2 text-[12.5px] text-[#9A3412] bg-[#FFEDD5]/85 border border-[#EA580C]/20 rounded-xl px-3 py-2 mb-3">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">{t(lang, 'awaitingRepBadge')}</span>
            <p className="text-[12px] leading-snug opacity-90 mt-0.5">{t(lang, 'awaitingRepDesc')}</p>
          </div>
        </div>
      )}

      <div className="flex items-end justify-between gap-2 mb-2.5">
        <div>
          <div className="font-head font-bold tabular text-[36px] leading-none text-[#15171A] tracking-tight">
            {total}
            <span className="text-[15px] font-medium font-sans text-[#5F5C55] ml-1.5">
              {t(lang, 'reportsCount')}
            </span>
          </div>
          <p className="text-[13px] text-[#5F5C55] mt-1 tabular">
            {totalUpvotes.toLocaleString()} citizen upvotes · {lgu.response_sla_hours}h target SLA
          </p>
        </div>
        <div className="text-right">
          <div className="font-head font-bold tabular text-[26px] leading-none text-[#166534]">{pctResolved}%</div>
          <div className="text-[12px] text-[#5F5C55] mt-0.5">{t(lang, 'resolutionRate')}</div>
        </div>
      </div>

      <div className="w-full h-2 rounded-full bg-[#F0EEE8] overflow-hidden flex gap-0.5 mb-2.5">
        {pctResolved > 0 && <div className="h-full bg-[#16A34A]" style={{ width: `${pctResolved}%` }} />}
        {pctInProgress > 0 && <div className="h-full bg-[#F59E0B]" style={{ width: `${pctInProgress}%` }} />}
        {pctOpen > 0 && <div className="h-full bg-[#C81E28]" style={{ width: `${pctOpen}%` }} />}
      </div>

      <button
        type="button"
        onClick={onOpenProgress}
        className="press w-full flex items-center justify-between pt-2 border-t border-[#15171A]/8 text-[12.5px] text-[#5F5C55] hover:text-[#15171A] cursor-pointer"
      >
        <div className="flex items-center gap-3 tabular">
          <span className="flex items-center gap-1">
            <i className="w-2 h-2 rounded-full bg-[#C81E28] inline-block" /> {open}
          </span>
          <span className="flex items-center gap-1">
            <i className="w-2 h-2 rounded-full bg-[#F59E0B] inline-block" /> {inProgress}
          </span>
          <span className="flex items-center gap-1">
            <i className="w-2 h-2 rounded-full bg-[#16A34A] inline-block" /> {resolved}
          </span>
        </div>
        <span className="flex items-center gap-0.5 font-semibold text-[#15171A]">
          {t(lang, 'ourProgress')} <ChevronRight className="w-3.5 h-3.5" />
        </span>
      </button>
    </div>
  );
};
