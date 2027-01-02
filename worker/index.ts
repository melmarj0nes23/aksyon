import { createClerkClient, verifyToken } from '@clerk/backend';
import { runAlerts } from './alerts';
import type { Env, OfficialStatus, PhotoSlot, PollVote } from './types';

const DEFAULT_MAX_IMAGE_BYTES = 256000; // Strictly 250 KB max per uploaded photo

interface AuthenticatedAdmin {
  clerkUserId: string;
  email: string | null;
  adminId: string | null;
  lguId: string | null;
  role: 'lgu_admin' | 'dept_staff' | 'super_admin' | 'unassigned';
  fullName: string | null;
  allowed: boolean;
}

function getBootstrapSuperAdmins(env: Env): Set<string> {
  const raw = env.SUPER_ADMIN_EMAILS || '';
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

async function authenticateClerkAdmin(request: Request, env: Env): Promise<AuthenticatedAdmin | null> {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token || !env.CLERK_SECRET_KEY) {
    return null;
  }

  try {
    const payload = await verifyToken(token, {
      secretKey: env.CLERK_SECRET_KEY,
    });
    const clerkUserId = payload.sub;
    if (!clerkUserId) return null;

    // Fetch authoritative email from Clerk so allowlist checks match email added in User Access
    let email: string | null = null;
    try {
      const clerk = createClerkClient({ secretKey: env.CLERK_SECRET_KEY });
      const clerkUser = await clerk.users.getUser(clerkUserId);
      email = clerkUser.emailAddresses?.[0]?.emailAddress?.toLowerCase() ?? null;
    } catch {
      email = null;
    }

    // 1. Check D1 allowlist by clerk_user_id first, then by email
    let admin = await env.DB.prepare(
      'SELECT id, lgu_id, role, full_name, clerk_user_id, email FROM lgu_admins WHERE clerk_user_id = ? AND verified_at IS NOT NULL'
    )
      .bind(clerkUserId)
      .first<{
        id: string;
        lgu_id: string;
        role: 'lgu_admin' | 'dept_staff' | 'super_admin';
        full_name: string;
        clerk_user_id: string | null;
        email: string;
      }>();

    if (!admin && email) {
      admin = await env.DB.prepare(
        'SELECT id, lgu_id, role, full_name, clerk_user_id, email FROM lgu_admins WHERE LOWER(email) = LOWER(?) AND verified_at IS NOT NULL'
      )
        .bind(email)
        .first<{
          id: string;
          lgu_id: string;
          role: 'lgu_admin' | 'dept_staff' | 'super_admin';
          full_name: string;
          clerk_user_id: string | null;
          email: string;
        }>();

      // Auto-bind clerk_user_id on first verified login
      if (admin && !admin.clerk_user_id) {
        await env.DB.prepare('UPDATE lgu_admins SET clerk_user_id = ? WHERE id = ?')
          .bind(clerkUserId, admin.id)
          .run();
      }
    }

    if (admin) {
      return {
        clerkUserId,
        email: email || admin.email,
        adminId: admin.id,
        lguId: admin.lgu_id,
        role: admin.role,
        fullName: admin.full_name,
        allowed: true,
      };
    }

    // 2. Check optional bootstrap SUPER_ADMIN_EMAILS env var
    if (email && getBootstrapSuperAdmins(env).has(email)) {
      return {
        clerkUserId,
        email,
        adminId: 'env-super-admin',
        lguId: null,
        role: 'super_admin',
        fullName: 'Super Admin',
        allowed: true,
      };
    }

    // Signed in with Clerk, but NOT in allowlist
    return {
      clerkUserId,
      email,
      adminId: null,
      lguId: null,
      role: 'unassigned',
      fullName: null,
      allowed: false,
    };
  } catch {
    return null;
  }
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Device-Token',
};

function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...(extraHeaders || {}),
    },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateRefCode(): string {
  const year = String(new Date().getFullYear()).slice(-2);
  const num = Math.floor(1000 + Math.random() * 9000);
  return `AKL-${year}-${num}`;
}

async function checkRateLimit(db: D1Database, bucketKey: string, maxHits: number, ttlSeconds: number): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  const existing = await db
    .prepare('SELECT count, expires_at FROM rate_limits WHERE bucket_key = ?')
    .bind(bucketKey)
    .first<{ count: number; expires_at: number }>();

  if (!existing || existing.expires_at < now) {
    await db
      .prepare('INSERT OR REPLACE INTO rate_limits (bucket_key, count, expires_at) VALUES (?, 1, ?)')
      .bind(bucketKey, now + ttlSeconds)
      .run();
    return true;
  }

  if (existing.count >= maxHits) {
    return false;
  }

  await db
    .prepare('UPDATE rate_limits SET count = count + 1 WHERE bucket_key = ?')
    .bind(bucketKey)
    .run();

  // Opportunistic lightweight cleanup (~2% of calls) so rate_limits never bloats
  if (Math.random() < 0.02) {
    await db.prepare('DELETE FROM rate_limits WHERE expires_at < ?').bind(now).run();
  }
  return true;
}

async function verifyTurnstile(env: Env, token: string | undefined, remoteIp: string | null): Promise<boolean> {
  if (env.TURNSTILE_ENABLED !== 'true' || !env.TURNSTILE_SECRET_KEY) {
    return true;
  }
  if (!token) return false;

  const formData = new FormData();
  formData.append('secret', env.TURNSTILE_SECRET_KEY);
  formData.append('response', token);
  if (remoteIp) formData.append('remoteip', remoteIp);

  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { success?: boolean };
  return Boolean(data.success);
}

function computeCitizenStatus(fixed: number, open: number, worse: number): string {
  const total = fixed + open + worse;
  if (total === 0) return 'unverified';
  const openTotal = open + worse;
  if (fixed >= total * 0.65) return 'confirmed_fixed';
  if (openTotal >= total * 0.65) return 'confirmed_open';
  return 'mixed';
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (!pathname.startsWith('/api/')) {
      // Inject dynamic Open Graph previews when sharing /reports/AKL-... on Facebook/Messenger/X/Viber
      const shareMatch = request.method === 'GET' ? pathname.match(/^\/reports\/(AKL-[A-Za-z0-9-]+)$/i) : null;
      if (shareMatch) {
        const assetRes = await env.ASSETS.fetch(request);
        const contentType = assetRes.headers.get('content-type') || '';
        if (!assetRes.ok || !contentType.includes('text/html')) return assetRes;

        try {
          const refCode = shareMatch[1].toUpperCase();
          const row = await env.DB.prepare(
            `SELECT r.ref_code, r.title, r.barangay, r.description, l.name AS lgu_name,
                    (SELECT p.r2_key FROM report_photos p WHERE p.report_id = r.id LIMIT 1) AS photo_key
             FROM reports r
             LEFT JOIN lgus l ON l.id = r.lgu_id
             WHERE UPPER(r.ref_code) = ?
             LIMIT 1`
          )
            .bind(refCode)
            .first<{
              ref_code: string;
              title: string;
              barangay: string;
              description: string;
              lgu_name: string | null;
              photo_key: string | null;
            }>();

          if (row) {
            const esc = (s: string) =>
              s
                .replace(/&/g, '&amp;')
                .replace(/"/g, '&quot;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');
            const ogTitle = esc(`${row.ref_code} — ${row.title} | AksyonPH`);
            const ogDesc = esc(`${row.barangay}${row.lgu_name ? `, ${row.lgu_name}` : ''}: ${row.description}`.slice(0, 180));
            const ogUrl = esc(`${url.origin}/reports/${row.ref_code}`);
            const ogImg = esc(
              row.photo_key
                ? `${url.origin}/api/photos/${encodeURIComponent(row.photo_key)}`
                : `${url.origin}/og-icon.png`
            );

            let html = await assetRes.text();
            html = html
              .replace(/<title>[^<]*<\/title>/i, `<title>${ogTitle}</title>`)
              .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i, `<meta name="description" content="${ogDesc}" />`)
              .replace(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:title" content="${ogTitle}" />`)
              .replace(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:description" content="${ogDesc}" />`)
              .replace(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:url" content="${ogUrl}" />`)
              .replace(/<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:image" content="${ogImg}" />`)
              .replace(/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:title" content="${ogTitle}" />`)
              .replace(/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:description" content="${ogDesc}" />`)
              .replace(/<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:image" content="${ogImg}" />`);

            const headers = new Headers(assetRes.headers);
            headers.set('Cache-Control', 'public, max-age=60, s-maxage=300');
            return new Response(html, { status: 200, headers });
          }
        } catch {
          // Fall back silently to standard SPA HTML
        }
        return assetRes;
      }

      return env.ASSETS.fetch(request);
    }

    const maxImageBytes = Number(env.MAX_IMAGE_BYTES || DEFAULT_MAX_IMAGE_BYTES);
    const clientIp = request.headers.get('CF-Connecting-IP') || 'local';
    const daySalt = new Date().toISOString().slice(0, 10);
    const ipHash = (await sha256Hex(`${clientIp}:${daySalt}`)).slice(0, 24);
    const deviceToken = request.headers.get('X-Device-Token') || 'anonymous';
    const deviceHash = (await sha256Hex(`aksyon-device:${deviceToken}`)).slice(0, 32);

    try {
      // GET /api/health
      if (pathname === '/api/health' && request.method === 'GET') {
        return json({ ok: true, service: 'AksyonPH API', maxImageBytes });
      }

      // GET /api/geo — zero-cost, zero-storage approximate region/city fallback from Cloudflare edge headers
      // Used only if a visitor declines or cannot obtain browser GPS so they don't fall back to QC.
      if (pathname === '/api/geo' && request.method === 'GET') {
        const cf = (request as Request & { cf?: Record<string, unknown> }).cf;
        const lat = cf?.latitude !== undefined ? Number(cf.latitude) : NaN;
        const lng = cf?.longitude !== undefined ? Number(cf.longitude) : NaN;
        const country = typeof cf?.country === 'string' ? cf.country : null;
        const city = typeof cf?.city === 'string' ? cf.city : null;
        const region = typeof cf?.region === 'string' ? cf.region : null;
        const inPhBounds =
          Number.isFinite(lat) && Number.isFinite(lng) && lat >= 4.0 && lat <= 21.5 && lng >= 116.0 && lng <= 127.5;

        if (!inPhBounds || (country && country !== 'PH')) {
          return json(
            { ok: false, lat: null, lng: null, city: null, region: null, country },
            200,
            { 'Cache-Control': 'private, no-store' }
          );
        }

        return json(
          { ok: true, lat, lng, city, region, country: country || 'PH' },
          200,
          { 'Cache-Control': 'private, no-store' }
        );
      }

      // GET /api/lgus — optimized single aggregate + Cloudflare Edge Cache (6h TTL, purged on admin changes)
      // Avoids running 2 x 1,634 correlated subqueries or re-reading all 1,634 rows on every visitor load!
      if (pathname === '/api/lgus' && request.method === 'GET') {
        const cache = caches.default;
        const cacheKey = new Request(`${url.origin}/api/lgus`, { method: 'GET' });
        const cached = await cache.match(cacheKey);
        if (cached) return cached;

        const [lguRes, statsRes] = await Promise.all([
          env.DB.prepare(
            `SELECT id, psgc_code, name, kind, province, region, center_lat, center_lng, zoom, admin_status, office_name, response_sla_hours
             FROM lgus
             ORDER BY name ASC`
          ).all<Record<string, unknown>>(),
          env.DB.prepare(
            `SELECT lgu_id,
                    COUNT(*) AS report_count,
                    SUM(CASE WHEN official_status = 'resolved' THEN 1 ELSE 0 END) AS resolved_count
             FROM reports
             GROUP BY lgu_id`
          ).all<{ lgu_id: string; report_count: number; resolved_count: number }>(),
        ]);

        const statsMap = new Map(statsRes.results.map((s) => [s.lgu_id, s]));
        const lgus = lguRes.results.map((l) => {
          const st = statsMap.get(String(l.id));
          return {
            ...l,
            report_count: st?.report_count ?? 0,
            resolved_count: st?.resolved_count ?? 0,
          };
        });

        const response = json(
          { lgus },
          200,
          { 'Cache-Control': 'public, max-age=1800, s-maxage=21600, stale-while-revalidate=86400' }
        );
        await cache.put(cacheKey, response.clone());
        return response;
      }

      // GET /api/reports?lguId=...&categoryId=...&status=...&q=...
      if (pathname === '/api/reports' && request.method === 'GET') {
        const lguId = url.searchParams.get('lguId');
        const categoryId = url.searchParams.get('categoryId');
        const status = url.searchParams.get('status');
        const q = url.searchParams.get('q')?.trim();

        const clauses: string[] = [];
        const binds: unknown[] = [];

        if (lguId) {
          clauses.push('r.lgu_id = ?');
          binds.push(lguId);
        }
        if (categoryId && categoryId !== 'all') {
          clauses.push('r.category_id = ?');
          binds.push(categoryId);
        }
        if (status && status !== 'all') {
          clauses.push('r.official_status = ?');
          binds.push(status);
        }
        if (q) {
          clauses.push('(r.title LIKE ? OR r.barangay LIKE ? OR r.ref_code LIKE ?)');
          const like = `%${q}%`;
          binds.push(like, like, like);
        }

        const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
        const stmt = env.DB.prepare(
          `SELECT r.id, r.ref_code, r.lgu_id, r.barangay, r.address_hint, r.category_id,
                  r.title, r.description, r.lat, r.lng, r.date_seen, r.official_status,
                  r.official_note, r.citizen_status, r.upvote_count, r.poll_fixed, r.poll_open,
                  r.poll_worse, r.created_at, r.updated_at,
                  l.name AS lgu_name, l.province, l.region, l.admin_status AS lgu_admin_status, l.office_name
           FROM reports r
           JOIN lgus l ON l.id = r.lgu_id
           ${whereSql}
           ORDER BY r.created_at DESC
           LIMIT 100`
        );
        const rows = binds.length > 0 ? await stmt.bind(...binds).all() : await stmt.all();

        const reports = rows.results as Array<Record<string, unknown>>;
        const reportIds = reports.map((r) => String(r.id));

        const upvotedSet = new Set<string>();
        const photosMap = new Map<string, Array<Record<string, unknown>>>();

        if (reportIds.length > 0) {
          const placeholders = reportIds.map(() => '?').join(',');
          const tasks: Array<Promise<unknown>> = [
            env.DB.prepare(
              `SELECT id, report_id, r2_key, slot, mime_type, size_bytes, width, height
               FROM report_photos WHERE report_id IN (${placeholders})`
            )
              .bind(...reportIds)
              .all<Record<string, unknown>>()
              .then((phRes) => {
                for (const p of phRes.results) {
                  const rid = String(p.report_id);
                  const list = photosMap.get(rid) || [];
                  list.push({
                    ...p,
                    url: `/api/photos/${encodeURIComponent(String(p.r2_key))}`,
                  });
                  photosMap.set(rid, list);
                }
              }),
          ];

          // Skip per-device upvote lookup when caller has no device token
          if (deviceToken !== 'anonymous') {
            tasks.push(
              env.DB.prepare(
                `SELECT report_id FROM report_upvotes WHERE device_hash = ? AND report_id IN (${placeholders})`
              )
                .bind(deviceHash, ...reportIds)
                .all<{ report_id: string }>()
                .then((upRes) => {
                  for (const row of upRes.results) upvotedSet.add(row.report_id);
                })
            );
          }

          await Promise.all(tasks);
        }

        return json(
          {
            reports: reports.map((r) => ({
              ...r,
              has_upvoted: upvotedSet.has(String(r.id)),
              photos: photosMap.get(String(r.id)) || [],
            })),
          },
          200,
          { 'Cache-Control': 'public, max-age=15, s-maxage=30, stale-while-revalidate=60' }
        );
      }

      // GET /api/reports/:refOrId
      const detailMatch = pathname.match(/^\/api\/reports\/([^/]+)$/);
      if (detailMatch && request.method === 'GET') {
        const key = decodeURIComponent(detailMatch[1]);
        const report = await env.DB.prepare(
          `SELECT r.id, r.ref_code, r.lgu_id, r.barangay, r.address_hint, r.category_id,
                  r.title, r.description, r.lat, r.lng, r.date_seen, r.official_status,
                  r.official_note, r.citizen_status, r.upvote_count, r.poll_fixed, r.poll_open,
                  r.poll_worse, r.created_at, r.updated_at,
                  l.name AS lgu_name, l.province, l.region, l.admin_status AS lgu_admin_status, l.office_name
           FROM reports r
           JOIN lgus l ON l.id = r.lgu_id
           WHERE r.id = ? OR UPPER(r.ref_code) = UPPER(?)`
        )
          .bind(key, key)
          .first<Record<string, unknown>>();

        if (!report) return json({ error: 'Report not found' }, 404);

        const rid = String(report.id);
        const [photos, updates, upvoted, poll] = await Promise.all([
          env.DB.prepare('SELECT id, r2_key, slot, mime_type, size_bytes, width, height FROM report_photos WHERE report_id = ?')
            .bind(rid)
            .all<Record<string, unknown>>(),
          env.DB.prepare('SELECT id, actor_type, actor_label, status, message, created_at FROM report_updates WHERE report_id = ? ORDER BY created_at ASC')
            .bind(rid)
            .all(),
          env.DB.prepare('SELECT 1 FROM report_upvotes WHERE report_id = ? AND device_hash = ?')
            .bind(rid, deviceHash)
            .first(),
          env.DB.prepare('SELECT vote FROM verification_polls WHERE report_id = ? AND device_hash = ?')
            .bind(rid, deviceHash)
            .first<{ vote: PollVote }>(),
        ]);

        return json({
          report: {
            ...report,
            has_upvoted: Boolean(upvoted),
            user_poll_vote: poll?.vote ?? null,
            photos: photos.results.map((p) => ({
              ...p,
              url: `/api/photos/${encodeURIComponent(String(p.r2_key))}`,
            })),
            updates: updates.results,
          },
        });
      }

      // POST /api/reports (anonymous creation + invisible anti-spam: 2/hr limit + honeypot + fill timer + burst dedup)
      if (pathname === '/api/reports' && request.method === 'POST') {
        const body = (await request.json()) as {
          lguId: string;
          barangay: string;
          addressHint?: string;
          categoryId: string;
          title: string;
          description: string;
          lat: number;
          lng: number;
          dateSeen: string;
          turnstileToken?: string;
          website?: string;      // Honeypot field — humans leave empty
          elapsedMs?: number;    // Client time spent on Step 2
        };

        // 1. Honeypot trap: silently drop bot submissions without touching D1
        if (body.website && body.website.trim().length > 0) {
          return json({ id: 'dropped', ref_code: 'AKL-00-0000', official_status: 'submitted' }, 201);
        }

        // 2. Minimum fill-time check (3 seconds)
        if (typeof body.elapsedMs === 'number' && body.elapsedMs < 3000) {
          return json({ error: 'Submission was too fast. Please review your report and try again.' }, 400);
        }

        // 3. CGNAT-friendly rate limit: 3 reports/hour per device token, 15/hour per hashed IP
        const hourBucket = new Date().toISOString().slice(0, 13);
        const [ipAllowed, devAllowed] = await Promise.all([
          checkRateLimit(env.DB, `submit:ip:${ipHash}:${hourBucket}`, 15, 3600),
          deviceToken !== 'anonymous'
            ? checkRateLimit(env.DB, `submit:dev:${deviceHash}:${hourBucket}`, 3, 3600)
            : Promise.resolve(true),
        ]);
        if (!ipAllowed || !devAllowed) {
          return json(
            { error: 'Limit reached: you can submit up to 3 reports per hour. Please try again later.' },
            429
          );
        }

        const human = await verifyTurnstile(env, body.turnstileToken, clientIp);
        if (!human) {
          return json({ error: 'Anti-spam verification failed. Please retry.' }, 403);
        }

        if (!body.lguId || !body.categoryId || !body.title?.trim() || !body.barangay?.trim()) {
          return json({ error: 'Missing required fields.' }, 400);
        }

        // 4. 24-hour exact duplicate burst guard
        const dupBurst = await env.DB.prepare(
          `SELECT ref_code FROM reports
           WHERE reporter_token_hash = ?
             AND category_id = ?
             AND LOWER(title) = LOWER(?)
             AND created_at >= strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-24 hours')
           LIMIT 1`
        )
          .bind(deviceHash, body.categoryId, body.title.trim())
          .first<{ ref_code: string }>();
        if (dupBurst) {
          return json(
            { error: `Duplicate report detected. You already submitted this as ${dupBurst.ref_code}.` },
            409
          );
        }

        const lgu = await env.DB.prepare('SELECT id, name, admin_status, office_name FROM lgus WHERE id = ?')
          .bind(body.lguId)
          .first<{ id: string; name: string; admin_status: string; office_name: string | null }>();

        if (!lgu) return json({ error: 'LGU not found.' }, 404);

        const id = `rpt-${crypto.randomUUID().slice(0, 8)}`;
        const refCode = generateRefCode();
        const initialStatus: OfficialStatus = lgu.admin_status === 'active' ? 'submitted' : 'awaiting_lgu_rep';

        await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO reports (
              id, ref_code, lgu_id, barangay, address_hint, category_id, title, description,
              lat, lng, date_seen, official_status, reporter_token_hash
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).bind(
            id,
            refCode,
            lgu.id,
            body.barangay.trim().slice(0, 120),
            body.addressHint?.trim().slice(0, 200) || null,
            body.categoryId,
            body.title.trim().slice(0, 140),
            (body.description || '').trim().slice(0, 1200),
            Number(body.lat),
            Number(body.lng),
            body.dateSeen || new Date().toISOString().slice(0, 10),
            initialStatus,
            deviceHash
          ),
          env.DB.prepare(
            `INSERT INTO report_updates (id, report_id, actor_type, actor_label, status, message)
             VALUES (?, ?, 'system', 'AksyonPH', ?, ?)`
          ).bind(
            `upd-${crypto.randomUUID().slice(0, 8)}`,
            id,
            initialStatus,
            initialStatus === 'awaiting_lgu_rep'
              ? `Live sa mapa para makita ng publiko habang hinihintay ang verified ${lgu.name} admin rep.`
              : `Na-submit nang anonymous at na-route sa ${lgu.office_name || lgu.name}.`
          ),
          env.DB.prepare('INSERT OR IGNORE INTO report_upvotes (report_id, device_hash) VALUES (?, ?)').bind(id, deviceHash),
        ]);

        return json({ id, ref_code: refCode, official_status: initialStatus }, 201);
      }

      // POST /api/reports/:id/photos (strict <= 250 KB R2 upload)
      const photoUploadMatch = pathname.match(/^\/api\/reports\/([^/]+)\/photos$/);
      if (photoUploadMatch && request.method === 'POST') {
        const reportId = decodeURIComponent(photoUploadMatch[1]);
        const formData = await request.formData();
        const rawFile = formData.get('file') as unknown;
        const slot = (formData.get('slot') || 'wide') as PhotoSlot;

        if (
          !rawFile ||
          typeof rawFile !== 'object' ||
          !('arrayBuffer' in rawFile) ||
          !('size' in rawFile) ||
          !('type' in rawFile)
        ) {
          return json({ error: 'Missing image file.' }, 400);
        }
        const file = rawFile as { type: string; size: number; arrayBuffer: () => Promise<ArrayBuffer> };
        if (!['image/webp', 'image/jpeg'].includes(file.type)) {
          return json({ error: 'Only optimized WebP or JPEG images are accepted.' }, 415);
        }
        if (file.size === 0 || file.size > maxImageBytes) {
          return json(
            { error: `Image exceeds max size of ${Math.round(maxImageBytes / 1000)} KB.` },
            413
          );
        }

        const ext = file.type === 'image/webp' ? 'webp' : 'jpg';
        const r2Key = `reports/${reportId}/${slot}-${Date.now()}.${ext}`;
        await env.PHOTOS.put(r2Key, await file.arrayBuffer(), {
          httpMetadata: { contentType: file.type, cacheControl: 'public, max-age=31536000, immutable' },
        });

        const photoId = `ph-${crypto.randomUUID().slice(0, 8)}`;
        await env.DB.prepare(
          `INSERT INTO report_photos (id, report_id, r2_key, slot, mime_type, size_bytes)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
          .bind(photoId, reportId, r2Key, slot, file.type, file.size)
          .run();

        return json({
          id: photoId,
          r2_key: r2Key,
          slot,
          size_bytes: file.size,
          url: `/api/photos/${encodeURIComponent(r2Key)}`,
        }, 201);
      }

      // GET /api/photos/:key (serve R2 optimized image)
      if (pathname.startsWith('/api/photos/') && request.method === 'GET') {
        const key = decodeURIComponent(pathname.replace('/api/photos/', ''));
        const object = await env.PHOTOS.get(key);
        if (!object) return new Response('Not found', { status: 404 });
        const headers = new Headers();
        object.writeHttpMetadata(headers);
        headers.set('etag', object.httpEtag);
        headers.set('cache-control', 'public, max-age=31536000, immutable');
        return new Response(object.body, { headers });
      }

      // POST /api/reports/:id/upvote (toggle anonymous 1-per-device upvote)
      const upvoteMatch = pathname.match(/^\/api\/reports\/([^/]+)\/upvote$/);
      if (upvoteMatch && request.method === 'POST') {
        const reportId = decodeURIComponent(upvoteMatch[1]);
        const existing = await env.DB.prepare(
          'SELECT 1 FROM report_upvotes WHERE report_id = ? AND device_hash = ?'
        )
          .bind(reportId, deviceHash)
          .first();

        if (existing) {
          await env.DB.batch([
            env.DB.prepare('DELETE FROM report_upvotes WHERE report_id = ? AND device_hash = ?').bind(reportId, deviceHash),
            env.DB.prepare('UPDATE reports SET upvote_count = MAX(1, upvote_count - 1) WHERE id = ?').bind(reportId),
          ]);
        } else {
          await env.DB.batch([
            env.DB.prepare('INSERT OR IGNORE INTO report_upvotes (report_id, device_hash) VALUES (?, ?)').bind(reportId, deviceHash),
            env.DB.prepare('UPDATE reports SET upvote_count = upvote_count + 1 WHERE id = ?').bind(reportId),
          ]);
        }

        const updated = await env.DB.prepare('SELECT upvote_count FROM reports WHERE id = ?')
          .bind(reportId)
          .first<{ upvote_count: number }>();

        return json({
          has_upvoted: !existing,
          upvote_count: updated?.upvote_count ?? 1,
        });
      }

      // POST /api/reports/:id/poll (citizen 1-tap verification)
      const pollMatch = pathname.match(/^\/api\/reports\/([^/]+)\/poll$/);
      if (pollMatch && request.method === 'POST') {
        const reportId = decodeURIComponent(pollMatch[1]);
        const { vote } = (await request.json()) as { vote: PollVote };
        if (!['fixed', 'open', 'worse'].includes(vote)) {
          return json({ error: 'Invalid vote.' }, 400);
        }

        await env.DB.prepare(
          'INSERT OR REPLACE INTO verification_polls (report_id, device_hash, vote) VALUES (?, ?, ?)'
        )
          .bind(reportId, deviceHash, vote)
          .run();

        const counts = await env.DB.prepare(
          `SELECT
            SUM(CASE WHEN vote = 'fixed' THEN 1 ELSE 0 END) AS fixed,
            SUM(CASE WHEN vote = 'open' THEN 1 ELSE 0 END) AS open,
            SUM(CASE WHEN vote = 'worse' THEN 1 ELSE 0 END) AS worse
           FROM verification_polls WHERE report_id = ?`
        )
          .bind(reportId)
          .first<{ fixed: number; open: number; worse: number }>();

        const f = Number(counts?.fixed || 0);
        const o = Number(counts?.open || 0);
        const w = Number(counts?.worse || 0);
        const citizenStatus = computeCitizenStatus(f, o, w);

        await env.DB.prepare(
          'UPDATE reports SET poll_fixed = ?, poll_open = ?, poll_worse = ?, citizen_status = ? WHERE id = ?'
        )
          .bind(f, o, w, citizenStatus, reportId)
          .run();

        return json({ poll_fixed: f, poll_open: o, poll_worse: w, citizen_status: citizenStatus });
      }

      // GET /api/admin/me (strict allowlist check)
      if (pathname === '/api/admin/me' && request.method === 'GET') {
        const admin = await authenticateClerkAdmin(request, env);
        if (!admin) return json({ error: 'Unauthorized' }, 401);
        if (!admin.allowed) {
          return json({ error: 'Access denied. Your email is not allowlisted.', admin }, 403);
        }
        return json({ admin });
      }

      // GET /api/admin/users (super_admin only)
      if (pathname === '/api/admin/users' && request.method === 'GET') {
        const admin = await authenticateClerkAdmin(request, env);
        if (!admin) return json({ error: 'Unauthorized' }, 401);
        if (!admin.allowed || admin.role !== 'super_admin') {
          return json({ error: 'Forbidden: Super Admin access required.' }, 403);
        }

        const rows = await env.DB.prepare(
          `SELECT a.id, a.lgu_id, l.name AS lgu_name, a.email, a.full_name, a.title, a.role, a.clerk_user_id, a.verified_at, a.created_at
           FROM lgu_admins a
           JOIN lgus l ON l.id = a.lgu_id
           ORDER BY a.created_at DESC`
        ).all();
        return json({ users: rows.results });
      }

      // POST /api/admin/users (super_admin only — create real Clerk user w/ email + password + privilege)
      if (pathname === '/api/admin/users' && request.method === 'POST') {
        const admin = await authenticateClerkAdmin(request, env);
        if (!admin) return json({ error: 'Unauthorized' }, 401);
        if (!admin.allowed || admin.role !== 'super_admin') {
          return json({ error: 'Forbidden: Super Admin access required.' }, 403);
        }

        const body = (await request.json()) as {
          email: string;
          password?: string;
          fullName: string;
          lguId: string;
          role?: 'lgu_admin' | 'dept_staff' | 'super_admin';
          clerkUserId?: string;
        };

        if (!body.email?.trim() || !body.fullName?.trim() || !body.lguId) {
          return json({ error: 'Email, full name, and LGU are required.' }, 400);
        }

        const role = body.role || 'lgu_admin';
        let clerkUserId: string | null = body.clerkUserId?.trim() || null;

        // If password is provided and Clerk secret key is configured, provision the user directly in Clerk
        if (body.password && env.CLERK_SECRET_KEY) {
          if (body.password.length < 8) {
            return json({ error: 'Password must be at least 8 characters.' }, 400);
          }
          try {
            const clerk = createClerkClient({ secretKey: env.CLERK_SECRET_KEY });
            const [firstName, ...rest] = body.fullName.trim().split(/\s+/);
            const createdClerk = await clerk.users.createUser({
              emailAddress: [body.email.trim().toLowerCase()],
              password: body.password,
              firstName,
              lastName: rest.join(' ') || undefined,
              publicMetadata: {
                role,
                lguId: body.lguId,
              },
            });
            clerkUserId = createdClerk.id;
          } catch (err) {
            const clerkErr = err as {
              errors?: Array<{ longMessage?: string; message?: string }>;
              message?: string;
            };
            const detail =
              clerkErr.errors?.[0]?.longMessage ||
              clerkErr.errors?.[0]?.message ||
              clerkErr.message ||
              'Failed to create user in Clerk.';
            return json({ error: detail }, 400);
          }
        }

        const id = `adm-${crypto.randomUUID().slice(0, 8)}`;
        const now = new Date().toISOString();

        await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO lgu_admins (id, lgu_id, email, full_name, role, clerk_user_id, password_hash, verified_at)
             VALUES (?, ?, ?, ?, ?, ?, 'clerk-managed', ?)`
          ).bind(
            id,
            body.lguId,
            body.email.trim().toLowerCase(),
            body.fullName.trim(),
            role,
            clerkUserId,
            now
          ),
          env.DB.prepare(`UPDATE lgus SET admin_status = 'active' WHERE id = ?`).bind(body.lguId),
        ]);

        await caches.default.delete(new Request(`${url.origin}/api/lgus`, { method: 'GET' }));
        return json({ ok: true, id, clerk_user_id: clerkUserId }, 201);
      }

      // DELETE /api/admin/users/:id (super_admin only — revoke LGU admin access)
      const adminUserDeleteMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)$/);
      if (adminUserDeleteMatch && request.method === 'DELETE') {
        const admin = await authenticateClerkAdmin(request, env);
        if (!admin) return json({ error: 'Unauthorized' }, 401);
        if (!admin.allowed || admin.role !== 'super_admin') {
          return json({ error: 'Forbidden: Super Admin access required.' }, 403);
        }

        const userId = decodeURIComponent(adminUserDeleteMatch[1]);
        const existing = await env.DB.prepare('SELECT id, lgu_id FROM lgu_admins WHERE id = ?')
          .bind(userId)
          .first<{ id: string; lgu_id: string }>();
        if (!existing) return json({ error: 'Admin user not found.' }, 404);

        await env.DB.prepare('DELETE FROM lgu_admins WHERE id = ?').bind(userId).run();

        const remaining = await env.DB.prepare(
          'SELECT COUNT(*) AS cnt FROM lgu_admins WHERE lgu_id = ? AND verified_at IS NOT NULL'
        )
          .bind(existing.lgu_id)
          .first<{ cnt: number }>();

        if ((remaining?.cnt ?? 0) === 0) {
          await env.DB.prepare(`UPDATE lgus SET admin_status = 'awaiting_rep' WHERE id = ?`)
            .bind(existing.lgu_id)
            .run();
          await caches.default.delete(new Request(`${url.origin}/api/lgus`, { method: 'GET' }));
        }

        return json({ ok: true });
      }

      // POST /api/inquiries (public — submit Contact Us inquiry for super_admin review)
      if (pathname === '/api/inquiries' && request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as {
          name?: string;
          email?: string;
          topic?: string;
          message?: string;
          website?: string;
          elapsedMs?: number;
        } | null;

        if (!body) return json({ error: 'Invalid request body.' }, 400);
        // Anti-spam honeypot & minimum fill timer
        if (body.website && String(body.website).trim() !== '') {
          return json({ ok: true, id: 'ignored' }, 201);
        }
        if (typeof body.elapsedMs === 'number' && body.elapsedMs < 2000) {
          return json({ error: 'Please take a moment to complete the form.' }, 400);
        }

        const name = String(body.name || '').trim().slice(0, 120);
        const email = String(body.email || '').trim().toLowerCase().slice(0, 160);
        const allowedTopics = new Set(['general', 'bug', 'partnership', 'feedback']);
        const rawTopic = String(body.topic || 'general').trim().toLowerCase();
        const topic = allowedTopics.has(rawTopic) ? rawTopic : 'general';
        const message = String(body.message || '').trim().slice(0, 2000);

        if (!name || !email || !email.includes('@') || !message) {
          return json({ error: 'Please provide your name, a valid email address, and a message.' }, 400);
        }

        const okRate = await checkRateLimit(env.DB, `inq:${ipHash}`, 5, 3600);
        if (!okRate) {
          return json({ error: 'Too many messages sent recently. Please try again later.' }, 429);
        }

        const id = `inq-${crypto.randomUUID().slice(0, 8)}`;
        await env.DB.prepare(
          `INSERT INTO inquiries (id, name, email, topic, message, status)
           VALUES (?, ?, ?, ?, ?, 'new')`
        )
          .bind(id, name, email, topic, message)
          .run();

        return json({ ok: true, id }, 201);
      }

      // GET /api/admin/inquiries (super_admin only)
      if (pathname === '/api/admin/inquiries' && request.method === 'GET') {
        const admin = await authenticateClerkAdmin(request, env);
        if (!admin) return json({ error: 'Unauthorized' }, 401);
        if (!admin.allowed || admin.role !== 'super_admin') {
          return json({ error: 'Forbidden: Super Admin access required.' }, 403);
        }

        const rows = await env.DB.prepare(
          `SELECT id, name, email, topic, message, status, reviewed_by, reviewed_at, created_at
           FROM inquiries
           ORDER BY CASE WHEN status = 'new' THEN 0 WHEN status = 'read' THEN 1 ELSE 2 END, created_at DESC
           LIMIT 100`
        ).all<Record<string, unknown>>();

        return json({ inquiries: rows.results });
      }

      // POST /api/admin/inquiries/:id/status (super_admin only)
      const inqStatusMatch = pathname.match(/^\/api\/admin\/inquiries\/([^/]+)\/status$/);
      if (inqStatusMatch && request.method === 'POST') {
        const admin = await authenticateClerkAdmin(request, env);
        if (!admin) return json({ error: 'Unauthorized' }, 401);
        if (!admin.allowed || admin.role !== 'super_admin') {
          return json({ error: 'Forbidden: Super Admin access required.' }, 403);
        }

        const inquiryId = decodeURIComponent(inqStatusMatch[1]);
        const body = (await request.json().catch(() => null)) as {
          status?: 'read' | 'resolved';
        } | null;

        if (!body || (body.status !== 'read' && body.status !== 'resolved')) {
          return json({ error: 'Invalid status.' }, 400);
        }

        const now = new Date().toISOString();
        await env.DB.prepare(
          `UPDATE inquiries SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?`
        )
          .bind(body.status, admin.email || admin.clerkUserId || 'super_admin', now, inquiryId)
          .run();

        return json({ ok: true, id: inquiryId, status: body.status });
      }

      // POST /api/lgu-applications (public — submit LGU Rep onboarding request for super_admin review)
      if (pathname === '/api/lgu-applications' && request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as {
          lguId?: string;
          fullName?: string;
          officeTitle?: string;
          email?: string;
          contactNumber?: string;
          proofNote?: string;
          website?: string;
          elapsedMs?: number;
        } | null;

        if (!body) return json({ error: 'Invalid request body.' }, 400);
        // Anti-spam honeypot & minimum fill timer
        if (body.website && String(body.website).trim() !== '') {
          return json({ ok: true, id: 'ignored' }, 201);
        }
        if (typeof body.elapsedMs === 'number' && body.elapsedMs < 2000) {
          return json({ error: 'Please take a moment to complete the form.' }, 400);
        }

        const lguId = String(body.lguId || '').trim();
        const fullName = String(body.fullName || '').trim().slice(0, 120);
        const officeTitle = String(body.officeTitle || '').trim().slice(0, 140);
        const email = String(body.email || '').trim().toLowerCase().slice(0, 160);
        const contactNumber = body.contactNumber ? String(body.contactNumber).trim().slice(0, 40) : null;
        const proofNote = body.proofNote ? String(body.proofNote).trim().slice(0, 500) : null;

        if (!lguId || !fullName || !officeTitle || !email || !email.includes('@')) {
          return json({ error: 'Please provide valid LGU, name, office, and email address.' }, 400);
        }

        const okRate = await checkRateLimit(env.DB, `app:${ipHash}`, 3, 3600);
        if (!okRate) {
          return json({ error: 'Too many applications submitted recently. Please try again later.' }, 429);
        }

        const id = `lguapp-${crypto.randomUUID().slice(0, 8)}`;
        await env.DB.prepare(
          `INSERT INTO lgu_applications (id, lgu_id, full_name, office_title, email, contact_number, proof_note, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`
        )
          .bind(id, lguId, fullName, officeTitle, email, contactNumber, proofNote)
          .run();

        return json({ ok: true, id }, 201);
      }

      // GET /api/admin/applications (super_admin only)
      if (pathname === '/api/admin/applications' && request.method === 'GET') {
        const admin = await authenticateClerkAdmin(request, env);
        if (!admin) return json({ error: 'Unauthorized' }, 401);
        if (!admin.allowed || admin.role !== 'super_admin') {
          return json({ error: 'Forbidden: Super Admin access required.' }, 403);
        }

        const rows = await env.DB.prepare(
          `SELECT a.id, a.lgu_id, l.name AS lgu_name, l.province AS lgu_province,
                  a.full_name, a.office_title, a.email, a.contact_number, a.proof_note,
                  a.status, a.reviewed_by, a.reviewed_at, a.created_at
           FROM lgu_applications a
           LEFT JOIN lgus l ON l.id = a.lgu_id
           ORDER BY CASE WHEN a.status = 'pending' THEN 0 ELSE 1 END, a.created_at DESC
           LIMIT 100`
        ).all<Record<string, unknown>>();

        return json({ applications: rows.results });
      }

      // POST /api/admin/applications/:id/review (super_admin only — approve with role or reject)
      const appReviewMatch = pathname.match(/^\/api\/admin\/applications\/([^/]+)\/review$/);
      if (appReviewMatch && request.method === 'POST') {
        const admin = await authenticateClerkAdmin(request, env);
        if (!admin) return json({ error: 'Unauthorized' }, 401);
        if (!admin.allowed || admin.role !== 'super_admin') {
          return json({ error: 'Forbidden: Super Admin access required.' }, 403);
        }

        const appId = decodeURIComponent(appReviewMatch[1]);
        const body = (await request.json().catch(() => null)) as {
          action?: 'approve' | 'reject';
          role?: 'lgu_admin' | 'super_admin';
        } | null;

        if (!body || (body.action !== 'approve' && body.action !== 'reject')) {
          return json({ error: 'Invalid review action.' }, 400);
        }

        const existing = await env.DB.prepare(
          `SELECT id, lgu_id, full_name, office_title, email, status FROM lgu_applications WHERE id = ?`
        )
          .bind(appId)
          .first<{
            id: string;
            lgu_id: string;
            full_name: string;
            office_title: string;
            email: string;
            status: string;
          }>();

        if (!existing) return json({ error: 'Application not found.' }, 404);
        const now = new Date().toISOString();

        if (body.action === 'reject') {
          await env.DB.prepare(
            `UPDATE lgu_applications SET status = 'rejected', reviewed_by = ?, reviewed_at = ? WHERE id = ?`
          )
            .bind(admin.email || admin.clerkUserId, now, appId)
            .run();
          return json({ ok: true, status: 'rejected' });
        }

        const assignedRole = body.role === 'super_admin' ? 'super_admin' : 'lgu_admin';
        const adminId = `adm-${crypto.randomUUID().slice(0, 8)}`;

        await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO lgu_admins (id, lgu_id, email, full_name, title, role, password_hash, verified_at)
             VALUES (?, ?, ?, ?, ?, ?, 'clerk-managed', ?)`
          ).bind(adminId, existing.lgu_id, existing.email.toLowerCase(), existing.full_name, existing.office_title, assignedRole, now),
          env.DB.prepare(`UPDATE lgus SET admin_status = 'active' WHERE id = ?`).bind(existing.lgu_id),
          env.DB.prepare(
            `UPDATE lgu_applications SET status = 'approved', reviewed_by = ?, reviewed_at = ? WHERE id = ?`
          ).bind(admin.email || admin.clerkUserId, now, appId),
        ]);

        await caches.default.delete(new Request(`${url.origin}/api/lgus`, { method: 'GET' }));
        return json({ ok: true, status: 'approved', admin_id: adminId });
      }

      // GET /api/admin/reports/:id/audit (STRICT: super_admin or concerned lgu_admin ONLY)
      const adminAuditMatch = pathname.match(/^\/api\/admin\/reports\/([^/]+)\/audit$/);
      if (adminAuditMatch && request.method === 'GET') {
        const admin = await authenticateClerkAdmin(request, env);
        if (!admin) return json({ error: 'Unauthorized.' }, 401);
        if (!admin.allowed || admin.role === 'dept_staff') {
          return json({ error: 'Forbidden: Audit log is restricted to Super Admin and assigned LGU Admin.' }, 403);
        }

        const reportId = decodeURIComponent(adminAuditMatch[1]);
        const target = await env.DB.prepare('SELECT id, lgu_id FROM reports WHERE id = ?')
          .bind(reportId)
          .first<{ id: string; lgu_id: string }>();
        if (!target) return json({ error: 'Report not found.' }, 404);

        if (admin.role !== 'super_admin' && admin.lguId !== target.lgu_id) {
          return json({ error: 'Forbidden: You are not assigned to this LGU.' }, 403);
        }

        const logs = await env.DB.prepare(
          `SELECT id, actor_type, actor_label, status, message, created_at
           FROM report_updates
           WHERE report_id = ?
           ORDER BY created_at DESC`
        )
          .bind(reportId)
          .all();

        return json({ logs: logs.results });
      }

      // POST /api/admin/reports/:id/resolution-photo (official "After" proof, <= 250 KB R2 upload)
      const resPhotoMatch = pathname.match(/^\/api\/admin\/reports\/([^/]+)\/resolution-photo$/);
      if (resPhotoMatch && request.method === 'POST') {
        const admin = await authenticateClerkAdmin(request, env);
        if (!admin) return json({ error: 'Unauthorized.' }, 401);
        if (!admin.allowed) return json({ error: 'Forbidden: Your email is not allowlisted.' }, 403);

        const reportId = decodeURIComponent(resPhotoMatch[1]);
        const target = await env.DB.prepare('SELECT id, lgu_id FROM reports WHERE id = ?')
          .bind(reportId)
          .first<{ id: string; lgu_id: string }>();
        if (!target) return json({ error: 'Report not found.' }, 404);

        if (admin.role !== 'super_admin' && admin.lguId !== target.lgu_id) {
          return json({ error: 'Forbidden: You are not assigned to this LGU.' }, 403);
        }

        const formData = await request.formData();
        const rawFile = formData.get('file') as unknown;
        if (
          !rawFile ||
          typeof rawFile !== 'object' ||
          !('arrayBuffer' in rawFile) ||
          !('size' in rawFile) ||
          !('type' in rawFile)
        ) {
          return json({ error: 'Missing image file.' }, 400);
        }
        const file = rawFile as { type: string; size: number; arrayBuffer: () => Promise<ArrayBuffer> };

        if (!['image/webp', 'image/jpeg'].includes(file.type)) {
          return json({ error: 'Only optimized WebP or JPEG images are accepted.' }, 415);
        }
        if (file.size === 0 || file.size > maxImageBytes) {
          return json({ error: `Image exceeds max size of ${Math.round(maxImageBytes / 1000)} KB.` }, 413);
        }

        const ext = file.type === 'image/webp' ? 'webp' : 'jpg';
        const r2Key = `reports/${reportId}/resolution-${Date.now()}.${ext}`;
        await env.PHOTOS.put(r2Key, await file.arrayBuffer(), {
          httpMetadata: { contentType: file.type, cacheControl: 'public, max-age=31536000, immutable' },
        });

        const photoId = `ph-${crypto.randomUUID().slice(0, 8)}`;
        const actor = admin.fullName || admin.email || 'Verified LGU Admin';

        await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO report_photos (id, report_id, r2_key, slot, mime_type, size_bytes)
             VALUES (?, ?, ?, 'followup', ?, ?)`
          ).bind(photoId, reportId, r2Key, file.type, file.size),
          env.DB.prepare(
            `INSERT INTO report_updates (id, report_id, actor_type, actor_label, status, message)
             VALUES (?, ?, 'lgu_admin', ?, 'resolved', ?)`
          ).bind(
            `upd-${crypto.randomUUID().slice(0, 8)}`,
            reportId,
            actor,
            `Uploaded official resolution ("After") photo proof (${Math.round(file.size / 1024)} KB).`
          ),
        ]);

        return json(
          {
            id: photoId,
            r2_key: r2Key,
            slot: 'followup',
            mime_type: file.type,
            size_bytes: file.size,
            url: `/api/photos/${encodeURIComponent(r2Key)}`,
          },
          201
        );
      }

      // PATCH /api/admin/reports/:id (allowlisted admin + LGU scoping strictly enforced)
      const adminUpdateMatch = pathname.match(/^\/api\/admin\/reports\/([^/]+)$/);
      if (adminUpdateMatch && request.method === 'PATCH') {
        const admin = await authenticateClerkAdmin(request, env);
        if (!admin) {
          return json({ error: 'Unauthorized. Please sign in with Clerk.' }, 401);
        }
        if (!admin.allowed) {
          return json({ error: 'Forbidden: Your email is not allowlisted.' }, 403);
        }

        const reportId = decodeURIComponent(adminUpdateMatch[1]);
        const target = await env.DB.prepare('SELECT id, lgu_id FROM reports WHERE id = ?')
          .bind(reportId)
          .first<{ id: string; lgu_id: string }>();
        if (!target) {
          return json({ error: 'Report not found.' }, 404);
        }

        if (admin.role !== 'super_admin' && admin.lguId !== target.lgu_id) {
          return json({ error: 'Forbidden: You are not assigned to this LGU.' }, 403);
        }

        const body = (await request.json()) as {
          officialStatus: OfficialStatus;
          officialNote?: string;
          actorLabel?: string;
        };

        const actor = admin.fullName || body.actorLabel || 'Verified LGU Admin';

        await env.DB.batch([
          env.DB.prepare(
            `UPDATE reports
             SET official_status = ?, official_note = COALESCE(?, official_note), updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
             WHERE id = ?`
          ).bind(body.officialStatus, body.officialNote ?? null, reportId),
          env.DB.prepare(
            `INSERT INTO report_updates (id, report_id, actor_type, actor_label, status, message)
             VALUES (?, ?, 'lgu_admin', ?, ?, ?)`
          ).bind(
            `upd-${crypto.randomUUID().slice(0, 8)}`,
            reportId,
            actor,
            body.officialStatus,
            body.officialNote || `Status updated to ${body.officialStatus}.`
          ),
        ]);

        return json({ ok: true, id: reportId, official_status: body.officialStatus });
      }

      return json({ error: 'Not found' }, 404);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Internal server error';
      return json({ error: msg }, 500);
    }
  },

  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runAlerts(env));
  },
};
