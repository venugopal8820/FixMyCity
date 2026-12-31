import { useEffect, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  HeartHandshake,
  Loader2,
  RotateCcw,
  Save,
  Shield,
  ShieldAlert,
  Tag,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  adminListUsers,
  adminSetUserRole,
  adminSetUserTag,
  approveSolution,
  getSolutionProofSignedUrl,
  rejectSolution,
  tagIssueAccuracy,
} from '../lib/community';
import type {
  AccuracyTag,
  AdminUserEntry,
  IssueRow,
  IssueSolutionRow,
  IssueStatus,
  ProfileRow,
  UserRole,
} from '../lib/database.types';
import {
  approvePendingIssue,
  deleteIssue,
  getPendingImageSignedUrl,
  moveIssueToBin,
  restoreIssueFromBin,
  updateIssueStatus,
} from '../lib/issues';
import type { FixMyCityClient } from '../lib/supabase';
import { AddTeamMemberModal } from './AddTeamMemberModal';
import { CategoryIcon } from './CategoryIcon';
import {
  ACCURACY_TAG_MAP,
  ACCURACY_TAGS,
  CATEGORY_MAP,
  formatRelativeTime,
  getDefaultDisplayTag,
  getDisplayTagLabel,
  isOfficialSolverRole,
  ROLE_MAP,
  ROLES,
  STATUSES,
} from './constants';

type AdminTab = 'queue' | 'pending' | 'solutions' | 'solved' | 'bin' | 'users';

interface AdminPanelProps {
  client: FixMyCityClient;
  currentUserId: string;
  currentProfile: ProfileRow;
  activeIssues: IssueRow[];
  solvedIssues: IssueRow[];
  binnedIssues: IssueRow[];
  pendingIssues: IssueRow[];
  pendingSolutions: IssueSolutionRow[];
  allIssuesById: Record<string, IssueRow>;
  onSelectIssue: (issue: IssueRow) => void;
  onUpdated: (issue: IssueRow) => void;
  onMovedToBin: (issue: IssueRow) => void;
  onRestoredFromBin: (issue: IssueRow) => void;
  onPermanentlyDeleted: (id: string) => void;
  onPendingApproved: (issue: IssueRow) => void;
  onPendingRejected: (id: string) => void;
  onSolutionApproved: (solutionId: string, issue: IssueRow) => void;
  onSolutionRejected: (solutionId: string) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export function AdminPanel({
  client,
  currentUserId,
  currentProfile,
  activeIssues,
  solvedIssues,
  binnedIssues,
  pendingIssues,
  pendingSolutions,
  allIssuesById,
  onSelectIssue,
  onUpdated,
  onMovedToBin,
  onRestoredFromBin,
  onPermanentlyDeleted,
  onPendingApproved,
  onPendingRejected,
  onSolutionApproved,
  onSolutionRejected,
  onNotify,
}: AdminPanelProps) {
  const isMaster = currentProfile.role === 'master_admin';
  const canUpdateStatus = isOfficialSolverRole(currentProfile.role);
  const roleMeta = ROLE_MAP[currentProfile.role] ?? ROLE_MAP.citizen;

  const [tab, setTab] = useState<AdminTab>(() => {
    if (pendingSolutions.length > 0) return 'solutions';
    if (pendingIssues.length > 0) return 'pending';
    return 'queue';
  });

  const [drafts, setDrafts] = useState<
    Record<
      string,
      {
        status: IssueStatus;
        note: string;
        accuracyTag: AccuracyTag;
        accuracyNote: string;
      }
    >
  >({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingUrls, setPendingUrls] = useState<Record<string, string>>({});
  const [solutionUrls, setSolutionUrls] = useState<Record<string, string>>({});
  const [users, setUsers] = useState<AdminUserEntry[]>([]);
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({});
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [usersReloadTick, setUsersReloadTick] = useState(0);

  // Load signed URLs for AI-quarantined issue photos
  useEffect(() => {
    let cancelled = false;
    async function load() {
      const entries = await Promise.all(
        pendingIssues.map(async (issue) => {
          if (!issue.image_path || pendingUrls[issue.id]) return null;
          const url = await getPendingImageSignedUrl(client, issue.image_path);
          return url ? ([issue.id, url] as const) : null;
        })
      );
      if (cancelled) return;
      const patch: Record<string, string> = {};
      for (const e of entries) if (e) patch[e[0]] = e[1];
      if (Object.keys(patch).length > 0) {
        setPendingUrls((prev) => ({ ...prev, ...patch }));
      }
    }
    if (pendingIssues.length > 0) void load();
    return () => {
      cancelled = true;
    };
  }, [client, pendingIssues, pendingUrls]);

  // Load signed URLs for pending solution proof photos
  useEffect(() => {
    let cancelled = false;
    async function load() {
      const entries = await Promise.all(
        pendingSolutions.map(async (sol) => {
          if (!sol.proof_path || solutionUrls[sol.id]) return null;
          const url = await getSolutionProofSignedUrl(client, sol.proof_path);
          return url ? ([sol.id, url] as const) : null;
        })
      );
      if (cancelled) return;
      const patch: Record<string, string> = {};
      for (const e of entries) if (e) patch[e[0]] = e[1];
      if (Object.keys(patch).length > 0) {
        setSolutionUrls((prev) => ({ ...prev, ...patch }));
      }
    }
    if (pendingSolutions.length > 0) void load();
    return () => {
      cancelled = true;
    };
  }, [client, pendingSolutions, solutionUrls]);

  // Load users list for Master Admin
  useEffect(() => {
    if (!isMaster || tab !== 'users') return;
    let cancelled = false;
    async function loadUsers() {
      setLoadingUsers(true);
      try {
        const list = await adminListUsers(client);
        if (!cancelled) setUsers(list);
      } catch (err) {
        if (!cancelled) {
          onNotify(
            err instanceof Error ? err.message : 'Unable to load users.',
            'error'
          );
        }
      } finally {
        if (!cancelled) setLoadingUsers(false);
      }
    }
    void loadUsers();
    return () => {
      cancelled = true;
    };
  }, [client, isMaster, tab, onNotify, usersReloadTick]);

  function getDraft(issue: IssueRow) {
    return (
      drafts[issue.id] ?? {
        status: issue.status,
        note: issue.status_note ?? '',
        accuracyTag: issue.accuracy_tag,
        accuracyNote: issue.accuracy_note ?? '',
      }
    );
  }

  function updateDraft(
    issue: IssueRow,
    patch: Partial<{
      status: IssueStatus;
      note: string;
      accuracyTag: AccuracyTag;
      accuracyNote: string;
    }>
  ) {
    const current = getDraft(issue);
    setDrafts((prev) => ({ ...prev, [issue.id]: { ...current, ...patch } }));
  }

  async function handleSaveQueueRow(issue: IssueRow) {
    const draft = getDraft(issue);
    setBusyId(issue.id);
    try {
      let latest = issue;

      if (
        draft.accuracyTag !== issue.accuracy_tag ||
        draft.accuracyNote.trim() !== (issue.accuracy_note ?? '').trim()
      ) {
        latest = await tagIssueAccuracy(
          client,
          issue.id,
          draft.accuracyTag,
          draft.accuracyNote
        );
      }

      if (
        canUpdateStatus &&
        (draft.status !== issue.status ||
          draft.note.trim() !== (issue.status_note ?? '').trim())
      ) {
        latest = await updateIssueStatus(
          client,
          issue.id,
          draft.status,
          draft.note,
          draft.status === 'resolved'
            ? {
                userId: currentUserId,
                role: currentProfile.role,
                name: currentProfile.full_name || roleMeta.label,
              }
            : undefined
        );
      }

      onUpdated(latest);
      onNotify(`Saved changes for "${issue.title}".`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to save changes.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleMoveToBin(issue: IssueRow) {
    setBusyId(issue.id);
    try {
      const binned = await moveIssueToBin(client, issue.id);
      onMovedToBin(binned);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to move issue to Bin.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestore(issue: IssueRow) {
    setBusyId(issue.id);
    try {
      const restored = await restoreIssueFromBin(client, issue.id);
      onRestoredFromBin(restored);
      onNotify(`Restored "${issue.title}" from Recycle Bin.`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to restore issue.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handlePermanentDelete(issue: IssueRow) {
    if (
      !window.confirm(
        `Delete "${issue.title}" FOREVER and remove its photos? This cannot be undone. Leaderboard points are kept intact.`
      )
    ) {
      return;
    }
    setBusyId(issue.id);
    try {
      await deleteIssue(client, issue.id);
      onPermanentlyDeleted(issue.id);
      onNotify(`Permanently deleted "${issue.title}".`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to delete issue permanently.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleApprovePending(issue: IssueRow) {
    setBusyId(issue.id);
    try {
      const approved = await approvePendingIssue(client, issue);
      onPendingApproved(approved);
      onNotify(`Approved and published "${issue.title}".`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to approve issue.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleRejectPending(issue: IssueRow) {
    if (
      !window.confirm(
        `Reject and permanently delete "${issue.title}" and its private photo?`
      )
    ) {
      return;
    }
    setBusyId(issue.id);
    try {
      await deleteIssue(client, issue.id);
      onPendingRejected(issue.id);
      onNotify(`Rejected "${issue.title}".`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to reject issue.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleApproveSolution(sol: IssueSolutionRow) {
    setBusyId(sol.id);
    try {
      const updated = await approveSolution(client, sol);
      onSolutionApproved(sol.id, updated);
      onNotify(
        sol.solver_id
          ? 'Solution verified! Issue archived & solver earned +1 leaderboard point.'
          : 'Anonymous solution verified! Issue moved to Solved History.'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to approve solution.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleRejectSolution(sol: IssueSolutionRow) {
    if (!window.confirm('Reject this solution proof and delete its photo?')) {
      return;
    }
    setBusyId(sol.id);
    try {
      await rejectSolution(client, sol);
      onSolutionRejected(sol.id);
      onNotify('Solution proof rejected.');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to reject solution.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleRoleChange(user: AdminUserEntry, newRole: UserRole) {
    if (user.role === newRole) return;
    setBusyId(user.id);
    try {
      const updated = await adminSetUserRole(client, user.id, newRole);
      setUsers((prev) =>
        prev.map((u) =>
          u.id === user.id
            ? { ...u, role: newRole, display_tag: updated.display_tag }
            : u
        )
      );
      setTagDrafts((prev) => ({
        ...prev,
        [user.id]: updated.display_tag ?? getDefaultDisplayTag(newRole) ?? '',
      }));
      onNotify(
        `Updated ${user.full_name || user.email} to ${ROLE_MAP[newRole].label}.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to change role.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveUserTag(user: AdminUserEntry) {
    const nextTag = (tagDrafts[user.id] ?? user.display_tag ?? '').trim();
    setBusyId(user.id);
    try {
      const updated = await adminSetUserTag(client, user.id, nextTag);
      setUsers((prev) =>
        prev.map((u) =>
          u.id === user.id ? { ...u, display_tag: updated.display_tag } : u
        )
      );
      onNotify(
        updated.display_tag
          ? `Set tag "${updated.display_tag.toUpperCase()}" for ${user.full_name || user.email}.`
          : `Cleared tag for ${user.full_name || user.email}.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to update tag.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="panel-card">
      <div className="panel-header" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 14 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h2
              className="panel-title"
              style={{ display: 'flex', alignItems: 'center', gap: 8 }}
            >
              <Shield size={18} color="#B84A27" />
              {isMaster ? 'Master Admin Console' : `${roleMeta.label} Dashboard`}
            </h2>
            <p className="modal-subtitle">
              {isMaster
                ? 'Full platform oversight: assign roles, verify reports & solutions, and manage solved archive.'
                : roleMeta.description}
            </p>
          </div>
          <span
            className="badge badge-mono"
            style={{
              background: roleMeta.bg,
              color: roleMeta.color,
              borderColor: roleMeta.border,
            }}
          >
            {roleMeta.label}
          </span>
        </div>

        <div className="status-pills" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`status-pill-btn ${tab === 'queue' ? 'active' : ''}`}
            onClick={() => setTab('queue')}
          >
            <Tag size={13} /> Tag &amp; Queue ({activeIssues.length})
          </button>
          <button
            type="button"
            className={`status-pill-btn ${tab === 'pending' ? 'active' : ''}`}
            onClick={() => setTab('pending')}
          >
            <ShieldAlert size={13} color="#C27D16" /> Pending Photos ({pendingIssues.length})
          </button>
          <button
            type="button"
            className={`status-pill-btn ${tab === 'solutions' ? 'active' : ''}`}
            onClick={() => setTab('solutions')}
          >
            <HeartHandshake size={13} color="#2F5D46" /> Pending Solutions ({pendingSolutions.length})
          </button>
          <button
            type="button"
            className={`status-pill-btn ${tab === 'solved' ? 'active' : ''}`}
            onClick={() => setTab('solved')}
          >
            <Archive size={13} /> Solved Archive ({solvedIssues.length})
          </button>
          <button
            type="button"
            className={`status-pill-btn ${tab === 'bin' ? 'active' : ''}`}
            onClick={() => setTab('bin')}
          >
            <Trash2 size={13} /> Recycle Bin ({binnedIssues.length})
          </button>
          {isMaster && (
            <button
              type="button"
              className={`status-pill-btn ${tab === 'users' ? 'active' : ''}`}
              onClick={() => setTab('users')}
            >
              <Users size={13} color="#9C3B1C" /> Manage Team &amp; Users
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: Active Queue & Accuracy Tagging */}
      {tab === 'queue' && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Issue</th>
                <th>Category</th>
                <th>Accuracy Tag</th>
                <th>Tag Note</th>
                {canUpdateStatus && <th>Status</th>}
                {canUpdateStatus && <th>Dispatch Note</th>}
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {activeIssues.map((issue) => {
                const cat = CATEGORY_MAP[issue.category];
                const draft = getDraft(issue);
                const isBusy = busyId === issue.id;
                const isDirty =
                  draft.accuracyTag !== issue.accuracy_tag ||
                  draft.accuracyNote.trim() !==
                    (issue.accuracy_note ?? '').trim() ||
                  (canUpdateStatus &&
                    (draft.status !== issue.status ||
                      draft.note.trim() !== (issue.status_note ?? '').trim()));

                return (
                  <tr key={issue.id}>
                    <td style={{ minWidth: 190 }}>
                      <button
                        type="button"
                        className="table-issue-title"
                        onClick={() => onSelectIssue(issue)}
                      >
                        {issue.title}
                      </button>
                      <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                        {issue.address} · {formatRelativeTime(issue.created_at)}
                      </div>
                    </td>
                    <td>
                      <span
                        className="badge"
                        style={{ background: cat.bg, color: cat.color }}
                      >
                        <CategoryIcon category={issue.category} size={12} />
                        {cat.shortLabel}
                      </span>
                    </td>
                    <td style={{ minWidth: 145 }}>
                      <select
                        className="select"
                        style={{ padding: '6px 8px', fontSize: '0.8rem' }}
                        value={draft.accuracyTag}
                        disabled={isBusy}
                        onChange={(e) =>
                          updateDraft(issue, {
                            accuracyTag: e.target.value as AccuracyTag,
                          })
                        }
                      >
                        {ACCURACY_TAGS.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td style={{ minWidth: 150 }}>
                      <input
                        className="input"
                        style={{ padding: '6px 8px', fontSize: '0.8rem' }}
                        type="text"
                        maxLength={500}
                        placeholder="Why accurate/fake…"
                        disabled={isBusy}
                        value={draft.accuracyNote}
                        onChange={(e) =>
                          updateDraft(issue, { accuracyNote: e.target.value })
                        }
                      />
                    </td>
                    {canUpdateStatus && (
                      <td style={{ minWidth: 130 }}>
                        <select
                          className="select"
                          style={{ padding: '6px 8px', fontSize: '0.8rem' }}
                          value={draft.status}
                          disabled={isBusy}
                          onChange={(e) =>
                            updateDraft(issue, {
                              status: e.target.value as IssueStatus,
                            })
                          }
                        >
                          {STATUSES.map((s) => (
                            <option key={s.value} value={s.value}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </td>
                    )}
                    {canUpdateStatus && (
                      <td style={{ minWidth: 155 }}>
                        <input
                          className="input"
                          style={{ padding: '6px 8px', fontSize: '0.8rem' }}
                          type="text"
                          maxLength={500}
                          placeholder="Crew / progress note…"
                          disabled={isBusy}
                          value={draft.note}
                          onChange={(e) =>
                            updateDraft(issue, { note: e.target.value })
                          }
                        />
                      </td>
                    )}
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={isBusy || !isDirty}
                          onClick={() => handleSaveQueueRow(issue)}
                        >
                          {isBusy ? (
                            <Loader2 size={13} className="spin" />
                          ) : (
                            <Save size={13} />
                          )}
                          Save
                        </button>
                        {canUpdateStatus && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm btn-icon"
                            disabled={isBusy}
                            title="Move to Recycle Bin"
                            onClick={() => handleMoveToBin(issue)}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {activeIssues.length === 0 && (
                <tr>
                  <td
                    colSpan={canUpdateStatus ? 7 : 5}
                    style={{ textAlign: 'center', padding: 36, color: 'var(--ink-muted)' }}
                  >
                    No active issues waiting in the queue.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: AI-Quarantined Pending Photos */}
      {tab === 'pending' && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Private Photo</th>
                <th>Issue Details</th>
                <th>Category</th>
                <th>AI Check</th>
                <th style={{ textAlign: 'right' }}>Decision</th>
              </tr>
            </thead>
            <tbody>
              {pendingIssues.map((issue) => {
                const cat = CATEGORY_MAP[issue.category];
                const isBusy = busyId === issue.id;
                const previewUrl = pendingUrls[issue.id];
                const confidencePct =
                  issue.ai_confidence !== null
                    ? `${Math.round(issue.ai_confidence * 100)}%`
                    : '—';

                return (
                  <tr key={issue.id}>
                    <td style={{ width: 120 }}>
                      {previewUrl ? (
                        <a href={previewUrl} target="_blank" rel="noopener noreferrer">
                          <img
                            src={previewUrl}
                            alt={issue.title}
                            style={{
                              width: 96,
                              height: 64,
                              objectFit: 'cover',
                              borderRadius: 4,
                              border: '1px solid var(--border-strong)',
                            }}
                          />
                        </a>
                      ) : (
                        <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                          Loading…
                        </div>
                      )}
                    </td>
                    <td style={{ minWidth: 220 }}>
                      <div style={{ fontWeight: 600 }}>{issue.title}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                        {issue.description}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: 3 }}>
                        {issue.address} · {formatRelativeTime(issue.created_at)}
                      </div>
                    </td>
                    <td>
                      <span
                        className="badge"
                        style={{ background: cat.bg, color: cat.color }}
                      >
                        <CategoryIcon category={issue.category} size={12} />
                        {cat.shortLabel}
                      </span>
                    </td>
                    <td style={{ minWidth: 190 }}>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: '#8C580B', fontWeight: 600 }}>
                        Confidence: {confidencePct}
                      </div>
                      <div style={{ fontSize: '0.79rem', color: 'var(--ink-secondary)', marginTop: 2 }}>
                        {issue.ai_reason ?? 'Flagged for manual verification.'}
                      </div>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={isBusy}
                          onClick={() => handleApprovePending(issue)}
                        >
                          {isBusy ? <Loader2 size={13} className="spin" /> : <CheckCircle2 size={13} />}
                          Approve
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={isBusy}
                          onClick={() => handleRejectPending(issue)}
                        >
                          <Trash2 size={13} /> Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {pendingIssues.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: 36, color: 'var(--ink-muted)' }}>
                    No quarantined issue photos awaiting review.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: Pending Community Solutions (Before vs After) */}
      {tab === 'solutions' && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Before → After Proof</th>
                <th>Issue &amp; Volunteer Note</th>
                <th>Submitted By</th>
                <th>AI Pre-Check</th>
                <th style={{ textAlign: 'right' }}>Verify</th>
              </tr>
            </thead>
            <tbody>
              {pendingSolutions.map((sol) => {
                const parent = allIssuesById[sol.issue_id];
                const afterUrl = solutionUrls[sol.id];
                const isBusy = busyId === sol.id;

                return (
                  <tr key={sol.id}>
                    <td style={{ minWidth: 210 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        {parent?.image_url ? (
                          <img
                            src={parent.image_url}
                            alt="Before"
                            title="Original issue photo (Before)"
                            style={{
                              width: 82,
                              height: 60,
                              objectFit: 'cover',
                              borderRadius: 4,
                              border: '1px solid var(--border-strong)',
                            }}
                          />
                        ) : (
                          <div style={{ width: 82, height: 60, background: 'var(--surface-tint)', borderRadius: 4, display: 'grid', placeItems: 'center', fontSize: '0.68rem' }}>
                            No photo
                          </div>
                        )}
                        <span style={{ color: 'var(--ink-muted)', fontWeight: 700 }}>→</span>
                        {afterUrl ? (
                          <a href={afterUrl} target="_blank" rel="noopener noreferrer" title="Open after-photo">
                            <img
                              src={afterUrl}
                              alt="After proof"
                              style={{
                                width: 82,
                                height: 60,
                                objectFit: 'cover',
                                borderRadius: 4,
                                border: '2px solid #2F5D46',
                              }}
                            />
                          </a>
                        ) : (
                          <div style={{ width: 82, height: 60, background: 'var(--surface-tint)', borderRadius: 4, display: 'grid', placeItems: 'center', fontSize: '0.68rem' }}>
                            Loading…
                          </div>
                        )}
                      </div>
                    </td>
                    <td style={{ minWidth: 200 }}>
                      <div style={{ fontWeight: 600 }}>
                        {parent?.title ?? 'Civic issue'}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', marginTop: 2 }}>
                        {sol.note || 'No note provided.'}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)', marginTop: 2 }}>
                        {formatRelativeTime(sol.created_at)}
                      </div>
                    </td>
                    <td>
                      <span
                        className="badge"
                        style={{
                          background: sol.solver_id ? '#EAF2ED' : '#F0EBE2',
                          color: sol.solver_id ? '#28523D' : '#575047',
                        }}
                      >
                        {sol.solver_id ? 'Registered Citizen (+1 pt)' : 'Anonymous Volunteer'}
                      </span>
                    </td>
                    <td style={{ minWidth: 180 }}>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: '#2F5D46', fontWeight: 600 }}>
                        Confidence:{' '}
                        {sol.ai_confidence !== null
                          ? `${Math.round(sol.ai_confidence * 100)}%`
                          : '—'}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', marginTop: 2 }}>
                        {sol.ai_reason ?? 'Passed AI safety check.'}
                      </div>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={isBusy}
                          onClick={() => handleApproveSolution(sol)}
                        >
                          {isBusy ? <Loader2 size={13} className="spin" /> : <CheckCircle2 size={13} />}
                          Approve
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={isBusy}
                          onClick={() => handleRejectSolution(sol)}
                        >
                          <Trash2 size={13} /> Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {pendingSolutions.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: 36, color: 'var(--ink-muted)' }}>
                    No citizen solution proofs waiting for review.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 4: Solved Archive (Master Admin can delete without losing leaderboard scores!) */}
      {tab === 'solved' && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Issue</th>
                <th>Accuracy</th>
                <th>Solved By</th>
                <th>Resolved</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {solvedIssues.map((issue) => {
                const tag = ACCURACY_TAG_MAP[issue.accuracy_tag] ?? ACCURACY_TAG_MAP.unverified;
                const isBusy = busyId === issue.id;
                return (
                  <tr key={issue.id}>
                    <td>
                      <button
                        type="button"
                        className="table-issue-title"
                        onClick={() => onSelectIssue(issue)}
                      >
                        {issue.title}
                      </button>
                      <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                        {issue.address}
                      </div>
                    </td>
                    <td>
                      <span
                        className="badge"
                        style={{ background: tag.bg, color: tag.color, borderColor: tag.border }}
                      >
                        {tag.shortLabel}
                      </span>
                    </td>
                    <td style={{ fontSize: '0.82rem' }}>
                      {issue.resolved_by_name ?? 'Municipal Team'}
                      {issue.resolved_by_type && (
                        <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', textTransform: 'uppercase' }}>
                          {issue.resolved_by_type.replace('_', ' ')}
                        </div>
                      )}
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                      {issue.resolved_at ? formatRelativeTime(issue.resolved_at) : '—'}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {canUpdateStatus ? (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={isBusy}
                          onClick={() => handleMoveToBin(issue)}
                        >
                          {isBusy ? <Loader2 size={13} className="spin" /> : <Trash2 size={13} />}
                          Move to Bin
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                          Read-only
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {solvedIssues.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: 36, color: 'var(--ink-muted)' }}>
                    No resolved issues archived yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 5: Recycle Bin (Restore / Undo or Delete Forever) */}
      {tab === 'bin' && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Deleted Issue</th>
                <th>Previous Status</th>
                <th>Deleted By</th>
                <th>Deleted</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {binnedIssues.map((issue) => {
                const isBusy = busyId === issue.id;
                return (
                  <tr key={issue.id}>
                    <td>
                      <button
                        type="button"
                        className="table-issue-title"
                        onClick={() => onSelectIssue(issue)}
                      >
                        {issue.title}
                      </button>
                      <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                        {issue.address}
                        {issue.deleted_reason ? ` · ${issue.deleted_reason}` : ''}
                      </div>
                    </td>
                    <td>
                      <span
                        className="badge badge-mono"
                        style={{ background: '#F0EBE2', color: '#514B42' }}
                      >
                        {issue.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                      {issue.deleted_by_name ?? 'Admin'}
                    </td>
                    <td
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.74rem',
                        color: 'var(--ink-muted)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {issue.deleted_at ? formatRelativeTime(issue.deleted_at) : '—'}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {canUpdateStatus ? (
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isBusy}
                            onClick={() => handleRestore(issue)}
                          >
                            {isBusy ? (
                              <Loader2 size={13} className="spin" />
                            ) : (
                              <RotateCcw size={13} />
                            )}
                            Restore
                          </button>
                          {isMaster && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={isBusy}
                              onClick={() => handlePermanentDelete(issue)}
                            >
                              <Trash2 size={13} /> Delete Forever
                            </button>
                          )}
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                          Read-only
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {binnedIssues.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    style={{ textAlign: 'center', padding: 36, color: 'var(--ink-muted)' }}
                  >
                    Recycle Bin is empty. Deleted issues stay here until restored
                    or deleted forever by Master Admin.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 6: Master Admin User & Role Management */}
      {tab === 'users' && isMaster && (
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '14px 18px',
              borderBottom: '1px solid var(--border)',
              background: '#FAF6EE',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
              Add new <strong>Testers</strong>, <strong>NGO Partners</strong>,
              or <strong>Govt Officials</strong> directly, or change any
              existing user&apos;s role below.
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setAddMemberOpen(true)}
            >
              <UserPlus size={14} /> Add Team Member
            </button>
          </div>

          <div className="table-wrap">
            {loadingUsers ? (
              <div style={{ padding: 36, textAlign: 'center', color: 'var(--ink-muted)' }}>
                Loading registered users…
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>User &amp; Tag</th>
                    <th>Private Contact</th>
                    <th>City / Organization</th>
                    <th>Stats</th>
                    <th>Assigned Role</th>
                    <th>Edit Tag</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const isSelf = u.id === currentUserId;
                    const isBusy = busyId === u.id;
                    const uRoleMeta = ROLE_MAP[u.role] ?? ROLE_MAP.citizen;
                    const tagLabel = getDisplayTagLabel(u.role, u.display_tag);
                    const draftTag = tagDrafts[u.id] ?? u.display_tag ?? '';
                    const tagDirty = draftTag.trim() !== (u.display_tag ?? '').trim();
                    const statParts: string[] = [];
                    if (u.reports_approved > 0) statParts.push(`${u.reports_approved} rep`);
                    if (u.issues_resolved > 0) statParts.push(`${u.issues_resolved} sol`);
                    return (
                      <tr key={u.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontWeight: 600 }}>
                            <span>{u.full_name || 'Unnamed User'}</span>
                            {tagLabel && (
                              <span
                                className="badge badge-mono"
                                style={{
                                  background: uRoleMeta.bg,
                                  color: uRoleMeta.color,
                                  borderColor: uRoleMeta.border,
                                  fontSize: '0.62rem',
                                  padding: '1px 6px',
                                }}
                              >
                                {tagLabel.toUpperCase()}
                              </span>
                            )}
                            {isSelf && (
                              <span className="badge badge-mono" style={{ background: '#F0EBE2', color: '#575047', fontSize: '0.6rem', padding: '1px 5px' }}>
                                You
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)', fontFamily: 'var(--font-mono)' }}>
                            Joined {formatRelativeTime(u.created_at)}
                          </div>
                        </td>
                        <td style={{ fontSize: '0.8rem', fontFamily: 'var(--font-mono)' }}>
                          <div>{u.email}</div>
                          {u.phone && (
                            <div style={{ color: 'var(--ink-muted)' }}>{u.phone}</div>
                          )}
                        </td>
                        <td style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                          <div>{u.city || '—'}</div>
                          {u.organization && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                              {u.organization}
                            </div>
                          )}
                        </td>
                        <td style={{ fontSize: '0.78rem', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap', color: 'var(--ink-secondary)' }}>
                          {statParts.length > 0 ? statParts.join(' · ') : '—'}
                        </td>
                        <td style={{ minWidth: 165 }}>
                          <select
                            className="select"
                            style={{ padding: '6px 9px', fontSize: '0.82rem' }}
                            value={u.role}
                            disabled={isBusy || isSelf}
                            title={isSelf ? 'Master Admin cannot demote themselves' : 'Assign role'}
                            onChange={(e) =>
                              handleRoleChange(u, e.target.value as UserRole)
                            }
                          >
                            {ROLES.map((r) => (
                              <option key={r.value} value={r.value}>
                                {r.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td style={{ minWidth: 165 }}>
                          <div style={{ display: 'flex', gap: 5 }}>
                            <input
                              className="input"
                              style={{ padding: '5px 8px', fontSize: '0.78rem' }}
                              type="text"
                              maxLength={24}
                              placeholder="GOVT / BBMP…"
                              disabled={isBusy}
                              value={draftTag}
                              onChange={(e) =>
                                setTagDrafts((prev) => ({
                                  ...prev,
                                  [u.id]: e.target.value,
                                }))
                              }
                            />
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm btn-icon"
                              disabled={isBusy || !tagDirty}
                              title="Save tag"
                              onClick={() => handleSaveUserTag(u)}
                            >
                              <Save size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {addMemberOpen && (
        <AddTeamMemberModal
          client={client}
          onClose={() => setAddMemberOpen(false)}
          onCreated={(message) => {
            onNotify(message);
            setUsersReloadTick((t) => t + 1);
          }}
        />
      )}
    </div>
  );
}
