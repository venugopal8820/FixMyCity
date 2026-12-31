import { useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  HeartHandshake,
  Loader2,
  MapPin,
  MessageSquare,
  RotateCcw,
  Shield,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { tagIssueAccuracy } from '../lib/community';
import type {
  AccuracyTag,
  IssueRow,
  IssueStatus,
  ProfileRow,
} from '../lib/database.types';
import {
  deleteIssue,
  moveIssueToBin,
  restoreIssueFromBin,
  updateIssueStatus,
} from '../lib/issues';
import type { FixMyCityClient } from '../lib/supabase';
import { CategoryIcon } from './CategoryIcon';
import {
  ACCURACY_TAG_MAP,
  ACCURACY_TAGS,
  CATEGORY_MAP,
  formatDateTime,
  formatTicketCode,
  isOfficialSolverRole,
  isStaffRole,
  STATUS_MAP,
  STATUSES,
} from './constants';
import { LocationPickerMap } from './IssueMap';

interface IssueDetailModalProps {
  client: FixMyCityClient;
  issue: IssueRow;
  currentUserId?: string;
  currentProfile: ProfileRow | null;
  onClose: () => void;
  onUpdated: (issue: IssueRow) => void;
  onMovedToBin: (issue: IssueRow) => void;
  onRestoredFromBin: (issue: IssueRow) => void;
  onPermanentlyDeleted: (id: string) => void;
  onOpenSolveModal: (issue: IssueRow) => void;
}

export function IssueDetailModal({
  client,
  issue,
  currentUserId,
  currentProfile,
  onClose,
  onUpdated,
  onMovedToBin,
  onRestoredFromBin,
  onPermanentlyDeleted,
  onOpenSolveModal,
}: IssueDetailModalProps) {
  const category = CATEGORY_MAP[issue.category];
  const status = STATUS_MAP[issue.status];
  const accuracy =
    ACCURACY_TAG_MAP[issue.accuracy_tag] ?? ACCURACY_TAG_MAP.unverified;

  const isMaster = currentProfile?.role === 'master_admin';
  const isStaff = isStaffRole(currentProfile?.role);
  const canUpdateStatus = isOfficialSolverRole(currentProfile?.role);

  const [nextStatus, setNextStatus] = useState<IssueStatus>(issue.status);
  const [statusNote, setStatusNote] = useState(issue.status_note ?? '');
  const [nextTag, setNextTag] = useState<AccuracyTag>(issue.accuracy_tag);
  const [tagNote, setTagNote] = useState(issue.accuracy_note ?? '');
  const [saving, setSaving] = useState(false);
  const [savingTag, setSavingTag] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const googleMapsUrl = `https://www.google.com/maps?q=${issue.latitude},${issue.longitude}`;

  const isBinned = Boolean(issue.deleted_at);
  const canCitizenSolve =
    !isBinned &&
    issue.verification_status === 'approved' &&
    issue.status !== 'resolved';

  async function handleSaveTag() {
    setError(null);
    setSavingTag(true);
    try {
      const updated = await tagIssueAccuracy(client, issue.id, nextTag, tagNote);
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save tag.');
    } finally {
      setSavingTag(false);
    }
  }

  async function handleSaveStatus() {
    setError(null);
    setSaving(true);
    try {
      const updated = await updateIssueStatus(
        client,
        issue.id,
        nextStatus,
        statusNote,
        nextStatus === 'resolved' && currentUserId && currentProfile
          ? {
              userId: currentUserId,
              role: currentProfile.role,
              name: currentProfile.full_name || currentProfile.role.replace('_', ' '),
            }
          : undefined
      );
      onUpdated(updated);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update issue status.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleMoveToBin() {
    setError(null);
    setDeleting(true);
    try {
      const binned = await moveIssueToBin(client, issue.id);
      onMovedToBin(binned);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to move issue to Bin.'
      );
      setDeleting(false);
    }
  }

  async function handleRestore() {
    setError(null);
    setDeleting(true);
    try {
      const restored = await restoreIssueFromBin(client, issue.id);
      onRestoredFromBin(restored);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore issue.');
      setDeleting(false);
    }
  }

  async function handlePermanentDelete() {
    setError(null);
    setDeleting(true);
    try {
      await deleteIssue(client, issue.id);
      onPermanentlyDeleted(issue.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete issue.');
      setDeleting(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving && !deleting) onClose();
      }}
    >
      <div className="modal modal-wide">
        <div className="modal-header">
          <div>
            <div className="detail-badges" style={{ marginBottom: 10 }}>
              <span
                className="badge badge-mono"
                style={{
                  background: '#F0EBE2',
                  color: '#514B42',
                  borderColor: '#D6CCBD',
                }}
              >
                {formatTicketCode(issue.id)}
              </span>
              <span
                className="badge"
                style={{
                  background: category.bg,
                  color: category.color,
                  borderColor: category.border,
                }}
              >
                <CategoryIcon category={issue.category} size={12} />
                {category.label}
              </span>
              <span
                className="badge badge-mono"
                style={{
                  background: status.bg,
                  color: status.color,
                  borderColor: status.border,
                }}
              >
                <span className="status-dot" style={{ background: status.dot }} />
                {status.label}
              </span>
              {issue.accuracy_tag !== 'unverified' && (
                <span
                  className="badge"
                  style={{
                    background: accuracy.bg,
                    color: accuracy.color,
                    borderColor: accuracy.border,
                  }}
                >
                  <Tag size={11} />
                  {accuracy.label}
                </span>
              )}
            </div>
            <h2 id="detail-modal-title" className="modal-title">
              {issue.title}
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && (
            <div className="alert alert-error">
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error}</span>
            </div>
          )}

          {/* Before / After image display on solved issues */}
          {issue.status === 'resolved' && issue.resolution_proof_url ? (
            <div className="detail-grid">
              <div>
                <div className="detail-box-label" style={{ marginBottom: 6 }}>
                  Before (Reported Problem)
                </div>
                {issue.image_url ? (
                  <img
                    src={issue.image_url}
                    alt={`${issue.title} before fix`}
                    className="detail-image"
                    style={{ maxHeight: 240 }}
                  />
                ) : (
                  <div className="detail-box">No original photo</div>
                )}
              </div>
              <div>
                <div className="detail-box-label" style={{ marginBottom: 6, color: '#2F5D46' }}>
                  After (Verified Solution Proof)
                </div>
                <img
                  src={issue.resolution_proof_url}
                  alt={`${issue.title} after fix`}
                  className="detail-image"
                  style={{ maxHeight: 240, borderColor: '#2F5D46' }}
                />
              </div>
            </div>
          ) : (
            issue.image_url && (
              <img
                src={issue.image_url}
                alt={issue.title}
                className="detail-image"
              />
            )
          )}

          {/* Community Solve CTA */}
          {canCitizenSolve && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '13px 16px',
                borderRadius: 'var(--radius-xs)',
                background: 'var(--forest-soft)',
                border: '1px solid var(--forest-border)',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ fontSize: '0.86rem', color: '#214232' }}>
                <strong>Did you fix this issue?</strong> Upload an after-photo
                anonymously or signed in to earn a Top Solver point!
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ background: '#2F5D46', borderColor: '#2F5D46' }}
                onClick={() => onOpenSolveModal(issue)}
              >
                <HeartHandshake size={14} /> I Solved This
              </button>
            </div>
          )}

          {/* Solved Attribution Banner */}
          {issue.status === 'resolved' && issue.resolved_by_name && (
            <div className="alert alert-success">
              <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <strong>Solved by {issue.resolved_by_name}</strong>
                {issue.resolved_by_type &&
                  issue.resolved_by_type !== 'citizen' &&
                  issue.resolved_by_type !== 'anonymous' && (
                    <span
                      className="badge badge-mono"
                      style={{
                        marginLeft: 6,
                        background: '#EAF2ED',
                        color: '#28523D',
                        borderColor: '#BDD4C6',
                        fontSize: '0.62rem',
                        padding: '1px 6px',
                      }}
                    >
                      {issue.resolved_by_type === 'govt_official'
                        ? 'GOVT'
                        : issue.resolved_by_type === 'master_admin'
                          ? 'ADMIN'
                          : issue.resolved_by_type.toUpperCase()}
                    </span>
                  )}
                {issue.resolution_note && (
                  <div style={{ marginTop: 3 }}>{issue.resolution_note}</div>
                )}
              </div>
            </div>
          )}

          <p
            style={{
              margin: 0,
              color: 'var(--ink-secondary)',
              fontSize: '0.96rem',
              lineHeight: 1.65,
              whiteSpace: 'pre-wrap',
            }}
          >
            {issue.description}
          </p>

          {issue.accuracy_note && (
            <div
              className="detail-box"
              style={{ borderLeft: `3px solid ${accuracy.color}` }}
            >
              <div className="detail-box-label">Verification Note</div>
              <div style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
                {issue.accuracy_note}
              </div>
            </div>
          )}

          {issue.status_note && (
            <div
              className="note-preview"
              style={{ padding: '12px 14px', fontSize: '0.88rem' }}
            >
              <MessageSquare size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Official dispatch note:</strong> {issue.status_note}
              </div>
            </div>
          )}

          <div className="detail-grid">
            <div className="detail-box">
              <div className="detail-box-label">Location</div>
              <div
                className="detail-box-value"
                style={{ display: 'flex', gap: 7, alignItems: 'flex-start' }}
              >
                <MapPin
                  size={15}
                  style={{ flexShrink: 0, marginTop: 2, color: 'var(--accent)' }}
                />
                <div>
                  <div>{issue.address}</div>
                  {issue.landmark && (
                    <div
                      style={{
                        fontSize: '0.8rem',
                        color: 'var(--ink-muted)',
                        marginTop: 2,
                      }}
                    >
                      Near: {issue.landmark}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="detail-box">
              <div className="detail-box-label">Timeline</div>
              <div
                className="detail-box-value"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                  fontSize: '0.82rem',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Calendar size={13} color="#787064" /> Reported:{' '}
                  {formatDateTime(issue.created_at)}
                </span>
                {issue.resolved_at && (
                  <span
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      color: '#2F5D46',
                    }}
                  >
                    <CheckCircle2 size={13} /> Resolved:{' '}
                    {formatDateTime(issue.resolved_at)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="field">
            <div className="field-label">
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.75rem',
                  color: 'var(--ink-secondary)',
                }}
              >
                {issue.latitude.toFixed(5)}° N, {issue.longitude.toFixed(5)}° E
              </span>
              <a
                href={googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-sm"
                style={{ textDecoration: 'none' }}
              >
                Open in Maps <ExternalLink size={12} />
              </a>
            </div>
            <LocationPickerMap
              latitude={issue.latitude}
              longitude={issue.longitude}
              interactive={false}
              className="leaflet-mini"
            />
          </div>

          {/* Staff Accuracy Tagging Controls */}
          {isStaff && (
            <div className="admin-box" style={{ background: '#FAF6EE', borderColor: '#D6CCBD', borderLeftColor: '#6B4828' }}>
              <h3 className="admin-box-title" style={{ color: '#6B4828' }}>
                <Tag size={14} /> Report Accuracy Tag
              </h3>
              <div className="field-row">
                <div className="field">
                  <label className="field-label" htmlFor="detail-accuracy-tag">
                    Tag
                  </label>
                  <select
                    id="detail-accuracy-tag"
                    className="select"
                    value={nextTag}
                    onChange={(e) => setNextTag(e.target.value as AccuracyTag)}
                  >
                    {ACCURACY_TAGS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="detail-accuracy-note">
                    Verification note
                  </label>
                  <input
                    id="detail-accuracy-note"
                    className="input"
                    type="text"
                    maxLength={500}
                    placeholder="e.g. Confirmed on-site / duplicate"
                    value={tagNote}
                    onChange={(e) => setTagNote(e.target.value)}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleSaveTag}
                  disabled={savingTag}
                >
                  {savingTag && <Loader2 size={13} className="spin" />}
                  Save Accuracy Tag
                </button>
              </div>
            </div>
          )}

          {/* Official Solver / Master Admin Status Controls */}
          {(canUpdateStatus || isMaster) && (
            <div className="admin-box">
              <h3 className="admin-box-title">
                <Shield size={14} />
                {isMaster ? 'Master Admin Controls' : 'Handler Status Controls'}
              </h3>
              {canUpdateStatus && (
                <div className="field-row">
                  <div className="field">
                    <label className="field-label" htmlFor="admin-status">
                      Status
                    </label>
                    <select
                      id="admin-status"
                      className="select"
                      value={nextStatus}
                      onChange={(e) =>
                        setNextStatus(e.target.value as IssueStatus)
                      }
                    >
                      {STATUSES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="admin-note">
                      Status note
                      <span className="field-hint">{statusNote.length}/500</span>
                    </label>
                    <input
                      id="admin-note"
                      className="input"
                      type="text"
                      maxLength={500}
                      placeholder="e.g. Crew assigned for repair"
                      value={statusNote}
                      onChange={(e) => setStatusNote(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                {isBinned ? (
                  canUpdateStatus ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={deleting}
                        onClick={handleRestore}
                      >
                        <RotateCcw size={13} /> Restore from Bin
                      </button>
                      {isMaster &&
                        (!confirmDelete ? (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => setConfirmDelete(true)}
                          >
                            <Trash2 size={14} /> Delete forever
                          </button>
                        ) : (
                          <>
                            <span style={{ fontSize: '0.82rem', color: 'var(--danger)', fontWeight: 600 }}>
                              Cannot be undone.
                            </span>
                            <button
                              type="button"
                              className="btn btn-danger-solid btn-sm"
                              onClick={handlePermanentDelete}
                              disabled={deleting}
                            >
                              {deleting && <Loader2 size={13} className="spin" />}
                              Confirm
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setConfirmDelete(false)}
                              disabled={deleting}
                            >
                              Cancel
                            </button>
                          </>
                        ))}
                    </div>
                  ) : (
                    <span />
                  )
                ) : canUpdateStatus ? (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={deleting}
                    onClick={handleMoveToBin}
                  >
                    {deleting ? (
                      <Loader2 size={13} className="spin" />
                    ) : (
                      <Trash2 size={14} />
                    )}
                    Move to Bin
                  </button>
                ) : (
                  <span />
                )}

                {canUpdateStatus && !isBinned && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleSaveStatus}
                    disabled={saving}
                  >
                    {saving && <Loader2 size={13} className="spin" />}
                    Save status update
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
