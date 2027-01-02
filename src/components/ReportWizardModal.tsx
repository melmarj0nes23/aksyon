import React, { useMemo, useState } from 'react';
import { AlertTriangle, Camera, Check, CheckCircle2, ChevronRight, Copy, Loader2, LocateFixed, MapPin, ShieldCheck, ThumbsUp, X } from 'lucide-react';
import type { CategoryId, CivicReport, Lang, Lgu, PhotoSlot } from '../lib/types';
import { CATEGORIES, getCategoryDesc, getCategoryLabel } from '../lib/categories';
import { t } from '../lib/i18n';
import { formatBytes, optimizeImageForR2, type OptimizedImage } from '../lib/imageOptimizer';
import { createReport } from '../lib/api';
import { haversineKm } from '../lib/seedData';
import { reverseGeocodeCoords } from '../lib/geocode';
import { CategoryIcon } from './Icon';
import { MiniPinMap } from './MiniPinMap';

interface ReportWizardModalProps {
  lang: Lang;
  lgu: Lgu;
  lgus: Lgu[];
  initialCategory?: CategoryId | null;
  existingReports: CivicReport[];
  pickedCoords: { lat: number; lng: number };
  savedCount?: number;
  onOpenMyReports?: () => void;
  onStepChange?: (step: 1 | 2 | 3) => void;
  onClose: () => void;
  onCreated: (report: CivicReport) => void;
  onUpvoteExisting: (report: CivicReport) => void;
}

const SLOTS: Array<{ id: PhotoSlot; labelKey: 'wizardPhotoWide' | 'wizardPhotoCloseup' | 'wizardPhotoLandmark' }> = [
  { id: 'wide', labelKey: 'wizardPhotoWide' },
  { id: 'closeup', labelKey: 'wizardPhotoCloseup' },
  { id: 'landmark', labelKey: 'wizardPhotoLandmark' },
];

export const ReportWizardModal: React.FC<ReportWizardModalProps> = ({
  lang,
  lgu: initialLgu,
  lgus,
  initialCategory = null,
  existingReports,
  pickedCoords,
  savedCount = 0,
  onOpenMyReports,
  onStepChange,
  onClose,
  onCreated,
  onUpvoteExisting,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(initialCategory ? 2 : 1);

  const changeStep = (next: 1 | 2 | 3) => {
    setStep(next);
    onStepChange?.(next);
  };
  const [selectedLguId, setSelectedLguId] = useState(initialLgu.id);
  const [categoryId, setCategoryId] = useState<CategoryId>(initialCategory ?? 'pothole');
  const [barangay, setBarangay] = useState('');
  const [addressHint, setAddressHint] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dateSeen, setDateSeen] = useState(() => new Date().toISOString().slice(0, 10));
  const [photos, setPhotos] = useState<Partial<Record<PhotoSlot, OptimizedImage>>>({});
  const [compressingSlot, setCompressingSlot] = useState<PhotoSlot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdReport, setCreatedReport] = useState<CivicReport | null>(null);
  const [copied, setCopied] = useState(false);
  const [liveCoords, setLiveCoords] = useState(pickedCoords);
  const [geocoding, setGeocoding] = useState(false);
  const [autofillNote, setAutofillNote] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState('');
  const [step2OpenedAt, setStep2OpenedAt] = useState<number>(() => Date.now());

  const activeLgu = lgus.find((l) => l.id === selectedLguId) || initialLgu;

  // Duplicate detection: find open reports within 250m (zero extra D1 reads!)
  const nearbyDuplicates = useMemo(() => {
    return existingReports
      .filter((r) => r.official_status !== 'resolved' && r.official_status !== 'rejected')
      .map((r) => {
        const distMeters = Math.round(haversineKm(liveCoords.lat, liveCoords.lng, r.lat, r.lng) * 1000);
        const sameCategory = r.category_id === categoryId;
        return { report: r, distMeters, sameCategory };
      })
      .filter((item) => item.distMeters <= 250 || (item.sameCategory && item.distMeters <= 400))
      .sort((a, b) => {
        if (a.sameCategory !== b.sameCategory) return a.sameCategory ? -1 : 1;
        return a.distMeters - b.distMeters;
      })
      .slice(0, 2);
  }, [existingReports, liveCoords.lat, liveCoords.lng, categoryId]);

  const handleAutofillFromGps = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported on this device.');
      return;
    }
    setGeocoding(true);
    setAutofillNote(null);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setLiveCoords(coords);
        try {
          const result = await reverseGeocodeCoords(coords.lat, coords.lng, lgus);
          if (result.lgu) setSelectedLguId(result.lgu.id);
          if (result.barangay) setBarangay(result.barangay);
          if (result.streetHint) setAddressHint(result.streetHint);
          if (result.barangay || result.streetHint || result.lgu) {
            setAutofillNote(
              lang === 'tl'
                ? 'Na-autofill ang lokasyon mula sa GPS!'
                : 'Location autofilled from GPS!'
            );
          } else {
            setAutofillNote(
              lang === 'tl'
                ? 'Na-pin ang GPS. Pakilagay na lang ang barangay.'
                : 'GPS pinned. Please enter your barangay.'
            );
          }
        } catch {
          setAutofillNote('GPS coordinates updated.');
        } finally {
          setGeocoding(false);
        }
      },
      () => {
        setGeocoding(false);
        setError(
          lang === 'tl'
            ? 'Hindi makuha ang GPS location. Pakisuri ang permission ng browser.'
            : 'Could not read GPS location. Check browser permission.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handlePickPhoto = async (slot: PhotoSlot, file: File | undefined) => {
    if (!file) return;
    setError(null);
    setCompressingSlot(slot);
    try {
      const optimized = await optimizeImageForR2(file);
      setPhotos((prev) => ({ ...prev, [slot]: optimized }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image optimization failed.');
    } finally {
      setCompressingSlot(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!barangay.trim() || !title.trim()) {
      setError(lang === 'tl' ? 'Pakilagay ang barangay at maikling pamagat.' : 'Please enter barangay and headline.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const photoList = SLOTS.map((s) => {
        const img = photos[s.id];
        if (!img) return null;
        return {
          slot: s.id,
          file: img.file,
          previewUrl: img.previewUrl,
          sizeBytes: img.optimizedBytes,
          mimeType: img.mimeType,
        };
      }).filter(Boolean) as Array<{
        slot: PhotoSlot;
        file: File;
        previewUrl: string;
        sizeBytes: number;
        mimeType: string;
      }>;

      const lat = liveCoords.lat;
      const lng = liveCoords.lng;

      const report = await createReport({
        lgu: activeLgu,
        barangay: barangay.trim(),
        addressHint: addressHint.trim(),
        categoryId,
        title: title.trim(),
        description: description.trim() || title.trim(),
        lat,
        lng,
        dateSeen,
        website: honeypot,
        elapsedMs: Date.now() - step2OpenedAt,
        photos: photoList,
      });
      setCreatedReport(report);
      onCreated(report);
      changeStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyRef = async () => {
    if (!createdReport) return;
    try {
      await navigator.clipboard.writeText(createdReport.ref_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#F6F5F1] sm:bg-black/45 sm:backdrop-blur-[2px] p-0 sm:p-4">
      <div className="w-full h-[100dvh] rounded-none sm:h-auto sm:max-w-[500px] sm:max-h-[92dvh] sm:rounded-3xl bg-[#F6F5F1] border-0 sm:border sm:border-[#15171A]/12 sm:shadow-2xl flex flex-col overflow-hidden animate-page-in">
        <div className="shrink-0 flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-4 sm:pt-4 bg-gradient-to-br from-[#C81E28] via-[#B41922] to-[#8F121B] text-white">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-white/80">
              {step === 3 ? 'Success' : step === 2 ? getCategoryLabel(categoryId, lang) : `Step ${step} of 2`}
            </div>
            <h2 className="font-head font-semibold text-[20px] text-white">
              {step === 1 ? t(lang, 'wizardStep1') : step === 2 ? t(lang, 'wizardStep2') : t(lang, 'wizardSubmittedTitle')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              if (step === 2 || step === 3) {
                changeStep(1);
              } else {
                onClose();
              }
            }}
            className={`${step === 1 ? 'hidden sm:flex' : 'flex'} press w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 items-center justify-center text-white cursor-pointer`}
            aria-label={step === 1 ? 'Close' : 'Back to report categories'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={`flex-1 overflow-y-auto overflow-x-hidden sheet-scroll p-5 ${step === 1 ? 'pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:pb-5' : 'pb-5'}`}>
          {step === 1 && (
            <div className="space-y-3">
              {onOpenMyReports && (
                <button
                  type="button"
                  onClick={onOpenMyReports}
                  className="press w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl bg-white border border-[#15171A]/10 hover:border-[#C81E28]/35 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[14.5px] text-[#15171A] leading-tight">
                      {t(lang, 'myReports')}
                    </div>
                    <div className="text-[12px] text-[#5F5C55] truncate mt-0.5">
                      {savedCount > 0
                        ? `${savedCount} ${lang === 'en' ? 'saved on this device' : 'na report sa device na ito'}`
                        : lang === 'en'
                          ? 'Track submitted reports & lookup code'
                          : 'I-track ang mga report o maghanap ng code'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {savedCount > 0 && (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#15171A] text-white text-[11px] font-bold flex items-center justify-center tabular">
                        {savedCount}
                      </span>
                    )}
                    <ChevronRight className="w-4 h-4 text-[#5F5C55]/70" />
                  </div>
                </button>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CATEGORIES.map((cat) => {
                const selected = cat.id === categoryId;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setCategoryId(cat.id);
                      setStep2OpenedAt(Date.now());
                      changeStep(2);
                    }}
                    className={`press text-left p-3.5 rounded-2xl border transition-all flex items-start cursor-pointer ${
                      selected
                        ? 'bg-white border-[#C81E28] shadow-[0_4px_14px_rgba(200,30,40,0.12)]'
                        : 'bg-white border-[#15171A]/10 hover:border-[#15171A]/25'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[14.5px] text-[#15171A] leading-tight">
                        {getCategoryLabel(cat.id, lang)}
                      </div>
                      <div className="text-[12.5px] text-[#5F5C55] mt-0.5 leading-snug">
                        {getCategoryDesc(cat.id, lang)}
                      </div>
                    </div>
                  </button>
                );
              })}
              </div>
            </div>
          )}

          {step === 2 && (
            <form id="aksyon-report-form" onSubmit={handleSubmit} className="space-y-4">
              {/* Hidden honeypot field — invisible to humans, catches automated bots */}
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                aria-hidden="true"
                className="sr-only"
              />
              <div className="flex items-center justify-between bg-white rounded-xl border border-[#15171A]/10 px-3 py-2">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-[#15171A]">
                  <CategoryIcon id={categoryId} className="w-4 h-4 text-[#C81E28]" />
                  <span>{getCategoryLabel(categoryId, lang)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => changeStep(1)}
                  className="text-[12.5px] font-semibold text-[#B45309] cursor-pointer"
                >
                  {t(lang, 'change')}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-semibold text-[#15171A] mb-1">City / Municipality</label>
                  <select
                    value={selectedLguId}
                    onChange={(e) => setSelectedLguId(e.target.value)}
                    className="w-full rounded-xl bg-white border border-[#15171A]/15 px-3 py-2.5 text-[14px] text-[#15171A] focus:outline-none focus:border-[#C81E28]"
                  >
                    {lgus.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} {item.admin_status === 'awaiting_rep' ? '(Awaiting Rep)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[12.5px] font-semibold text-[#15171A] mb-1">{t(lang, 'wizardBarangay')} *</label>
                  <input
                    type="text"
                    required
                    value={barangay}
                    onChange={(e) => setBarangay(e.target.value)}
                    placeholder="e.g., Brgy. Kamuning"
                    className="w-full rounded-xl bg-white border border-[#15171A]/15 px-3 py-2.5 text-[14px] focus:outline-none focus:border-[#C81E28]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#5F5C55] bg-[#F0EEE8] rounded-xl px-3 py-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-[#C81E28] shrink-0" />
                  <span className="tabular truncate">
                    {liveCoords.lat.toFixed(5)}, {liveCoords.lng.toFixed(5)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleAutofillFromGps}
                  disabled={geocoding}
                  className="press shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[#15171A]/12 text-[#15171A] font-semibold text-[11.5px] cursor-pointer disabled:opacity-60"
                >
                  {geocoding ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
                  ) : (
                    <LocateFixed className="w-3.5 h-3.5 text-[#2563EB]" />
                  )}
                  <span>{geocoding ? 'Locating...' : lang === 'tl' ? 'Autofill via GPS' : 'Autofill via GPS'}</span>
                </button>
              </div>
              {autofillNote && (
                <div className="text-[12px] font-medium text-[#166534] bg-[#DCFCE7]/80 border border-[#16A34A]/20 rounded-xl px-3 py-1.5 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{autofillNote}</span>
                </div>
              )}

              <MiniPinMap
                coords={liveCoords}
                onChange={(next) => {
                  setLiveCoords(next);
                  setAutofillNote(null);
                }}
                hintText={
                  lang === 'en'
                    ? 'Tap the map or drag the red pin to lock the exact spot.'
                    : lang === 'il'
                      ? 'I-tap ti mapa wenno i-drag ti nalabaga a pin iti eksakto a lugar.'
                      : lang === 'bi'
                        ? 'I-tap ang mapa o i-drag ang pula nga pin sa sakto nga lugar.'
                        : 'I-tap ang mapa o i-drag ang pulang pin para i-lock ang eksaktong pwesto.'
                }
              />

              <div>
                <label className="block text-[12.5px] font-semibold text-[#15171A] mb-1">{t(lang, 'wizardHeadline')} *</label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Malalim na lubak tapat ng elementary school"
                  className="w-full rounded-xl bg-white border border-[#15171A]/15 px-3 py-2.5 text-[14px] focus:outline-none focus:border-[#C81E28]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-semibold text-[#15171A] mb-1">{t(lang, 'wizardAddress')}</label>
                <input
                  type="text"
                  maxLength={200}
                  value={addressHint}
                  onChange={(e) => setAddressHint(e.target.value)}
                  placeholder="e.g., Corner East Ave., malapit sa footbridge"
                  className="w-full rounded-xl bg-white border border-[#15171A]/15 px-3 py-2.5 text-[14px] focus:outline-none focus:border-[#C81E28]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-semibold text-[#15171A] mb-1">{t(lang, 'wizardDesc')}</label>
                <textarea
                  rows={3}
                  maxLength={1200}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Gaano kalala o gaano katagal na ito?"
                  className="w-full rounded-xl bg-white border border-[#15171A]/15 px-3 py-2.5 text-[14px] focus:outline-none focus:border-[#C81E28] resize-none"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[12.5px] font-semibold text-[#15171A] mb-1">{t(lang, 'wizardDateSeen')}</label>
                <input
                  type="date"
                  value={dateSeen}
                  onChange={(e) => setDateSeen(e.target.value)}
                  className="block w-full min-w-0 max-w-full box-border appearance-none rounded-xl bg-white border border-[#15171A]/15 px-3 py-2.5 text-[16px] sm:text-[14px] focus:outline-none focus:border-[#C81E28]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[12.5px] font-semibold text-[#15171A]">{t(lang, 'wizardPhotosLabel')}</label>
                  <span className="text-[11px] font-semibold text-[#166534] bg-[#DCFCE7] px-2 py-0.5 rounded-full">
                    EXIF stripped
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {SLOTS.map((slot) => {
                    const img = photos[slot.id];
                    const busy = compressingSlot === slot.id;
                    return (
                      <label
                        key={slot.id}
                        className={`relative aspect-square rounded-2xl border-2 border-dashed flex flex-col items-center justify-center overflow-hidden cursor-pointer transition-colors ${
                          img ? 'border-[#16A34A] bg-white' : 'border-[#15171A]/18 bg-white hover:border-[#C81E28]/50'
                        }`}
                      >
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handlePickPhoto(slot.id, e.target.files?.[0])}
                        />
                        {busy ? (
                          <Loader2 className="w-5 h-5 text-[#B45309] animate-spin" />
                        ) : img ? (
                          <>
                            <img src={img.previewUrl} alt={slot.id} className="w-full h-full object-cover" />
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/45 to-transparent p-1.5 text-[10px] text-white">
                              <div className="font-semibold truncate">{t(lang, slot.labelKey)}</div>
                              <div className="tabular text-[#86EFAC]">
                                {formatBytes(img.optimizedBytes)} (-{img.savedPercent}%)
                              </div>
                            </div>
                          </>
                        ) : (
                          <div className="text-center px-2">
                            <Camera className="w-5 h-5 text-[#5F5C55] mx-auto mb-1" />
                            <span className="text-[11.5px] font-medium text-[#5F5C55] leading-tight block">
                              {t(lang, slot.labelKey)}
                            </span>
                          </div>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-xl bg-[#DCFCE7]/65 border border-[#16A34A]/20 p-3 text-[12px] text-[#166534]">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{t(lang, 'wizardPrivacy')}</span>
              </div>

              {/* Duplicate Detection Warning (Zero extra D1 reads) */}
              {nearbyDuplicates.length > 0 && (
                <div className="rounded-2xl bg-[#FEF3C7]/85 border border-[#F59E0B]/40 p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2 text-[12.5px] font-semibold text-[#92400E]">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      {lang === 'tl'
                        ? 'May kahawig na bukas na ulat malapit dito — gusto mo bang i-upvote na lang?'
                        : 'Possible duplicate open report nearby — upvote it instead?'}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {nearbyDuplicates.map(({ report: dup, distMeters, sameCategory }) => (
                      <div
                        key={dup.id}
                        className="flex items-center justify-between gap-2 bg-white rounded-xl border border-[#F59E0B]/30 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[#15171A] truncate">{dup.title}</div>
                          <div className="text-[11px] text-[#5F5C55] tabular">
                            {dup.ref_code} · ~{distMeters}m away
                            {sameCategory ? ' · same category' : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onUpvoteExisting(dup)}
                          className="press shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#C81E28] hover:bg-[#A91620] text-white text-[11.5px] font-semibold cursor-pointer"
                        >
                          <ThumbsUp className="w-3 h-3" />
                          <span>Me too ({dup.upvote_count})</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-xl bg-[#FEE2E2] border border-[#C81E28]/25 text-[#991B1B] px-3 py-2 text-[13px]">
                  {error}
                </div>
              )}
            </form>
          )}

          {step === 3 && createdReport && (
            <div className="text-center py-4 space-y-4">
              <div className="w-14 h-14 rounded-full bg-[#DCFCE7] text-[#166534] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <p className="text-[14px] text-[#5F5C55] max-w-[340px] mx-auto">{t(lang, 'wizardSubmittedSub')}</p>

              <div className="bg-white rounded-2xl border border-[#15171A]/12 p-4 inline-flex flex-col items-center gap-2 min-w-[240px]">
                <span className="text-[11.5px] uppercase tracking-wider font-semibold text-[#5F5C55]">Reference Code</span>
                <span className="font-mono font-bold text-[24px] tracking-wider text-[#15171A]">
                  {createdReport.ref_code}
                </span>
                <button
                  type="button"
                  onClick={copyRef}
                  className="press flex items-center gap-1.5 text-[12.5px] font-semibold px-3 py-1.5 rounded-full bg-[#F0EEE8] hover:bg-[#E5E2D9] cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#166534]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? t(lang, 'copied') : t(lang, 'copyCode')}
                </button>
              </div>
            </div>
          )}
        </div>

        {step !== 1 && (
        <div className={`px-5 pt-3.5 bg-white border-t border-[#15171A]/10 flex items-center justify-end gap-2 ${step === 3 ? 'pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:pb-3.5' : 'pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:pb-3.5'}`}>
          {step === 2 && (
            <>
              <button
                type="button"
                onClick={() => changeStep(1)}
                className="press px-4 py-2.5 rounded-xl text-[13.5px] font-semibold text-[#5F5C55] hover:bg-[#F0EEE8] cursor-pointer"
              >
                {t(lang, 'back')}
              </button>
              <button
                type="submit"
                form="aksyon-report-form"
                disabled={submitting}
                className="press flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#C81E28] hover:bg-[#A91620] disabled:opacity-60 text-white text-[14px] font-semibold cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {t(lang, 'wizardSubmit')}
              </button>
            </>
          )}
          {step === 3 && (
            <button
              type="button"
              onClick={onClose}
              className="press w-full py-2.5 rounded-xl bg-[#15171A] text-white text-[14px] font-semibold cursor-pointer"
            >
              {t(lang, 'done')}
            </button>
          )}
        </div>
        )}
      </div>
    </div>
  );
};
