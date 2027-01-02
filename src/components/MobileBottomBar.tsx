import React from 'react';
import { BarChart3, Map as MapIcon, MapPin, Menu, Plus } from 'lucide-react';
import type { Lang } from '../lib/types';

export type MobileTabId = 'near' | 'stats' | 'report' | 'map' | 'more';

interface MobileBottomBarProps {
  lang: Lang;
  activeTab: MobileTabId;
  onSelectNear: () => void;
  onSelectStats: () => void;
  onSelectReport: () => void;
  onSelectMap: () => void;
  onSelectMore: () => void;
}

const LABELS: Record<'near' | 'stats' | 'map' | 'more', Record<Lang, string>> = {
  near: { tl: 'Near you', en: 'Near you', il: 'Asideg', bi: 'Duol nimo' },
  map: { tl: 'Map', en: 'Map', il: 'Mapa', bi: 'Mapa' },
  stats: { tl: 'Stats', en: 'Stats', il: 'Stats', bi: 'Stats' },
  more: { tl: 'More', en: 'More', il: 'More', bi: 'More' },
};

export const MobileBottomBar: React.FC<MobileBottomBarProps> = ({
  lang,
  activeTab,
  onSelectNear,
  onSelectStats,
  onSelectReport,
  onSelectMap,
  onSelectMore,
}) => {
  const renderTab = (
    id: 'near' | 'map' | 'stats' | 'more',
    Icon: React.FC<{ className?: string }>,
    onClick: () => void
  ) => {
    const active = activeTab === id;
    return (
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? 'page' : undefined}
        className={`press relative flex-1 min-h-14 flex flex-col items-center justify-center gap-0.5 pb-0.5 transition-colors duration-200 cursor-pointer ${
          active ? 'text-[#15171A]' : 'text-slate-500 hover:text-[#15171A]'
        }`}
      >
        <Icon className="w-6 h-6 stroke-[2]" />
        <span className="text-xs font-semibold leading-4 max-w-full truncate">
          {LABELS[id][lang]}
        </span>
        <span
          aria-hidden="true"
          className={`absolute bottom-1 w-1 h-1 rounded-full bg-[#C81E28] transition-[opacity,transform] duration-200 ${
            active ? 'opacity-100 scale-100' : 'opacity-0 scale-50'
          }`}
        />
      </button>
    );
  };

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed inset-x-0 bottom-0 z-[60] bg-white/95 backdrop-blur border-t border-slate-100 pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto flex max-w-xl items-end px-4">
        {renderTab('near', MapPin, onSelectNear)}
        {renderTab('map', MapIcon, onSelectMap)}

        <div className="flex-1 flex items-center justify-center">
          <button
            type="button"
            onClick={onSelectReport}
            aria-label="Submit report"
            className="press -mt-5 mb-2 w-14 h-14 rounded-full bg-[#C81E28] hover:bg-[#A91620] text-white flex items-center justify-center ring-4 ring-white shadow-lg shadow-[#C81E28]/35 cursor-pointer"
          >
            <Plus className="w-7 h-7 stroke-[2.2]" />
          </button>
        </div>

        {renderTab('stats', BarChart3, onSelectStats)}
        {renderTab('more', Menu, onSelectMore)}
      </div>
    </nav>
  );
};
