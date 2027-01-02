import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, X } from 'lucide-react';
import type { Lang, Lgu } from '../lib/types';

interface ClaimLguModalProps {
  lang: Lang;
  lgus: Lgu[];
  defaultLguId?: string;
  onBackToMenu: () => void;
  onClose: () => void;
}

export const ClaimLguModal: React.FC<ClaimLguModalProps> = ({
  lang,
  lgus,
  defaultLguId,
  onBackToMenu,
  onClose,
}) => {
  const pick = (m: Record<Lang, string>) => m[lang];
  const [lguId, setLguId] = useState(defaultLguId || lgus[0]?.id || '');
  const [fullName, setFullName] = useState('');
  const [officeTitle, setOfficeTitle] = useState('');
  const [email, setEmail] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [proofNote, setProofNote] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [openedAt] = useState(() => Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!fullName.trim() || !officeTitle.trim() || !email.trim() || !lguId) {
      setError('Please fill in all required fields.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/lgu-applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lguId,
          fullName: fullName.trim(),
          officeTitle: officeTitle.trim(),
          email: email.trim().toLowerCase(),
          contactNumber: contactNumber.trim() || undefined,
          proofNote: proofNote.trim() || undefined,
          website: honeypot,
          elapsedMs: Date.now() - openedAt,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Could not submit application right now.');
        return;
      }
      setSubmitted(true);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#F6F5F1] sm:bg-black/45 sm:backdrop-blur-[2px] p-0 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Apply as LGU Representative"
        onClick={(e) => e.stopPropagation()}
        className="w-full h-[100dvh] rounded-none sm:h-auto sm:max-w-[540px] sm:max-h-[92dvh] sm:rounded-3xl bg-[#F6F5F1] border-0 sm:border sm:border-[#15171A]/12 sm:shadow-2xl flex flex-col overflow-hidden animate-page-in"
      >
        <div className="shrink-0 flex items-start justify-between gap-3 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-4 sm:pt-4 bg-gradient-to-br from-[#C81E28] via-[#B41922] to-[#8F121B] text-white">
          <div className="flex items-start gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToMenu}
              aria-label="Back to menu"
              className="press shrink-0 mt-0.5 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h2 className="font-head font-bold text-[20px] leading-tight text-white">
                {pick({
                  tl: 'I-claim ang LGU Ninyo',
                  en: 'Claim Your LGU',
                  il: 'I-claim ti LGU Yo',
                  bi: 'I-claim Inyong LGU',
                })}
              </h2>
              <p className="text-[12.5px] text-white/80 mt-0.5">
                {pick({
                  tl: 'Manu-manong vine-verify ng Super Admin ang bawat application.',
                  en: 'Every application is manually reviewed by a Super Admin.',
                  il: 'Manu-mano nga i-verify ti Super Admin ti tunggal application.',
                  bi: 'Manu-manong i-verify sa Super Admin ang matag application.',
                })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="press shrink-0 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto sheet-scroll p-5 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:pb-5">
          {submitted ? (
            <div className="bg-white rounded-2xl border border-[#15171A]/10 p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#DCFCE7] text-[#166534] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="font-head font-bold text-[20px] text-[#15171A]">
                {pick({
                  tl: 'Na-submit na ang application!',
                  en: 'Application submitted!',
                  il: 'Nai-submiten ti application!',
                  bi: 'Na-submit na ang application!',
                })}
              </h3>
              <p className="text-[14px] text-[#5F5C55] leading-relaxed">
                {pick({
                  tl: 'Ire-review ito ng Super Admin para masiguradong legitimate ang applicant. Kapag na-approve, makakapag-login ka na sa LGU Admin gamit ang email mo.',
                  en: 'A Super Admin will review your request to verify legitimacy. Once approved, you can sign in to LGU Admin using your email.',
                  il: 'I-review daytoy ti Super Admin. No ma-approve, mabalin ka ag-login iti LGU Admin babaen ti email mo.',
                  bi: 'I-review ni sa Super Admin. Kung ma-approve, pwede na ka mo-login sa LGU Admin gamit imong email.',
                })}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="press mt-2 px-6 py-2.5 rounded-xl bg-[#15171A] text-white text-[14px] font-semibold cursor-pointer"
              >
                {pick({ tl: 'Tapos na', en: 'Done', il: 'Nalpasen', bi: 'Human na' })}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Honeypot */}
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

              <div>
                <label className="block text-[12.5px] font-semibold text-[#15171A] mb-1">
                  City / Municipality *
                </label>
                <select
                  required
                  value={lguId}
                  onChange={(e) => setLguId(e.target.value)}
                  className="w-full rounded-xl bg-white border border-[#15171A]/15 px-3 py-2.5 text-[14px] text-[#15171A] focus:outline-none focus:border-[#C81E28]"
                >
                  {lgus.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} — {l.province}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[12.5px] font-semibold text-[#15171A] mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g., Juan Dela Cruz"
                  className="w-full rounded-xl bg-white border border-[#15171A]/15 px-3 py-2.5 text-[14px] focus:outline-none focus:border-[#C81E28]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-semibold text-[#15171A] mb-1">
                  Office / Position *
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={officeTitle}
                  onChange={(e) => setOfficeTitle(e.target.value)}
                  placeholder="e.g., City Engineering Office / PIO"
                  className="w-full rounded-xl bg-white border border-[#15171A]/15 px-3 py-2.5 text-[14px] focus:outline-none focus:border-[#C81E28]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-semibold text-[#15171A] mb-1">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    maxLength={160}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="office@city.gov.ph"
                    className="w-full rounded-xl bg-white border border-[#15171A]/15 px-3 py-2.5 text-[14px] focus:outline-none focus:border-[#C81E28]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-semibold text-[#15171A] mb-1">
                    Contact Number (optional)
                  </label>
                  <input
                    type="tel"
                    maxLength={40}
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    placeholder="09XX XXX XXXX"
                    className="w-full rounded-xl bg-white border border-[#15171A]/15 px-3 py-2.5 text-[14px] focus:outline-none focus:border-[#C81E28]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12.5px] font-semibold text-[#15171A] mb-1">
                  Verification Note / Official Page Link (optional)
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={proofNote}
                  onChange={(e) => setProofNote(e.target.value)}
                  placeholder="Share an official LGU Facebook page, website, or office details to help verify your request."
                  className="w-full rounded-xl bg-white border border-[#15171A]/15 px-3 py-2.5 text-[14px] focus:outline-none focus:border-[#C81E28] resize-none"
                />
              </div>

              {error && (
                <div className="rounded-xl bg-[#FEE2E2] border border-[#C81E28]/25 text-[#991B1B] text-[13px] px-3.5 py-2.5">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="press w-full py-3 rounded-xl bg-[#C81E28] hover:bg-[#A91620] disabled:opacity-60 text-white text-[14.5px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {pick({
                  tl: 'I-submit ang Application',
                  en: 'Submit Application',
                  il: 'I-submit ti Application',
                  bi: 'I-submit ang Application',
                })}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
