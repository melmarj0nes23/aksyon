import React, { useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Navigation,
  Share2,
  ShieldAlert,
  ThumbsUp,
  X,
} from 'lucide-react';
import type { CivicReport, Lang, PollVote } from '../lib/types';
import { CATEGORY_MAP, getCategoryLabel } from '../lib/categories';
import { CITIZEN_STATUS_LABELS, formatRelativeTime, STATUS_LABELS, t } from '../lib/i18n';
import { formatBytes } from '../lib/imageOptimizer';
import { CategoryIcon } from './Icon';

interface ReportDetailSheetProps {
  report: CivicReport;
  lang: Lang;
  onBack: () => void;
  onShowMap?: () => void;
  onUpvote: (report: CivicReport) => void;
  onVotePoll: (report: CivicReport, vote: PollVote) => void;
}

export const ReportDetailSheet: React.FC<ReportDetailSheetProps> = ({
  report,
  lang,
  onBack,
  onUpvote,
  onVotePoll,
}) => {
  const [copied, setCopied] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; label: string } | null>(null);
  const cat = CATEGORY_MAP[report.category_id];
  const status = STATUS_LABELS[report.official_status];
  const citizen = CITIZEN_STATUS_LABELS[report.citizen_status];
  const totalVotes = report.poll_fixed + report.poll_open + report.poll_worse;

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/reports/${report.ref_code}`;
    const text = `${report.title} (${report.ref_code}) — ${report.barangay}, ${report.lgu_name}\n${shareUrl}`;
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const streetViewUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${report.lat},${report.lng}`;
  const satDelta = 0.0018;
  const satPreviewUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=${report.lng - satDelta},${report.lat - satDelta * 0.55},${report.lng + satDelta},${report.lat + satDelta * 0.55}&bboxSR=4326&imageSR=3857&size=680,320&format=jpg&f=image`;
  const hasPhotos = (report.photos?.length ?? 0) > 0;

  return (
    <div className="flex flex-col h-full">
      <div className="shrink-0 flex items-center justify-between gap-2 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 md:py-2.5 bg-gradient-to-br from-[#C81E28] via-[#B41922] to-[#8F121B] text-white md:bg-none md:bg-white md:text-[#15171A] md:border-b md:border-[#15171A]/10">
        <button
          type="button"
          onClick={onBack}
          className="press flex items-center gap-2 text-[14px] font-semibold text-white md:text-[#15171A] md:hover:text-[#C81E28] cursor-pointer"
        >
          <span className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 md:bg-[#F0EEE8] md:hover:bg-[#E5E2D9] md:border-0 flex items-center justify-center">
            <ArrowLeft className="w-4 h-4" />
          </span>
          <span>{t(lang, 'back')}</span>
        </button>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[12.5px] font-semibold text-white bg-white/15 border border-white/20 md:text-[#5F5C55] md:bg-[#F0EEE8] md:border-0 px-2.5 py-1 rounded-full">
            {report.ref_code}
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto sheet-scroll p-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-5 space-y-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold px-2.5 py-1 rounded-full"
              style={{ color: cat.color, backgroundColor: cat.bg }}
            >
              <CategoryIcon id={report.category_id} className="w-3.5 h-3.5" />
              {getCategoryLabel(report.category_id, lang)}
            </span>
            <span
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold px-2.5 py-1 rounded-full"
              style={{ color: status.color, backgroundColor: status.bg }}
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: status.dot }} />
              {status[lang]}
            </span>
          </div>

          <h1 className="font-head font-semibold text-[25px] leading-[1.2] text-[#15171A]">{report.title}</h1>
          <div className="flex items-center gap-1.5 text-[14px] text-[#5F5C55] mt-1.5">
            <MapPin className="w-4 h-4 text-[#C81E28] shrink-0" />
            <span>
              {report.barangay}, {report.lgu_name}
            </span>
          </div>
          {report.address_hint && <p className="text-[13.5px] text-[#5F5C55] mt-1 pl-5">{report.address_hint}</p>}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => onUpvote(report)}
            className={`press flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl border text-[12px] font-semibold cursor-pointer ${
              report.has_upvoted
                ? 'bg-[#C81E28] text-white border-[#C81E28]'
                : 'bg-white text-[#15171A] border-[#15171A]/12 hover:bg-[#F6F5F1]'
            }`}
          >
            <ThumbsUp className="w-4 h-4" />
            <span className="tabular">{report.has_upvoted ? t(lang, 'upvoted') : t(lang, 'upvote')} ({report.upvote_count})</span>
          </button>

          <a
            href={`https://www.google.com/maps/search/?api=1&query=${report.lat},${report.lng}`}
            target="_blank"
            rel="noreferrer"
            className="press flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl border border-[#15171A]/12 bg-white text-[#15171A] hover:bg-[#F6F5F1] text-[12px] font-semibold"
          >
            <Navigation className="w-4 h-4 text-[#B45309]" />
            <span>{t(lang, 'directions')}</span>
          </a>

          <a
            href={streetViewUrl}
            target="_blank"
            rel="noreferrer"
            className="press flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl border border-[#15171A]/12 bg-white text-[#15171A] hover:bg-[#F6F5F1] text-[12px] font-semibold"
          >
            <ExternalLink className="w-4 h-4 text-[#075985]" />
            <span>Street View</span>
          </a>

          <button
            type="button"
            onClick={handleShare}
            className="press flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl border border-[#15171A]/12 bg-white text-[#15171A] hover:bg-[#F6F5F1] text-[12px] font-semibold cursor-pointer"
          >
            <Share2 className="w-4 h-4 text-[#5F5C55]" />
            <span>{copied ? t(lang, 'copied') : t(lang, 'share')}</span>
          </button>
        </div>

        {!hasPhotos && (
          <a
            href={streetViewUrl}
            target="_blank"
            rel="noreferrer"
            className="block relative rounded-2xl overflow-hidden border border-[#15171A]/10 bg-[#EAE7DF] group"
          >
            <img
              src={satPreviewUrl}
              alt={`Satellite view of ${report.barangay}, ${report.lgu_name}`}
              loading="lazy"
              className="w-full h-[156px] object-cover group-hover:scale-[1.02] transition-transform duration-300"
            />
            <span
              aria-hidden="true"
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#C81E28] border-2 border-white shadow-[0_0_0_5px_rgba(200,30,40,0.28)]"
            />
            <span className="absolute left-2.5 bottom-2.5 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-sm text-white text-[11px] font-medium">
              Satellite view · Esri
            </span>
          </a>
        )}

        <div className="bg-white rounded-2xl border border-[#15171A]/10 p-4">
          <p className="text-[15px] leading-relaxed text-[#15171A]/90">{report.description}</p>
        </div>

        <div className="bg-[#F0EEE8] rounded-2xl p-3.5 border border-[#15171A]/8">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="font-semibold text-[14px] text-[#15171A]">{t(lang, 'pollQuestion')}</span>
            <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#5F5C55] tabular">
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: citizen.dot }} />
              {totalVotes} checks
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'fixed', label: t(lang, 'pollFixed'), count: report.poll_fixed, active: 'bg-[#166534] text-white border-[#166534]' },
                { id: 'open', label: t(lang, 'pollOpen'), count: report.poll_open, active: 'bg-[#B45309] text-white border-[#B45309]' },
                { id: 'worse', label: t(lang, 'pollWorse'), count: report.poll_worse, active: 'bg-[#C81E28] text-white border-[#C81E28]' },
              ] as const
            ).map((opt) => {
              const selected = report.user_poll_vote === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onVotePoll(report, opt.id)}
                  className={`press py-2 px-2 rounded-xl border text-[13px] font-semibold cursor-pointer ${
                    selected ? opt.active : 'bg-white text-[#15171A] border-[#15171A]/10 hover:bg-white/80'
                  }`}
                >
                  <div>{opt.label}</div>
                  <div className="tabular text-[12px] opacity-80 mt-0.5">{opt.count}</div>
                </button>
              );
            })}
          </div>
          {report.user_poll_vote && (
            <p className="text-[12px] text-[#166534] font-medium mt-2 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {t(lang, 'pollThanks')}
            </p>
          )}
        </div>

        {report.official_status === 'awaiting_lgu_rep' ? (
          <div className="border-l-4 border-[#EA580C] bg-[#FFEDD5]/70 rounded-r-xl p-3 text-[13px] text-[#9A3412]">
            <div className="flex items-center gap-1.5 font-semibold">
              <ShieldAlert className="w-4 h-4" />
              {t(lang, 'awaitingRepBadge')}
            </div>
            <p className="mt-1 leading-snug">{t(lang, 'awaitingRepDesc')}</p>
          </div>
        ) : (
          report.official_note && (
            <div className="border-l-4 border-[#C81E28] bg-white rounded-r-xl p-3 border-y border-r border-[#15171A]/8">
              <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#5F5C55]">
                {report.office_name || 'LGU Action Desk'}
              </div>
              <p className="text-[14px] text-[#15171A] mt-1 leading-relaxed">{report.official_note}</p>
            </div>
          )
        )}

        <div className="bg-white rounded-2xl border border-[#15171A]/10 p-3.5">
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-[14px] font-semibold text-[#15171A] flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-[#B45309]" />
              {t(lang, 'photosTitle')}
            </h3>
          </div>
          {report.photos.length > 0 ? (
            <div className="space-y-3">
              {(() => {
                const beforePhotos = report.photos.filter((p) => p.slot !== 'followup');
                const afterPhotos = report.photos.filter((p) => p.slot === 'followup');
                return (
                  <>
                    {beforePhotos.length > 0 && (
                      <div>
                        {afterPhotos.length > 0 && (
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5F5C55] mb-1.5">
                            Before (Citizen Report)
                          </div>
                        )}
                        <div className="grid grid-cols-3 gap-2">
                          {beforePhotos.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() =>
                                setLightboxUrl({ url: p.url, label: `Before · ${p.slot} · ${formatBytes(p.size_bytes)}` })
                              }
                              className="press relative aspect-square rounded-xl overflow-hidden border border-[#15171A]/10 bg-[#F0EEE8] cursor-zoom-in text-left"
                            >
                              <img src={p.url} alt={p.slot} className="w-full h-full object-cover" />
                              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-1.5 py-1 text-[10px] text-white flex justify-between">
                                <span className="capitalize">{p.slot}</span>
                                <span className="tabular">{formatBytes(p.size_bytes)}</span>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {afterPhotos.length > 0 && (
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#166534] mb-1.5 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          After (Official LGU Resolution Proof)
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {afterPhotos.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() =>
                                setLightboxUrl({ url: p.url, label: `After (Resolved Proof) · ${formatBytes(p.size_bytes)}` })
                              }
                              className="press relative aspect-square rounded-xl overflow-hidden border-2 border-[#16A34A]/50 bg-[#F0EEE8] cursor-zoom-in text-left"
                            >
                              <img src={p.url} alt="Resolution proof" className="w-full h-full object-cover" />
                              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#166534]/85 to-transparent px-1.5 py-1 text-[10px] text-white flex justify-between">
                                <span>After</span>
                                <span className="tabular">{formatBytes(p.size_bytes)}</span>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          ) : (
            <p className="text-[13px] text-[#5F5C55]">{t(lang, 'noPhotosYet')}</p>
          )}
        </div>

        {report.updates && report.updates.length > 0 && (
          <div className="bg-white rounded-2xl border border-[#15171A]/10 p-3.5">
            <h3 className="text-[14px] font-semibold text-[#15171A] mb-3">{t(lang, 'timelineTitle')}</h3>
            <div className="space-y-3 border-l-2 border-[#15171A]/12 pl-3.5 ml-1">
              {report.updates.map((upd, idx) => (
                <div key={upd.id} className="relative">
                  <span
                    className={`absolute -left-[19px] top-1 w-2.5 h-2.5 rounded-full border-2 border-white ${
                      idx === report.updates!.length - 1 ? 'bg-[#C81E28]' : 'bg-[#D97706]'
                    }`}
                  />
                  <div className="flex items-center justify-between gap-2 text-[12px] text-[#5F5C55]">
                    <span className="font-semibold text-[#15171A]">{upd.actor_label}</span>
                    <span>{formatRelativeTime(upd.created_at, lang)}</span>
                  </div>
                  <p className="text-[13.5px] text-[#15171A]/85 mt-0.5 leading-snug">{upd.message}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="bg-white rounded-2xl border border-[#15171A]/10 overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-[#15171A]/8 text-[13.5px] font-semibold text-[#15171A]">
            {t(lang, 'recordTitle')}
          </div>
          <dl className="divide-y divide-[#15171A]/8 text-[13px]">
            {[
              ['Ref Code', report.ref_code],
              ['LGU', `${report.lgu_name} (${report.region})`],
              ['Barangay', report.barangay],
              ['Date Seen', report.date_seen],
              ['Coordinates', `${report.lat.toFixed(5)}, ${report.lng.toFixed(5)}`],
              ['Citizen Status', lang === 'tl' ? citizen.tl : citizen.en],
              ['Reporter', 'Anonymous (Zero-PII Token)'],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-3 px-3.5 py-2">
                <dt className="text-[#5F5C55]">{k}</dt>
                <dd className="font-medium text-[#15171A] text-right tabular">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {/* Full-screen Photo Lightbox */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-[70] bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="Close photo"
            className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl.url}
            alt={lightboxUrl.label}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[80dvh] rounded-2xl object-contain shadow-2xl"
          />
          <div className="mt-3 text-[13px] font-medium text-white/85 capitalize">{lightboxUrl.label}</div>
        </div>
      )}
    </div>
  );
};
