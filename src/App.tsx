import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ClipboardList,
  Clock,
  LayoutGrid,
  LogIn,
  LogOut,
  Map as MapIcon,
  MapPin,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Tag,
  Trophy,
  User,
} from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { listPendingSolutions } from './lib/community';
import { isSupabaseConfigured, supabase } from './lib/config';
import type {
  IssueCategory,
  IssueRow,
  IssueSolutionRow,
  IssueStatus,
  ProfileRow,
} from './lib/database.types';
import {
  getCurrentProfile,
  getMyIssues,
  listIssues,
  restoreIssueFromBin,
  type SubmitIssueResult,
} from './lib/issues';
import { AdminPanel } from './components/AdminPanel';
import { AuthModal } from './components/AuthModal';
import { BrandMark } from './components/BrandMark';
import { CategoryIcon } from './components/CategoryIcon';
import {
  ACCURACY_TAG_MAP,
  CATEGORIES,
  CATEGORY_MAP,
  formatEditionDate,
  formatRelativeTime,
  formatTicketCode,
  getDisplayTagLabel,
  isStaffRole,
  ROLE_MAP,
  STATUS_MAP,
  STATUSES,
} from './components/constants';
import { IssueDetailModal } from './components/IssueDetailModal';
import { IssueMap } from './components/IssueMap';
import { LeaderboardsView } from './components/LeaderboardsView';
import { CountUp, Reveal, useScrollMetrics } from './components/motion';
import { ProfileModal } from './components/ProfileModal';
import { ReportModal } from './components/ReportModal';
import { SolveIssueModal } from './components/SolveIssueModal';

type ViewTab = 'feed' | 'map' | 'solved' | 'leaderboards' | 'my' | 'admin';

interface ToastItem {
  id: number;
  message: string;
  type: 'success' | 'error';
  action?: {
    label: string;
    onClick: () => void;
  };
}

export function App() {
  const [activeTab, setActiveTab] = useState<ViewTab>('feed');
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);

  const [issues, setIssues] = useState<IssueRow[]>([]);
  const [binnedIssues, setBinnedIssues] = useState<IssueRow[]>([]);
  const [pendingIssues, setPendingIssues] = useState<IssueRow[]>([]);
  const [pendingSolutions, setPendingSolutions] = useState<IssueSolutionRow[]>([]);
  const [allStats, setAllStats] = useState({
    total: 0,
    open: 0,
    in_progress: 0,
    resolved: 0,
  });
  const [myIssues, setMyIssues] = useState<IssueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<IssueStatus | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<IssueCategory | 'all'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [reportOpen, setReportOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [selectedIssue, setSelectedIssue] = useState<IssueRow | null>(null);
  const [solveTarget, setSolveTarget] = useState<IssueRow | null>(null);

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Scroll effects & metrics
  const { progress, scrollY, isScrolled, showTopButton } = useScrollMetrics();

  const isStaff = isStaffRole(profile?.role);
  const pendingReviewCount = pendingIssues.length + pendingSolutions.length;
  const roleMeta = profile ? ROLE_MAP[profile.role] ?? ROLE_MAP.citizen : null;
  const headerTagLabel = profile
    ? getDisplayTagLabel(profile.role, profile.display_tag)
    : null;
  const resolutionRate =
    allStats.total > 0
      ? Math.round((allStats.resolved / allStats.total) * 100)
      : 0;

  const editionDate = useMemo(() => formatEditionDate(), []);

  const notify = useCallback(
    (
      message: string,
      type: 'success' | 'error' = 'success',
      action?: ToastItem['action']
    ) => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev, { id, message, type, action }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, action ? 6500 : 4000);
    },
    []
  );

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchQuery(searchInput.trim());
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Load auth session & profile
  const loadProfile = useCallback(async () => {
    if (!supabase) return;
    try {
      const prof = await getCurrentProfile(supabase);
      setProfile(prof);
    } catch {
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session) void loadProfile();
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        setSession(nextSession);
        if (nextSession) {
          void loadProfile();
        } else {
          setProfile(null);
          setMyIssues([]);
          setBinnedIssues([]);
          setPendingIssues([]);
          setPendingSolutions([]);
          setProfileOpen(false);
          setActiveTab((prev) =>
            prev === 'my' || prev === 'admin' ? 'feed' : prev
          );
        }
      }
    );

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [loadProfile]);

  // Load global stats (approved public issues only)
  const fetchStats = useCallback(async () => {
    if (!supabase) return;
    try {
      const [totalRes, openRes, progressRes, resolvedRes] = await Promise.all([
        supabase
          .from('issues')
          .select('id', { count: 'exact', head: true })
          .eq('verification_status', 'approved')
          .is('deleted_at', null),
        supabase
          .from('issues')
          .select('id', { count: 'exact', head: true })
          .eq('verification_status', 'approved')
          .is('deleted_at', null)
          .eq('status', 'open'),
        supabase
          .from('issues')
          .select('id', { count: 'exact', head: true })
          .eq('verification_status', 'approved')
          .is('deleted_at', null)
          .eq('status', 'in_progress'),
        supabase
          .from('issues')
          .select('id', { count: 'exact', head: true })
          .eq('verification_status', 'approved')
          .is('deleted_at', null)
          .eq('status', 'resolved'),
      ]);

      setAllStats({
        total: totalRes.count ?? 0,
        open: openRes.count ?? 0,
        in_progress: progressRes.count ?? 0,
        resolved: resolvedRes.count ?? 0,
      });
    } catch {
      // Non-blocking
    }
  }, []);

  // Load quarantined pending_review issues, binned issues & pending solutions for staff
  const fetchStaffQueues = useCallback(async () => {
    if (!supabase || !isStaff) {
      setPendingIssues([]);
      setBinnedIssues([]);
      setPendingSolutions([]);
      return;
    }
    try {
      const [pendingRes, binRes, solutionsRes] = await Promise.all([
        listIssues(supabase, {
          verificationStatus: 'pending_review',
          limit: 50,
        }),
        listIssues(supabase, {
          onlyDeleted: true,
          limit: 100,
        }),
        listPendingSolutions(supabase),
      ]);
      setPendingIssues(pendingRes.data);
      setBinnedIssues(binRes.data);
      setPendingSolutions(solutionsRes);
    } catch {
      // Non-blocking
    }
  }, [isStaff]);

  // Load filtered public issues (approved only)
  const fetchIssues = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data } = await listIssues(supabase, {
        status: statusFilter === 'all' ? undefined : statusFilter,
        category: categoryFilter === 'all' ? undefined : categoryFilter,
        verificationStatus: 'approved',
        search: searchQuery || undefined,
        limit: 100,
      });
      setIssues(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load issues from Supabase.'
      );
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter, searchQuery]);

  // Load signed-in user's own issues
  const fetchMyIssues = useCallback(async () => {
    if (!supabase || !session) return;
    setLoading(true);
    setError(null);
    try {
      const mine = await getMyIssues(supabase);
      setMyIssues(mine);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load your issues.'
      );
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    if (isStaff) void fetchStaffQueues();
  }, [isStaff, fetchStaffQueues]);

  const activeIssues = useMemo(
    () => issues.filter((i) => i.status !== 'resolved'),
    [issues]
  );
  const solvedIssues = useMemo(
    () => issues.filter((i) => i.status === 'resolved'),
    [issues]
  );
  const allIssuesById = useMemo(() => {
    const map: Record<string, IssueRow> = {};
    for (const i of issues) map[i.id] = i;
    return map;
  }, [issues]);

  useEffect(() => {
    if (activeTab === 'my') {
      void fetchMyIssues();
    } else {
      void fetchIssues();
    }
  }, [activeTab, fetchIssues, fetchMyIssues]);

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    notify('Signed out.');
  };

  const handleIssueCreated = (result: SubmitIssueResult) => {
    if (result.verificationStatus === 'pending_review') {
      notify(
        'Report received and queued for staff photo review before going public.'
      );
      if (isStaff) void fetchStaffQueues();
    } else {
      notify('Report verified and logged in the public ledger.');
      void fetchStats();
      void fetchIssues();
    }
    if (session && result.issue.reporter_id === session.user.id) {
      setMyIssues((prev) => [result.issue, ...prev]);
    }
  };

  const handlePendingApproved = (approved: IssueRow) => {
    setPendingIssues((prev) => prev.filter((i) => i.id !== approved.id));
    setIssues((prev) => [approved, ...prev]);
    void fetchStats();
  };

  const handlePendingRejected = (id: string) => {
    setPendingIssues((prev) => prev.filter((i) => i.id !== id));
  };

  const handleSolutionApproved = (solutionId: string, updatedIssue: IssueRow) => {
    setPendingSolutions((prev) => prev.filter((s) => s.id !== solutionId));
    setIssues((prev) =>
      prev.map((i) => (i.id === updatedIssue.id ? updatedIssue : i))
    );
    setMyIssues((prev) =>
      prev.map((i) => (i.id === updatedIssue.id ? updatedIssue : i))
    );
    void fetchStats();
  };

  const handleSolutionRejected = (solutionId: string) => {
    setPendingSolutions((prev) => prev.filter((s) => s.id !== solutionId));
  };

  const handleIssueUpdated = (updated: IssueRow) => {
    setIssues((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    setMyIssues((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    setSelectedIssue((prev) => (prev?.id === updated.id ? updated : prev));
    void fetchStats();
    notify('Issue updated.');
  };

  const handleMovedToBin = (binned: IssueRow) => {
    setIssues((prev) => prev.filter((i) => i.id !== binned.id));
    setMyIssues((prev) => prev.filter((i) => i.id !== binned.id));
    setBinnedIssues((prev) => [binned, ...prev.filter((i) => i.id !== binned.id)]);
    void fetchStats();
    notify(`Moved "${binned.title}" to Recycle Bin.`, 'success', {
      label: 'Undo',
      onClick: () => {
        if (!supabase) return;
        void restoreIssueFromBin(supabase, binned.id)
          .then((restored) => {
            setBinnedIssues((prev) => prev.filter((i) => i.id !== restored.id));
            setIssues((prev) => [restored, ...prev]);
            if (session && restored.reporter_id === session.user.id) {
              setMyIssues((prev) => [restored, ...prev]);
            }
            void fetchStats();
            notify(`Restored "${restored.title}".`);
          })
          .catch((err) =>
            notify(
              err instanceof Error ? err.message : 'Undo failed.',
              'error'
            )
          );
      },
    });
  };

  const handleRestoredFromBin = (restored: IssueRow) => {
    setBinnedIssues((prev) => prev.filter((i) => i.id !== restored.id));
    if (restored.verification_status === 'approved') {
      setIssues((prev) => [restored, ...prev.filter((i) => i.id !== restored.id)]);
    } else {
      setPendingIssues((prev) => [restored, ...prev.filter((i) => i.id !== restored.id)]);
    }
    if (session && restored.reporter_id === session.user.id) {
      setMyIssues((prev) => [restored, ...prev.filter((i) => i.id !== restored.id)]);
    }
    void fetchStats();
  };

  const handlePermanentlyDeleted = (id: string) => {
    setIssues((prev) => prev.filter((i) => i.id !== id));
    setBinnedIssues((prev) => prev.filter((i) => i.id !== id));
    setMyIssues((prev) => prev.filter((i) => i.id !== id));
    void fetchStats();
  };

  const displayName = useMemo(() => {
    if (profile?.full_name) return profile.full_name;
    const email = session?.user.email ?? '';
    return email.split('@')[0] || 'Citizen';
  }, [profile, session]);

  const hasFilters =
    statusFilter !== 'all' ||
    categoryFilter !== 'all' ||
    searchInput.trim().length > 0;

  const jumpToCategory = (cat: IssueCategory) => {
    setCategoryFilter(cat);
    setActiveTab('feed');
    document
      .getElementById('ledger-directory')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (!isSupabaseConfigured || !supabase) {
    return (
      <div className="main-container" style={{ maxWidth: 640, paddingTop: 80 }}>
        <div className="panel-card" style={{ padding: 32 }}>
          <h1 style={{ marginTop: 0, fontFamily: 'var(--font-display)' }}>
            FixMyCity Setup Needed
          </h1>
          <p style={{ color: 'var(--ink-secondary)' }}>
            Missing Supabase configuration. Copy <code>.env.example</code> to{' '}
            <code>.env</code> and set <code>SUPABASE_URL</code> and{' '}
            <code>SUPABASE_PUBLISHABLE_KEY</code>, then restart the dev server.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Scroll reading progress bar */}
      <div className="scroll-progress-track" aria-hidden="true">
        <div
          className="scroll-progress-bar"
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>

      {/* Editorial Sticky Header */}
      <header className={`app-header ${isScrolled ? 'scrolled' : ''}`}>
        <div className="header-inner">
          <button
            type="button"
            className="brand"
            onClick={() => {
              setActiveTab('feed');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            <span className="brand-mark-wrap">
              <BrandMark size={38} />
            </span>
            <span>
              <div className="brand-title">FixMyCity</div>
              <div className="brand-sub">Civic Dispatch</div>
            </span>
          </button>

          <nav className="nav-tabs" aria-label="Main navigation">
            <button
              type="button"
              className={`nav-tab ${activeTab === 'feed' ? 'active' : ''}`}
              onClick={() => setActiveTab('feed')}
            >
              <LayoutGrid size={15} /> Ledger
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'map' ? 'active' : ''}`}
              onClick={() => setActiveTab('map')}
            >
              <MapIcon size={15} /> Map
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'solved' ? 'active' : ''}`}
              onClick={() => setActiveTab('solved')}
            >
              <Archive size={15} /> Solved
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'leaderboards' ? 'active' : ''}`}
              onClick={() => setActiveTab('leaderboards')}
            >
              <Trophy size={15} /> Ranks
            </button>
            {session && (
              <button
                type="button"
                className={`nav-tab ${activeTab === 'my' ? 'active' : ''}`}
                onClick={() => setActiveTab('my')}
              >
                <ClipboardList size={15} /> Mine
              </button>
            )}
            {isStaff && (
              <button
                type="button"
                className={`nav-tab ${activeTab === 'admin' ? 'active' : ''}`}
                onClick={() => setActiveTab('admin')}
              >
                <Shield size={15} /> Dashboard
                {pendingReviewCount > 0 && (
                  <span
                    style={{
                      marginLeft: 4,
                      background: '#B84A27',
                      color: '#fffdf9',
                      borderRadius: 999,
                      padding: '1px 6px',
                      fontSize: '0.68rem',
                      fontWeight: 700,
                    }}
                  >
                    {pendingReviewCount}
                  </span>
                )}
              </button>
            )}
          </nav>

          <div className="header-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setReportOpen(true)}
            >
              <Plus size={16} /> File Report
            </button>

            {session ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="user-pill"
                  style={{ cursor: 'pointer', border: '1px solid var(--border-strong)' }}
                  title="Edit your civic profile"
                  onClick={() => setProfileOpen(true)}
                >
                  {profile?.avatar_url ? (
                    <img
                      src={profile.avatar_url}
                      alt={displayName}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: '50%',
                        objectFit: 'cover',
                      }}
                    />
                  ) : (
                    <span className="user-avatar">
                      {displayName.charAt(0).toUpperCase()}
                    </span>
                  )}
                  <span>{displayName}</span>
                  {roleMeta && headerTagLabel && (
                    <span
                      className="role-chip"
                      style={{
                        background: roleMeta.bg,
                        color: roleMeta.color,
                        border: `1px solid ${roleMeta.border}`,
                      }}
                    >
                      {headerTagLabel.toUpperCase()}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  onClick={handleSignOut}
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut size={16} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setAuthOpen(true)}
              >
                <LogIn size={15} /> Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="main-container">
        {/* Asymmetric Municipal Broadsheet Masthead */}
        <section className="masthead">
          <div
            className="masthead-grid-bg"
            aria-hidden="true"
            style={{ transform: `translateY(${Math.min(scrollY * 0.14, 48)}px)` }}
          />

          <div className="masthead-edition">
            <span className="edition-live">
              <span className="live-pulse" /> Open Public Ledger
            </span>
            <span>{editionDate} · Neighborhood Works</span>
          </div>

          <div className="masthead-grid">
            <div>
              <h1 className="masthead-title">
                Report what&apos;s broken.
                <br />
                Watch your city <em>fix it.</em>
              </h1>
              <p className="masthead-desc">
                An open street-level record for potholes, overflowing waste,
                darkened streetlights, and water leaks. Pin the spot, attach a
                photo, and follow every repair from intake to completion.
              </p>
              <div className="masthead-cta">
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => setReportOpen(true)}
                >
                  <Plus size={17} /> Submit a Report
                </button>
                <button
                  type="button"
                  className="link-arrow"
                  onClick={() => setActiveTab('map')}
                >
                  Explore street map <ArrowRight size={15} />
                </button>
              </div>
            </div>

            {/* Stacked Editorial Tally Card */}
            <aside className="ledger-tally" aria-label="Live issue statistics">
              <div className="ledger-tally-head">
                <span>Dispatch Tally</span>
                <span>Live</span>
              </div>
              <div className="ledger-tally-grid">
                <div className="tally-cell">
                  <div className="tally-number">
                    <CountUp value={allStats.total} />
                  </div>
                  <div className="tally-label">Total Logged</div>
                </div>
                <div className="tally-cell">
                  <div className="tally-number" style={{ color: '#9C3B1C' }}>
                    <CountUp value={allStats.open} />
                  </div>
                  <div className="tally-label">
                    <span className="tally-dot" style={{ background: '#C44E2B' }} />
                    Open
                  </div>
                </div>
                <div className="tally-cell">
                  <div className="tally-number" style={{ color: '#8C580B' }}>
                    <CountUp value={allStats.in_progress} />
                  </div>
                  <div className="tally-label">
                    <span className="tally-dot" style={{ background: '#C27D16' }} />
                    In Progress
                  </div>
                </div>
                <div className="tally-cell">
                  <div className="tally-number" style={{ color: '#28523D' }}>
                    <CountUp value={allStats.resolved} />
                  </div>
                  <div className="tally-label">
                    <span className="tally-dot" style={{ background: '#2F684C' }} />
                    Resolved
                  </div>
                </div>
              </div>
              <div className="tally-footer">
                <div className="resolution-meta">
                  <span>RESOLUTION RATE</span>
                  <strong>{resolutionRate}%</strong>
                </div>
                <div className="resolution-track">
                  <div
                    className="resolution-fill"
                    style={{ width: `${resolutionRate}%` }}
                  />
                </div>
              </div>
            </aside>
          </div>
        </section>

        {/* Moving Category Ticker Strip (pauses on hover, clickable to filter) */}
        <div className="ticker-strip" aria-label="Quick category filter bar">
          <div className="ticker-track">
            {[...CATEGORIES, ...CATEGORIES].map((cat, idx) => (
              <div
                key={`${cat.value}-${idx}`}
                style={{ display: 'inline-flex', alignItems: 'center' }}
              >
                <button
                  type="button"
                  className="ticker-item"
                  onClick={() => jumpToCategory(cat.value)}
                >
                  <CategoryIcon category={cat.value} size={13} />
                  {cat.label}
                </button>
                <span className="ticker-sep" aria-hidden="true" />
              </div>
            ))}
          </div>
        </div>

        {/* Filter Bar (shown on feed, map, solved) */}
        <div id="ledger-directory" />
        {(activeTab === 'feed' || activeTab === 'map' || activeTab === 'solved') && (
          <section className="filter-panel" aria-label="Filter issues">
            <div className="filter-row">
              <div className="search-wrap">
                <Search size={16} className="search-icon" />
                <input
                  type="search"
                  className="input search-input"
                  placeholder="Search by title, description, or street address…"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
              </div>

              <div className="status-pills" role="group" aria-label="Filter by status">
                <button
                  type="button"
                  className={`status-pill-btn ${statusFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setStatusFilter('all')}
                >
                  All
                </button>
                {STATUSES.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    className={`status-pill-btn ${
                      statusFilter === s.value ? 'active' : ''
                    }`}
                    onClick={() => setStatusFilter(s.value)}
                  >
                    <span className="status-dot" style={{ background: s.dot }} />
                    {s.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-icon"
                onClick={() => {
                  void fetchStats();
                  void fetchIssues();
                }}
                title="Refresh ledger"
                aria-label="Refresh ledger"
              >
                <RefreshCw size={16} className={loading ? 'spin' : ''} />
              </button>
            </div>

            <div className="category-chips" role="group" aria-label="Filter by category">
              <button
                type="button"
                className={`category-chip ${categoryFilter === 'all' ? 'active' : ''}`}
                onClick={() => setCategoryFilter('all')}
              >
                All Categories
              </button>
              {CATEGORIES.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  className={`category-chip ${
                    categoryFilter === c.value ? 'active' : ''
                  }`}
                  onClick={() => setCategoryFilter(c.value)}
                >
                  <CategoryIcon category={c.value} size={13} />
                  {c.shortLabel}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Error banner */}
        {error && (
          <div className="alert alert-error" style={{ marginBottom: 20 }}>
            <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{error}</span>
          </div>
        )}

        {/* Feed View (Active Open & In Progress issues only) */}
        {activeTab === 'feed' && (
          <>
            <div className="section-meta">
              <span>
                {loading
                  ? 'Fetching ledger records…'
                  : `Showing ${activeIssues.length} active ${
                      activeIssues.length === 1 ? 'issue' : 'issues'
                    } · ${solvedIssues.length} archived in Solved`}
              </span>
              {hasFilters && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setStatusFilter('all');
                    setCategoryFilter('all');
                    setSearchInput('');
                    setSearchQuery('');
                  }}
                >
                  Reset filters
                </button>
              )}
            </div>

            {loading ? (
              <div className="skeleton-grid">
                {[0, 1, 2, 3, 4, 5].map((n) => (
                  <div key={n} className="skeleton-card skeleton-shimmer" />
                ))}
              </div>
            ) : activeIssues.length === 0 ? (
              <Reveal>
                <div className="empty-state">
                  <div className="empty-icon">
                    <MapPin size={24} />
                  </div>
                  <h3 className="empty-title">No active ledger entries</h3>
                  <p className="empty-desc">
                    {hasFilters
                      ? 'Try clearing your search or checking the Solved tab for resolved problems.'
                      : 'Everything looks clear right now. File the first report to start the ledger.'}
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setReportOpen(true)}
                  >
                    <Plus size={16} /> File a Report
                  </button>
                </div>
              </Reveal>
            ) : (
              <div className="issues-grid">
                {activeIssues.map((issue, idx) => (
                  <Reveal key={issue.id} delayMs={(idx % 6) * 55}>
                    <IssueCard
                      issue={issue}
                      onClick={() => setSelectedIssue(issue)}
                    />
                  </Reveal>
                ))}
              </div>
            )}
          </>
        )}

        {/* Map View */}
        {activeTab === 'map' && (
          <Reveal>
            <IssueMap issues={activeIssues} onSelectIssue={setSelectedIssue} />
          </Reveal>
        )}

        {/* Solved Problems History View */}
        {activeTab === 'solved' && (
          <>
            <div className="section-meta">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#28523D', fontWeight: 600 }}>
                <CheckCircle2 size={15} /> Solved Problems History ({solvedIssues.length})
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  void fetchStats();
                  void fetchIssues();
                }}
              >
                <RefreshCw size={13} className={loading ? 'spin' : ''} /> Refresh
              </button>
            </div>

            {solvedIssues.length === 0 ? (
              <Reveal>
                <div className="empty-state">
                  <div className="empty-icon">
                    <Archive size={24} />
                  </div>
                  <h3 className="empty-title">No solved issues archived yet</h3>
                  <p className="empty-desc">
                    When citizens, NGOs, or officials resolve a problem with
                    verified proof, it appears here with Before &amp; After photos.
                  </p>
                </div>
              </Reveal>
            ) : (
              <div className="issues-grid">
                {solvedIssues.map((issue, idx) => (
                  <Reveal key={issue.id} delayMs={(idx % 6) * 55}>
                    <IssueCard
                      issue={issue}
                      onClick={() => setSelectedIssue(issue)}
                    />
                  </Reveal>
                ))}
              </div>
            )}
          </>
        )}

        {/* Community Leaderboards View */}
        {activeTab === 'leaderboards' && (
          <Reveal>
            <LeaderboardsView
              client={supabase}
              currentUserId={session?.user.id}
            />
          </Reveal>
        )}

        {/* My Reports View */}
        {activeTab === 'my' && (
          <>
            <div className="section-meta">
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontWeight: 600,
                  color: 'var(--ink)',
                }}
              >
                <User size={15} color="#B84A27" /> Your submitted reports (
                {myIssues.length})
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void fetchMyIssues()}
              >
                <RefreshCw size={13} className={loading ? 'spin' : ''} /> Refresh
              </button>
            </div>

            {loading ? (
              <div className="skeleton-grid">
                {[0, 1, 2].map((n) => (
                  <div key={n} className="skeleton-card skeleton-shimmer" />
                ))}
              </div>
            ) : myIssues.length === 0 ? (
              <Reveal>
                <div className="empty-state">
                  <div className="empty-icon">
                    <ClipboardList size={24} />
                  </div>
                  <h3 className="empty-title">No reports tied to your account yet</h3>
                  <p className="empty-desc">
                    Reports filed while signed in (with anonymous mode off) appear
                    here so you can follow their progress.
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setReportOpen(true)}
                  >
                    <Plus size={16} /> File a Report
                  </button>
                </div>
              </Reveal>
            ) : (
              <div className="issues-grid">
                {myIssues.map((issue, idx) => (
                  <Reveal key={issue.id} delayMs={(idx % 6) * 55}>
                    <IssueCard
                      issue={issue}
                      onClick={() => setSelectedIssue(issue)}
                    />
                  </Reveal>
                ))}
              </div>
            )}
          </>
        )}

        {/* Role-Aware Admin Dashboard View */}
        {activeTab === 'admin' && isStaff && session && profile && (
          <Reveal>
            <AdminPanel
              client={supabase}
              currentUserId={session.user.id}
              currentProfile={profile}
              activeIssues={activeIssues}
              solvedIssues={solvedIssues}
              binnedIssues={binnedIssues}
              pendingIssues={pendingIssues}
              pendingSolutions={pendingSolutions}
              allIssuesById={allIssuesById}
              onSelectIssue={setSelectedIssue}
              onUpdated={handleIssueUpdated}
              onMovedToBin={handleMovedToBin}
              onRestoredFromBin={handleRestoredFromBin}
              onPermanentlyDeleted={handlePermanentlyDeleted}
              onPendingApproved={handlePendingApproved}
              onPendingRejected={handlePendingRejected}
              onSolutionApproved={handleSolutionApproved}
              onSolutionRejected={handleSolutionRejected}
              onNotify={notify}
            />
          </Reveal>
        )}
      </main>

      {/* Editorial Footer */}
      <footer className="app-footer">
        <div className="footer-inner">
          <div className="footer-brand">
            <BrandMark size={28} />
            <span>FixMyCity</span>
          </div>
          <div className="footer-meta">
            Open Civic Dispatch · Powered by Supabase &amp; OpenStreetMap
          </div>
        </div>
      </footer>

      {/* Scroll-to-top button */}
      <button
        type="button"
        className={`scroll-top-btn ${showTopButton ? 'visible' : ''}`}
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        aria-label="Scroll back to top"
        title="Back to top"
      >
        <ArrowUp size={18} />
      </button>

      {/* Modals */}
      {reportOpen && (
        <ReportModal
          client={supabase}
          isSignedIn={Boolean(session)}
          onClose={() => setReportOpen(false)}
          onCreated={handleIssueCreated}
        />
      )}

      {authOpen && (
        <AuthModal
          client={supabase}
          onClose={() => setAuthOpen(false)}
          onAuthenticated={() => {
            notify('Signed in successfully.');
            void loadProfile();
          }}
        />
      )}

      {profileOpen && session && profile && (
        <ProfileModal
          client={supabase}
          userId={session.user.id}
          email={session.user.email ?? ''}
          profile={profile}
          onClose={() => setProfileOpen(false)}
          onSaved={(updated) => {
            setProfile(updated);
            notify('Profile saved.');
          }}
        />
      )}

      {selectedIssue && (
        <IssueDetailModal
          client={supabase}
          issue={selectedIssue}
          currentUserId={session?.user.id}
          currentProfile={profile}
          onClose={() => setSelectedIssue(null)}
          onUpdated={handleIssueUpdated}
          onMovedToBin={handleMovedToBin}
          onRestoredFromBin={handleRestoredFromBin}
          onPermanentlyDeleted={handlePermanentlyDeleted}
          onOpenSolveModal={(issue) => {
            setSelectedIssue(null);
            setSolveTarget(issue);
          }}
        />
      )}

      {solveTarget && (
        <SolveIssueModal
          client={supabase}
          issue={solveTarget}
          isSignedIn={Boolean(session)}
          onClose={() => setSolveTarget(null)}
          onSubmitted={(message) => {
            notify(message);
            if (isStaff) void fetchStaffQueues();
          }}
        />
      )}

      {/* Toasts */}
      <div className="toast-container" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`} style={{ alignItems: 'center' }}>
            {t.type === 'success' ? (
              <CheckCircle2 size={16} color="#59A07B" style={{ flexShrink: 0 }} />
            ) : (
              <AlertCircle size={16} color="#D9634C" style={{ flexShrink: 0 }} />
            )}
            <span>{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="btn btn-sm"
                style={{
                  marginLeft: 8,
                  background: 'rgba(255,253,249,0.18)',
                  color: '#fffdf9',
                  border: '1px solid rgba(255,253,249,0.35)',
                  padding: '3px 9px',
                  fontSize: '0.75rem',
                }}
                onClick={() => {
                  setToasts((prev) => prev.filter((item) => item.id !== t.id));
                  t.action?.onClick();
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function IssueCard({
  issue,
  onClick,
}: {
  issue: IssueRow;
  onClick: () => void;
}) {
  const category = CATEGORY_MAP[issue.category];
  const status = STATUS_MAP[issue.status];
  const accuracy =
    issue.accuracy_tag !== 'unverified'
      ? ACCURACY_TAG_MAP[issue.accuracy_tag]
      : null;

  return (
    <button type="button" className="issue-card" onClick={onClick}>
      <div className="issue-media">
        {issue.image_url ? (
          <img src={issue.image_url} alt={issue.title} loading="lazy" />
        ) : (
          <div
            className="issue-media-fallback"
            style={{ background: category.bg, color: category.color }}
          >
            <CategoryIcon category={issue.category} size={34} />
            <span>{category.label}</span>
          </div>
        )}
        <div className="issue-media-badges">
          <span
            className="badge"
            style={{
              background: 'rgba(255,253,249,0.94)',
              color: category.color,
              borderColor: category.border,
              boxShadow: '0 2px 6px rgba(29,27,24,0.12)',
            }}
          >
            <CategoryIcon category={issue.category} size={12} />
            {category.shortLabel}
          </span>
          <span
            className="badge badge-mono"
            style={{
              background: status.bg,
              color: status.color,
              borderColor: status.border,
              boxShadow: '0 2px 6px rgba(29,27,24,0.12)',
            }}
          >
            <span className="status-dot" style={{ background: status.dot }} />
            {status.code}
          </span>
        </div>
      </div>

      <div className="issue-body">
        <div className="issue-ticket-row">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
            {formatTicketCode(issue.id)}
            {issue.verification_status === 'pending_review' && (
              <span
                className="badge badge-mono"
                style={{
                  background: '#FBF3DE',
                  color: '#8C580B',
                  borderColor: '#E5CFA0',
                  padding: '1px 6px',
                  fontSize: '0.62rem',
                }}
              >
                Pending Review
              </span>
            )}
            {accuracy && (
              <span
                className="badge badge-mono"
                style={{
                  background: accuracy.bg,
                  color: accuracy.color,
                  borderColor: accuracy.border,
                  padding: '1px 6px',
                  fontSize: '0.62rem',
                }}
              >
                <Tag size={9} /> {accuracy.shortLabel}
              </span>
            )}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Clock size={11} /> {formatRelativeTime(issue.created_at)}
          </span>
        </div>

        <h3 className="issue-title">{issue.title}</h3>
        <p className="issue-desc">{issue.description}</p>

        {issue.status === 'resolved' && issue.resolved_by_name && (
          <div className="note-preview">
            <CheckCircle2 size={13} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              Solved by <strong>{issue.resolved_by_name}</strong>
              {issue.resolution_note ? ` — ${issue.resolution_note}` : ''}
            </span>
          </div>
        )}

        {issue.status !== 'resolved' && issue.status_note && (
          <div className="note-preview">
            <MessageSquare size={13} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{issue.status_note}</span>
          </div>
        )}

        <div className="issue-footer">
          <div className="meta-line">
            <MapPin size={13} color="#B84A27" style={{ flexShrink: 0 }} />
            <span>
              {issue.address}
              {issue.landmark ? ` · ${issue.landmark}` : ''}
            </span>
          </div>
          <span className="card-cta-arrow">
            Inspect <ArrowRight size={12} />
          </span>
        </div>
      </div>
    </button>
  );
}

export default App;
