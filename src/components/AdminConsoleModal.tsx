import React, { useEffect, useMemo, useState } from 'react';
import { SignIn, UserButton, useAuth, useClerk, useUser } from '@clerk/react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  History,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MapPin,
  MessageSquare,
  Printer,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ThumbsUp,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { CivicReport, Lang, Lgu, OfficialStatus } from '../lib/types';
import { CATEGORIES, getCategoryLabel } from '../lib/categories';
import { formatRelativeTime, STATUS_LABELS } from '../lib/i18n';
import { formatBytes, optimizeImageForR2 } from '../lib/imageOptimizer';
import {
  adminUpdateReport,
  createAdminUser,
  fetchAdminUsers,
  fetchTicketAuditLogs,
  removeAdminUser,
  uploadResolutionPhoto,
  verifyAdminAccess,
  type AdminAccessResult,
  type LguAdminUser,
} from '../lib/api';

interface AdminConsoleModalProps {
  lang: Lang;
  lgu: Lgu;
  lgus: Lgu[];
  reports: CivicReport[];
  onClose: () => void;
  onUpdated: (updated: CivicReport) => void;
}

const ADMIN_STATUSES: OfficialStatus[] = [
  'awaiting_lgu_rep',
  'submitted',
  'assigned',
  'in_progress',
  'resolved',
  'rejected',
];

export const AdminConsoleModal: React.FC<AdminConsoleModalProps> = ({
  lang,
  lgu: initialLgu,
  lgus,
  reports,
  onClose,
  onUpdated,
}) => {
  const { isSignedIn, getToken } = useAuth();
  const { signOut } = useClerk();
  const { user } = useUser();

  const [accessCheck, setAccessCheck] = useState<'idle' | 'checking' | 'done'>('idle');
  const [access, setAccess] = useState<AdminAccessResult | null>(null);
  const [tab, setTab] = useState<'dashboard' | 'reports' | 'archive' | 'access' | 'applications' | 'inquiries'>('dashboard');
  const [inquiries, setInquiries] = useState<
    Array<{
      id: string;
      name: string;
      email: string;
      topic: string;
      message: string;
      status: 'new' | 'read' | 'resolved';
      created_at: string;
    }>
  >([]);
  const [loadingInquiries, setLoadingInquiries] = useState(false);
  const [updatingInquiryId, setUpdatingInquiryId] = useState<string | null>(null);
  const newInquiryCount = inquiries.filter((i) => i.status === 'new').length;
  const [applications, setApplications] = useState<
    Array<{
      id: string;
      lgu_id: string;
      lgu_name?: string;
      lgu_province?: string;
      full_name: string;
      office_title: string;
      email: string;
      contact_number?: string | null;
      proof_note?: string | null;
      status: 'pending' | 'approved' | 'rejected';
      created_at: string;
    }>
  >([]);
  const [loadingApps, setLoadingApps] = useState(false);
  const [reviewingAppId, setReviewingAppId] = useState<string | null>(null);
  const [appRoleMap, setAppRoleMap] = useState<Record<string, 'lgu_admin' | 'super_admin'>>({});
  const pendingAppCount = applications.filter((a) => a.status === 'pending').length;
  const [selectedLguId, setSelectedLguId] = useState<string>(initialLgu.id);
  const activeLgu = lgus.find((l) => l.id === selectedLguId) || initialLgu;

  const isArchivedStatus = (status: OfficialStatus) => status === 'resolved' || status === 'rejected';

  const activeQueueReports = useMemo(
    () => reports.filter((r) => r.lgu_id === activeLgu.id && !isArchivedStatus(r.official_status)),
    [reports, activeLgu.id]
  );
  const archivedReports = useMemo(
    () => reports.filter((r) => r.lgu_id === activeLgu.id && isArchivedStatus(r.official_status)),
    [reports, activeLgu.id]
  );
  const lguReports = tab === 'archive' ? archivedReports : activeQueueReports;

  const [selectedId, setSelectedId] = useState<string | null>(activeQueueReports[0]?.id ?? null);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const selected = lguReports.find((r) => r.id === selectedId) ?? lguReports[0] ?? null;

  const [statusDraft, setStatusDraft] = useState<OfficialStatus>(selected?.official_status ?? 'submitted');
  const [noteDraft, setNoteDraft] = useState(selected?.official_note ?? '');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; label: string } | null>(null);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [proofError, setProofError] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<NonNullable<CivicReport['updates']>>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // User Access Management state
  const [adminUsers, setAdminUsers] = useState<LguAdminUser[]>([]);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [newLguId, setNewLguId] = useState(activeLgu.id);
  const [newRole, setNewRole] = useState<'lgu_admin' | 'dept_staff' | 'super_admin'>('lgu_admin');
  const [addingUser, setAddingUser] = useState(false);
  const [userError, setUserError] = useState<string | null>(null);
  const [userSuccess, setUserSuccess] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSignedIn) {
      setAccess(null);
      setAccessCheck('idle');
      return;
    }
    let cancelled = false;
    setAccessCheck('checking');
    const email = user?.primaryEmailAddress?.emailAddress ?? null;
    getToken().then(async (token) => {
      const result = await verifyAdminAccess(email, token);
      if (cancelled) return;
      setAccess(result);
      setAccessCheck('done');
      if (result.allowed) {
        if (result.lguId && result.role !== 'super_admin') {
          setSelectedLguId(result.lguId);
        }
        if (result.role === 'super_admin') {
          fetchAdminUsers(token).then((list) => {
            if (!cancelled) setAdminUsers(list);
          });
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isSignedIn, user?.primaryEmailAddress?.emailAddress]);

  const isSuperAdmin = access?.role === 'super_admin';
  const canViewTicketAudit = Boolean(
    selected &&
      access?.allowed &&
      (access.role === 'super_admin' ||
        (access.role === 'lgu_admin' && access.lguId === selected.lgu_id))
  );

  // Fetch private per-ticket audit logs ONLY for super_admin or concerned lgu_admin
  useEffect(() => {
    if (!canViewTicketAudit || !selected) {
      setAuditLogs([]);
      return;
    }
    let cancelled = false;
    setLoadingLogs(true);
    getToken()
      .then((token) => fetchTicketAuditLogs(selected, token))
      .then((logs) => {
        if (!cancelled) setAuditLogs(logs);
      })
      .finally(() => {
        if (!cancelled) setLoadingLogs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selected?.id, selected?.updated_at, canViewTicketAudit]);

  const handleUploadResolutionProof = async (file: File | undefined) => {
    if (!file || !selected) return;
    setProofError(null);
    setUploadingProof(true);
    try {
      const optimized = await optimizeImageForR2(file);
      const token = await getToken();
      const actorName =
        user?.fullName || user?.primaryEmailAddress?.emailAddress || activeLgu.office_name || `${activeLgu.name} Admin Rep`;
      const { updatedReport } = await uploadResolutionPhoto(
        selected,
        optimized.file,
        optimized.previewUrl,
        optimized.optimizedBytes,
        optimized.mimeType,
        actorName,
        token
      );
      onUpdated(updatedReport);
    } catch (err) {
      setProofError(err instanceof Error ? err.message : 'Failed to upload resolution photo.');
    } finally {
      setUploadingProof(false);
    }
  };

  // Keep the form in step with the report on screen
  useEffect(() => {
    setStatusDraft(selected?.official_status ?? 'submitted');
    setNoteDraft(selected?.official_note ?? '');
    setSaveError(null);
    setProofError(null);
  }, [selected?.id]);

  const openTab = (next: typeof tab) => {
    setMobileShowDetail(false);
    setTab(next);
  };

  const handleSelect = (r: CivicReport) => {
    setSelectedId(r.id);
    setMobileShowDetail(true);
  };

  const fetchApplications = async () => {
    if (!isSuperAdmin) return;
    setLoadingApps(true);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/applications', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = (await res.json()) as { applications?: typeof applications };
        setApplications(data.applications ?? []);
      }
    } catch {
      // ignore fetch error
    } finally {
      setLoadingApps(false);
    }
  };

  const fetchInquiries = async () => {
    if (!isSuperAdmin) return;
    setLoadingInquiries(true);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin/inquiries', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = (await res.json()) as { inquiries?: typeof inquiries };
        setInquiries(data.inquiries ?? []);
      }
    } catch {
      // ignore fetch error
    } finally {
      setLoadingInquiries(false);
    }
  };

  useEffect(() => {
    if (access?.allowed && isSuperAdmin) {
      void fetchApplications();
      void fetchInquiries();
    }
  }, [access?.allowed, isSuperAdmin]);

  const handleUpdateInquiryStatus = async (inquiryId: string, status: 'read' | 'resolved') => {
    setUpdatingInquiryId(inquiryId);
    try {
      const token = await getToken();
      const res = await fetch(`/api/admin/inquiries/${encodeURIComponent(inquiryId)}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        setInquiries((prev) => prev.map((i) => (i.id === inquiryId ? { ...i, status } : i)));
      }
    } finally {
      setUpdatingInquiryId(null);
    }
  };

  const handleReviewApplication = async (appId: string, action: 'approve' | 'reject') => {
    setReviewingAppId(appId);
    try {
      const token = await getToken();
      const role = appRoleMap[appId] ?? 'lgu_admin';
      const res = await fetch(`/api/admin/applications/${encodeURIComponent(appId)}/review`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ action, role }),
      });
      if (res.ok) {
        setApplications((prev) =>
          prev.map((a) => (a.id === appId ? { ...a, status: action === 'approve' ? 'approved' : 'rejected' } : a))
        );
      }
    } finally {
      setReviewingAppId(null);
    }
  };

  const handlePrintAccomplishment = () => {
    const scopeTitle = isSuperAdmin ? 'All LGUs (Nationwide)' : `${activeLgu.name}, ${activeLgu.province}`;
    const total = scopedReports.length;
    const resolved = scopedReports.filter((r) => r.official_status === 'resolved').length;
    const inProg = scopedReports.filter(
      (r) => r.official_status === 'in_progress' || r.official_status === 'assigned'
    ).length;
    const open = scopedReports.filter(
      (r) => r.official_status === 'submitted' || r.official_status === 'awaiting_lgu_rep'
    ).length;
    const rate = total > 0 ? Math.round((resolved / total) * 100) : 0;

    const brgyCounts = new Map<string, number>();
    for (const r of scopedReports) {
      brgyCounts.set(r.barangay, (brgyCounts.get(r.barangay) ?? 0) + 1);
    }
    const topBrgys = Array.from(brgyCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    const catCounts = new Map<string, number>();
    for (const r of scopedReports) {
      catCounts.set(r.category_id, (catCounts.get(r.category_id) ?? 0) + 1);
    }
    const catRows = Array.from(catCounts.entries()).sort((a, b) => b[1] - a[1]);

    const printWin = window.open('', '_blank', 'width=820,height=900');
    if (!printWin) return;
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    printWin.document.write(`<!doctype html>
<html>
<head>
  <title>AksyonPH Accomplishment Report — ${esc(scopeTitle)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #15171A; margin: 32px; line-height: 1.45; }
    h1 { font-size: 22px; margin: 0 0 4px; }
    .sub { color: #5F5C55; font-size: 13px; margin-bottom: 20px; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
    .card { border: 1px solid #ddd; border-radius: 10px; padding: 12px; text-align: center; }
    .num { font-size: 24px; font-weight: 700; }
    .lbl { font-size: 11px; color: #5F5C55; text-transform: uppercase; letter-spacing: .04em; }
    h2 { font-size: 15px; margin: 20px 0 8px; border-bottom: 1px solid #e5e5e5; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #eee; }
    .right { text-align: right; }
    .footer { margin-top: 32px; font-size: 11px; color: #777; }
  </style>
</head>
<body>
  <h1>AksyonPH Accomplishment Summary</h1>
  <div class="sub">${esc(scopeTitle)} · Generated ${new Date().toLocaleString('en-PH')}</div>
  <div class="grid">
    <div class="card"><div class="num">${total}</div><div class="lbl">Total Reports</div></div>
    <div class="card"><div class="num" style="color:#166534">${resolved} (${rate}%)</div><div class="lbl">Resolved</div></div>
    <div class="card"><div class="num" style="color:#075985">${inProg}</div><div class="lbl">In Progress</div></div>
    <div class="card"><div class="num" style="color:#C81E28">${open}</div><div class="lbl">Open</div></div>
  </div>
  <h2>Top Barangays</h2>
  <table><thead><tr><th>Barangay</th><th class="right">Reports</th></tr></thead><tbody>
    ${topBrgys.map(([b, c]) => `<tr><td>${esc(b)}</td><td class="right">${c}</td></tr>`).join('') || '<tr><td colspan="2">No data</td></tr>'}
  </tbody></table>
  <h2>Reports by Category</h2>
  <table><thead><tr><th>Category</th><th class="right">Reports</th></tr></thead><tbody>
    ${catRows.map(([k, c]) => `<tr><td>${esc(k)}</td><td class="right">${c}</td></tr>`).join('') || '<tr><td colspan="2">No data</td></tr>'}
  </tbody></table>
  <div class="footer">Generated from AksyonPH Admin Console (aksyonph.org) · Anonymous civic reporting portal.</div>
  <script>window.onload = function(){ window.print(); }</script>
</body>
</html>`);
    printWin.document.close();
  };

  // Dashboard analytics — strictly scoped to assigned LGU for non-super_admin
  const scopedReports = useMemo(
    () => (isSuperAdmin ? reports : reports.filter((r) => r.lgu_id === activeLgu.id)),
    [reports, isSuperAdmin, activeLgu.id]
  );

  const totalReports = scopedReports.length;
  const resolvedReports = scopedReports.filter((r) => r.official_status === 'resolved').length;
  const inProgressReports = scopedReports.filter(
    (r) => r.official_status === 'assigned' || r.official_status === 'in_progress'
  ).length;
  const awaitingRepReports = scopedReports.filter((r) => r.official_status === 'awaiting_lgu_rep').length;
  const openSubmittedReports = scopedReports.filter((r) => r.official_status === 'submitted').length;
  const totalUpvotes = scopedReports.reduce((sum, r) => sum + r.upvote_count, 0);
  const activeLguCount = lgus.filter((l) => l.admin_status === 'active').length;
  const awaitingLguCount = lgus.length - activeLguCount;
  const resolutionPct = totalReports > 0 ? Math.round((resolvedReports / totalReports) * 100) : 0;

  const categoryStats = useMemo(() => {
    return CATEGORIES.map((cat) => ({
      ...cat,
      count: scopedReports.filter((r) => r.category_id === cat.id).length,
    })).sort((a, b) => b.count - a.count);
  }, [scopedReports]);

  const maxCatCount = Math.max(1, ...categoryStats.map((c) => c.count));

  const urgentReports = useMemo(
    () =>
      [...scopedReports]
        .filter((r) => r.official_status !== 'resolved' && r.official_status !== 'rejected')
        .sort((a, b) => b.upvote_count - a.upvote_count)
        .slice(0, 4),
    [scopedReports]
  );

  // #2: Top Hotspots by Barangay (client-side, 0 D1 reads)
  const barangayHotspots = useMemo(() => {
    const map = new Map<string, { barangay: string; lguName: string; openCount: number; total: number }>();
    for (const r of scopedReports) {
      const key = `${r.lgu_id}::${r.barangay}`;
      const existing = map.get(key) || { barangay: r.barangay, lguName: r.lgu_name, openCount: 0, total: 0 };
      existing.total += 1;
      if (r.official_status !== 'resolved' && r.official_status !== 'rejected') {
        existing.openCount += 1;
      }
      map.set(key, existing);
    }
    return [...map.values()]
      .sort((a, b) => b.openCount - a.openCount || b.total - a.total)
      .slice(0, 5);
  }, [scopedReports]);
  const maxHotspotCount = Math.max(1, ...barangayHotspots.map((b) => b.openCount || b.total));

  // #3: 7-Day Activity Trend (New vs Resolved, client-side, 0 D1 reads)
  const weeklyTrend = useMemo(() => {
    const days: Array<{ key: string; label: string; created: number; resolved: number }> = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-PH', { weekday: 'short' });
      days.push({ key, label, created: 0, resolved: 0 });
    }
    const dayMap = new Map(days.map((d) => [d.key, d]));
    for (const r of scopedReports) {
      const cKey = r.created_at.slice(0, 10);
      const cBucket = dayMap.get(cKey);
      if (cBucket) cBucket.created += 1;
      if (r.official_status === 'resolved') {
        const uKey = r.updated_at.slice(0, 10);
        const uBucket = dayMap.get(uKey);
        if (uBucket) uBucket.resolved += 1;
      }
    }
    return days;
  }, [scopedReports]);
  const maxTrendVal = Math.max(1, ...weeklyTrend.map((d) => Math.max(d.created, d.resolved)));

  // #5: Resolved tickets missing an official "After" proof photo
  const needsProofReports = useMemo(
    () =>
      scopedReports
        .filter((r) => r.official_status === 'resolved' && !r.photos.some((p) => p.slot === 'followup'))
        .slice(0, 4),
    [scopedReports]
  );

  // #6: Top Most-Active LGUs Leaderboard (super_admin only)
  const topActiveLgus = useMemo(() => {
    if (!isSuperAdmin) return [];
    const map = new Map<string, { lgu: Lgu; total: number; open: number; resolved: number }>();
    for (const r of reports) {
      const lguObj = lgus.find((l) => l.id === r.lgu_id);
      if (!lguObj) continue;
      const entry = map.get(r.lgu_id) || { lgu: lguObj, total: 0, open: 0, resolved: 0 };
      entry.total += 1;
      if (r.official_status === 'resolved') entry.resolved += 1;
      else if (r.official_status !== 'rejected') entry.open += 1;
      map.set(r.lgu_id, entry);
    }
    return [...map.values()]
      .sort((a, b) => b.total - a.total || b.open - a.open)
      .slice(0, 5);
  }, [isSuperAdmin, reports, lgus]);

  // #7: Priority unclaimed LGUs with open citizen reports (super_admin only)
  const awaitingRepPriority = useMemo(() => {
    if (!isSuperAdmin) return [];
    const map = new Map<string, { lgu: Lgu; openCount: number }>();
    for (const r of reports) {
      if (r.official_status === 'resolved' || r.official_status === 'rejected') continue;
      const lguObj = lgus.find((l) => l.id === r.lgu_id);
      if (!lguObj || lguObj.admin_status === 'active') continue;
      const entry = map.get(r.lgu_id) || { lgu: lguObj, openCount: 0 };
      entry.openCount += 1;
      map.set(r.lgu_id, entry);
    }
    return [...map.values()]
      .sort((a, b) => b.openCount - a.openCount)
      .slice(0, 5);
  }, [isSuperAdmin, reports, lgus]);

  const openReportInArchive = (r: CivicReport) => {
    setSelectedLguId(r.lgu_id);
    setSelectedId(r.id);
    setMobileShowDetail(true);
    setTab('archive');
  };

  const openReportInQueue = (r: CivicReport) => {
    setSelectedLguId(r.lgu_id);
    setSelectedId(r.id);
    setMobileShowDetail(true);
    setTab('reports');
  };

  const handleReopen = async () => {
    if (!selected) return;
    setSaveError(null);
    setSaving(true);
    try {
      const token = await getToken();
      const actorName =
        user?.fullName || user?.primaryEmailAddress?.emailAddress || activeLgu.office_name || `${activeLgu.name} Admin Rep`;
      const updated = await adminUpdateReport(
        selected,
        'submitted',
        'Reopened from Archive back to active Reports Queue.',
        actorName,
        token
      );
      onUpdated(updated);
      setMobileShowDetail(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Not saved. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!selected) return;
    setSaveError(null);
    setSaving(true);
    try {
      const token = await getToken();
      const actorName =
        user?.fullName || user?.primaryEmailAddress?.emailAddress || activeLgu.office_name || `${activeLgu.name} Admin Rep`;
      const updated = await adminUpdateReport(selected, statusDraft, noteDraft.trim(), actorName, token);
      onUpdated(updated);
      // The report moves to the other tab, so go back to the list on phones
      if (isArchivedStatus(statusDraft) !== (tab === 'archive')) setMobileShowDetail(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Not saved. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetLgu = lgus.find((l) => l.id === newLguId);
    if (!targetLgu || !newName.trim() || !newEmail.trim()) return;
    if (newPassword && newPassword.length < 8) {
      setUserError('Password must be at least 8 characters.');
      return;
    }
    setUserError(null);
    setUserSuccess(null);
    setAddingUser(true);
    try {
      const token = await getToken();
      const created = await createAdminUser(
        {
          fullName: newName.trim(),
          email: newEmail.trim(),
          password: newPassword || undefined,
          lgu: targetLgu,
          role: newRole,
        },
        token
      );
      setAdminUsers((prev) => [created, ...prev]);
      setUserSuccess(`Access granted for ${created.email} (${created.role.replace('_', ' ')}).`);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Could not create user.');
    } finally {
      setAddingUser(false);
    }
  };

  const handleRemoveUser = async (adm: LguAdminUser) => {
    if (!window.confirm(`Remove admin access for ${adm.full_name} (${adm.email})?`)) return;
    setRemoveError(null);
    try {
      const token = await getToken();
      await removeAdminUser(adm.id, token);
      setAdminUsers((prev) => prev.filter((u) => u.id !== adm.id));
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : 'Not removed. Please try again.');
    }
  };

  const handleExportCsv = () => {
    const header = 'ref_code,barangay,category,title,official_status,upvotes,date_seen';
    const rows = lguReports.map(
      (r) =>
        `"${r.ref_code}","${r.barangay}","${r.category_id}","${r.title.replace(/"/g, '""')}","${r.official_status}",${r.upvote_count},"${r.date_seen}"`
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aksyonph-${activeLgu.id}-reports.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#F6F5F1] sm:bg-black/50 sm:backdrop-blur-[2px] p-0 sm:p-5">
      <div className="w-full h-[100dvh] rounded-none pt-[env(safe-area-inset-top)] sm:pt-0 sm:max-w-[960px] sm:h-[88dvh] bg-[#F6F5F1] sm:rounded-3xl border-0 sm:border sm:border-[#15171A]/12 sm:shadow-2xl flex flex-col overflow-hidden animate-page-in">
        {/* Top Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-white border-b border-[#15171A]/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#DCFCE7] text-[#166534] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-head font-semibold text-[19px] text-[#15171A] truncate">
                AksyonPH Admin Console
              </h2>
              <p className="text-[12px] text-[#5F5C55] truncate">
                Protected by Clerk · Residents remain 100% anonymous
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isSignedIn && (
              <>
                {(tab === 'reports' || tab === 'archive') && (
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="press hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F0EEE8] hover:bg-[#E5E2D9] text-[12.5px] font-semibold text-[#15171A] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> CSV
                  </button>
                )}
                <UserButton />
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="press w-8 h-8 rounded-full bg-[#F0EEE8] flex items-center justify-center cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Unauthenticated Split Login */}
        {!isSignedIn ? (
          <div className="flex-1 grid grid-cols-1 md:grid-cols-[1.08fr_0.92fr] min-h-0 overflow-hidden">
            <div className="hidden md:flex flex-col justify-between bg-[#15171A] text-[#F6F5F1] p-10 relative overflow-hidden">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 -right-24 w-[320px] h-[320px] rounded-full bg-[#C81E28]/20 blur-[90px]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-24 -left-24 w-[280px] h-[280px] rounded-full bg-[#D97706]/15 blur-[80px]"
              />

              <div className="relative space-y-6">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#C81E28] shadow-[0_0_0_4px_rgba(200,30,40,0.28)]" />
                  <span className="font-head font-bold tracking-[0.08em] text-[18px] uppercase text-white">
                    AksyonPH
                  </span>
                  <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-[#D97706]/25 text-[#FCD34D]">
                    Admin
                  </span>
                </div>

                <div className="space-y-3 pt-4">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-[12.5px] font-medium text-[#F6F5F1]">
                    <MapPin className="w-3.5 h-3.5 text-[#FFDF9A]" />
                    <span>{activeLgu.name}</span>
                    <span className="text-white/40">·</span>
                    <span className="text-white/75">{activeLgu.province}</span>
                  </div>

                  <h3 className="font-head font-bold text-[36px] leading-[1.08] tracking-tight text-white">
                    Respond faster to your barangays.
                  </h3>
                  <p className="text-[15px] leading-relaxed text-white/70 max-w-[380px]">
                    Official triage &amp; user access console for verified city and municipal representatives.
                  </p>
                </div>

                <ul className="space-y-3.5 pt-2 text-[14px] text-white/85">
                  <li className="flex items-center gap-3">
                    <span className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-4 h-4 text-[#86EFAC]" />
                    </span>
                    <span>Review &amp; verify anonymous resident submissions</span>
                  </li>
                  <li className="flex items-center gap-3">
                    <span className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                      <MessageSquare className="w-4 h-4 text-[#FFDF9A]" />
                    </span>
                    <span>Publish official status updates &amp; dispatch notes</span>
                  </li>
                  <li className="flex items-center gap-3">
                    <span className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-4 h-4 text-[#93C5FD]" />
                    </span>
                    <span>Manage LGU admin reps &amp; export CSV audit logs</span>
                  </li>
                </ul>
              </div>

              <div className="relative pt-6 border-t border-white/10 flex items-center justify-between gap-3 text-[12px] text-white/55">
                <span className="inline-flex items-center gap-1.5">
                  {activeLgu.admin_status === 'active' ? (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5 text-[#86EFAC]" />
                      {activeLgu.office_name || 'Verified LGU Rep'}
                    </>
                  ) : (
                    <>
                      <Clock className="w-3.5 h-3.5 text-[#FCD34D]" />
                      Awaiting verified LGU Rep
                    </>
                  )}
                </span>
                <span>Zero resident logins</span>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center bg-white p-6 sm:p-10 overflow-y-auto overflow-x-hidden sheet-scroll">
              <div className="w-full max-w-[400px] space-y-5">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FEF3C7] text-[#B45309] text-[11.5px] font-semibold">
                    <Lock className="w-3 h-3" />
                    Authorized LGU Rep Access
                  </div>
                  <h3 className="font-head font-bold text-[26px] leading-tight text-[#15171A]">
                    Sign in to AksyonPH
                  </h3>
                  <p className="text-[14px] text-[#5F5C55]">
                    Use your official account to manage reports and access for <strong className="text-[#15171A]">{activeLgu.name}</strong>.
                  </p>
                </div>

                <div className="aksyon-clerk-signin w-full">
                  <SignIn
                    routing="hash"
                    fallbackRedirectUrl="/"
                    appearance={{
                      variables: {
                        colorPrimary: '#C81E28',
                        colorBackground: '#FFFFFF',
                        colorForeground: '#15171A',
                        colorMutedForeground: '#5F5C55',
                        colorInput: '#F6F5F1',
                        colorInputForeground: '#15171A',
                        borderRadius: '0.75rem',
                      },
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        ) : accessCheck === 'checking' || accessCheck === 'idle' ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 bg-white p-8 text-center">
            <Loader2 className="w-7 h-7 animate-spin text-[#C81E28]" />
            <p className="text-[14px] font-medium text-[#5F5C55]">Verifying admin access permissions...</p>
          </div>
        ) : !access?.allowed ? (
          <div className="flex-1 flex flex-col items-center justify-center bg-[#F6F5F1] p-6 sm:p-10 text-center">
            <div className="max-w-[440px] bg-white rounded-3xl border border-[#15171A]/12 p-7 shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#FEE2E2] text-[#C81E28] flex items-center justify-center mx-auto">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-head font-bold text-[24px] text-[#15171A]">Access Restricted</h3>
                <p className="text-[14px] text-[#5F5C55] leading-relaxed">
                  Only emails approved by a <strong className="text-[#15171A]">Super Admin</strong> under{' '}
                  <strong className="text-[#15171A]">User Access</strong> can sign in to the AksyonPH Admin Console.
                </p>
              </div>
              <div className="rounded-xl bg-[#F6F5F1] border border-[#15171A]/10 px-3.5 py-2.5 text-[13px] font-mono text-[#15171A] break-all">
                {user?.primaryEmailAddress?.emailAddress || access?.email || 'Unknown email'}
              </div>
              <p className="text-[12px] text-[#5F5C55] leading-snug">
                Ask your Super Admin to add this email under <strong>User Access</strong> (or set{' '}
                <code className="bg-[#F0EEE8] px-1 py-0.5 rounded">NEXT_PUBLIC_SUPER_ADMIN_EMAILS</code> in{' '}
                <code className="bg-[#F0EEE8] px-1 py-0.5 rounded">.env.local</code> to bootstrap the first admin).
              </p>
              <button
                type="button"
                onClick={() => signOut()}
                className="press w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#15171A] hover:bg-black text-white text-[14px] font-semibold cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign out &amp; switch account
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* Admin Navigation Sub-bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2.5 bg-white border-b border-[#15171A]/10">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F0EEE8] overflow-x-auto no-scrollbar max-w-full">
                <button
                  type="button"
                  onClick={() => openTab('dashboard')}
                  className={`press shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-semibold cursor-pointer ${
                    tab === 'dashboard' ? 'bg-white text-[#15171A] shadow-sm' : 'text-[#5F5C55] hover:text-[#15171A]'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => openTab('reports')}
                  className={`press shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-semibold cursor-pointer ${
                    tab === 'reports' ? 'bg-white text-[#15171A] shadow-sm' : 'text-[#5F5C55] hover:text-[#15171A]'
                  }`}
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  Reports Queue
                  <span className="tabular text-[11px] opacity-75">({activeQueueReports.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => openTab('archive')}
                  className={`press shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-semibold cursor-pointer ${
                    tab === 'archive' ? 'bg-white text-[#15171A] shadow-sm' : 'text-[#5F5C55] hover:text-[#15171A]'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5" />
                  Archive
                  <span className="tabular text-[11px] opacity-75">({archivedReports.length})</span>
                </button>
                {isSuperAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => openTab('access')}
                      className={`press shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-semibold cursor-pointer ${
                        tab === 'access' ? 'bg-white text-[#15171A] shadow-sm' : 'text-[#5F5C55] hover:text-[#15171A]'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      User Access
                      <span className="tabular text-[11px] opacity-75">({adminUsers.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        openTab('applications');
                        void fetchApplications();
                      }}
                      className={`press shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-semibold cursor-pointer ${
                        tab === 'applications' ? 'bg-white text-[#15171A] shadow-sm' : 'text-[#5F5C55] hover:text-[#15171A]'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Applications
                      {pendingAppCount > 0 && (
                        <span className="tabular text-[10.5px] font-bold px-1.5 py-0.2 rounded-full bg-[#C81E28] text-white">
                          {pendingAppCount}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        openTab('inquiries');
                        void fetchInquiries();
                      }}
                      className={`press shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-semibold cursor-pointer ${
                        tab === 'inquiries' ? 'bg-white text-[#15171A] shadow-sm' : 'text-[#5F5C55] hover:text-[#15171A]'
                      }`}
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Inquiries
                      {newInquiryCount > 0 && (
                        <span className="tabular text-[10.5px] font-bold px-1.5 py-0.2 rounded-full bg-[#C81E28] text-white">
                          {newInquiryCount}
                        </span>
                      )}
                    </button>
                  </>
                )}
              </div>

              {(tab === 'reports' || tab === 'archive') && (
                <div className={`${mobileShowDetail ? 'hidden md:flex' : 'flex'} w-full md:w-auto items-center gap-2`}>
                  {isSuperAdmin ? (
                    <>
                      <MapPin className="w-4 h-4 text-[#C81E28] shrink-0 md:hidden" />
                      <select
                        aria-label="Select LGU"
                        value={selectedLguId}
                        onChange={(e) => {
                          setSelectedLguId(e.target.value);
                          setMobileShowDetail(false);
                        }}
                        className="w-full md:w-auto min-w-[190px] rounded-xl bg-[#F6F5F1] border border-[#15171A]/15 px-3 py-2 md:py-1.5 text-[14px] md:text-[13px] font-semibold text-[#15171A] focus:outline-none focus:border-[#C81E28]"
                      >
                        {lgus.map((item) => {
                          const cnt = reports.filter(
                            (r) =>
                              r.lgu_id === item.id &&
                              (tab === 'archive' ? isArchivedStatus(r.official_status) : !isArchivedStatus(r.official_status))
                          ).length;
                          return (
                            <option key={item.id} value={item.id}>
                              {item.name} ({cnt})
                            </option>
                          );
                        })}
                      </select>
                    </>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F6F5F1] border border-[#15171A]/10 text-[13px] font-semibold text-[#15171A]">
                      <MapPin className="w-3.5 h-3.5 text-[#C81E28] shrink-0" />
                      <span>{activeLgu.name}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* TAB 0: Executive Dashboard (default landing page) */}
            {tab === 'dashboard' ? (
              <div className="flex-1 overflow-y-auto sheet-scroll p-4 sm:p-5 space-y-4">
                {/* 4 Hero KPI Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="bg-white rounded-2xl border border-[#15171A]/10 p-4">
                    <div className="text-[12px] font-medium text-[#5F5C55]">Total Reports</div>
                    <div className="font-head font-bold tabular text-[32px] leading-tight text-[#15171A] mt-1">
                      {totalReports}
                    </div>
                    <div className="text-[11.5px] text-[#C81E28] font-medium mt-1 tabular">
                      {openSubmittedReports + awaitingRepReports} awaiting triage
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-[#15171A]/10 p-4">
                    <div className="text-[12px] font-medium text-[#5F5C55]">Resolution Rate</div>
                    <div className="font-head font-bold tabular text-[32px] leading-tight text-[#166534] mt-1">
                      {resolutionPct}%
                    </div>
                    <div className="text-[11.5px] text-[#5F5C55] mt-1 tabular">
                      {resolvedReports} resolved overall
                    </div>
                  </div>

                  {isSuperAdmin ? (
                    <div className="bg-white rounded-2xl border border-[#15171A]/10 p-4">
                      <div className="text-[12px] font-medium text-[#5F5C55]">Active LGUs</div>
                      <div className="font-head font-bold tabular text-[32px] leading-tight text-[#15171A] mt-1">
                        {activeLguCount}
                        <span className="text-[16px] font-medium text-[#5F5C55]">/{lgus.length}</span>
                      </div>
                      <div className="text-[11.5px] text-[#B45309] font-medium mt-1 tabular">
                        {awaitingLguCount} awaiting LGU rep
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white rounded-2xl border border-[#15171A]/10 p-4">
                      <div className="text-[12px] font-medium text-[#5F5C55]">In Progress</div>
                      <div className="font-head font-bold tabular text-[32px] leading-tight text-[#B45309] mt-1">
                        {inProgressReports}
                      </div>
                      <div className="text-[11.5px] text-[#5F5C55] mt-1 tabular">
                        Assigned / ongoing in {activeLgu.name}
                      </div>
                    </div>
                  )}

                  <div className="bg-white rounded-2xl border border-[#15171A]/10 p-4">
                    <div className="text-[12px] font-medium text-[#5F5C55]">Citizen Upvotes</div>
                    <div className="font-head font-bold tabular text-[32px] leading-tight text-[#15171A] mt-1">
                      {totalUpvotes.toLocaleString()}
                    </div>
                    <div className="text-[11.5px] text-[#5F5C55] mt-1">
                      Anonymous endorsements
                    </div>
                  </div>
                </div>

                {/* Status Breakdown Bar */}
                <div className="bg-white rounded-2xl border border-[#15171A]/10 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-[14.5px] text-[#15171A]">Status Breakdown</h3>
                    <span className="text-[12px] text-[#5F5C55] tabular">
                      {totalReports} {isSuperAdmin ? 'nationwide' : activeLgu.name} reports
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-[#F0EEE8] overflow-hidden flex gap-0.5">
                    {resolvedReports > 0 && (
                      <div
                        className="h-full bg-[#16A34A]"
                        style={{ width: `${(resolvedReports / Math.max(1, totalReports)) * 100}%` }}
                      />
                    )}
                    {inProgressReports > 0 && (
                      <div
                        className="h-full bg-[#F59E0B]"
                        style={{ width: `${(inProgressReports / Math.max(1, totalReports)) * 100}%` }}
                      />
                    )}
                    {openSubmittedReports + awaitingRepReports > 0 && (
                      <div
                        className="h-full bg-[#C81E28]"
                        style={{
                          width: `${((openSubmittedReports + awaitingRepReports) / Math.max(1, totalReports)) * 100}%`,
                        }}
                      />
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[12.5px]">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#C81E28] shrink-0" />
                      <span className="text-[#5F5C55]">Submitted</span>
                      <span className="font-semibold tabular text-[#15171A] ml-auto">{openSubmittedReports}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#EA580C] shrink-0" />
                      <span className="text-[#5F5C55]">Awaiting Rep</span>
                      <span className="font-semibold tabular text-[#15171A] ml-auto">{awaitingRepReports}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B] shrink-0" />
                      <span className="text-[#5F5C55]">In Progress</span>
                      <span className="font-semibold tabular text-[#15171A] ml-auto">{inProgressReports}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A] shrink-0" />
                      <span className="text-[#5F5C55]">Resolved</span>
                      <span className="font-semibold tabular text-[#15171A] ml-auto">{resolvedReports}</span>
                    </div>
                  </div>
                </div>

                {/* 2-Column Insights: Urgent Queue + Category Volume */}
                <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-4">
                  {/* Needs Immediate Attention */}
                  <div className="bg-white rounded-2xl border border-[#15171A]/10 overflow-hidden flex flex-col">
                    <div className="px-4 py-3 border-b border-[#15171A]/8 flex items-center justify-between">
                      <h3 className="font-semibold text-[14.5px] text-[#15171A] flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-[#C81E28]" />
                        Needs Immediate Attention
                      </h3>
                      <button
                        type="button"
                        onClick={() => setTab('reports')}
                        className="text-[12px] font-semibold text-[#B45309] hover:text-[#92400E] inline-flex items-center gap-1 cursor-pointer"
                      >
                        Queue <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="divide-y divide-[#15171A]/8 flex-1">
                      {urgentReports.length === 0 ? (
                        <div className="p-6 text-center text-[13.5px] text-[#5F5C55]">
                          No open reports needing triage.
                        </div>
                      ) : (
                        urgentReports.map((r) => {
                          const st = STATUS_LABELS[r.official_status];
                          return (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => openReportInQueue(r)}
                              className="w-full text-left px-4 py-3 hover:bg-[#F6F5F1] transition-colors flex items-start justify-between gap-3 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="text-[14px] font-semibold text-[#15171A] line-clamp-1">
                                  {r.title}
                                </div>
                                <div className="flex flex-wrap items-center gap-2 mt-1 text-[11.5px] text-[#5F5C55]">
                                  <span>{r.lgu_name}</span>
                                  <span>·</span>
                                  <span>{formatRelativeTime(r.created_at, lang)}</span>
                                  <span
                                    className="font-semibold px-1.5 py-0.5 rounded-full text-[10.5px]"
                                    style={{ color: st.color, backgroundColor: st.bg }}
                                  >
                                    {lang === 'tl' ? st.tl : st.en}
                                  </span>
                                </div>
                              </div>
                              <span className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#FEE2E2] text-[#991B1B] text-[11.5px] font-semibold tabular">
                                <ThumbsUp className="w-3 h-3" /> {r.upvote_count}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Reports by Category */}
                  <div className="bg-white rounded-2xl border border-[#15171A]/10 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-[14.5px] text-[#15171A]">Reports by Category</h3>
                      <span className="text-[11.5px] text-[#5F5C55]">8 categories</span>
                    </div>
                    <div className="space-y-2.5">
                      {categoryStats.map((cat) => (
                        <div key={cat.id} className="space-y-1">
                          <div className="flex items-center justify-between text-[12px]">
                            <span className="font-medium text-[#15171A] truncate pr-2">
                              {getCategoryLabel(cat.id, lang)}
                            </span>
                            <span className="tabular font-semibold text-[#5F5C55]">{cat.count}</span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-[#F0EEE8] overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${cat.count > 0 ? Math.max(8, (cat.count / maxCatCount) * 100) : 0}%`,
                                backgroundColor: cat.color,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* #3: 7-Day Activity Trend */}
                <div className="bg-white rounded-2xl border border-[#15171A]/10 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-[14.5px] text-[#15171A]">7-Day Activity Trend</h3>
                    <div className="flex items-center gap-3 text-[11.5px] text-[#5F5C55]">
                      <span className="inline-flex items-center gap-1.5">
                        <i className="w-2 h-2 rounded-full bg-[#C81E28] inline-block" /> New
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <i className="w-2 h-2 rounded-full bg-[#16A34A] inline-block" /> Resolved
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-7 gap-2 items-end h-[112px] pt-2">
                    {weeklyTrend.map((day) => {
                      const newH = day.created > 0 ? Math.max(12, Math.round((day.created / maxTrendVal) * 100)) : 4;
                      const resH = day.resolved > 0 ? Math.max(12, Math.round((day.resolved / maxTrendVal) * 100)) : 4;
                      return (
                        <div key={day.key} className="flex flex-col items-center gap-1.5 h-full justify-end">
                          <div className="w-full flex items-end justify-center gap-1 flex-1 min-h-[68px]">
                            <div
                              title={`New: ${day.created}`}
                              className={`w-2.5 sm:w-3 rounded-t-md transition-all ${
                                day.created > 0 ? 'bg-[#C81E28]' : 'bg-[#F0EEE8]'
                              }`}
                              style={{ height: `${newH}%` }}
                            />
                            <div
                              title={`Resolved: ${day.resolved}`}
                              className={`w-2.5 sm:w-3 rounded-t-md transition-all ${
                                day.resolved > 0 ? 'bg-[#16A34A]' : 'bg-[#F0EEE8]'
                              }`}
                              style={{ height: `${resH}%` }}
                            />
                          </div>
                          <span className="text-[10.5px] font-medium text-[#5F5C55]">{day.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* #2 & #5: Barangay Hotspots + Needs "After" Proof */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* #2: Top Hotspots by Barangay */}
                  <div className="bg-white rounded-2xl border border-[#15171A]/10 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-[14.5px] text-[#15171A]">Top Barangay Hotspots</h3>
                      <span className="text-[11.5px] text-[#5F5C55]">By open reports</span>
                    </div>
                    {barangayHotspots.length === 0 ? (
                      <p className="text-[13px] text-[#5F5C55] py-4 text-center">No barangay reports yet.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {barangayHotspots.map((b, idx) => (
                          <div key={`${b.lguName}-${b.barangay}`} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[12.5px]">
                              <div className="min-w-0 truncate">
                                <span className="font-semibold text-[#B45309] mr-1.5 tabular">#{idx + 1}</span>
                                <span className="font-medium text-[#15171A]">{b.barangay}</span>
                                {isSuperAdmin && (
                                  <span className="text-[11px] text-[#5F5C55] ml-1.5">· {b.lguName}</span>
                                )}
                              </div>
                              <span className="shrink-0 tabular font-semibold text-[#15171A] text-[12px]">
                                {b.openCount} open
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-[#F0EEE8] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#D97706] transition-all"
                                style={{
                                  width: `${
                                    b.openCount > 0 ? Math.max(10, (b.openCount / maxHotspotCount) * 100) : 0
                                  }%`,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* #5: Needs "After" Resolution Proof */}
                  <div className="bg-white rounded-2xl border border-[#15171A]/10 overflow-hidden flex flex-col">
                    <div className="px-4 py-3 border-b border-[#15171A]/8 flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-[14.5px] text-[#15171A] inline-flex items-center gap-1.5">
                        <Camera className="w-4 h-4 text-[#166534]" />
                        Needs &ldquo;After&rdquo; Proof
                      </h3>
                      <span className="text-[11.5px] font-semibold tabular px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#B45309]">
                        {needsProofReports.length}
                      </span>
                    </div>
                    <div className="divide-y divide-[#15171A]/8 flex-1">
                      {needsProofReports.length === 0 ? (
                        <div className="p-6 text-center text-[13px] text-[#166534] font-medium flex flex-col items-center gap-1.5">
                          <CheckCircle2 className="w-5 h-5" />
                          <span>All resolved tickets have &ldquo;After&rdquo; photo proof.</span>
                        </div>
                      ) : (
                        needsProofReports.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => openReportInArchive(r)}
                            className="w-full text-left px-4 py-3 hover:bg-[#F6F5F1] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-[13.5px] font-semibold text-[#15171A] truncate">{r.title}</div>
                              <div className="text-[11.5px] text-[#5F5C55] truncate mt-0.5">
                                {r.ref_code} · {r.barangay}
                                {isSuperAdmin ? `, ${r.lgu_name}` : ''}
                              </div>
                            </div>
                            <span className="shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#DCFCE7] text-[#166534]">
                              Add photo
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* #6 & #7: Super Admin Nationwide Insights */}
                {isSuperAdmin && (topActiveLgus.length > 0 || awaitingRepPriority.length > 0) && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* #6: Top Active LGUs Leaderboard */}
                    <div className="bg-white rounded-2xl border border-[#15171A]/10 overflow-hidden flex flex-col">
                      <div className="px-4 py-3 border-b border-[#15171A]/8 flex items-center justify-between">
                        <h3 className="font-semibold text-[14.5px] text-[#15171A]">Top Active LGUs</h3>
                        <span className="text-[11.5px] text-[#5F5C55]">By total reports</span>
                      </div>
                      <div className="divide-y divide-[#15171A]/8 flex-1">
                        {topActiveLgus.length === 0 ? (
                          <div className="p-6 text-center text-[13px] text-[#5F5C55]">No LGU activity yet.</div>
                        ) : (
                          topActiveLgus.map((item) => {
                            const rate = item.total > 0 ? Math.round((item.resolved / item.total) * 100) : 0;
                            return (
                              <button
                                key={item.lgu.id}
                                type="button"
                                onClick={() => {
                                  setSelectedLguId(item.lgu.id);
                                  setTab('reports');
                                }}
                                className="w-full text-left px-4 py-2.5 hover:bg-[#F6F5F1] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <div className="text-[13.5px] font-semibold text-[#15171A] truncate">
                                    {item.lgu.name}
                                  </div>
                                  <div className="text-[11.5px] text-[#5F5C55] tabular">
                                    {item.open} open · {item.resolved} resolved
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  <div className="text-[13px] font-bold tabular text-[#166534]">{rate}%</div>
                                  <div className="text-[10.5px] text-[#5F5C55] tabular">{item.total} total</div>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>

                    {/* #7: Reports Without a Verified Rep */}
                    <div className="bg-white rounded-2xl border border-[#15171A]/10 overflow-hidden flex flex-col">
                      <div className="px-4 py-3 border-b border-[#15171A]/8 flex items-center justify-between">
                        <h3 className="font-semibold text-[14.5px] text-[#15171A]">Awaiting LGU Rep Priority</h3>
                        <span className="text-[11.5px] text-[#B45309] font-semibold">Onboarding queue</span>
                      </div>
                      <div className="divide-y divide-[#15171A]/8 flex-1">
                        {awaitingRepPriority.length === 0 ? (
                          <div className="p-6 text-center text-[13px] text-[#166534] font-medium">
                            All cities with open reports have a verified LGU rep.
                          </div>
                        ) : (
                          awaitingRepPriority.map((item) => (
                            <div
                              key={item.lgu.id}
                              className="px-4 py-2.5 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="text-[13.5px] font-semibold text-[#15171A] truncate">
                                  {item.lgu.name}
                                </div>
                                <div className="text-[11.5px] text-[#9A3412] tabular">
                                  {item.openCount} open {item.openCount === 1 ? 'report' : 'reports'} without rep
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setNewLguId(item.lgu.id);
                                  setTab('access');
                                }}
                                className="press shrink-0 px-2.5 py-1 rounded-full bg-[#FFEDD5] hover:bg-[#FED7AA] text-[#9A3412] text-[11.5px] font-semibold cursor-pointer"
                              >
                                Assign rep
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Quick Access Bar */}
                <div className="bg-[#15171A] text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  {isSuperAdmin ? (
                    <>
                      <div>
                        <div className="font-semibold text-[14px]">
                          {adminUsers.length} verified LGU reps assigned across {activeLguCount} cities
                        </div>
                        <div className="text-[12px] text-white/70">
                          {awaitingLguCount} municipalities still awaiting a verified admin representative.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('access')}
                        className="press px-4 py-2 rounded-xl bg-white text-[#15171A] text-[13px] font-semibold cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <Users className="w-3.5 h-3.5" /> Manage User Access
                      </button>
                    </>
                  ) : (
                    <>
                      <div>
                        <div className="font-semibold text-[14px]">
                          {activeLgu.office_name || `${activeLgu.name} Admin Desk`}
                        </div>
                        <div className="text-[12px] text-white/70">
                          Scoped to {activeLgu.name}, {activeLgu.province} · Target SLA: {activeLgu.response_sla_hours}h
                        </div>
                      </div>
                      <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                        <button
                          type="button"
                          onClick={() => setTab('reports')}
                          className="press px-3 sm:px-4 py-2 rounded-xl bg-white text-[#15171A] text-[12.5px] sm:text-[13px] font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <ClipboardList className="w-3.5 h-3.5 shrink-0" /> Open Reports Queue
                        </button>
                        <button
                          type="button"
                          onClick={handlePrintAccomplishment}
                          className="press px-3 sm:px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-[12.5px] sm:text-[13px] font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <Printer className="w-3.5 h-3.5 shrink-0" /> Print Report
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            ) : tab === 'reports' || tab === 'archive' ? (
              <div className="flex-1 grid grid-cols-1 md:grid-cols-[340px_1fr] overflow-hidden min-h-0">
                <div
                  className={`${
                    mobileShowDetail ? 'hidden md:block' : 'block'
                  } border-r border-[#15171A]/10 bg-white overflow-y-auto sheet-scroll divide-y divide-[#15171A]/8`}
                >
                  {lguReports.length === 0 ? (
                    <div className="p-8 text-center text-[14px] text-[#5F5C55]">
                      {tab === 'archive'
                        ? `No archived (resolved or dismissed) reports in ${activeLgu.name}.`
                        : `No active reports in ${activeLgu.name} right now.`}
                    </div>
                  ) : (
                    lguReports.map((r) => {
                      const st = STATUS_LABELS[r.official_status];
                      const active = selected?.id === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => handleSelect(r)}
                          className={`w-full text-left p-4 cursor-pointer transition-colors ${
                            active ? 'bg-[#FEF3C7]/45' : 'hover:bg-[#F6F5F1]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[12px]">
                            <span className="font-mono font-semibold text-[#5F5C55]">{r.ref_code}</span>
                            <span className="font-semibold tabular text-[#15171A]">{r.upvote_count} upvotes</span>
                          </div>
                          <div className="font-semibold text-[15px] text-[#15171A] mt-1 line-clamp-2">{r.title}</div>
                          <div className="mt-2.5 flex items-center justify-between gap-2">
                            <span
                              className="text-[11.5px] font-semibold px-2.5 py-0.5 rounded-full"
                              style={{ color: st.color, backgroundColor: st.bg }}
                            >
                              {lang === 'tl' ? st.tl : st.en}
                            </span>
                            <span className="text-[12px] text-[#5F5C55] truncate">{r.barangay}</span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                <div
                  className={`${
                    mobileShowDetail ? 'block' : 'hidden md:block'
                  } p-4 sm:p-5 overflow-y-auto sheet-scroll bg-[#F6F5F1]`}
                >
                  <div className="md:hidden flex items-center justify-between gap-2 mb-3">
                    <button
                      type="button"
                      onClick={() => setMobileShowDetail(false)}
                      className="press inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#15171A] px-3 py-1.5 rounded-full bg-white border border-[#15171A]/10 cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" /> Back to queue
                    </button>
                    {selected && (
                      <span className="font-mono text-[12px] font-semibold text-[#B45309] bg-[#FEF3C7] px-2.5 py-1 rounded-full">
                        {selected.ref_code}
                      </span>
                    )}
                  </div>

                  {!selected ? (
                    <div className="h-full flex items-center justify-center text-[15px] text-[#5F5C55]">
                      Select another LGU above or wait for new citizen reports.
                    </div>
                  ) : (
                    <div className="space-y-4 max-w-[520px]">
                      <div>
                        <span className="hidden md:inline-block font-mono text-[12.5px] font-semibold text-[#B45309]">{selected.ref_code}</span>
                        <h3 className="font-head font-semibold text-[23px] text-[#15171A] leading-tight mt-0.5">
                          {selected.title}
                        </h3>
                        <p className="text-[13.5px] text-[#5F5C55] mt-1">
                          {selected.barangay} · Seen {selected.date_seen}
                        </p>
                      </div>

                      <div className="bg-white rounded-2xl border border-[#15171A]/10 p-4 text-[14px] text-[#15171A]/90">
                        {selected.description}
                      </div>

                      {selected.photos.length > 0 && (
                        <div className="bg-white rounded-2xl border border-[#15171A]/10 p-4 space-y-2.5">
                          <div className="text-[12.5px] font-semibold text-[#15171A]">
                            Photo Evidence ({selected.photos.length})
                          </div>
                          <div className="grid grid-cols-3 gap-2.5">
                            {selected.photos.map((p) => {
                              const isAfter = p.slot === 'followup';
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() =>
                                    setLightboxUrl({
                                      url: p.url,
                                      label: `${isAfter ? 'After (Resolution Proof)' : `Before · ${p.slot}`} · ${formatBytes(p.size_bytes)}`,
                                    })
                                  }
                                  className={`press relative aspect-square rounded-xl overflow-hidden bg-[#F0EEE8] cursor-zoom-in text-left ${
                                    isAfter ? 'border-2 border-[#16A34A]/60' : 'border border-[#15171A]/10'
                                  }`}
                                >
                                  <img src={p.url} alt={p.slot} className="w-full h-full object-cover" />
                                  <div
                                    className={`absolute inset-x-0 bottom-0 bg-gradient-to-t to-transparent px-1.5 py-1 text-[10px] text-white flex justify-between ${
                                      isAfter ? 'from-[#166534]/85' : 'from-black/75'
                                    }`}
                                  >
                                    <span className="capitalize">{isAfter ? 'After' : p.slot}</span>
                                    <span className="tabular">{formatBytes(p.size_bytes)}</span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="bg-white rounded-2xl border border-[#15171A]/10 p-4 space-y-3">
                        <div>
                          <label className="block text-[13px] font-semibold text-[#15171A] mb-1.5">Official Status</label>
                          <select
                            value={statusDraft}
                            onChange={(e) => setStatusDraft(e.target.value as OfficialStatus)}
                            className="w-full rounded-xl bg-[#F6F5F1] border border-[#15171A]/15 px-3 py-2.5 text-[14.5px] focus:outline-none focus:border-[#C81E28]"
                          >
                            {ADMIN_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {lang === 'tl' ? STATUS_LABELS[s].tl : STATUS_LABELS[s].en}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[13px] font-semibold text-[#15171A] mb-1.5">
                            Public Action Note (visible on timeline)
                          </label>
                          <textarea
                            rows={3}
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="e.g., Dispatched crew for clearing at 8:00 AM tomorrow."
                            className="w-full rounded-xl bg-[#F6F5F1] border border-[#15171A]/15 px-3 py-2.5 text-[14.5px] focus:outline-none focus:border-[#C81E28] resize-none"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={handleSave}
                            disabled={saving}
                            className="press px-5 py-2.5 rounded-xl bg-[#166534] hover:bg-[#14532D] text-white text-[14px] font-semibold cursor-pointer"
                          >
                            {saving ? 'Saving...' : 'Publish Official Update'}
                          </button>

                          <label
                            className={`press inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#DCFCE7] hover:bg-[#BBF7D0] text-[#166534] border border-[#16A34A]/25 text-[13.5px] font-semibold cursor-pointer ${
                              uploadingProof ? 'opacity-60 pointer-events-none' : ''
                            }`}
                          >
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                handleUploadResolutionProof(e.target.files?.[0]);
                                e.target.value = '';
                              }}
                            />
                            {uploadingProof ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Camera className="w-3.5 h-3.5" />
                            )}
                            <span>{uploadingProof ? 'Uploading...' : 'Upload "After" Proof'}</span>
                          </label>

                          {tab === 'archive' && (
                            <button
                              type="button"
                              onClick={handleReopen}
                              disabled={saving}
                              className="press inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F0EEE8] hover:bg-[#E5E2D9] text-[#15171A] text-[13.5px] font-semibold cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" /> Reopen to Queue
                            </button>
                          )}
                        </div>
                        {saveError && (
                          <div className="rounded-xl bg-[#FEE2E2] border border-[#C81E28]/25 text-[#991B1B] px-3 py-2 text-[12.5px]">
                            {saveError}
                          </div>
                        )}
                        {proofError && (
                          <div className="rounded-xl bg-[#FEE2E2] border border-[#C81E28]/25 text-[#991B1B] px-3 py-2 text-[12.5px]">
                            {proofError}
                          </div>
                        )}
                      </div>

                      {/* Private Ticket Audit Log — STRICTLY visible inside ticket details to super_admin & concerned lgu_admin ONLY */}
                      {canViewTicketAudit && (
                        <div className="bg-white rounded-2xl border border-[#15171A]/10 p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="text-[13px] font-semibold text-[#15171A] inline-flex items-center gap-1.5">
                              <History className="w-4 h-4 text-[#B45309]" />
                              Ticket Audit Log
                            </h4>
                            <span className="text-[10.5px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#B45309]">
                              Admins Only
                            </span>
                          </div>
                          {loadingLogs ? (
                            <div className="text-[12.5px] text-[#5F5C55] inline-flex items-center gap-1.5">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading logs...
                            </div>
                          ) : auditLogs.length === 0 ? (
                            <p className="text-[12.5px] text-[#5F5C55]">No audit events recorded for this ticket yet.</p>
                          ) : (
                            <div className="space-y-2.5 border-l-2 border-[#15171A]/12 pl-3 ml-1">
                              {auditLogs.map((log) => (
                                <div key={log.id} className="relative text-[12.5px]">
                                  <span className="absolute -left-[17px] top-1.5 w-2 h-2 rounded-full bg-[#D97706] border border-white" />
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#5F5C55]">
                                    <span className="font-semibold text-[#15171A]">{log.actor_label}</span>
                                    <span>{formatRelativeTime(log.created_at, lang)}</span>
                                  </div>
                                  <p className="text-[#15171A]/85 mt-0.5 leading-snug">{log.message}</p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : tab === 'inquiries' && isSuperAdmin ? (
              <div className="flex-1 overflow-y-auto sheet-scroll p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-head font-bold text-[19px] text-[#15171A]">Contact Us Inquiries</h3>
                    <p className="text-[12.5px] text-[#5F5C55]">
                      Visible only to Super Admins.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void fetchInquiries()}
                    className="press px-3 py-1.5 rounded-xl bg-white border border-[#15171A]/12 text-[12.5px] font-semibold text-[#15171A] cursor-pointer"
                  >
                    Refresh
                  </button>
                </div>

                {loadingInquiries ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-[14px] text-[#5F5C55]">
                    <Loader2 className="w-4 h-4 animate-spin" /> Loading inquiries...
                  </div>
                ) : inquiries.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-[#15171A]/10 p-8 text-center text-[14px] text-[#5F5C55]">
                    No inquiries yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {inquiries.map((inq) => (
                      <div
                        key={inq.id}
                        className="bg-white rounded-2xl border border-[#15171A]/10 p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-[15px] text-[#15171A]">{inq.name}</div>
                            <div className="text-[12.5px] font-mono text-[#15171A] mt-0.5">{inq.email}</div>
                            <div className="text-[12px] text-[#5F5C55] capitalize mt-0.5">
                              Topic: {inq.topic} · {new Date(inq.created_at).toLocaleString()}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                              inq.status === 'resolved'
                                ? 'bg-[#DCFCE7] text-[#166534]'
                                : inq.status === 'read'
                                  ? 'bg-[#E0F2FE] text-[#075985]'
                                  : 'bg-[#FEF3C7] text-[#B45309]'
                            }`}
                          >
                            {inq.status}
                          </span>
                        </div>
                        <div className="text-[13.5px] text-[#15171A]/90 bg-[#F6F5F1] rounded-xl px-3.5 py-2.5 whitespace-pre-wrap">
                          {inq.message}
                        </div>
                        {inq.status !== 'resolved' && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {inq.status === 'new' && (
                              <button
                                type="button"
                                disabled={updatingInquiryId === inq.id}
                                onClick={() => void handleUpdateInquiryStatus(inq.id, 'read')}
                                className="press px-3 py-1.5 rounded-xl bg-white border border-[#15171A]/15 hover:bg-[#F0EEE8] text-[#15171A] text-[12.5px] font-semibold cursor-pointer disabled:opacity-60"
                              >
                                Mark as Read
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={updatingInquiryId === inq.id}
                              onClick={() => void handleUpdateInquiryStatus(inq.id, 'resolved')}
                              className="press px-3.5 py-1.5 rounded-xl bg-[#166534] hover:bg-[#14532D] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-60"
                            >
                              Mark Resolved
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : tab === 'applications' && isSuperAdmin ? (
              <div className="flex-1 overflow-y-auto sheet-scroll p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-head font-bold text-[19px] text-[#15171A]">LGU Onboarding Applications</h3>
                    <p className="text-[12.5px] text-[#5F5C55]">
                      Only Super Admins can review and approve applicants to prevent spam.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void fetchApplications()}
                    className="press px-3 py-1.5 rounded-xl bg-white border border-[#15171A]/12 text-[12.5px] font-semibold text-[#15171A] cursor-pointer"
                  >
                    Refresh
                  </button>
                </div>

                {loadingApps ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-[14px] text-[#5F5C55]">
                    <Loader2 className="w-4 h-4 animate-spin" /> Loading applications...
                  </div>
                ) : applications.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-[#15171A]/10 p-8 text-center text-[14px] text-[#5F5C55]">
                    No LGU applications yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {applications.map((app) => (
                      <div
                        key={app.id}
                        className="bg-white rounded-2xl border border-[#15171A]/10 p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-[15px] text-[#15171A]">{app.full_name}</div>
                            <div className="text-[13px] text-[#5F5C55]">
                              {app.office_title} · <strong className="text-[#15171A]">{app.lgu_name || app.lgu_id}</strong>
                              {app.lgu_province ? `, ${app.lgu_province}` : ''}
                            </div>
                            <div className="text-[12.5px] font-mono text-[#15171A] mt-0.5">{app.email}</div>
                            {app.contact_number && (
                              <div className="text-[12px] text-[#5F5C55]">Contact: {app.contact_number}</div>
                            )}
                          </div>
                          <span
                            className={`shrink-0 text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                              app.status === 'approved'
                                ? 'bg-[#DCFCE7] text-[#166534]'
                                : app.status === 'rejected'
                                  ? 'bg-[#F4F4F5] text-[#52525B]'
                                  : 'bg-[#FEF3C7] text-[#B45309]'
                            }`}
                          >
                            {app.status}
                          </span>
                        </div>
                        {app.proof_note && (
                          <div className="text-[12.5px] text-[#5F5C55] bg-[#F6F5F1] rounded-xl px-3 py-2">
                            {app.proof_note}
                          </div>
                        )}
                        {app.status === 'pending' && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <select
                              value={appRoleMap[app.id] ?? 'lgu_admin'}
                              onChange={(e) =>
                                setAppRoleMap((prev) => ({
                                  ...prev,
                                  [app.id]: e.target.value as 'lgu_admin' | 'super_admin',
                                }))
                              }
                              className="rounded-xl bg-[#F6F5F1] border border-[#15171A]/12 px-2.5 py-1.5 text-[12.5px] font-medium"
                            >
                              <option value="lgu_admin">LGU Admin (Scoped)</option>
                              <option value="super_admin">Super Admin</option>
                            </select>
                            <button
                              type="button"
                              disabled={reviewingAppId === app.id}
                              onClick={() => void handleReviewApplication(app.id, 'approve')}
                              className="press px-3.5 py-1.5 rounded-xl bg-[#166534] hover:bg-[#14532D] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-60"
                            >
                              Approve &amp; Grant Access
                            </button>
                            <button
                              type="button"
                              disabled={reviewingAppId === app.id}
                              onClick={() => void handleReviewApplication(app.id, 'reject')}
                              className="press px-3.5 py-1.5 rounded-xl bg-[#FEE2E2] hover:bg-[#FECACA] text-[#991B1B] text-[12.5px] font-semibold cursor-pointer disabled:opacity-60"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              /* TAB 2: User Access Management */
              <div className="flex-1 overflow-y-auto sheet-scroll p-5 space-y-5">
                {/* Summary KPIs */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="bg-white rounded-2xl border border-[#15171A]/10 p-3.5 text-center">
                    <div className="font-head font-bold tabular text-[26px] text-[#15171A]">{adminUsers.length}</div>
                    <div className="text-[12px] text-[#5F5C55]">Verified Reps</div>
                  </div>
                  <div className="bg-white rounded-2xl border border-[#15171A]/10 p-3.5 text-center">
                    <div className="font-head font-bold tabular text-[26px] text-[#166534]">
                      {lgus.filter((l) => l.admin_status === 'active').length}
                    </div>
                    <div className="text-[12px] text-[#5F5C55]">Active LGUs</div>
                  </div>
                  <div className="bg-white rounded-2xl border border-[#15171A]/10 p-3.5 text-center">
                    <div className="font-head font-bold tabular text-[26px] text-[#B45309]">
                      {lgus.filter((l) => l.admin_status === 'awaiting_rep').length}
                    </div>
                    <div className="text-[12px] text-[#5F5C55]">Awaiting Rep</div>
                  </div>
                </div>

                {/* Add / Assign Rep Form */}
                <form
                  onSubmit={handleAddUser}
                  className="bg-white rounded-2xl border border-[#15171A]/10 p-4 space-y-3"
                >
                  <div className="flex items-center gap-2 font-semibold text-[14.5px] text-[#15171A]">
                    <UserPlus className="w-4 h-4 text-[#C81E28]" />
                    Create &amp; Assign LGU Account
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[12px] font-semibold text-[#5F5C55] mb-1">Full Name / Office *</label>
                      <input
                        type="text"
                        required
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder="e.g., Pasig Action Desk"
                        className="w-full rounded-xl bg-[#F6F5F1] border border-[#15171A]/15 px-3 py-2.5 text-[14px] focus:outline-none focus:border-[#C81E28]"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-[#5F5C55] mb-1">Email Address *</label>
                      <input
                        type="email"
                        required
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="e.g., rep@pasigcity.gov.ph"
                        className="w-full rounded-xl bg-[#F6F5F1] border border-[#15171A]/15 px-3 py-2.5 text-[14px] focus:outline-none focus:border-[#C81E28]"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-[#5F5C55] mb-1">Initial Password (min 8 chars)</label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Set login password"
                          className="w-full rounded-xl bg-[#F6F5F1] border border-[#15171A]/15 pl-3 pr-10 py-2.5 text-[14px] focus:outline-none focus:border-[#C81E28]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label="Toggle password visibility"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5F5C55] hover:text-[#15171A] cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-[#5F5C55] mb-1">Privilege / Role *</label>
                      <select
                        value={newRole}
                        onChange={(e) => setNewRole(e.target.value as 'lgu_admin' | 'dept_staff' | 'super_admin')}
                        className="w-full rounded-xl bg-[#F6F5F1] border border-[#15171A]/15 px-3 py-2.5 text-[14px] focus:outline-none focus:border-[#C81E28]"
                      >
                        <option value="lgu_admin">City / Municipal Admin (Manage LGU)</option>
                        <option value="dept_staff">Department Staff (Update Status Only)</option>
                        <option value="super_admin">Super Admin (All LGUs &amp; Users)</option>
                      </select>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
                    <div className="flex-1">
                      <label className="block text-[12px] font-semibold text-[#5F5C55] mb-1">Assigned LGU *</label>
                      <select
                        value={newLguId}
                        onChange={(e) => setNewLguId(e.target.value)}
                        className="w-full rounded-xl bg-[#F6F5F1] border border-[#15171A]/15 px-3 py-2.5 text-[14px] focus:outline-none focus:border-[#C81E28]"
                      >
                        {lgus.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} — {item.province}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={addingUser}
                      className="press px-5 py-2.5 rounded-xl bg-[#C81E28] hover:bg-[#A91620] text-white text-[14px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {addingUser ? 'Creating...' : 'Create User & Grant Access'}
                    </button>
                  </div>
                  {userError && (
                    <div className="rounded-xl bg-[#FEE2E2] border border-[#C81E28]/25 text-[#991B1B] px-3 py-2 text-[12.5px]">
                      {userError}
                    </div>
                  )}
                  {userSuccess && (
                    <div className="rounded-xl bg-[#DCFCE7] border border-[#16A34A]/25 text-[#166534] px-3 py-2 text-[12.5px]">
                      {userSuccess}
                    </div>
                  )}
                  <p className="text-[11.5px] text-[#5F5C55]">
                    Passwords are sent directly to Clerk (never stored in D1). Your Clerk ID:{' '}
                    <span className="font-mono font-semibold text-[#15171A]">{user?.id || '—'}</span>
                  </p>
                </form>

                {removeError && (
                  <div className="rounded-xl bg-[#FEE2E2] border border-[#C81E28]/25 text-[#991B1B] px-3 py-2 text-[12.5px]">
                    {removeError}
                  </div>
                )}

                {/* Current Access Directory */}
                <div className="bg-white rounded-2xl border border-[#15171A]/10 divide-y divide-[#15171A]/8 overflow-hidden">
                  {adminUsers.map((adm) => (
                    <div key={adm.id} className="flex items-center justify-between gap-3 p-3.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[14.5px] text-[#15171A] truncate">{adm.full_name}</span>
                          <span
                            className={`text-[10.5px] font-semibold uppercase px-2 py-0.5 rounded-full ${
                              adm.role === 'super_admin'
                                ? 'bg-[#FEE2E2] text-[#991B1B]'
                                : adm.role === 'dept_staff'
                                  ? 'bg-[#FEF3C7] text-[#B45309]'
                                  : 'bg-[#DCFCE7] text-[#166534]'
                            }`}
                          >
                            {adm.role === 'super_admin'
                              ? 'Super Admin'
                              : adm.role === 'dept_staff'
                                ? 'Dept Staff'
                                : 'LGU Admin'}
                          </span>
                        </div>
                        <div className="text-[12.5px] text-[#5F5C55] truncate mt-0.5">
                          {adm.email} · {adm.lgu_name}
                        </div>
                        {adm.clerk_user_id && (
                          <div className="text-[11px] font-mono text-[#5F5C55] truncate">{adm.clerk_user_id}</div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveUser(adm)}
                        title="Revoke access"
                        className="press shrink-0 w-8 h-8 rounded-full bg-[#F0EEE8] hover:bg-[#FEE2E2] text-[#5F5C55] hover:text-[#C81E28] flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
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
