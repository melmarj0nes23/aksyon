import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { ChevronDown, Globe, MapPin, Menu, Plus, Search, X } from 'lucide-react';
import type { CategoryId, CivicReport, Lang, Lgu, PollVote } from './lib/types';
import { CATEGORIES, getCategoryLabel } from './lib/categories';
import { LANG_NAMES, nextLang, t } from './lib/i18n';
import { fetchApproximateLocation, fetchLgus, fetchReports, submitPollVote, toggleUpvote } from './lib/api';
import { findNearestLgu, SEED_LGUS } from './lib/seedData';
import { reverseGeocodeCoords } from './lib/geocode';
import { getSavedReportRefs } from './lib/deviceToken';
import { MapCanvas } from './components/MapCanvas';
import { SummaryCard } from './components/SummaryCard';
import { ReportList } from './components/ReportList';
import { ReportDetailSheet } from './components/ReportDetailSheet';
import { WelcomeOverlay } from './components/WelcomeOverlay';
import { BrandMenuModal, type InfoPageId, type MenuActionId } from './components/BrandMenuModal';
import { ReportWizardModal } from './components/ReportWizardModal';
import { LguPickerModal } from './components/LguPickerModal';
import { MyReportsModal } from './components/MyReportsModal';
import { InfoPageModal } from './components/InfoPageModal';
import { StatsModal } from './components/StatsModal';
import { ClaimLguModal } from './components/ClaimLguModal';
import { ContactUsModal } from './components/ContactUsModal';
import { GrabMobileHome } from './components/GrabMobileHome';
import { MobileBottomBar } from './components/MobileBottomBar';

const AdminConsoleModal = React.lazy(() =>
  import('./components/AdminConsoleModal').then((m) => ({ default: m.AdminConsoleModal }))
);

const INFO_PAGES: InfoPageId[] = ['about', 'how-it-works', 'contribute', 'faq', 'terms', 'privacy'];
const INFO_PAGE_TITLES: Record<InfoPageId, string> = {
  about: 'About AksyonPH',
  'how-it-works': 'How It Works | AksyonPH',
  contribute: 'How to Contribute | AksyonPH',
  faq: 'FAQs | AksyonPH',
  terms: 'Terms of Use | AksyonPH',
  privacy: 'Privacy Policy | AksyonPH',
};

export default function App() {
  const initialPath = typeof window !== 'undefined' ? window.location.pathname : '/';
  const [lang, setLang] = useState<Lang>('tl');
  const [showWelcome, setShowWelcome] = useState(initialPath === '/' || initialPath === '');
  const defaultLgu = SEED_LGUS.find((l) => l.id === 'ph-ncr-quezon-city') || SEED_LGUS[0];
  const [lgus, setLgus] = useState<Lgu[]>(SEED_LGUS);
  const [activeLgu, setActiveLgu] = useState<Lgu>(defaultLgu);
  const [reports, setReports] = useState<CivicReport[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'in_progress' | 'resolved'>('all');
  const [mobileShowMap, setMobileShowMap] = useState(false);

  const [wizardOpen, setWizardOpen] = useState(initialPath === '/report');
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [wizardInitialCategory, setWizardInitialCategory] = useState<CategoryId | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [myReportsOpen, setMyReportsOpen] = useState(false);
  const [myReportsFromWizard, setMyReportsFromWizard] = useState(false);
  const [adminOpen, setAdminOpen] = useState(initialPath === '/admin');
  const [statsOpen, setStatsOpen] = useState(initialPath === '/stats' || initialPath === '/progress');
  const [statsTab, setStatsTab] = useState<'overview' | 'coverage'>(initialPath === '/progress' ? 'coverage' : 'overview');
  const [claimOpen, setClaimOpen] = useState(initialPath === '/claim');
  const [contactOpen, setContactOpen] = useState(initialPath === '/contact');
  const [menuOpen, setMenuOpen] = useState(false);
  const [infoPage, setInfoPage] = useState<InfoPageId | null>(() => {
    const clean = initialPath.replace(/^\/+|\/+$/g, '').toLowerCase();
    return INFO_PAGES.includes(clean as InfoPageId) ? (clean as InfoPageId) : null;
  });
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lng: number }>({
    lat: SEED_LGUS[0].center_lat,
    lng: SEED_LGUS[0].center_lng,
  });
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingWelcome, setLocatingWelcome] = useState(false);
  const [welcomeLocationError, setWelcomeLocationError] = useState<string | null>(null);
  const [approxBanner, setApproxBanner] = useState<string | null>(null);

  // Helper to update clean browser URL without full reload
  const pushUrl = (path: string, replace = false) => {
    if (typeof window === 'undefined' || window.location.pathname === path) return;
    if (replace) window.history.replaceState({}, '', path);
    else window.history.pushState({}, '', path);
  };

  // Restore exact route state from clean URL path
  const applyRouteFromPath = (path: string, lguList: Lgu[], reportList: CivicReport[]) => {
    const clean = path.replace(/\/+$/, '') || '/';

    if (clean === '/') {
      setShowWelcome(true);
      setSelectedReportId(null);
      setAdminOpen(false);
      setWizardOpen(false);
      setStatsOpen(false);
      return;
    }

    if (clean === '/admin') {
      setShowWelcome(false);
      setAdminOpen(true);
      setWizardOpen(false);
      setStatsOpen(false);
      return;
    }

    if (clean === '/report') {
      setShowWelcome(false);
      setWizardOpen(true);
      setAdminOpen(false);
      setStatsOpen(false);
      return;
    }

    if (clean === '/contact') {
      setShowWelcome(false);
      setContactOpen(true);
      setClaimOpen(false);
      setStatsOpen(false);
      setAdminOpen(false);
      setWizardOpen(false);
      setInfoPage(null);
      return;
    }

    if (clean === '/progress') {
      setShowWelcome(false);
      setStatsTab('coverage');
      setStatsOpen(true);
      setAdminOpen(false);
      setWizardOpen(false);
      setInfoPage(null);
      return;
    }

    const maybeInfo = clean.replace(/^\//, '').toLowerCase();
    if (INFO_PAGES.includes(maybeInfo as InfoPageId)) {
      setShowWelcome(false);
      setInfoPage(maybeInfo as InfoPageId);
      setStatsOpen(false);
      setAdminOpen(false);
      setWizardOpen(false);
      return;
    }

    const reportMatch = clean.match(/^\/reports\/([^/]+)$/i);
    if (reportMatch) {
      const code = decodeURIComponent(reportMatch[1]).toUpperCase();
      const found = reportList.find((r) => r.ref_code.toUpperCase() === code || r.id === reportMatch[1]);
      if (found) {
        const owning = lguList.find((l) => l.id === found.lgu_id);
        if (owning) setActiveLgu(owning);
        setSelectedReportId(found.id);
        setShowWelcome(false);
        setMobileShowMap(false);
      } else {
        setShowWelcome(false);
      }
      return;
    }

    const lguMatch = clean.match(/^\/lgu\/([^/]+)$/i);
    if (lguMatch) {
      const slug = decodeURIComponent(lguMatch[1]).toLowerCase();
      const found = lguList.find(
        (l) => l.id.toLowerCase() === slug || l.name.toLowerCase().replace(/\s+/g, '-') === slug
      );
      if (found) {
        setActiveLgu(found);
        setPickedCoords({ lat: found.center_lat, lng: found.center_lng });
      }
      setSelectedReportId(null);
      setShowWelcome(false);
    }
  };

  useEffect(() => {
    Promise.all([fetchLgus(), fetchReports()]).then(([lguData, reportData]) => {
      setLgus(lguData);
      setReports(reportData);
      if (lguData.length > 0 && initialPath === '/') {
        const preferred = lguData.find((l) => l.id === 'ph-ncr-quezon-city') || lguData[0];
        setActiveLgu(preferred);
      }
      applyRouteFromPath(window.location.pathname, lguData, reportData);
    });
  }, []);

  useEffect(() => {
    const onPopState = () => applyRouteFromPath(window.location.pathname, lgus, reports);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [lgus, reports]);

  const lguReports = useMemo(
    () => reports.filter((r) => r.lgu_id === activeLgu.id),
    [reports, activeLgu.id]
  );

  const filteredReports = useMemo(() => {
    return lguReports.filter((r) => {
      if (categoryFilter !== 'all' && r.category_id !== categoryFilter) return false;
      if (statusFilter === 'open' && !['submitted', 'awaiting_lgu_rep'].includes(r.official_status)) return false;
      if (statusFilter === 'in_progress' && !['assigned', 'in_progress'].includes(r.official_status)) return false;
      if (statusFilter === 'resolved' && r.official_status !== 'resolved') return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${r.title} ${r.barangay} ${r.ref_code} ${r.address_hint || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [lguReports, categoryFilter, statusFilter, searchQuery]);

  const selectedReport = useMemo(
    () => reports.find((r) => r.id === selectedReportId) ?? null,
    [reports, selectedReportId]
  );

  // Sync dynamic SEO document title & meta description to active view
  useEffect(() => {
    let title = 'AksyonPH — Philippine Civic Issue Reporting Portal';
    let desc =
      'Anonymous, map-first civic issue reporting portal for cities and municipalities across the Philippines.';

    if (adminOpen) {
      title = 'Admin Console | AksyonPH';
    } else if (infoPage) {
      title = INFO_PAGE_TITLES[infoPage];
    } else if (wizardOpen) {
      title = 'Submit Anonymous Report | AksyonPH';
    } else if (statsOpen) {
      title = statsTab === 'coverage' ? 'LGU Coverage | AksyonPH' : 'Transparency Stats | AksyonPH';
    } else if (selectedReport) {
      title = `${selectedReport.ref_code} — ${selectedReport.title} | AksyonPH`;
      desc = `${selectedReport.barangay}, ${selectedReport.lgu_name}: ${selectedReport.description}`.slice(0, 155);
    } else if (!showWelcome) {
      title = `${activeLgu.name} Civic Reports | AksyonPH`;
      desc = `Track and report potholes, garbage, streetlights, and drainage issues in ${activeLgu.name}, ${activeLgu.province}.`;
    }

    document.title = title;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', desc);

    const canonicalPath = adminOpen
      ? '/admin'
      : infoPage
        ? `/${infoPage}`
        : wizardOpen
          ? '/report'
          : statsOpen
            ? statsTab === 'coverage' ? '/progress' : '/stats'
            : selectedReport
              ? `/reports/${selectedReport.ref_code}`
              : !showWelcome
                ? `/lgu/${activeLgu.id}`
                : '/';
    const canonicalUrl = `https://aksyonph.org${canonicalPath}`;
    const canonicalEl = document.querySelector('link[rel="canonical"]');
    if (canonicalEl) canonicalEl.setAttribute('href', canonicalUrl);
    const ogUrl = document.querySelector('meta[property="og:url"]');
    if (ogUrl) ogUrl.setAttribute('content', canonicalUrl);
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', title);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', desc);
  }, [showWelcome, activeLgu.id, activeLgu.name, activeLgu.province, selectedReport, adminOpen, wizardOpen, statsOpen, statsTab, infoPage]);

  const handleMenuSelect = (action: MenuActionId) => {
    setMenuOpen(false);
    if (action === 'home') {
      // Main map page with Listahan hidden
      setInfoPage(null);
      setStatsOpen(false);
      setAdminOpen(false);
      setWizardOpen(false);
      setSelectedReportId(null);
      setShowWelcome(false);
      setMobileShowMap(true);
      pushUrl(`/lgu/${activeLgu.id}`);
      return;
    }
    if (action === 'progress') {
      setInfoPage(null);
      setClaimOpen(false);
      setStatsTab('coverage');
      setStatsOpen(true);
      setShowWelcome(false);
      pushUrl('/progress');
      return;
    }
    if (action === 'stats') {
      setInfoPage(null);
      setClaimOpen(false);
      setStatsTab('overview');
      setStatsOpen(true);
      setShowWelcome(false);
      pushUrl('/stats');
      return;
    }
    if (action === 'contact') {
      setInfoPage(null);
      setStatsOpen(false);
      setClaimOpen(false);
      setContactOpen(true);
      setShowWelcome(false);
      pushUrl('/contact');
      return;
    }
    if (action === 'claim') {
      setInfoPage(null);
      setStatsOpen(false);
      setContactOpen(false);
      setClaimOpen(true);
      setShowWelcome(false);
      pushUrl('/claim');
      return;
    }
    setStatsOpen(false);
    setAdminOpen(false);
    setWizardOpen(false);
    setShowWelcome(false);
    setInfoPage(action);
    pushUrl(`/${action}`);
  };

  const applyApproxFallback = async (gpsDenied: boolean) => {
    const approx = await fetchApproximateLocation();
    setLocatingWelcome(false);
    if (approx) {
      const nearest = findNearestLgu(approx.lat, approx.lng, lgus);
      setActiveLgu(nearest);
      setPickedCoords({ lat: nearest.center_lat, lng: nearest.center_lng });
      setUserLocation(null);
      setMobileShowMap(true);
      setShowWelcome(false);
      setApproxBanner(
        lang === 'tl'
          ? `Tinatayang area lang ito (${nearest.name}) base sa network mo. I-tap ang "Palitan" kung iba ang LGU mo.`
          : `Approximate area (${nearest.name}) based on your network. Tap "Change" if this isn't your LGU.`
      );
      setTimeout(() => setApproxBanner(null), 6500);
      pushUrl(`/lgu/${nearest.id}`);
      return;
    }
    setWelcomeLocationError(
      gpsDenied
        ? lang === 'tl'
          ? 'Na-block ang location permission. I-allow ito sa browser settings o pumili na lang ng lungsod/bayan.'
          : 'Location permission denied. Allow it in your browser settings or pick your city/municipality below.'
        : lang === 'tl'
          ? 'Hindi makuha ang exact location mo ngayon. Subukan ulit o pumili na lang ng lungsod/bayan.'
          : 'Could not get your exact location right now. Try again or pick your city/municipality below.'
    );
  };

  const resolveExactLgu = async (coords: { lat: number; lng: number }): Promise<Lgu> => {
    const nearest = findNearestLgu(coords.lat, coords.lng, lgus);
    try {
      const geo = await reverseGeocodeCoords(coords.lat, coords.lng, lgus, 2200);
      if (geo.lgu) return geo.lgu;
    } catch {
      // fall back to nearest LGU center pin
    }
    return nearest;
  };

  const handleUseLocation = () => {
    setWelcomeLocationError(null);
    setApproxBanner(null);
    setLocatingWelcome(true);
    if (!navigator.geolocation) {
      void applyApproxFallback(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const accuracyMeters = Math.round(pos.coords.accuracy || 0);
        void resolveExactLgu(coords).then((matched) => {
          setLocatingWelcome(false);
          setActiveLgu(matched);
          setPickedCoords(coords);
          setUserLocation(coords);
          setMobileShowMap(true);
          setShowWelcome(false);
          if (accuracyMeters > 500) {
            setApproxBanner(
              lang === 'en'
                ? `Low GPS accuracy (±${(accuracyMeters / 1000).toFixed(1)} km). Turn on Precise Location in your device Settings for exact city detection.`
                : lang === 'il'
                  ? `Saan nga eksakto ti GPS (±${(accuracyMeters / 1000).toFixed(1)} km). I-on ti Precise Location iti Settings para iti husto a lugar.`
                  : lang === 'bi'
                    ? `Dili sakto ang GPS (±${(accuracyMeters / 1000).toFixed(1)} km). I-on ang Precise Location sa Settings para sa saktong lugar.`
                    : `Hindi exact ang GPS ng phone mo (±${(accuracyMeters / 1000).toFixed(1)} km). I-on ang Precise Location sa Settings para sa tamang lungsod/bayan.`
            );
            setTimeout(() => setApproxBanner(null), 8000);
          }
          pushUrl(`/lgu/${matched.id}`);
        });
      },
      (err) => {
        void applyApproxFallback(err.code === err.PERMISSION_DENIED);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const handleSelectLgu = (lgu: Lgu) => {
    setActiveLgu(lgu);
    setSelectedReportId(null);
    setPickedCoords({ lat: lgu.center_lat, lng: lgu.center_lng });
    setShowWelcome(false);
    pushUrl(`/lgu/${lgu.id}`);
  };

  const handleUpvote = async (report: CivicReport, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const res = await toggleUpvote(report);
    setReports((prev) =>
      prev.map((r) =>
        r.id === report.id ? { ...r, has_upvoted: res.has_upvoted, upvote_count: res.upvote_count } : r
      )
    );
  };

  const handlePollVote = async (report: CivicReport, vote: PollVote) => {
    const res = await submitPollVote(report, vote);
    setReports((prev) =>
      prev.map((r) =>
        r.id === report.id
          ? {
              ...r,
              poll_fixed: res.poll_fixed,
              poll_open: res.poll_open,
              poll_worse: res.poll_worse,
              citizen_status: res.citizen_status,
              user_poll_vote: vote,
            }
          : r
      )
    );
  };

  const handleReportCreated = (created: CivicReport) => {
    setReports((prev) => [created, ...prev]);
    const targetLgu = lgus.find((l) => l.id === created.lgu_id);
    if (targetLgu) setActiveLgu(targetLgu);
    setSelectedReportId(created.id);
    setShowWelcome(false);
    setMobileShowMap(false);
    pushUrl(`/reports/${created.ref_code}`);
  };

  const handleAdminUpdated = (updated: CivicReport) => {
    setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
  };

  const openNeedingVerify = lguReports.filter(
    (r) => r.official_status !== 'resolved' && r.photos.length === 0
  ).length;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#F6F5F1]">
      <MapCanvas
        lgu={activeLgu}
        reports={reports}
        selectedReportId={selectedReportId}
        showWelcome={showWelcome}
        onSelectReport={(report) => {
          const owning = lgus.find((l) => l.id === report.lgu_id);
          if (owning && owning.id !== activeLgu.id) setActiveLgu(owning);
          setSelectedReportId(report.id);
          setShowWelcome(false);
          setMobileShowMap(false);
          pushUrl(`/reports/${report.ref_code}`);
        }}
        pickMode={wizardOpen}
        pickedCoords={pickedCoords}
        onPickCoords={setPickedCoords}
        userLocation={userLocation}
        onUserLocate={(coords) => {
          setPickedCoords(coords);
          const nearest = findNearestLgu(coords.lat, coords.lng, lgus);
          setActiveLgu(nearest);
          void resolveExactLgu(coords).then((matched) => {
            if (matched.id !== nearest.id) {
              setActiveLgu(matched);
              pushUrl(`/lgu/${matched.id}`, true);
            }
          });
        }}
      />

      {showWelcome ? (
        <WelcomeOverlay
          lang={lang}
          locating={locatingWelcome}
          locationError={welcomeLocationError}
          onUseLocation={handleUseLocation}
          onPickLgu={() => setPickerOpen(true)}
          onOpenProgress={() => {
            setStatsTab('coverage');
            setStatsOpen(true);
          }}
        />
      ) : (
        <>
          {approxBanner && (
            <div className="fixed top-[max(4.5rem,calc(env(safe-area-inset-top)+3.75rem))] left-1/2 -translate-x-1/2 z-40 max-w-[92vw] sm:max-w-[460px] bg-[#15171A] text-white text-[12.5px] leading-snug px-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-2.5 animate-page-in">
              <span>{approxBanner}</span>
              <button
                type="button"
                onClick={() => setApproxBanner(null)}
                aria-label="Dismiss"
                className="shrink-0 text-white/70 hover:text-white font-semibold cursor-pointer"
              >
                ×
              </button>
            </div>
          )}

          {/* Desktop AksyonPH brand pill right above zoom controls */}
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open AksyonPH menu"
            className="hidden md:flex fixed top-5 right-7 z-20 press items-center gap-2 px-4 py-2 rounded-full bg-white/95 hover:bg-white border border-[#15171A]/12 shadow-[0_6px_20px_rgba(17,20,24,0.08)] cursor-pointer"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#C81E28] shadow-[0_0_0_3px_rgba(200,30,40,0.18)] shrink-0" />
            <span className="font-head font-bold tracking-[0.05em] text-[15.5px] text-[#15171A] uppercase whitespace-nowrap">
              Aksyon<span className="text-[#C81E28]">PH</span>
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-[#5F5C55] shrink-0" />
          </button>

          {/* AksyonPH brand pill on mobile Map tab (LGU switching lives in Near you) */}
          {mobileShowMap && (
            <div className="md:hidden fixed top-[max(0.75rem,env(safe-area-inset-top))] left-3 z-30 pointer-events-none">
              <button
                type="button"
                onClick={() => {
                  setInfoPage(null);
                  setClaimOpen(false);
                  setStatsOpen(false);
                  setPickerOpen(false);
                  setMyReportsOpen(false);
                  setWizardOpen(false);
                  setMenuOpen(true);
                }}
                aria-label="Open AksyonPH menu"
                className="pointer-events-auto press flex items-center gap-2 px-3.5 py-2 rounded-full sheet-glass hover:bg-white cursor-pointer"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-[#C81E28] shadow-[0_0_0_3px_rgba(200,30,40,0.18)] shrink-0" />
                <span className="font-head font-bold tracking-[0.05em] text-[15px] text-[#15171A] uppercase whitespace-nowrap">
                  Aksyon<span className="text-[#C81E28]">PH</span>
                </span>
              </button>
            </div>
          )}

          {!mobileShowMap && (
            <GrabMobileHome
              lang={lang}
              activeLgu={activeLgu}
              filteredReports={filteredReports}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              categoryFilter={categoryFilter}
              onCategoryChange={setCategoryFilter}
              statusFilter={statusFilter}
              onStatusChange={setStatusFilter}
              onToggleLang={() => setLang((prev) => nextLang(prev))}
              onOpenPicker={() => setPickerOpen(true)}
              onSelectReport={(report) => {
                setSelectedReportId(report.id);
                setMobileShowMap(false);
                pushUrl(`/reports/${report.ref_code}`);
              }}
              onUpvote={handleUpvote}
            />
          )}

          {!adminOpen && !(wizardOpen && wizardStep === 2) && (
            <MobileBottomBar
              lang={lang}
              activeTab={
                wizardOpen || myReportsOpen
                  ? 'report'
                  : menuOpen || infoPage || claimOpen || contactOpen
                    ? 'more'
                    : statsOpen
                      ? 'stats'
                      : mobileShowMap
                        ? 'map'
                        : 'near'
              }
              onSelectNear={() => {
                setWizardOpen(false);
                setWizardInitialCategory(null);
                setMenuOpen(false);
                setInfoPage(null);
                setClaimOpen(false);
                setContactOpen(false);
                setStatsOpen(false);
                setPickerOpen(false);
                setMyReportsOpen(false);
                setSelectedReportId(null);
                setMobileShowMap(false);
                pushUrl(`/lgu/${activeLgu.id}`);
              }}
              onSelectStats={() => {
                setWizardOpen(false);
                setWizardInitialCategory(null);
                setMenuOpen(false);
                setInfoPage(null);
                setClaimOpen(false);
                setContactOpen(false);
                setPickerOpen(false);
                setMyReportsOpen(false);
                setSelectedReportId(null);
                setStatsTab('overview');
                setStatsOpen(true);
                pushUrl('/stats');
              }}
              onSelectReport={() => {
                setMenuOpen(false);
                setInfoPage(null);
                setClaimOpen(false);
                setContactOpen(false);
                setStatsOpen(false);
                setPickerOpen(false);
                setMyReportsOpen(false);
                setWizardInitialCategory(categoryFilter !== 'all' ? categoryFilter : null);
                setWizardStep(categoryFilter !== 'all' ? 2 : 1);
                setPickedCoords({ lat: activeLgu.center_lat, lng: activeLgu.center_lng });
                setWizardOpen(true);
                pushUrl('/report');
              }}
              onSelectMap={() => {
                setWizardOpen(false);
                setWizardInitialCategory(null);
                setMenuOpen(false);
                setInfoPage(null);
                setClaimOpen(false);
                setContactOpen(false);
                setStatsOpen(false);
                setPickerOpen(false);
                setMyReportsOpen(false);
                setSelectedReportId(null);
                setMobileShowMap(true);
                pushUrl(`/lgu/${activeLgu.id}`);
              }}
              onSelectMore={() => {
                setWizardOpen(false);
                setWizardInitialCategory(null);
                setInfoPage(null);
                setClaimOpen(false);
                setContactOpen(false);
                setStatsOpen(false);
                setPickerOpen(false);
                setMyReportsOpen(false);
                setMenuOpen(true);
              }}
            />
          )}

          <aside
            className={`fixed flex flex-col
              left-0 right-0 bottom-0 top-0 z-40 bg-[#F6F5F1] rounded-none
              md:z-20 md:top-0 md:left-0 md:bottom-0 md:right-auto md:w-[396px] lg:w-[440px] xl:w-[472px] md:h-[100dvh] md:rounded-none md:border-r md:border-[#15171A]/12 md:shadow-[6px_0_28px_rgba(21,23,26,0.08)] md:p-0
              ${mobileShowMap || !selectedReport ? 'hidden md:flex' : 'flex animate-page-in md:animate-none'}
            `}
          >
            {/* Persistent Docked Desktop Red Brand Header (keeps My Reports, Admin, Lang & LGU Switcher accessible everywhere) */}
            <div
              className={`hidden md:block shrink-0 bg-gradient-to-br from-[#C81E28] via-[#B41922] to-[#8F121B] text-white px-4 pt-4 ${
                selectedReport ? 'pb-4' : 'pb-8'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="press min-w-0 text-left flex flex-col cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-white/80 uppercase tracking-wider whitespace-nowrap">
                      {lang === 'en' ? 'Viewing LGU' : 'Lokasyon mo ngayon'}
                    </span>
                    {activeLgu.admin_status === 'active' ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.2 rounded-full bg-[#DCFCE7] text-[#166534]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" /> Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.2 rounded-full bg-white/20 text-white border border-white/25">
                        Inactive
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                    <MapPin className="w-[18px] h-[18px] text-[#FFE082] shrink-0" />
                    <span className="font-head font-bold text-[22px] leading-tight truncate">{activeLgu.name}</span>
                    <ChevronDown className="w-4 h-4 text-white/85 shrink-0" />
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setLang((prev) => nextLang(prev))}
                    title="Switch language"
                    className="press h-8.5 px-2.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center gap-1 text-[12px] font-semibold text-white cursor-pointer"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>{LANG_NAMES[lang].short}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMenuOpen(true)}
                    title="Menu"
                    aria-label="Open menu"
                    className="press h-8.5 px-3 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center gap-1.5 text-[12px] font-semibold text-white cursor-pointer"
                  >
                    <Menu className="w-3.5 h-3.5" />
                    <span>Menu</span>
                  </button>
                </div>
              </div>
            </div>

            {selectedReport ? (
              <div className="flex-1 min-h-0 flex flex-col">
                <ReportDetailSheet
                  report={selectedReport}
                  lang={lang}
                  onBack={() => {
                    setSelectedReportId(null);
                    pushUrl(`/lgu/${activeLgu.id}`);
                  }}
                  onShowMap={() => setMobileShowMap(true)}
                  onUpvote={(r) => handleUpvote(r)}
                  onVotePoll={handlePollVote}
                />
              </div>
            ) : (
              <div className="flex flex-col flex-1 min-h-0">

                {/* Overlapping Search Pill */}
                <div className="hidden md:block shrink-0 px-4 -mt-5 relative z-10">
                  <div className="flex items-center gap-2 bg-white rounded-2xl shadow-[0_8px_22px_rgba(21,23,26,0.10)] border border-[#15171A]/10 pl-3.5 pr-2 py-2">
                    <Search className="w-4 h-4 text-[#C81E28] shrink-0" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t(lang, 'searchPlaceholder')}
                      className="flex-1 min-w-0 bg-transparent text-[14px] text-[#15171A] placeholder:text-[#5F5C55]/75 focus:outline-none"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className="p-1 rounded-lg text-[#5F5C55] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Desktop Category Dropdown (directly under search bar, clear & tidy) */}
                <div className="hidden md:flex shrink-0 items-center gap-2 pt-2.5 px-4">
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value as CategoryId | 'all')}
                    aria-label="Filter by category"
                    className="flex-1 min-w-0 rounded-xl bg-white border border-[#15171A]/12 px-3 py-2 text-[13px] font-medium text-[#15171A] focus:outline-none focus:border-[#C81E28] shadow-[0_1px_2px_rgba(0,0,0,0.03)] cursor-pointer"
                  >
                    <option value="all">
                      {lang === 'en' ? 'All categories' : lang === 'il' ? 'Amin a kategoria' : lang === 'bi' ? 'Tanang kategorya' : 'Lahat ng kategorya'}
                    </option>
                    {CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {getCategoryLabel(cat.id, lang)}
                      </option>
                    ))}
                  </select>
                  {categoryFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setCategoryFilter('all')}
                      className="press shrink-0 px-2.5 py-2 rounded-xl text-[12px] font-semibold text-[#C81E28] hover:bg-[#FEE2E2]/60 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {/* Clean Underline Status Tabs (matches Mobile) */}
                <div className="hidden md:grid grid-cols-4 border-b border-[#15171A]/10 bg-[#F6F5F1] px-2 pt-1.5 shrink-0">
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
                        onClick={() => setStatusFilter(key)}
                        className={`relative py-2.5 text-[12.5px] text-center transition-colors cursor-pointer whitespace-nowrap ${
                          active ? 'font-bold text-[#C81E28]' : 'font-medium text-[#5F5C55] hover:text-[#15171A]'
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

                <div className="flex-1 overflow-y-auto sheet-scroll space-y-3 p-4 pb-6 md:pb-4">
                  <SummaryCard
                    lgu={activeLgu}
                    reports={lguReports}
                    lang={lang}
                    onChangeLgu={() => setPickerOpen(true)}
                    onOpenProgress={() => {
            setStatsTab('coverage');
            setStatsOpen(true);
          }}
                  />

                  <ReportList
                    reports={filteredReports}
                    lang={lang}
                    selectedId={selectedReportId}
                    onSelect={(r) => {
                      setSelectedReportId(r.id);
                      pushUrl(`/reports/${r.ref_code}`);
                    }}
                    onUpvote={handleUpvote}
                  />

                  <p className="text-[12px] text-center text-[#5F5C55] pt-2 pb-1">{t(lang, 'footerNotice')}</p>
                </div>

                {/* Sticky Desktop Report CTA inside Docked Left Rail */}
                <div className="hidden md:block shrink-0 px-4 py-3 bg-white border-t border-[#15171A]/10">
                  <button
                    type="button"
                    onClick={() => {
                      setWizardInitialCategory(categoryFilter !== 'all' ? categoryFilter : null);
                      setPickedCoords({ lat: activeLgu.center_lat, lng: activeLgu.center_lng });
                      setWizardOpen(true);
                      pushUrl('/report');
                    }}
                    className="press w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#C81E28] hover:bg-[#A91620] text-white text-[14px] font-semibold shadow-[0_6px_18px_rgba(200,30,40,0.28)] cursor-pointer"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>{t(lang, 'reportIssue')}</span>
                  </button>
                </div>
              </div>
            )}
          </aside>
        </>
      )}

      <Suspense fallback={<div className="fixed inset-0 z-50 bg-[#F6F5F1]" />}>
      {wizardOpen && (
        <ReportWizardModal
          lang={lang}
          lgu={activeLgu}
          lgus={lgus}
          initialCategory={wizardInitialCategory}
          existingReports={reports}
          pickedCoords={pickedCoords}
          savedCount={getSavedReportRefs().length}
          onOpenMyReports={() => {
            setWizardOpen(false);
            setWizardStep(1);
            setMyReportsFromWizard(true);
            setMyReportsOpen(true);
          }}
          onStepChange={setWizardStep}
          onClose={() => {
            setWizardOpen(false);
            setWizardStep(1);
            setWizardInitialCategory(null);
            if (!selectedReportId) pushUrl(showWelcome ? '/' : `/lgu/${activeLgu.id}`);
          }}
          onCreated={handleReportCreated}
          onUpvoteExisting={(dup) => {
            if (!dup.has_upvoted) handleUpvote(dup);
            const owning = lgus.find((l) => l.id === dup.lgu_id);
            if (owning) setActiveLgu(owning);
            setWizardOpen(false);
            setSelectedReportId(dup.id);
            setShowWelcome(false);
            setMobileShowMap(false);
            pushUrl(`/reports/${dup.ref_code}`);
          }}
        />
      )}

      {pickerOpen && (
        <LguPickerModal
          lgus={lgus}
          selectedId={activeLgu.id}
          onSelect={handleSelectLgu}
          onClose={() => setPickerOpen(false)}
        />
      )}

      {myReportsOpen && (
        <MyReportsModal
          lang={lang}
          reports={reports}
          onClose={() => {
            setMyReportsOpen(false);
            if (myReportsFromWizard) {
              setMyReportsFromWizard(false);
              setWizardStep(1);
              setWizardOpen(true);
              pushUrl('/report');
            }
          }}
          onOpenReport={(r) => {
            const owning = lgus.find((l) => l.id === r.lgu_id);
            if (owning) setActiveLgu(owning);
            setSelectedReportId(r.id);
            setShowWelcome(false);
            setMobileShowMap(false);
            pushUrl(`/reports/${r.ref_code}`);
          }}
        />
      )}

      {adminOpen && (
        <AdminConsoleModal
          lang={lang}
          lgu={activeLgu}
          lgus={lgus}
          reports={reports}
          onClose={() => {
            setAdminOpen(false);
            pushUrl(showWelcome ? '/' : selectedReport ? `/reports/${selectedReport.ref_code}` : `/lgu/${activeLgu.id}`);
          }}
          onUpdated={handleAdminUpdated}
        />
      )}

      {statsOpen && (
        <StatsModal
          key={statsTab}
          lang={lang}
          lgus={lgus}
          reports={reports}
          initialTab={statsTab}
          onBackToMenu={() => {
            setStatsOpen(false);
            setMenuOpen(true);
          }}
          onClose={() => {
            setStatsOpen(false);
            pushUrl(showWelcome ? '/' : `/lgu/${activeLgu.id}`);
          }}
          onSelectLgu={handleSelectLgu}
        />
      )}

      {claimOpen && (
        <ClaimLguModal
          lang={lang}
          lgus={lgus}
          defaultLguId={activeLgu.id}
          onBackToMenu={() => {
            setClaimOpen(false);
            setMenuOpen(true);
          }}
          onClose={() => {
            setClaimOpen(false);
            pushUrl(showWelcome ? '/' : `/lgu/${activeLgu.id}`);
          }}
        />
      )}

      {contactOpen && (
        <ContactUsModal
          lang={lang}
          onBackToMenu={() => {
            setContactOpen(false);
            setMenuOpen(true);
          }}
          onClose={() => {
            setContactOpen(false);
            pushUrl(showWelcome ? '/' : `/lgu/${activeLgu.id}`);
          }}
        />
      )}

      {menuOpen && (
        <BrandMenuModal
          lang={lang}
          onOpenAdmin={() => {
            setMenuOpen(false);
            setAdminOpen(true);
            pushUrl('/admin');
          }}
          onToggleLang={() => setLang((prev) => nextLang(prev))}
          onClose={() => setMenuOpen(false)}
          onSelect={handleMenuSelect}
        />
      )}

      {infoPage && (
        <InfoPageModal
          page={infoPage}
          lang={lang}
          onBackToMenu={() => {
            setInfoPage(null);
            setMenuOpen(true);
          }}
          onClose={() => {
            setInfoPage(null);
            pushUrl(showWelcome ? '/' : selectedReport ? `/reports/${selectedReport.ref_code}` : `/lgu/${activeLgu.id}`);
          }}
          onOpenReport={() => {
            setInfoPage(null);
            setPickedCoords({ lat: activeLgu.center_lat, lng: activeLgu.center_lng });
            setWizardOpen(true);
            pushUrl('/report');
          }}
          onOpenProgress={() => {
            setInfoPage(null);
            setStatsTab('coverage');
            setStatsOpen(true);
            pushUrl('/progress');
          }}
        />
      )}
      </Suspense>
    </div>
  );
}
