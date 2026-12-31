import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  Lock,
  Save,
  Trophy,
  X,
} from 'lucide-react';
import {
  getMyContributionStats,
  MAX_AVATAR_SIZE_BYTES,
  updateMyProfile,
  uploadMyAvatar,
} from '../lib/community';
import type { ProfileRow } from '../lib/database.types';
import type { FixMyCityClient } from '../lib/supabase';
import { getDisplayTagLabel, ROLE_MAP } from './constants';

interface ProfileModalProps {
  client: FixMyCityClient;
  userId: string;
  email: string;
  profile: ProfileRow;
  onClose: () => void;
  onSaved: (updated: ProfileRow) => void;
}

export function ProfileModal({
  client,
  userId,
  email,
  profile,
  onClose,
  onSaved,
}: ProfileModalProps) {
  const [fullName, setFullName] = useState(profile.full_name ?? '');
  const [phone, setPhone] = useState(profile.phone ?? '');
  const [organization, setOrganization] = useState(profile.organization ?? '');
  const [city, setCity] = useState(profile.city ?? '');
  const [bio, setBio] = useState(profile.bio ?? '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatar_url);
  const [showOnLeaderboard, setShowOnLeaderboard] = useState(
    profile.show_on_leaderboard
  );

  const [stats, setStats] = useState({ reportsApproved: 0, issuesResolved: 0 });
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const roleMeta = ROLE_MAP[profile.role] ?? ROLE_MAP.citizen;
  const tagLabel = getDisplayTagLabel(profile.role, profile.display_tag);

  useEffect(() => {
    void getMyContributionStats(client).then(setStats);
  }, [client]);

  async function handleAvatarChange(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.size > MAX_AVATAR_SIZE_BYTES) {
      setError('Avatar photo must be 2 MB or smaller.');
      return;
    }
    setUploadingAvatar(true);
    try {
      const publicUrl = await uploadMyAvatar(client, userId, file);
      setAvatarUrl(publicUrl);
      setNotice('Avatar uploaded — click Save Profile to confirm.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload avatar.');
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const updated = await updateMyProfile(client, userId, {
        full_name: fullName,
        phone,
        organization,
        city,
        bio,
        avatar_url: avatarUrl,
        show_on_leaderboard: showOnLeaderboard,
      });
      onSaved(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  }

  const initial = (fullName || email || 'C').charAt(0).toUpperCase();

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="modal modal-wide" style={{ maxWidth: 620 }}>
        <div className="modal-header">
          <div>
            <h2 id="profile-modal-title" className="modal-title">
              Your Civic Profile
            </h2>
            <p className="modal-subtitle">
              All fields below are optional. Complete what helps others recognize
              your contributions.
            </p>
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

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {error && (
              <div className="alert alert-error">
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{error}</span>
              </div>
            )}
            {notice && (
              <div className="alert alert-success">
                <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{notice}</span>
              </div>
            )}

            {/* Header summary with avatar & stats */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 18,
                padding: 16,
                background: 'var(--surface-tint)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-xs)',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ position: 'relative' }}>
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={fullName || 'Profile avatar'}
                    style={{
                      width: 68,
                      height: 68,
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: '2px solid var(--border-strong)',
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: 68,
                      height: 68,
                      borderRadius: '50%',
                      background: 'var(--accent)',
                      color: '#fffdf9',
                      display: 'grid',
                      placeItems: 'center',
                      fontFamily: 'var(--font-display)',
                      fontSize: '1.6rem',
                      fontWeight: 600,
                    }}
                  >
                    {initial}
                  </div>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={(e) => handleAvatarChange(e.target.files?.[0])}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-icon btn-sm"
                  style={{
                    position: 'absolute',
                    right: -4,
                    bottom: -4,
                    borderRadius: '50%',
                    width: 28,
                    height: 28,
                    padding: 0,
                  }}
                  disabled={uploadingAvatar}
                  title="Change profile photo"
                  onClick={() => fileRef.current?.click()}
                >
                  {uploadingAvatar ? (
                    <Loader2 size={12} className="spin" />
                  ) : (
                    <Camera size={12} />
                  )}
                </button>
              </div>

              <div style={{ flex: 1, minWidth: 180 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '1.05rem' }}>
                    {fullName || 'Civic Member'}
                  </strong>
                  {tagLabel && (
                    <span
                      className="badge badge-mono"
                      style={{
                        background: roleMeta.bg,
                        color: roleMeta.color,
                        borderColor: roleMeta.border,
                      }}
                    >
                      {tagLabel.toUpperCase()}
                    </span>
                  )}
                </div>
                <div
                  style={{
                    fontSize: '0.8rem',
                    color: 'var(--ink-muted)',
                    fontFamily: 'var(--font-mono)',
                    marginTop: 2,
                  }}
                >
                  {email}
                </div>
              </div>

              {(stats.reportsApproved > 0 || stats.issuesResolved > 0) && (
                <div style={{ display: 'flex', gap: 14 }}>
                  {stats.reportsApproved > 0 && (
                    <div style={{ textAlign: 'center' }}>
                      <div
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: '1.35rem',
                          fontWeight: 700,
                          color: 'var(--accent)',
                        }}
                      >
                        {stats.reportsApproved}
                      </div>
                      <div
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.66rem',
                          textTransform: 'uppercase',
                          color: 'var(--ink-muted)',
                        }}
                      >
                        Reported
                      </div>
                    </div>
                  )}
                  {stats.issuesResolved > 0 && (
                    <div style={{ textAlign: 'center' }}>
                      <div
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: '1.35rem',
                          fontWeight: 700,
                          color: '#2F5D46',
                        }}
                      >
                        {stats.issuesResolved}
                      </div>
                      <div
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.66rem',
                          textTransform: 'uppercase',
                          color: 'var(--ink-muted)',
                        }}
                      >
                        Solved
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="field-row">
              <div className="field">
                <label className="field-label" htmlFor="prof-name">
                  Full name
                </label>
                <input
                  id="prof-name"
                  className="input"
                  type="text"
                  maxLength={120}
                  placeholder="Your display name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="prof-city">
                  City / Ward / Area
                </label>
                <input
                  id="prof-city"
                  className="input"
                  type="text"
                  maxLength={100}
                  placeholder="e.g. Koramangala, Bengaluru"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label className="field-label" htmlFor="prof-org">
                  Organization / Group
                  <span className="field-hint">Optional</span>
                </label>
                <input
                  id="prof-org"
                  className="input"
                  type="text"
                  maxLength={120}
                  placeholder="College, NGO, RWA, Dept…"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="prof-phone">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Lock size={12} color="#787064" /> Phone number
                  </span>
                  <span className="field-hint">Private</span>
                </label>
                <input
                  id="prof-phone"
                  className="input"
                  type="tel"
                  maxLength={30}
                  placeholder="+91 98765 43210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="prof-bio">
                Short bio / areas you care about
                <span className="field-hint">{bio.length}/300</span>
              </label>
              <textarea
                id="prof-bio"
                className="textarea"
                style={{ minHeight: 72 }}
                maxLength={300}
                placeholder="Passionate about cleaner streets, safer lighting, and community action."
                value={bio}
                onChange={(e) => setBio(e.target.value)}
              />
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={showOnLeaderboard}
                onChange={(e) => setShowOnLeaderboard(e.target.checked)}
              />
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Trophy size={14} color="#C27D16" />
                Show my display name, city, and score on public leaderboards
                (phone &amp; email always stay private)
              </span>
            </label>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? (
                <Loader2 size={15} className="spin" />
              ) : (
                <Save size={15} />
              )}
              Save Profile
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
