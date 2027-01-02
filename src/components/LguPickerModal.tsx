import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Search, X } from 'lucide-react';
import type { Lgu } from '../lib/types';

interface LguPickerModalProps {
  lgus: Lgu[];
  selectedId: string;
  onSelect: (lgu: Lgu) => void;
  onClose: () => void;
}

export const LguPickerModal: React.FC<LguPickerModalProps> = ({ lgus, selectedId, onSelect, onClose }) => {
  const [query, setQuery] = useState('');

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      // Show active LGUs first when empty so showcase cities appear right at the top
      return [...lgus].sort((a, b) => (a.admin_status === 'active' ? -1 : 1) - (b.admin_status === 'active' ? -1 : 1));
    }
    return lgus.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.province.toLowerCase().includes(q) ||
        l.region.toLowerCase().includes(q)
    );
  }, [lgus, query]);

  const visible = matches.slice(0, 60);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#F6F5F1] sm:bg-black/45 sm:backdrop-blur-[2px] p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-[100dvh] rounded-none sm:h-auto sm:max-w-[460px] sm:max-h-[82dvh] sm:rounded-3xl bg-[#F6F5F1] border-0 sm:border sm:border-[#15171A]/12 sm:shadow-2xl flex flex-col overflow-hidden animate-page-in"
      >
        <div className="shrink-0 flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-4 sm:pt-4 bg-gradient-to-br from-[#C81E28] via-[#B41922] to-[#8F121B] text-white">
          <div>
            <h2 className="font-head font-semibold text-[20px] text-white">Select City / Municipality</h2>
            <p className="text-[12.5px] text-white/80">Nationwide coverage · Claimed &amp; Awaiting LGU Rep</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="press w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 bg-white border-b border-[#15171A]/8">
          <div className="relative">
            <Search className="w-4 h-4 text-[#5F5C55] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Quezon City, Cebu, Davao, Baguio..."
              className="w-full rounded-xl bg-[#F0EEE8] pl-9 pr-3 py-2.5 text-[14.5px] focus:outline-none focus:ring-2 focus:ring-[#C81E28]/30"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto sheet-scroll p-3 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:pb-3 space-y-1.5">
          {visible.map((lgu) => {
            const active = lgu.id === selectedId;
            return (
              <button
                key={lgu.id}
                type="button"
                onClick={() => {
                  onSelect(lgu);
                  onClose();
                }}
                className={`press w-full flex items-center justify-between gap-2 p-3 rounded-2xl border text-left cursor-pointer ${
                  active ? 'bg-white border-[#C81E28] shadow-sm' : 'bg-white border-[#15171A]/8 hover:border-[#15171A]/20'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[15px] text-[#15171A] truncate">{lgu.name}</div>
                  <div className="text-[12.5px] text-[#5F5C55] truncate">
                    {lgu.province} · {lgu.region}
                  </div>
                </div>
                {lgu.admin_status === 'active' ? (
                  <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-[#166534] bg-[#DCFCE7] px-2.5 py-1 rounded-full">
                    <CheckCircle2 className="w-3 h-3" /> Active Rep
                  </span>
                ) : (
                  <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-[#9A3412] bg-[#FFEDD5] px-2.5 py-1 rounded-full">
                    <Clock className="w-3 h-3" /> Awaiting Rep
                  </span>
                )}
              </button>
            );
          })}
          {matches.length > visible.length && (
            <p className="text-center text-[12px] text-[#5F5C55] py-2">
              Showing {visible.length} of {matches.length.toLocaleString()} LGUs — type to search any Philippine city or municipality.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
