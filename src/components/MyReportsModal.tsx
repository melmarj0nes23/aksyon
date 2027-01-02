import React, { useState } from 'react';
import { ChevronRight, Search, X } from 'lucide-react';
import type { CivicReport, Lang } from '../lib/types';
import { getSavedReportRefs } from '../lib/deviceToken';
import { formatRelativeTime, t } from '../lib/i18n';

interface MyReportsModalProps {
  lang: Lang;
  reports: CivicReport[];
  onClose: () => void;
  onOpenReport: (report: CivicReport) => void;
}

export const MyReportsModal: React.FC<MyReportsModalProps> = ({ lang, reports, onClose, onOpenReport }) => {
  const [lookup, setLookup] = useState('');
  const [notFound, setNotFound] = useState(false);
  const saved = getSavedReportRefs();

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const code = lookup.trim().toUpperCase();
    const hit = reports.find((r) => r.ref_code.toUpperCase() === code);
    if (hit) {
      setNotFound(false);
      onOpenReport(hit);
      onClose();
    } else {
      setNotFound(true);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#F6F5F1] sm:bg-black/45 sm:backdrop-blur-[2px] p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-[100dvh] rounded-none sm:h-auto sm:max-w-[440px] sm:max-h-[82dvh] sm:rounded-3xl bg-[#F6F5F1] border-0 sm:border sm:border-[#15171A]/12 sm:shadow-2xl flex flex-col overflow-hidden animate-page-in"
      >
        <div className="shrink-0 flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-4 sm:pt-4 bg-gradient-to-br from-[#C81E28] via-[#B41922] to-[#8F121B] text-white">
          <div>
            <h2 className="font-head font-semibold text-[20px] text-white">{t(lang, 'myReports')}</h2>
            <p className="text-[12.5px] text-white/80">Device-local history · Anonymous tracking</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="press w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:pb-4 space-y-4 overflow-y-auto sheet-scroll">
          <form onSubmit={handleLookup} className="bg-white rounded-2xl border border-[#15171A]/10 p-3.5 space-y-2.5">
            <label className="block text-[12.5px] font-semibold text-[#15171A]">Lookup by AKL- Reference Code</label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#5F5C55] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={lookup}
                  onChange={(e) => {
                    setLookup(e.target.value);
                    setNotFound(false);
                  }}
                  placeholder="AKL-26-1042"
                  className="w-full rounded-xl bg-[#F0EEE8] pl-9 pr-3 py-2 text-[14px] font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#C81E28]/30"
                />
              </div>
              <button
                type="submit"
                className="press px-4 py-2 rounded-xl bg-[#15171A] text-white text-[13.5px] font-semibold cursor-pointer"
              >
                Open
              </button>
            </div>
            {notFound && <p className="text-[12px] text-[#C81E28]">Code not found. Check spelling and retry.</p>}
          </form>

          <div>
            <div className="text-[12px] font-semibold uppercase tracking-wider text-[#5F5C55] mb-2 px-1">
              Submitted on this device
            </div>
            {saved.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#15171A]/10 p-5 text-center text-[13.5px] text-[#5F5C55]">
                No reports submitted from this browser yet. Try looking up{' '}
                <span className="font-mono font-semibold text-[#15171A]">AKL-26-1042</span>.
              </div>
            ) : (
              <div className="space-y-1.5">
                {saved.map((item) => {
                  const found = reports.find((r) => r.ref_code === item.ref_code);
                  return (
                    <button
                      key={item.ref_code}
                      type="button"
                      disabled={!found}
                      onClick={() => {
                        if (found) {
                          onOpenReport(found);
                          onClose();
                        }
                      }}
                      className="press w-full flex items-center justify-between gap-2 bg-white rounded-2xl border border-[#15171A]/10 p-3 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-[11.5px] font-semibold text-[#B45309]">{item.ref_code}</div>
                        <div className="text-[14.5px] font-semibold text-[#15171A] truncate">{item.title}</div>
                        <div className="text-[12px] text-[#5F5C55]">
                          {item.lgu_name} · {formatRelativeTime(item.created_at, lang)}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#5F5C55] shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
