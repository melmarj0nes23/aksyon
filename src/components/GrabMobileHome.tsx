import React from 'react';
import {
  ChevronDown,
  Construction,
  Droplets,
  Footprints,
  Globe,
  Lamp,
  MapPin,
  Search,
  SignpostBig,
  Trash2,
  Trees,
  Waves,
  X,
} from 'lucide-react';
import type { CategoryId, CivicReport, Lang, Lgu } from '../lib/types';
import { CATEGORIES } from '../lib/categories';
import { LANG_NAMES, t } from '../lib/i18n';
import { ReportList } from './ReportList';

interface GrabMobileHomeProps {
  lang: Lang;
  activeLgu: Lgu;
  filteredReports: CivicReport[];
  searchQuery: string;
  onSearchChange: (val: string) => void;
  categoryFilter: CategoryId | 'all';
  onCategoryChange: (cat: CategoryId | 'all') => void;
  statusFilter: 'all' | 'open' | 'in_progress' | 'resolved';
  onStatusChange: (status: 'all' | 'open' | 'in_progress' | 'resolved') => void;
  onToggleLang: () => void;
  onOpenPicker: () => void;
  onSelectReport: (report: CivicReport) => void;
  onUpvote: (report: CivicReport, e: React.MouseEvent) => void;
}

const CAT_ICON: Record<CategoryId, React.FC<{ className?: string }>> = {
  garbage: Trash2,
  pothole: Construction,
  streetlight: Lamp,
  drainage: Waves,
  dumping: Droplets,
  signage: SignpostBig,
  sidewalk: Footprints,
  other: Trees,
};

const CAT_SHORT: Record<CategoryId, Record<Lang, string>> = {
  garbage: { tl: 'Basura', en: 'Garbage', il: 'Basura', bi: 'Basura' },
  pothole: { tl: 'Lubak', en: 'Pothole', il: 'Abut', bi: 'Lungag' },
  streetlight: { tl: 'Ilaw', en: 'Lights', il: 'Silaw', bi: 'Suga' },
  drainage: { tl: 'Kanal', en: 'Drainage', il: 'Kanal', bi: 'Kanal' },
  dumping: { tl: 'Tubo', en: 'Water', il: 'Tubo', bi: 'Tubo' },
  signage: { tl: 'Trapiko', en: 'Traffic', il: 'Trapiko', bi: 'Trapiko' },
  sidewalk: { tl: 'Bangketa', en: 'Sidewalk', il: 'Bangketa', bi: 'Sidewalk' },
  other: { tl: 'Iba pa', en: 'Other', il: 'Sabali', bi: 'Uban pa' },
};

export const GrabMobileHome: React.FC<GrabMobileHomeProps> = ({
  lang,
  activeLgu,
  filteredReports,
  searchQuery,
  onSearchChange,
  categoryFilter,
  onCategoryChange,
  statusFilter,
  onStatusChange,
  onToggleLang,
  onOpenPicker,
  onSelectReport,
  onUpvote,
}) => {
  const isTl = lang !== 'en';
  const copy = {
    locationLabel: { tl: 'Lokasyon mo ngayon', en: 'Viewing LGU', il: 'Lokasion mo ita', bi: 'Imong location karon' },
    searchPlaceholder: {
      tl: 'Hanapin ang street o barangay',
      en: 'Search street or barangay',
      il: 'Biroken ti street wenno barangay',
      bi: 'Pangita og street o barangay',
    },
    allLabel: { tl: 'Lahat', en: 'All', il: 'Amin', bi: 'Tanan' },
  };

  return (
    <div className="md:hidden fixed inset-0 z-20 h-[100dvh] bg-[#F6F5F1] flex flex-col overflow-hidden">
      {/* Compact Red LGU Header (utilities live in More to avoid duplication) */}
      <div className="shrink-0 bg-gradient-to-br from-[#C81E28] via-[#B41922] to-[#8F121B] text-white px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-7">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenPicker}
            className="press min-w-0 text-left flex flex-col cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-white/80 uppercase tracking-wider whitespace-nowrap">
                {copy.locationLabel[lang]}
              </span>
              {activeLgu.admin_status === 'active' ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" /> Active
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-white/20 text-white border border-white/25">
                  Inactive
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
              <MapPin className="w-4 h-4 text-[#FFE082] shrink-0" />
              <span className="font-head font-bold text-[21px] leading-tight truncate">{activeLgu.name}</span>
              <ChevronDown className="w-4 h-4 text-white/85 shrink-0" />
            </div>
          </button>

          <button
            type="button"
            onClick={onToggleLang}
            aria-label="Switch language"
            className="press shrink-0 h-9 px-3 rounded-full bg-white/15 border border-white/20 flex items-center gap-1.5 text-[12px] font-semibold text-white cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{LANG_NAMES[lang].short}</span>
          </button>
        </div>
      </div>

      {/* Overlapping Search Bar */}
      <div className="shrink-0 px-4 -mt-5 relative z-10">
        <div className="flex items-center gap-2 bg-white rounded-2xl shadow-[0_8px_22px_rgba(21,23,26,0.09)] border border-[#15171A]/8 pl-3.5 pr-2 py-2">
          <Search className="w-4 h-4 text-[#C81E28] shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={copy.searchPlaceholder[lang]}
            className="flex-1 min-w-0 bg-transparent text-[14.5px] text-[#15171A] placeholder:text-[#5F5C55]/75 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="p-1.5 rounded-xl bg-[#F0EEE8] text-[#5F5C55] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Slim Horizontal Category Quick Chips */}
      <div className="shrink-0 pt-2.5 px-4 flex gap-1.5 overflow-x-auto overscroll-x-contain no-scrollbar">
        <button
          type="button"
          onClick={() => onCategoryChange('all')}
          className={`press shrink-0 px-3 py-1.5 rounded-full text-[12px] font-semibold border transition-colors cursor-pointer ${
            categoryFilter === 'all'
              ? 'bg-[#15171A] text-white border-[#15171A]'
              : 'bg-white text-[#5F5C55] border-[#15171A]/10'
          }`}
        >
          {copy.allLabel[lang]}
        </button>
        {CATEGORIES.map((cat) => {
          const Icon = CAT_ICON[cat.id];
          const active = categoryFilter === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onCategoryChange(active ? 'all' : cat.id)}
              className={`press shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#C81E28] text-white border-[#C81E28]'
                  : 'bg-white text-[#15171A] border-[#15171A]/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{CAT_SHORT[cat.id][lang]}</span>
            </button>
          );
        })}
      </div>

      {/* Underline Status Tabs */}
      <div className="shrink-0 grid grid-cols-4 border-b border-[#15171A]/10 bg-[#F6F5F1] px-2 pt-1.5">
        {(
          [
            ['all', t(lang, 'all')],
            ['open', t(lang, 'open')],
            ['in_progress', t(lang, 'inProgress')],
            ['resolved', t(lang, 'resolved')],
          ] as const
        ).map(([key, label]) => {
          const active = statusFilter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onStatusChange(key)}
              className={`relative py-2.5 text-[12.5px] text-center transition-colors cursor-pointer whitespace-nowrap ${
                active ? 'font-bold text-[#C81E28]' : 'font-medium text-[#5F5C55]'
              }`}
            >
              {label}
              {active && (
                <span className="absolute bottom-0 left-3 right-3 h-[2.5px] rounded-full bg-[#C81E28]" />
              )}
            </button>
          );
        })}
      </div>

      {/* Live LGU Report Feed (immediately visible) */}
      <div className="flex-1 overflow-y-auto sheet-scroll p-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between mb-2.5 px-0.5">
          <span className="text-[12px] font-semibold text-[#5F5C55]">
            <span className="tabular text-[#15171A]">{filteredReports.length}</span> {t(lang, 'reportsCount')}
          </span>
          {(categoryFilter !== 'all' || statusFilter !== 'all' || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                onCategoryChange('all');
                onStatusChange('all');
                onSearchChange('');
              }}
              className="text-[12px] font-semibold text-[#C81E28] cursor-pointer"
            >
              {isTl ? 'I-clear ang filter' : 'Clear filters'}
            </button>
          )}
        </div>
        <ReportList
          reports={filteredReports}
          selectedId={null}
          lang={lang}
          onSelect={onSelectReport}
          onUpvote={onUpvote}
        />
      </div>
    </div>
  );
};
