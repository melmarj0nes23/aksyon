import React, { useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronDown,
  Code2,
  Eye,
  HandHeart,
  MapPin,
  Shield,
  ShieldCheck,
  Target,
  Users,
  X,
} from 'lucide-react';
import type { InfoPageId } from './BrandMenuModal';
import type { Lang } from '../lib/types';

interface InfoPageModalProps {
  page: InfoPageId;
  lang: Lang;
  onBackToMenu: () => void;
  onClose: () => void;
  onOpenReport: () => void;
  onOpenProgress: () => void;
}

const PAGE_TITLES: Record<InfoPageId, { title: Record<Lang, string>; subtitle: Record<Lang, string> }> = {
  about: {
    title: {
      tl: 'Tungkol sa AksyonPH',
      en: 'About AksyonPH',
      il: 'Maipanggep iti AksyonPH',
      bi: 'Bahin sa AksyonPH',
    },
    subtitle: {
      tl: 'Independent at transparent na pag-report ng problema sa buong Pilipinas',
      en: 'Independent, transparent civic issue reporting for the Philippines',
      il: 'Independent ken transparent a pag-report ti problema iti Pilipinas',
      bi: 'Independent ug transparent nga pag-report sa problema sa Pilipinas',
    },
  },
  'how-it-works': {
    title: {
      tl: 'Paano Ito Gumagana',
      en: 'How It Works',
      il: 'Kasano Daytoy Agandar',
      bi: 'Unsaon Paggamit',
    },
    subtitle: {
      tl: 'Mag-report ng sira o hazard in under a minute. Hindi kailangan ng account.',
      en: 'Report a hazard in under a minute. No account required.',
      il: 'Ag-report ti dadael iti nababa ngem maysa a minuto. Di masapul ti account.',
      bi: 'Pag-report og guba sulod sa usa ka minuto. Dili kinahanglan og account.',
    },
  },
  contribute: {
    title: {
      tl: 'Paano Tumulong',
      en: 'How to Contribute',
      il: 'Kasano Makatulong',
      bi: 'Unsaon Pagtabang',
    },
    subtitle: {
      tl: 'Residents, volunteers, LGU offices, at devs, lahat pwedeng makiisa',
      en: 'Every resident, volunteer, LGU office, and developer can help',
      il: 'Residents, volunteers, LGU offices, ken devs, mabalin makipaset amin',
      bi: 'Residents, volunteers, LGU offices, ug devs, tanan pwede motabang',
    },
  },
  faq: {
    title: {
      tl: 'Mga Tanong (FAQs)',
      en: 'Frequently Asked Questions',
      il: 'Dagiti Saludsod (FAQs)',
      bi: 'Mga Pangutana (FAQs)',
    },
    subtitle: {
      tl: 'Tungkol sa privacy, reporting limits, verification, at LGU onboarding',
      en: 'Privacy, reporting limits, verification, and LGU onboarding',
      il: 'Maipanggep iti privacy, limits, verification, ken LGU onboarding',
      bi: 'Bahin sa privacy, limits, verification, ug LGU onboarding',
    },
  },
  terms: {
    title: { tl: 'Terms of Use', en: 'Terms of Use', il: 'Terms of Use', bi: 'Terms of Use' },
    subtitle: {
      tl: 'Simple guidelines para manatiling safe, tapat, at helpful ang AksyonPH',
      en: 'Simple guidelines to keep AksyonPH safe, honest, and useful',
      il: 'Simple a palagip tapno natalged ken pudno ti AksyonPH',
      bi: 'Simple nga guidelines para safe, tinuod, ug helpful ang AksyonPH',
    },
  },
  privacy: {
    title: { tl: 'Privacy Policy', en: 'Privacy Policy', il: 'Privacy Policy', bi: 'Privacy Policy' },
    subtitle: {
      tl: 'Ginawa talaga para safe at Zero-PII ang bawat citizen',
      en: 'Built from the ground up with Zero-PII anonymity for citizens',
      il: 'Naaramid tapno safe ken Zero-PII ti tunggal citizen',
      bi: 'Gihimo gyud para safe ug Zero-PII ang matag citizen',
    },
  },
};

const FAQ_ITEMS: Array<{ q: Record<Lang, string>; a: Record<Lang, string> }> = [
  {
    q: {
      tl: 'Kailangan ko ba ng account o phone number para mag-report?',
      en: 'Do I need an account or phone number to submit a report?',
      il: 'Masapul ko kadi ti account wenno numero ti selpon tapno ag-report?',
      bi: 'Kinahanglan ba ko og account o cellphone number para mag-report?',
    },
    a: {
      tl: 'Hindi. 100% anonymous ang pag-report, pag-upvote, at pag-check. Isang local anonymous token lang ang naka-save sa browser mo para mabalikan mo yung mga AKL- reference codes mo.',
      en: 'No. Resident reporting, upvoting, and verification polls are 100% anonymous. Your browser stores only a local anonymous token so you can revisit your submitted AKL- reference codes.',
      il: 'Saan. 100% anonymous ti panag-report, panag-upvote, ken panag-check. Maysa laeng nga anonymous token ti mai-save iti browser mo tapno masublian mo dagiti AKL- code mo.',
      bi: 'Dili. 100% anonymous ang pag-report, pag-upvote, ug pag-check. Usa ra ka local anonymous token ang ma-save sa imong browser para mabalikan nimo imong mga AKL- reference codes.',
    },
  },
  {
    q: {
      tl: 'Makikita ba ng iba yung IP address o GPS data galing sa picture ko?',
      en: 'Can anyone see my IP address or phone GPS data from my photo?',
      il: 'Makita kadi ti sabali ti IP address wenno GPS data manipud iti litratok?',
      bi: 'Makita ba sa uban ang akong IP address o GPS data gikan sa akong litrato?',
    },
    a: {
      tl: 'Hindi. Bago pa ma-upload, nire-resize at kino-compress sa WebP (max 250 KB) ang photo at tinatanggal lahat ng EXIF/GPS metadata direkta sa phone mo. Hindi rin kasama ang IP hash o reporter token sa public APIs.',
      en: 'No. Photos are resized, re-encoded to WebP (max 250 KB), and stripped of all EXIF/GPS metadata on your device before uploading. Public report APIs never expose IP hashes or reporter tokens.',
      il: 'Saan. Sakbay a mai-upload, mai-compress iti WebP (max 250 KB) ti litrato ken maikkat amin nga EXIF/GPS metadata mismo iti selpon mo. Awan met ti IP hash iti public APIs.',
      bi: 'Dili. Sa dili pa ma-upload, i-compress sa WebP (max 250 KB) ang litrato ug tangtangon tanang EXIF/GPS metadata mismo sa imong phone. Walay IP hash nga gipagawas sa public APIs.',
    },
  },
  {
    q: {
      tl: 'Paano kung "Awaiting LGU Rep" pa yung nakalagay sa lungsod o bayan namin?',
      en: 'What happens if my city or municipality says "Awaiting LGU Rep"?',
      il: 'Kasanon no "Awaiting LGU Rep" pay ti nakalagay iti siudad wenno ili mi?',
      bi: 'Unsay mahitabo kung "Awaiting LGU Rep" pa ang nakabutang sa among syudad o lungsod?',
    },
    a: {
      tl: 'Pasok pa rin ang report mo at makikita agad sa mapa! Pwede itong i-upvote at i-check ng mga kapitbahay habang hinihintay pa natin ang verified LGU admin na mag-onboard.',
      en: 'Your report is still accepted and published publicly on the map so neighbors can see, upvote, and verify it while waiting for a verified city or municipal administrator to onboard.',
      il: 'Maawat latta ti report mo ken makita dagus iti mapa! Mabalin daytoy nga i-upvote ken i-check dagiti kaarruba bayat nga ur-urayen ti verified LGU admin.',
      bi: 'Dawaton gihapon imong report ug makita dayon sa mapa! Pwede ni i-upvote ug i-check sa mga silingan samtang naghuwat pa og verified LGU admin.',
    },
  },
  {
    q: {
      tl: 'Bakit may limit na 3 reports kada oras?',
      en: 'Why is there a limit of 3 reports per hour?',
      il: 'Apay nga adda limit a 3 a report kada oras?',
      bi: 'Nganong naay limit nga 3 ka report kada oras?',
    },
    a: {
      tl: 'Para maiwasan ang spam pero sapat pa rin para sa commuters at residents na maraming nakikitang tunay na hazard. CGNAT-friendly rin ito para sa Globe, Smart, DITO, at Converge users.',
      en: 'To protect the platform from spam while still allowing active commuters and barangay residents to report multiple genuine hazards. Limits are CGNAT-friendly for Globe, Smart, DITO, and Converge users.',
      il: 'Tapno maliklikan ti spam ngem umanay latta para kadagiti commuters ken residents nga adu ti makitkita a pudno a problema. CGNAT-friendly met daytoy para iti Globe, Smart, DITO, ken Converge.',
      bi: 'Aron malikayan ang spam pero igo gihapon para sa commuters ug residents nga daghang nakit-an nga tinuod nga hazard. CGNAT-friendly pud ni para sa Globe, Smart, DITO, ug Converge.',
    },
  },
  {
    q: {
      tl: 'Paano gumagana yung "Nandiyan pa ba ito?" verification poll?',
      en: 'How does the "Naayos na ba?" citizen verification poll work?',
      il: 'Kasano agandar ti "Adda pay laeng daytoy?" a poll?',
      bi: 'Unsaon paggamit ang "Naa pa ba ni?" nga verification poll?',
    },
    a: {
      tl: 'Kahit sinong dumadaan sa lugar pwedeng mag-tap ng Ayos na, Nandiyan pa, o Lumala. Anonymous din ito, at nakakatulong para siguradong totoo sa aktuwal ang status ng bawat report.',
      en: 'Anyone passing by a reported location can anonymously tap Fixed (Ayos na), Still there (Nandiyan pa), or Worse (Lumala). This keeps official LGU updates honest and grounded in reality.',
      il: 'Uray siasino a lumabas iti lugar mabalin ag-tap iti Nasimpaen, Adda pay, wenno Kimmaro. Anonymous met daytoy tapno sigurado a pudno ti status ti tunggal report.',
      bi: 'Bisan kinsa nga muagi sa lugar pwede mo-tap sa Naayo na, Naa pa, o Migrabe. Anonymous pud ni aron sigurado nga tinuod gyud ang status sa matag report.',
    },
  },
  {
    q: {
      tl: 'Official government website ba ang AksyonPH?',
      en: 'Is AksyonPH an official government website?',
      il: 'Official government website kadi ti AksyonPH?',
      bi: 'Official government website ba ang AksyonPH?',
    },
    a: {
      tl: 'Hindi. Independent civic initiative ang AksyonPH na ginawa para matulungan ang bawat Pinoy na i-document ang local issues at makipagtulungan nang maayos sa LGUs sa lahat ng 1,634 lungsod at bayan.',
      en: 'No. AksyonPH is an independent civic initiative designed to help everyday Filipinos document local issues and partner constructively with LGUs across all 1,634 cities and municipalities.',
      il: 'Saan. Independent civic initiative ti AksyonPH a naaramid tapno makatulong iti tunggal Pilipino ken makikoordinar kadagiti LGUs iti amin nga 1,634 a siudad ken ili.',
      bi: 'Dili. Independent civic initiative ang AksyonPH nga gihimo aron matabangan ang matag Pinoy ug makigtambayayong sa mga LGU sa tanang 1,634 ka syudad ug lungsod.',
    },
  },
];

export const InfoPageModal: React.FC<InfoPageModalProps> = ({
  page,
  lang,
  onBackToMenu,
  onClose,
  onOpenReport,
  onOpenProgress,
}) => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const meta = PAGE_TITLES[page];
  const pick = (m: Record<Lang, string>) => m[lang];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#F6F5F1] sm:bg-black/45 sm:backdrop-blur-[2px] p-0 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={meta.title[lang]}
        onClick={(e) => e.stopPropagation()}
        className="w-full h-[100dvh] rounded-none sm:h-auto sm:max-w-[680px] sm:max-h-[92dvh] sm:rounded-3xl bg-[#F6F5F1] border-0 sm:border sm:border-[#15171A]/12 sm:shadow-2xl flex flex-col overflow-hidden animate-page-in"
      >
        {/* Header */}
        <div className="shrink-0 flex items-start justify-between gap-3 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-4 sm:pt-4 bg-gradient-to-br from-[#C81E28] via-[#B41922] to-[#8F121B] text-white">
          <div className="flex items-start gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToMenu}
              className="press shrink-0 mt-0.5 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white cursor-pointer"
              aria-label={pick({ tl: 'Balik sa menu', en: 'Back to menu', il: 'Sublian ti menu', bi: 'Balik sa menu' })}
              title={pick({ tl: 'Balik sa menu', en: 'Back to menu', il: 'Sublian ti menu', bi: 'Balik sa menu' })}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h2 className="font-head font-bold text-[21px] leading-tight text-white">
                {meta.title[lang]}
              </h2>
              <p className="text-[13px] text-white/80 mt-0.5">{meta.subtitle[lang]}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={pick({ tl: 'Isara', en: 'Close', il: 'Iserra', bi: 'Sirad-i' })}
            className="press shrink-0 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto sheet-scroll p-5 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:pb-5 space-y-4 text-[14px] leading-relaxed text-[#15171A]/90">
          {page === 'about' && (
            <>
              <div className="bg-white rounded-2xl border border-[#15171A]/10 p-5 space-y-2">
                <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-[#C81E28]">
                  <Target className="w-4 h-4" /> {pick({ tl: 'Mission Namin', en: 'Our Mission', il: 'Mission Mi', bi: 'Among Mission' })}
                </div>
                <p className="text-[14px] leading-relaxed text-[#15171A]">
                  {pick({
                    tl: 'Bigyan ang bawat Pinoy sa kahit anong lungsod o bayan ng mabilis, safe, at anonymous na paraan para i-report ang mga everyday civic hazards at i-track ito nang open hanggang maayos.',
                    en: 'To give every Filipino in every city and municipality a fast, safe, and anonymous way to document everyday civic hazards and track them openly until they are fixed.',
                    il: 'Ikkan ti tunggal Pilipino iti uray ania a siudad wenno ili ti napartak, natalged, ken anonymous a wagas tapno mai-report dagiti problema iti kalsada ken ma-track agingga masimpa.',
                    bi: 'Hatagan ang matag Pinoy sa bisan asang syudad o lungsod og paspas, safe, ug anonymous nga paagi aron ma-report ang mga problema sa barangay ug ma-track hangtod maayo.',
                  })}
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-[#15171A]/10 p-5 space-y-2">
                <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-[#B45309]">
                  <Eye className="w-4 h-4" /> {pick({ tl: 'Vision Namin', en: 'Our Vision', il: 'Vision Mi', bi: 'Among Vision' })}
                </div>
                <p className="text-[14px] leading-relaxed text-[#15171A]">
                  {pick({
                    tl: 'Isang Pilipinas kung saan ang lubak, tambak na basura, madilim na kalsada, baradong kanal, at sirang bangketa ay nakikita agad, naaayos ayon sa tunay na pangangailangan ng residents, at transparent sa tulong ng open collaboration ng community at LGUs.',
                    en: 'A Philippines where potholes, uncollected garbage, dark streets, clogged drains, and broken sidewalks are spotted early, prioritized by real citizen impact, and resolved transparently through open collaboration between communities and LGUs.',
                    il: 'Maysa a Pilipinas a dagiti abut iti kalsada, basura, nasipnget a dalan, nasera a kanal, ken dadael a bangketa ket dagus a makita ken masimpa babaen ti panagtitinnulong ti komunidad ken LGUs.',
                    bi: 'Usa ka Pilipinas diin ang mga lungag sa dalan, basura, ngitngit nga kalye, barado nga kanal, ug guba nga sidewalk makita dayon ug maayo pinaagi sa tinabangay sa komunidad ug LGUs.',
                  })}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    icon: Shield,
                    title: 'Anonymous First',
                    text: pick({
                      tl: 'Walang resident accounts. Hindi kailangan ng pangalan, email, o phone number.',
                      en: 'Zero resident accounts. No names, emails, or phone numbers required.',
                      il: 'Awan resident accounts. Di masapul ti nagan, email, wenno numero.',
                      bi: 'Walay resident accounts. Dili kinahanglan og ngalan, email, o cellphone number.',
                    }),
                  },
                  {
                    icon: MapPin,
                    title: pick({ tl: 'Lahat ng 1,634 LGUs', en: 'All 1,634 LGUs', il: 'Amin nga 1,634 LGUs', bi: 'Tanang 1,634 LGUs' }),
                    text: pick({
                      tl: 'Kasama lahat ng official na lungsod at bayan sa Pilipinas gamit ang PSGC codes.',
                      en: 'Every official Philippine city and municipality mapped with PSGC codes.',
                      il: 'Karaman amin nga official a siudad ken ili iti Pilipinas babaen ti PSGC codes.',
                      bi: 'Apil tanang official nga syudad ug lungsod sa Pilipinas gamit ang PSGC codes.',
                    }),
                  },
                  {
                    icon: CheckCircle2,
                    title: 'Dual Verification',
                    text: pick({
                      tl: 'Sabay ang official LGU updates at totoong check mula sa mga dumadaang citizens.',
                      en: 'Pairs official LGU updates with real-world citizen ground-truth checks.',
                      il: 'Aggiddan ti official LGU updates ken pudno a check dagiti lumabas a citizens.',
                      bi: 'Dungan ang official LGU updates ug tinuod nga check gikan sa mga lumalabay nga citizens.',
                    }),
                  },
                ].map((card) => (
                  <div key={card.title} className="bg-white rounded-2xl border border-[#15171A]/10 p-4 space-y-1.5">
                    <card.icon className="w-5 h-5 text-[#C81E28]" />
                    <div className="font-semibold text-[15px] text-[#15171A]">{card.title}</div>
                    <p className="text-[14px] text-[#5F5C55] leading-relaxed">{card.text}</p>
                  </div>
                ))}
              </div>

              <div className="bg-[#FEF3C7]/70 border border-[#F59E0B]/30 rounded-2xl p-4 text-[14px] leading-relaxed text-[#92400E]">
                <strong>{pick({ tl: 'Paalala:', en: 'Disclaimer:', il: 'Palagip:', bi: 'Pahimangno:' })}</strong>{' '}
                {pick({
                  tl: 'Independent at citizen-built ang AksyonPH. Hindi ito connected o operated ng kahit anong government agency. Kapag life-threatening emergency, tumawag agad sa 911.',
                  en: 'AksyonPH is an independent, citizen-built platform. It is not affiliated with or operated by any government agency. For life-threatening emergencies, always call 911.',
                  il: 'Independent ken inaramid ti citizens ti AksyonPH. Saan a konektado iti uray ania nga ahensia ti gobyerno. No emergency, umawag dagus iti 911.',
                  bi: 'Independent ug gihimo sa citizens ang AksyonPH. Dili ni connected o operated sa bisan unsang government agency. Kung emergency, tawag dayon sa 911.',
                })}
              </div>
            </>
          )}

          {page === 'how-it-works' && (
            <>
              <div className="space-y-3">
                {[
                  {
                    step: '01',
                    title: pick({
                      tl: 'May nakita kang problema? I-pin mo',
                      en: 'Spot an issue & pin it',
                      il: 'Adda nakitam a problema? I-pin mo',
                      bi: 'Naay nakit-an nga problema? I-pin dayon',
                    }),
                    text: pick({
                      tl: 'I-tap ang + Report, pumili sa 8 categories, tapos i-tap ang Autofill via GPS o i-drag ang pulang pin sa eksaktong pwesto.',
                      en: 'Tap + Report, choose one of the 8 civic categories, and tap Autofill via GPS or drag the red pin to the exact spot.',
                      il: 'I-tap ti + Report, piliin ti category, tapno i-tap ti Autofill via GPS wenno i-drag ti nalabaga a pin iti eksakto a lugar.',
                      bi: 'I-tap ang + Report, pili sa category, unya i-tap ang Autofill via GPS o i-drag ang pula nga pin sa saktong lugar.',
                    }),
                    icon: MapPin,
                  },
                  {
                    step: '02',
                    title: pick({
                      tl: 'Mag-attach ng optimized na photo proof',
                      en: 'Attach optimized photo proof',
                      il: 'Agikabil ti optimized a litrato',
                      bi: 'Magbutang og optimized nga litrato',
                    }),
                    text: pick({
                      tl: 'Magdagdag ng hanggang 3 photos (wide view, close-up, landmark). Auto-compressed ito sa ≤ 250 KB WebP at tanggal lahat ng EXIF/GPS metadata direkta sa phone mo.',
                      en: 'Add up to 3 guided photos (wide view, close-up, landmark). Images are auto-compressed to ≤ 250 KB WebP and stripped of EXIF/GPS metadata right on your phone.',
                      il: 'Agikabil agingga 3 a litrato. Auto-compressed daytoy iti ≤ 250 KB WebP ken maikkat ti EXIF/GPS metadata iti mismo a selpon mo.',
                      bi: 'Pagbutang hangtod 3 ka litrato. Auto-compressed ni sa ≤ 250 KB WebP ug tangtangon tanang EXIF/GPS metadata mismo sa imong phone.',
                    }),
                    icon: Camera,
                  },
                  {
                    step: '03',
                    title: pick({
                      tl: 'Kunin ang anonymous mong AKL- code',
                      en: 'Get your anonymous AKL- code',
                      il: 'Alaen ti anonymous nga AKL- code mo',
                      bi: 'Kuhaa imong anonymous nga AKL- code',
                    }),
                    text: pick({
                      tl: 'Live agad sa mapa ang report mo, kahit Inactive pa ang LGU. I-save ang AKL- code para ma-check mo anytime sa Mga Report Ko.',
                      en: 'Your report goes live immediately on the map, even if the LGU is still Inactive. Save your AKL- reference code to check progress anytime in My Reports.',
                      il: 'Makita dagus iti mapa ti report mo uray Inactive pay ti LGU. I-save ti AKL- code tapno ma-check mo uray kaano.',
                      bi: 'Makita dayon sa mapa imong report bisan Inactive pa ang LGU. I-save ang AKL- code aron ma-check nimo bisan kanus-a.',
                    }),
                    icon: ShieldCheck,
                  },
                  {
                    step: '04',
                    title: pick({
                      tl: 'I-upvote, ayusin, at i-verify',
                      en: 'Upvote, resolve & verify',
                      il: 'I-upvote, simpaen, ken i-verify',
                      bi: 'I-upvote, ayohon, ug i-verify',
                    }),
                    text: pick({
                      tl: 'Pwedeng i-upvote ng kapitbahay para iwas duplicate. Nagpo-post ng updates at "After" proof photo ang verified LGU admins, tapos citizens ang magko-confirm sa 1-tap poll.',
                      en: 'Neighbors upvote existing pins to avoid duplicates. Verified LGU admins post updates and "After" proof photos, and citizens confirm via the 1-tap poll.',
                      il: 'Mabalin i-upvote dagiti kaarruba tapno maliklikan ti duplicate. Ag-post met dagiti LGU admins ti updates ken "After" proof photos.',
                      bi: 'Pwede i-upvote sa mga silingan aron malikayan ang duplicate. Mag-post pud ang verified LGU admins og updates ug "After" proof photos.',
                    }),
                    icon: CheckCircle2,
                  },
                ].map((s) => (
                  <div key={s.step} className="bg-white rounded-2xl border border-[#15171A]/10 p-4 flex items-start gap-3.5">
                    <span className="font-head font-bold text-[15px] w-10 h-10 rounded-xl bg-[#FEE2E2] text-[#C81E28] flex items-center justify-center shrink-0 tabular">
                      {s.step}
                    </span>
                    <div>
                      <h3 className="font-semibold text-[15px] text-[#15171A]">{s.title}</h3>
                      <p className="text-[14px] text-[#5F5C55] mt-1 leading-relaxed">{s.text}</p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-col items-center sm:flex-row sm:justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onOpenReport}
                  className="press w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#C81E28] hover:bg-[#A91620] text-white text-[14px] font-semibold text-center cursor-pointer"
                >
                  {pick({ tl: 'Mag-submit ng Report', en: 'Submit a Report', il: 'Ag-submit ti Report', bi: 'Mag-submit og Report' })}
                </button>
                <button
                  type="button"
                  onClick={onOpenProgress}
                  className="press w-full sm:w-auto px-5 py-2.5 rounded-xl bg-white border border-[#15171A]/14 text-[#15171A] text-[14px] font-semibold text-center cursor-pointer"
                >
                  {pick({ tl: 'Tingnan ang Nationwide Progress', en: 'View Nationwide Progress', il: 'Kitaen ti Nationwide Progress', bi: 'Tan-awa ang Nationwide Progress' })}
                </button>
              </div>
            </>
          )}

          {page === 'contribute' && (
            <div className="space-y-3">
              {[
                {
                  icon: MapPin,
                  title: pick({ tl: 'Everyday Citizens', en: 'Everyday Citizens', il: 'Dagiti Citizens', bi: 'Mga Citizens' }),
                  desc: pick({
                    tl: 'I-report ang totoong hazards sa daan, i-upvote yung mga existing na report imbes na gumawa ng duplicate, at sagutan ang "Nandiyan pa ba ito?" poll kapag napadaan ka ulit.',
                    en: 'Report real hazards you encounter on your commute, upvote existing issues instead of duplicating them, and answer "Is this still there?" polls when you pass by again.',
                    il: 'I-report dagiti pudno a problema iti dalan, i-upvote dagiti addan a report, ken sungbatan ti poll no lumabas ka manen.',
                    bi: 'I-report ang tinuod nga hazard sa dalan, i-upvote ang existing na report imbes nga mag-duplicate, ug tubaga ang poll kung muagi ka pag-usab.',
                  }),
                },
                {
                  icon: Users,
                  title: pick({ tl: 'Barangay & Youth Volunteers', en: 'Barangay & Youth Volunteers', il: 'Barangay & Youth Volunteers', bi: 'Barangay & Youth Volunteers' }),
                  desc: pick({
                    tl: 'Tumulong mag-verify ng open tickets, siguraduhing tama ang barangay name, at i-share ang public report links (/reports/AKL-...) sa local groups.',
                    en: 'Help verify open tickets, encourage accurate barangay names, and share public report links (/reports/AKL-...) in local groups.',
                    il: 'Makatulong nga ag-verify ti open tickets ken i-share dagiti link (/reports/AKL-...) kadagiti local groups.',
                    bi: 'Tabang og verify sa open tickets ug i-share ang report links (/reports/AKL-...) sa local groups.',
                  }),
                },
                {
                  icon: ShieldCheck,
                  title: pick({ tl: 'City & Municipal LGU Offices', en: 'City & Municipal LGU Offices', il: 'City & Municipal LGU Offices', bi: 'City & Municipal LGU Offices' }),
                  desc: pick({
                    tl: 'I-claim ang LGU ninyo para maging "Active". May scoped Admin Console ang verified reps na may queue, "After" proof upload, printable report, at CSV export.',
                    en: 'Submit a claim request to activate your LGU. Verified reps get a scoped Admin Console with triage queue, "After" proof uploads, printable reports, and CSV exports.',
                    il: 'I-claim ti LGU yo tapno agbalin nga "Active". Adda Admin Console para kadagiti verified reps nga adda queue ken printable report.',
                    bi: 'I-claim inyong LGU aron mahimong "Active". May Admin Console ang verified reps nga may queue, "After" proof upload, ug printable report.',
                  }),
                },
                {
                  icon: Code2,
                  title: pick({ tl: 'Developers & Open-Source Contributors', en: 'Developers & Open-Source Contributors', il: 'Developers & Contributors', bi: 'Developers & Contributors' }),
                  desc: pick({
                    tl: 'Tumulong sa ibang Philippine languages, accessibility, PSGC data accuracy, at mobile speed.',
                    en: 'Help improve regional language translations, accessibility, PSGC data accuracy, and mobile performance.',
                    il: 'Makatulong kadagiti lokal a pagsasao, accessibility, ken napartak a mobile experience.',
                    bi: 'Tabang sa uban pang lokal nga pinulongan, accessibility, ug paspas nga mobile experience.',
                  }),
                },
              ].map((item) => (
                <div key={item.title} className="bg-white rounded-2xl border border-[#15171A]/10 p-4 flex items-start gap-3.5">
                  <span className="w-10 h-10 rounded-xl bg-[#F0EEE8] text-[#15171A] flex items-center justify-center shrink-0">
                    <item.icon className="w-5 h-5 text-[#B45309]" />
                  </span>
                  <div>
                    <h3 className="font-semibold text-[15px] text-[#15171A]">{item.title}</h3>
                    <p className="text-[14px] text-[#5F5C55] mt-1 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              ))}
              <div className="bg-[#15171A] text-white rounded-2xl p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-[14px]">
                  <HandHeart className="w-5 h-5 text-[#FFDF9A] shrink-0" />
                  <span>
                    {pick({
                      tl: 'Malaking tulong bawat simpleng check para mas safe at malinis ang kalsada natin.',
                      en: 'Every small check helps keep our streets safer and cleaner.',
                      il: 'Dakkel a tulong ti tunggal simple a check tapno natalged ken nadalus ti kalsada tayo.',
                      bi: 'Dako kaayo og tabang ang matag simpleng check para mas safe ug limpyo atong mga dalan.',
                    })}
                  </span>
                </div>
              </div>
            </div>
          )}

          {page === 'faq' && (
            <div className="bg-white rounded-2xl border border-[#15171A]/10 divide-y divide-[#15171A]/8 overflow-hidden">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q.en}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left cursor-pointer hover:bg-[#F6F5F1]"
                    >
                      <span className="font-semibold text-[15px] text-[#15171A]">{item.q[lang]}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#5F5C55] shrink-0 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-4 pb-4 text-[14px] text-[#5F5C55] leading-relaxed">{item.a[lang]}</div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {page === 'terms' && (
            <div className="bg-white rounded-2xl border border-[#15171A]/10 p-5 space-y-4 text-[14px]">
              <section className="space-y-1">
                <h3 className="font-semibold text-[15px] text-[#15171A]">
                  {pick({ tl: '1. Para Saan ang AksyonPH', en: '1. Purpose of AksyonPH', il: '1. Para Sadino ti AksyonPH', bi: '1. Para Asa ang AksyonPH' })}
                </h3>
                <p className="text-[#5F5C55]">
                  {pick({
                    tl: 'Isang public civic reporting platform ang AksyonPH para i-document ang totoong problema sa kalsada, basura, ilaw, kanal, at safety sa Pilipinas. Hindi ito emergency hotline.',
                    en: 'AksyonPH is a public civic reporting platform meant for documenting real infrastructure, sanitation, lighting, drainage, and safety issues across the Philippines. It is not an emergency dispatch service.',
                    il: 'Maysa a public reporting platform ti AksyonPH tapno mai-document dagiti pudno a problema iti kalsada, basura, silaw, kanal, ken safety. Saan daytoy nga emergency hotline.',
                    bi: 'Usa ka public reporting platform ang AksyonPH aron ma-document ang tinuod nga problema sa dalan, basura, suga, kanal, ug safety. Dili ni emergency hotline.',
                  })}
                </p>
              </section>
              <section className="space-y-1">
                <h3 className="font-semibold text-[15px] text-[#15171A]">
                  {pick({ tl: '2. Maayos at Tapat na Pag-report', en: '2. Responsible & Truthful Reporting', il: '2. Nasayaat ken Pudno a Report', bi: '2. Tarong ug Tinuod nga Report' })}
                </h3>
                <p className="text-[#5F5C55]">
                  {pick({
                    tl: 'Huwag mag-submit ng fake reports, spam, paninira ng pribadong tao, o photos na may bata, plate numbers, o loob ng pribadong bahay kung maiiwasan.',
                    en: 'Do not submit fake reports, spam, harassment, defamatory claims targeting private individuals, or photos containing minors, license plates, or private home interiors where avoidable.',
                    il: 'Saan nga ag-submit ti fake reports, spam, panagdadael iti tao, wenno litrato nga adda ubbing, plate numbers, wenno uneg ti pribado a balay.',
                    bi: 'Ayaw pag-submit og fake reports, spam, pangdaot sa pribadong tawo, o litrato nga naay bata, plate numbers, o sulod sa balay.',
                  })}
                </p>
              </section>
              <section className="space-y-1">
                <h3 className="font-semibold text-[15px] text-[#15171A]">
                  {pick({ tl: '3. Public Visibility & Moderation', en: '3. Public Visibility & Moderation', il: '3. Public Visibility ken Moderation', bi: '3. Public Visibility ug Moderation' })}
                </h3>
                <p className="text-[#5F5C55]">
                  {pick({
                    tl: 'Lahat ng submitted reports (title, description, approximate location, category, at compressed photos) ay makikita ng publiko sa mapa. Pwedeng mag-mark ng duplicate, mag-dismiss ng abusive posts, o mag-update ng status ang verified admins.',
                    en: 'All submitted reports (title, description, approximate location, category, and optimized photos) are publicly viewable on the map. Verified admins may mark duplicates, dismiss abusive posts, or update statuses with public notes.',
                    il: 'Amin a report (titulo, detalye, lugar, category, ken litrato) ket makita iti publiko. Mabalin ag-mark ti duplicate wenno ag-update ti status dagiti verified admins.',
                    bi: 'Tanang gi-submit nga report (title, detalye, lugar, category, ug litrato) makita sa publiko. Pwede mag-mark og duplicate o mag-update og status ang verified admins.',
                  })}
                </p>
              </section>
              <section className="space-y-1">
                <h3 className="font-semibold text-[15px] text-[#15171A]">
                  {pick({ tl: '4. Walang Guarantee', en: '4. No Warranty', il: '4. Awan ti Garantia', bi: '4. Walay Garantiya' })}
                </h3>
                <p className="text-[#5F5C55]">
                  {pick({
                    tl: 'Lahat ng info ay "ayon sa report ng citizens" kaya walang guarantee sa completeness o kung kailan ito maaayos ng gobyerno.',
                    en: 'Information is provided “as reported by citizens” without guarantee of completeness or government action timelines.',
                    il: 'Amin nga impormasion ket "kas iti report dagiti citizens" isu nga awan ti garantia no kaano masimpa ti gobyerno.',
                    bi: 'Tanang impormasyon kay "sumala sa report sa citizens" mao nga walay garantiya kung kanus-a gyud kini maayo sa gobyerno.',
                  })}
                </p>
              </section>
            </div>
          )}

          {page === 'privacy' && (
            <div className="bg-white rounded-2xl border border-[#15171A]/10 p-5 space-y-4 text-[14px]">
              <section className="space-y-1">
                <h3 className="font-semibold text-[15px] text-[#15171A]">
                  {pick({ tl: '1. Walang Personal Data para sa Residents', en: '1. Zero Personal Data for Residents', il: '1. Awan Personal Data para iti Residents', bi: '1. Walay Personal Data para sa Residents' })}
                </h3>
                <p className="text-[#5F5C55]">
                  {pick({
                    tl: 'Hindi kami humihingi ng pangalan, email, mobile number, o account para mag-submit ng report, mag-upvote, o sumagot sa verification poll.',
                    en: 'We do not ask for your name, email address, mobile number, or account to submit reports, upvote, or vote in verification polls.',
                    il: 'Saan mi nga agdawdawat ti nagan, email, numero, wenno account tapno ag-report, ag-upvote, wenno sumungbat iti poll.',
                    bi: 'Dili mi mangayo og ngalan, email, cellphone number, o account aron mag-report, mag-upvote, o mutubag sa poll.',
                  })}
                </p>
              </section>
              <section className="space-y-1">
                <h3 className="font-semibold text-[15px] text-[#15171A]">
                  {pick({ tl: '2. Tanggal Lahat ng Photo Metadata', en: '2. Photo Metadata Stripping', il: '2. Maikkat ti Photo Metadata', bi: '2. Tangtangon ang Photo Metadata' })}
                </h3>
                <p className="text-[#5F5C55]">
                  {pick({
                    tl: 'Lahat ng uploaded image ay nire-encode sa browser mo to WebP/JPEG (max 250 KB), kaya automatic na natatanggal ang EXIF metadata (kasama ang phone model, timestamp, at camera GPS) bago pa ito umalis sa phone mo.',
                    en: 'Every uploaded image is re-encoded inside your browser to WebP/JPEG (max 250 KB), automatically stripping EXIF metadata (including phone model, timestamp, and embedded camera GPS) before it ever leaves your device.',
                    il: 'Ma-encode amin a litrato iti browser mo to WebP/JPEG (max 250 KB), tapno dagus a maikkat ti EXIF metadata ken camera GPS sakbay mai-upload.',
                    bi: 'I-re-encode tanang litrato sa imong browser to WebP/JPEG (max 250 KB), aron awtomatik nga matangtang ang EXIF metadata ug camera GPS before ma-upload.',
                  })}
                </p>
              </section>
              <section className="space-y-1">
                <h3 className="font-semibold text-[15px] text-[#15171A]">
                  {pick({ tl: '3. Anti-Spam & IP Privacy', en: '3. Anti-Spam & IP Privacy', il: '3. Anti-Spam ken IP Privacy', bi: '3. Anti-Spam ug IP Privacy' })}
                </h3>
                <p className="text-[#5F5C55]">
                  {pick({
                    tl: 'Hindi kami nagse-save ng IP addresses o IP hashes sa public report records. Gumagamit lang ang rate limiting ng short-lived, daily-rotated SHA-256 hashes na naka-store nang hiwalay at auto-deleted.',
                    en: 'We do not store IP addresses or IP hashes on public report records. Rate limiting uses short-lived, daily-rotated SHA-256 hashes stored separately and automatically purged.',
                    il: 'Saan mi nga i-save ti IP address wenno IP hash kadagiti public reports. Short-lived ken auto-deleted ti rate-limit hash.',
                    bi: 'Dili mi mag-save og IP address o IP hash sa public reports. Short-lived ug auto-deleted ra ang gigamit para sa rate limiting.',
                  })}
                </p>
              </section>
              <section className="space-y-1">
                <h3 className="font-semibold text-[15px] text-[#15171A]">
                  {pick({ tl: '4. Local Storage & Admin Accounts', en: '4. Local Storage & Admin Accounts', il: '4. Local Storage ken Admin Accounts', bi: '4. Local Storage ug Admin Accounts' })}
                </h3>
                <p className="text-[#5F5C55]">
                  {pick({
                    tl: 'Isang random anonymous device token lang ang naka-save sa browser mo (para sa 1-per-device upvotes at "Mga Report Ko" history). Authorized LGU Admin Reps lang ang nagla-login via Clerk para mag-manage ng reports.',
                    en: 'Your browser stores a random anonymous device token (for 1-per-device upvotes and “My Reports” history). Only authorized LGU Admin Representatives sign in via Clerk to triage reports.',
                    il: 'Maysa laeng a random anonymous token ti mai-save iti browser mo. Dagiti verified LGU Admins laeng ti ag-login babaen ti Clerk.',
                    bi: 'Usa ra ka random anonymous token ang ma-save sa imong browser. Ang verified LGU Admins lang ang mag-login via Clerk.',
                  })}
                </p>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
