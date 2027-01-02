import { getDeviceToken, saveReportRef } from './deviceToken';
import { SEED_LGUS, SEED_REPORTS } from './seedData';
import type { CategoryId, CivicReport, Lgu, OfficialStatus, PhotoSlot, PollVote } from './types';

const LOCAL_REPORTS_KEY = 'aksyon_lgu_local_reports_v1';

// Sample reports are for local development only, so a failed request never shows them to the public.
const SAMPLE_REPORTS: CivicReport[] = import.meta.env.DEV ? SEED_REPORTS : [];

function loadLocalReports(): CivicReport[] {
  try {
    const raw = localStorage.getItem(LOCAL_REPORTS_KEY);
    if (!raw) return SAMPLE_REPORTS;
    return JSON.parse(raw) as CivicReport[];
  } catch {
    return SAMPLE_REPORTS;
  }
}

function saveLocalReports(reports: CivicReport[]): void {
  try {
    localStorage.setItem(LOCAL_REPORTS_KEY, JSON.stringify(reports));
  } catch {
    // ignore quota issues when storing preview data URLs
  }
}

function generateLocalRef(): string {
  const year = String(new Date().getFullYear()).slice(-2);
  const num = Math.floor(1000 + Math.random() * 9000);
  return `AKL-${year}-${num}`;
}

const LGUS_CACHE_KEY = 'aksyon_lgu_psgc_cache_v2';
const LGUS_CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours client cache (persists across tabs, saves D1 reads)

export interface ApproximateGeo {
  lat: number;
  lng: number;
  city: string | null;
  region: string | null;
  country: string | null;
}

export async function fetchApproximateLocation(): Promise<ApproximateGeo | null> {
  try {
    const res = await fetch('/api/geo', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      ok?: boolean;
      lat?: number | null;
      lng?: number | null;
      city?: string | null;
      region?: string | null;
      country?: string | null;
    };
    if (!data.ok || typeof data.lat !== 'number' || typeof data.lng !== 'number') return null;
    if (!Number.isFinite(data.lat) || !Number.isFinite(data.lng)) return null;
    return {
      lat: data.lat,
      lng: data.lng,
      city: data.city ?? null,
      region: data.region ?? null,
      country: data.country ?? null,
    };
  } catch {
    return null;
  }
}

export async function fetchLgus(): Promise<Lgu[]> {
  try {
    const cachedRaw = localStorage.getItem(LGUS_CACHE_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as { ts: number; lgus: Lgu[] };
      if (Date.now() - parsed.ts < LGUS_CACHE_TTL_MS && parsed.lgus.length > 0) {
        return parsed.lgus;
      }
    }
  } catch {
    // ignore storage errors
  }

  try {
    const res = await fetch('/api/lgus');
    if (res.ok) {
      const data = (await res.json()) as {
        lgus?: Lgu[];
        active?: Array<{ id: string; office_name: string | null; response_sla_hours: number | null }>;
        stats?: Array<{ lgu_id: string; report_count: number; resolved_count: number }>;
      };

      let merged: Lgu[] | null = null;
      if (data.active && data.stats) {
        const activeMap = new Map(data.active.map((a) => [a.id, a]));
        const statsMap = new Map(data.stats.map((s) => [s.lgu_id, s]));
        merged = SEED_LGUS.map((l) => {
          const act = activeMap.get(l.id);
          const st = statsMap.get(l.id);
          return {
            ...l,
            admin_status: act ? 'active' : 'awaiting_rep',
            office_name: act?.office_name ?? null,
            response_sla_hours: act?.response_sla_hours ?? l.response_sla_hours,
            report_count: st?.report_count ?? 0,
            resolved_count: st?.resolved_count ?? 0,
          };
        });
      } else if (data.lgus && data.lgus.length > 0) {
        merged = data.lgus;
      }

      if (merged && merged.length > 0) {
        try {
          localStorage.setItem(LGUS_CACHE_KEY, JSON.stringify({ ts: Date.now(), lgus: merged }));
        } catch {
          // ignore quota issues
        }
        return merged;
      }
    }
  } catch {
    // Worker not running locally — fall back to mirror seed dataset
  }
  return SEED_LGUS;
}

export async function fetchReports(): Promise<CivicReport[]> {
  try {
    const res = await fetch('/api/reports', { headers: { 'X-Device-Token': getDeviceToken() } });
    if (res.ok) {
      const data = (await res.json()) as { reports?: CivicReport[] };
      if (data.reports) return data.reports;
    }
  } catch {
    // Fall back to local state mirrored from 0002_seed.sql
  }
  return loadLocalReports();
}

export interface CreateReportInput {
  lgu: Lgu;
  barangay: string;
  addressHint: string;
  categoryId: CategoryId;
  title: string;
  description: string;
  lat: number;
  lng: number;
  dateSeen: string;
  website?: string;
  elapsedMs?: number;
  photos: Array<{ slot: PhotoSlot; file: File; previewUrl: string; sizeBytes: number; mimeType: string }>;
}

export async function createReport(input: CreateReportInput): Promise<CivicReport> {
  const deviceToken = getDeviceToken();
  const initialStatus: OfficialStatus = input.lgu.admin_status === 'active' ? 'submitted' : 'awaiting_lgu_rep';

  try {
    const res = await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Device-Token': deviceToken },
      body: JSON.stringify({
        lguId: input.lgu.id,
        barangay: input.barangay,
        addressHint: input.addressHint,
        categoryId: input.categoryId,
        title: input.title,
        description: input.description,
        lat: input.lat,
        lng: input.lng,
        dateSeen: input.dateSeen,
        website: input.website,
        elapsedMs: input.elapsedMs,
      }),
    });

    if (res.status === 429 || res.status === 409 || res.status === 400 || res.status === 403) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || 'Submission blocked by anti-spam protection.');
    }

    if (res.ok) {
      const created = (await res.json()) as { id: string; ref_code: string; official_status: OfficialStatus };
      const uploadedPhotos: CivicReport['photos'] = [];

      for (const p of input.photos) {
        const fd = new FormData();
        fd.append('file', p.file);
        fd.append('slot', p.slot);
        const pRes = await fetch(`/api/reports/${created.id}/photos`, {
          method: 'POST',
          headers: { 'X-Device-Token': deviceToken },
          body: fd,
        });
        if (pRes.ok) {
          const pData = (await pRes.json()) as { id: string; slot: PhotoSlot; url: string; size_bytes: number };
          uploadedPhotos.push({
            id: pData.id,
            slot: pData.slot,
            url: pData.url,
            mime_type: p.mimeType,
            size_bytes: pData.size_bytes,
          });
        }
      }

      saveReportRef({
        ref_code: created.ref_code,
        title: input.title,
        lgu_name: input.lgu.name,
        created_at: new Date().toISOString(),
      });

      const refreshed = await fetch(`/api/reports/${created.ref_code}`, {
        headers: { 'X-Device-Token': deviceToken },
      });
      if (refreshed.ok) {
        const data = (await refreshed.json()) as { report: CivicReport };
        return data.report;
      }
    }
  } catch (err) {
    if (err instanceof Error && !err.message.includes('fetch')) {
      throw err;
    }
    // Worker offline: persist seamlessly to local state
  }

  const now = new Date().toISOString();
  const refCode = generateLocalRef();
  const report: CivicReport = {
    id: `rpt-${Date.now().toString(36)}`,
    ref_code: refCode,
    lgu_id: input.lgu.id,
    lgu_name: input.lgu.name,
    province: input.lgu.province,
    region: input.lgu.region,
    lgu_admin_status: input.lgu.admin_status,
    office_name: input.lgu.office_name,
    barangay: input.barangay,
    address_hint: input.addressHint || null,
    category_id: input.categoryId,
    title: input.title,
    description: input.description,
    lat: input.lat,
    lng: input.lng,
    date_seen: input.dateSeen,
    official_status: initialStatus,
    official_note: null,
    citizen_status: 'unverified',
    upvote_count: 1,
    has_upvoted: true,
    poll_fixed: 0,
    poll_open: 0,
    poll_worse: 0,
    photos: input.photos.map((p, idx) => ({
      id: `ph-${Date.now()}-${idx}`,
      slot: p.slot,
      url: p.previewUrl,
      mime_type: p.mimeType,
      size_bytes: p.sizeBytes,
    })),
    updates: [
      {
        id: `upd-${Date.now()}`,
        actor_type: 'system',
        actor_label: 'AksyonPH',
        status: initialStatus,
        message:
          initialStatus === 'awaiting_lgu_rep'
            ? `Live sa mapa para makita ng publiko habang hinihintay ang verified ${input.lgu.name} admin rep.`
            : `Na-submit nang anonymous at na-route sa ${input.lgu.office_name || input.lgu.name}.`,
        created_at: now,
      },
    ],
    created_at: now,
    updated_at: now,
  };

  const current = loadLocalReports();
  saveLocalReports([report, ...current]);
  saveReportRef({
    ref_code: refCode,
    title: input.title,
    lgu_name: input.lgu.name,
    created_at: now,
  });
  return report;
}

export async function toggleUpvote(report: CivicReport): Promise<{ has_upvoted: boolean; upvote_count: number }> {
  try {
    const res = await fetch(`/api/reports/${report.id}/upvote`, {
      method: 'POST',
      headers: { 'X-Device-Token': getDeviceToken() },
    });
    if (res.ok) return (await res.json()) as { has_upvoted: boolean; upvote_count: number };
  } catch {
    // local fallback
  }
  const hasUpvoted = !report.has_upvoted;
  const upvoteCount = Math.max(1, report.upvote_count + (hasUpvoted ? 1 : -1));
  const list = loadLocalReports().map((r) =>
    r.id === report.id ? { ...r, has_upvoted: hasUpvoted, upvote_count: upvoteCount } : r
  );
  saveLocalReports(list);
  return { has_upvoted: hasUpvoted, upvote_count: upvoteCount };
}

export async function submitPollVote(
  report: CivicReport,
  vote: PollVote
): Promise<{ poll_fixed: number; poll_open: number; poll_worse: number; citizen_status: CivicReport['citizen_status'] }> {
  try {
    const res = await fetch(`/api/reports/${report.id}/poll`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Device-Token': getDeviceToken() },
      body: JSON.stringify({ vote }),
    });
    if (res.ok) return await res.json();
  } catch {
    // local fallback
  }
  const prev = report.user_poll_vote;
  let fixed = report.poll_fixed - (prev === 'fixed' ? 1 : 0) + (vote === 'fixed' ? 1 : 0);
  let open = report.poll_open - (prev === 'open' ? 1 : 0) + (vote === 'open' ? 1 : 0);
  let worse = report.poll_worse - (prev === 'worse' ? 1 : 0) + (vote === 'worse' ? 1 : 0);
  fixed = Math.max(0, fixed);
  open = Math.max(0, open);
  worse = Math.max(0, worse);

  const total = fixed + open + worse;
  let citizenStatus: CivicReport['citizen_status'] = 'unverified';
  if (total > 0) {
    if (fixed >= total * 0.65) citizenStatus = 'confirmed_fixed';
    else if (open + worse >= total * 0.65) citizenStatus = 'confirmed_open';
    else citizenStatus = 'mixed';
  }

  const list = loadLocalReports().map((r) =>
    r.id === report.id
      ? { ...r, poll_fixed: fixed, poll_open: open, poll_worse: worse, citizen_status: citizenStatus, user_poll_vote: vote }
      : r
  );
  saveLocalReports(list);
  return { poll_fixed: fixed, poll_open: open, poll_worse: worse, citizen_status: citizenStatus };
}

export interface LguAdminUser {
  id: string;
  lgu_id: string;
  lgu_name: string;
  email: string;
  full_name: string;
  role: 'lgu_admin' | 'dept_staff' | 'super_admin';
  clerk_user_id: string | null;
  verified_at: string | null;
  created_at: string;
}

// Local copies are only for dev without a Worker. On the live site a failed save has to show an error.
function canUseLocalCopy(res: Response | null): boolean {
  return import.meta.env.DEV && (!res || [404, 500, 502].includes(res.status));
}

async function saveError(res: Response | null): Promise<Error> {
  const data = (await res?.json().catch(() => null)) as { error?: string } | null | undefined;
  return new Error(data?.error || 'Not saved. Check your connection and try again.');
}

const LOCAL_ADMINS_KEY = 'aksyon_lgu_local_admins_v1';

const SEED_LOCAL_ADMINS: LguAdminUser[] = [
  {
    id: 'adm-qc-01',
    lgu_id: 'ph-ncr-quezon-city',
    lgu_name: 'Quezon City',
    email: 'action122@quezoncity.gov.ph',
    full_name: 'QC Helpline 122 Action Team',
    role: 'lgu_admin',
    clerk_user_id: null,
    verified_at: '2026-12-20T00:00:00Z',
    created_at: '2026-12-20T00:00:00Z',
  },
  {
    id: 'adm-mnl-01',
    lgu_id: 'ph-ncr-manila',
    lgu_name: 'City of Manila',
    email: 'dispatch@manila.gov.ph',
    full_name: 'Manila Public Works & Dispatch',
    role: 'lgu_admin',
    clerk_user_id: null,
    verified_at: '2026-12-21T00:00:00Z',
    created_at: '2026-12-21T00:00:00Z',
  },
];

function loadLocalAdmins(): LguAdminUser[] {
  try {
    const raw = localStorage.getItem(LOCAL_ADMINS_KEY);
    if (!raw) return SEED_LOCAL_ADMINS;
    return JSON.parse(raw) as LguAdminUser[];
  } catch {
    return SEED_LOCAL_ADMINS;
  }
}

function saveLocalAdmins(users: LguAdminUser[]): void {
  try {
    localStorage.setItem(LOCAL_ADMINS_KEY, JSON.stringify(users));
  } catch {
    // ignore
  }
}

export interface AdminAccessResult {
  allowed: boolean;
  role: 'lgu_admin' | 'dept_staff' | 'super_admin' | 'unassigned';
  lguId: string | null;
  email: string | null;
}

export async function verifyAdminAccess(
  email: string | null | undefined,
  authToken?: string | null
): Promise<AdminAccessResult> {
  const normalized = email?.trim().toLowerCase() || '';

  // 1. Authoritative backend check when Cloudflare Worker is reachable
  try {
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const res = await fetch('/api/admin/me', { headers });
    if (res.ok) {
      const data = (await res.json()) as {
        admin?: { allowed?: boolean; role?: AdminAccessResult['role']; lguId?: string | null; email?: string | null };
      };
      if (data.admin) {
        return {
          allowed: Boolean(data.admin.allowed),
          role: data.admin.role || 'unassigned',
          lguId: data.admin.lguId ?? null,
          email: data.admin.email ?? (normalized || null),
        };
      }
    } else if (res.status === 403 || res.status === 401) {
      return { allowed: false, role: 'unassigned', lguId: null, email: normalized || null };
    }
  } catch {
    // Worker not running locally — fall through to env + local User Access allowlist
  }

  // 2. Check optional bootstrap SUPER_ADMIN_EMAILS env var (comma-separated, never hardcoded)
  const bootstrapRaw =
    import.meta.env.VITE_SUPER_ADMIN_EMAILS || import.meta.env.NEXT_PUBLIC_SUPER_ADMIN_EMAILS || '';
  const bootstrapSet = new Set(
    bootstrapRaw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  if (normalized && bootstrapSet.has(normalized)) {
    return { allowed: true, role: 'super_admin', lguId: null, email: normalized };
  }

  // 3. Strictly check emails added under User Access
  const matched = loadLocalAdmins().find((u) => u.email.trim().toLowerCase() === normalized);
  if (matched) {
    return {
      allowed: true,
      role: matched.role,
      lguId: matched.lgu_id,
      email: matched.email,
    };
  }

  return { allowed: false, role: 'unassigned', lguId: null, email: normalized || null };
}

export async function fetchAdminUsers(authToken?: string | null): Promise<LguAdminUser[]> {
  try {
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const res = await fetch('/api/admin/users', { headers });
    if (res.ok) {
      const data = (await res.json()) as { users?: LguAdminUser[] };
      if (data.users) return data.users;
    }
  } catch {
    // local fallback
  }
  return loadLocalAdmins();
}

export async function createAdminUser(
  input: {
    email: string;
    password?: string;
    fullName: string;
    lgu: Lgu;
    role: 'lgu_admin' | 'dept_staff' | 'super_admin';
    clerkUserId?: string;
  },
  authToken?: string | null
): Promise<LguAdminUser> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const res = await fetch('/api/admin/users', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email: input.email,
      password: input.password,
      fullName: input.fullName,
      lguId: input.lgu.id,
      role: input.role,
      clerkUserId: input.clerkUserId,
    }),
  }).catch(() => null);
  if (res?.ok) {
    const created = (await res.json()) as { id: string; clerk_user_id?: string | null };
    return {
      id: created.id,
      lgu_id: input.lgu.id,
      lgu_name: input.lgu.name,
      email: input.email.trim().toLowerCase(),
      full_name: input.fullName.trim(),
      role: input.role,
      clerk_user_id: created.clerk_user_id ?? input.clerkUserId?.trim() ?? null,
      verified_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    };
  }
  if (!canUseLocalCopy(res)) throw await saveError(res);

  const now = new Date().toISOString();
  const entry: LguAdminUser = {
    id: `adm-${Date.now().toString(36)}`,
    lgu_id: input.lgu.id,
    lgu_name: input.lgu.name,
    email: input.email.trim().toLowerCase(),
    full_name: input.fullName.trim(),
    role: input.role,
    clerk_user_id: input.clerkUserId?.trim() || null,
    verified_at: now,
    created_at: now,
  };
  saveLocalAdmins([entry, ...loadLocalAdmins()]);
  return entry;
}

export async function removeAdminUser(id: string, authToken?: string | null): Promise<void> {
  const headers: Record<string, string> = {};
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const res = await fetch(`/api/admin/users/${id}`, { method: 'DELETE', headers }).catch(() => null);
  if (!res?.ok && !canUseLocalCopy(res)) throw await saveError(res);
  saveLocalAdmins(loadLocalAdmins().filter((u) => u.id !== id));
}

export async function fetchTicketAuditLogs(
  report: CivicReport,
  authToken?: string | null
): Promise<NonNullable<CivicReport['updates']>> {
  try {
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const res = await fetch(`/api/admin/reports/${report.id}/audit`, { headers });
    if (res.ok) {
      const data = (await res.json()) as { logs?: CivicReport['updates'] };
      if (data.logs) return data.logs;
    } else if (res.status === 403 || res.status === 401) {
      return [];
    }
  } catch {
    // local fallback when Worker isn't running
  }
  return [...(report.updates || [])].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

export async function uploadResolutionPhoto(
  report: CivicReport,
  file: File,
  previewUrl: string,
  sizeBytes: number,
  mimeType: string,
  actorLabel: string,
  authToken?: string | null
): Promise<{ photo: CivicReport['photos'][number]; updatedReport: CivicReport }> {
  const fd = new FormData();
  fd.append('file', file);
  const headers: Record<string, string> = {};
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const res = await fetch(`/api/admin/reports/${report.id}/resolution-photo`, {
    method: 'POST',
    headers,
    body: fd,
  }).catch(() => null);
  if (res?.ok) {
    const photo = (await res.json()) as CivicReport['photos'][number];
    const now = new Date().toISOString();
    const updatedReport: CivicReport = {
      ...report,
      photos: [...report.photos, photo],
      updated_at: now,
      updates: [
        ...(report.updates || []),
        {
          id: `upd-${Date.now().toString(36)}`,
          actor_type: 'lgu_admin',
          actor_label: actorLabel,
          status: report.official_status,
          message: `Uploaded official resolution ("After") photo proof (${Math.round(sizeBytes / 1024)} KB).`,
          created_at: now,
        },
      ],
    };
    return { photo, updatedReport };
  }
  if (!canUseLocalCopy(res)) throw await saveError(res);

  // Local fallback
  const now = new Date().toISOString();
  const photo: CivicReport['photos'][number] = {
    id: `ph-res-${Date.now().toString(36)}`,
    slot: 'followup',
    url: previewUrl,
    mime_type: mimeType,
    size_bytes: sizeBytes,
  };
  const updatedReport: CivicReport = {
    ...report,
    photos: [...report.photos, photo],
    updated_at: now,
    updates: [
      ...(report.updates || []),
      {
        id: `upd-${Date.now().toString(36)}`,
        actor_type: 'lgu_admin',
        actor_label: actorLabel,
        status: report.official_status,
        message: `Uploaded official resolution ("After") photo proof (${Math.round(sizeBytes / 1024)} KB).`,
        created_at: now,
      },
    ],
  };
  const list = loadLocalReports().map((r) => (r.id === report.id ? updatedReport : r));
  saveLocalReports(list);
  return { photo, updatedReport };
}

export async function adminUpdateReport(
  report: CivicReport,
  officialStatus: OfficialStatus,
  officialNote: string,
  actorLabel: string,
  authToken?: string | null
): Promise<CivicReport> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const res = await fetch(`/api/admin/reports/${report.id}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ officialStatus, officialNote, actorLabel }),
  }).catch(() => null);
  if (!res?.ok && !canUseLocalCopy(res)) throw await saveError(res);

  const now = new Date().toISOString();
  const updated: CivicReport = {
    ...report,
    official_status: officialStatus,
    official_note: officialNote || report.official_note,
    updated_at: now,
    updates: [
      ...(report.updates || []),
      {
        id: `upd-${Date.now().toString(36)}`,
        actor_type: 'lgu_admin',
        actor_label: actorLabel,
        status: officialStatus,
        message: officialNote || `Status updated to ${officialStatus}.`,
        created_at: now,
      },
    ],
  };

  const list = loadLocalReports().map((r) => (r.id === report.id ? updated : r));
  saveLocalReports(list);
  return updated;
}
