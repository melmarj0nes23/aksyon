import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Send, X } from 'lucide-react';
import type { Lang } from '../lib/types';

interface ContactUsModalProps {
  lang: Lang;
  onBackToMenu: () => void;
  onClose: () => void;
}

const TOPICS: Array<{ id: string; label: Record<Lang, string> }> = [
  { id: 'general', label: { tl: 'Pangkalahatang tanong', en: 'General question', il: 'General a saludsod', bi: 'General nga pangutana' } },
  { id: 'bug', label: { tl: 'Report a bug / issue', en: 'Report a bug / issue', il: 'I-report ti bug / problema', bi: 'I-report ang bug / problema' } },
  { id: 'partnership', label: { tl: 'Partnership / media', en: 'Partnership / media', il: 'Partnership / media', bi: 'Partnership / media' } },
  { id: 'feedback', label: { tl: 'Feedback o suggestion', en: 'Feedback or suggestion', il: 'Feedback wenno suggestion', bi: 'Feedback o suggestion' } },
];

export const ContactUsModal: React.FC<ContactUsModalProps> = ({ lang, onBackToMenu, onClose }) => {
  const pick = (m: Record<Lang, string>) => m[lang];

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('general');
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [openedAt] = useState(() => Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !email.trim() || !message.trim()) {
      setError(
        pick({
          tl: 'Pakilagay ang pangalan, email, at mensahe mo.',
          en: 'Please fill in your name, email, and message.',
          il: 'Pangngaasi nga isurat ti nagan, email, ken mensahem.',
          bi: 'Palihug isulat ang imong ngalan, email, ug mensahe.',
        })
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          topic,
          message: message.trim(),
          website: honeypot,
          elapsedMs: Date.now() - openedAt,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(
          data.error ||
            pick({
              tl: 'Hindi maipadala ngayon. Pakisubukan ulit mamaya.',
              en: 'Could not send your message right now. Please try again later.',
              il: 'Saan a maipatulod ita. Padasen manen inton madamdama.',
              bi: 'Dili mapadala karon. Palihug sulayi pag-usab unya.',
            })
        );
        return;
      }
      setSubmitted(true);
    } catch {
      setError(
        pick({
          tl: 'May network error. Pakicheck ang internet at subukan ulit.',
          en: 'Network error. Please check your connection and try again.',
          il: 'Adda network error. Kitaen ti koneksion ken padasen manen.',
          bi: 'Naay network error. Palihug i-check ang koneksyon ug sulayi pag-usab.',
        })
      );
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
        aria-label="Contact Us"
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
                  tl: 'Contact Us',
                  en: 'Contact Us',
                  il: 'Contact Us',
                  bi: 'Contact Us',
                })}
              </h2>
              <p className="text-[12.5px] text-white/80 mt-0.5">
                {pick({
                  tl: 'May tanong, feedback, o concern? Mag-message lang dito.',
                  en: 'Questions, feedback, or partnership inquiries.',
                  il: 'Adda saludsod, feedback, wenno concern? Ag-message ditoy.',
                  bi: 'Naay pangutana, feedback, o concern? Pag-message diri.',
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
              <div className="w-14 h-14 rounded-full bg-[#DCFCE7] text-[#166534] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="font-head font-bold text-[20px] text-[#15171A]">
                {pick({
                  tl: 'Naipadala na ang message mo!',
                  en: 'Message sent!',
                  il: 'Naipatuloden ti mensahem!',
                  bi: 'Napadala na imong mensahe!',
                })}
              </h3>
              <p className="text-[13.5px] text-[#5F5C55] max-w-[360px] mx-auto leading-relaxed">
                {pick({
                  tl: 'Salamat sa pag-contact. Babasahin ito ng AksyonPH team at magre-reply sa email mo kung kailangan.',
                  en: 'Thanks for reaching out. Our Super Admin team will review your inquiry and reply via email if needed.',
                  il: 'Agyaman iti panag-contact. Basaen daytoy ti AksyonPH team ken ag-reply iti email mo no kasapulan.',
                  bi: 'Salamat sa pag-contact. Basahon kini sa AksyonPH team ug mo-reply sa imong email kung kinahanglan.',
                })}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="press mt-2 px-5 py-2.5 rounded-xl bg-[#15171A] text-white text-[13.5px] font-semibold cursor-pointer"
              >
                {pick({ tl: 'Tapos na', en: 'Done', il: 'Nalpasen', bi: 'Human na' })}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Hidden honeypot for spam bots */}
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-semibold text-[#15171A] mb-1">
                    {pick({ tl: 'Pangalan', en: 'Your Name', il: 'Nagan', bi: 'Ngalan' })} *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Juan Dela Cruz"
                    className="w-full rounded-xl bg-white border border-[#15171A]/15 px-3 py-2.5 text-[14px] focus:outline-none focus:border-[#C81E28]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-semibold text-[#15171A] mb-1">
                    Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="juan@example.com"
                    className="w-full rounded-xl bg-white border border-[#15171A]/15 px-3 py-2.5 text-[14px] focus:outline-none focus:border-[#C81E28]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12.5px] font-semibold text-[#15171A] mb-1">
                  {pick({ tl: 'Tungkol saan?', en: 'Topic', il: 'Maipanggep iti ania?', bi: 'Bahin sa unsa?' })}
                </label>
                <select
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full rounded-xl bg-white border border-[#15171A]/15 px-3 py-2.5 text-[14px] text-[#15171A] focus:outline-none focus:border-[#C81E28]"
                >
                  {TOPICS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label[lang]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[12.5px] font-semibold text-[#15171A] mb-1">
                  {pick({ tl: 'Mensahe', en: 'Message', il: 'Mensahe', bi: 'Mensahe' })} *
                </label>
                <textarea
                  required
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={pick({
                    tl: 'Isulat dito ang tanong, bug report, o suggestion mo...',
                    en: 'Write your question, bug report, or suggestion here...',
                    il: 'Isurat ditoy ti saludsod, bug report, wenno suggestion mo...',
                    bi: 'Isulat diri ang imong pangutana, bug report, o suggestion...',
                  })}
                  className="w-full rounded-xl bg-white border border-[#15171A]/15 px-3 py-2.5 text-[14px] focus:outline-none focus:border-[#C81E28] resize-none"
                />
              </div>

              {error && (
                <div className="rounded-xl bg-[#FEE2E2] border border-[#C81E28]/25 text-[#991B1B] px-3 py-2 text-[13px]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="press w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#C81E28] hover:bg-[#A91620] disabled:opacity-60 text-white text-[14px] font-semibold cursor-pointer"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {pick({
                  tl: 'Ipadala ang Message',
                  en: 'Send Message',
                  il: 'Ipatulod ti Mensahe',
                  bi: 'Ipadala ang Mensahe',
                })}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
