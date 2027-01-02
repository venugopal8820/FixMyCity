import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  UserPlus,
  X,
} from 'lucide-react';
import { adminCreateTeamMember } from '../lib/community';
import { supabasePublishableKey, supabaseUrl } from '../lib/config';
import type { ProfileRow, UserRole } from '../lib/database.types';
import type { FixMyCityClient } from '../lib/supabase';
import { getDefaultDisplayTag, ROLE_MAP, ROLES } from './constants';

interface AddTeamMemberModalProps {
  client: FixMyCityClient;
  onClose: () => void;
  onCreated: (message: string, user: ProfileRow & { email: string }) => void;
}

function generateTempPassword(): string {
  const chars =
    'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$';
  const arr = new Uint8Array(12);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => chars[b % chars.length]).join('');
}

export function AddTeamMemberModal({
  client,
  onClose,
  onCreated,
}: AddTeamMemberModalProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('govt_official');
  const [displayTag, setDisplayTag] = useState<string>('GOVT');
  const [mode, setMode] = useState<'password' | 'invite'>('password');
  const [password, setPassword] = useState<string>(() => generateTempPassword());
  const [organization, setOrganization] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (mode === 'password' && password.length < 8) {
      setError('Temporary password must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await adminCreateTeamMember(
        client,
        {
          full_name: fullName.trim(),
          email: email.trim(),
          role,
          display_tag: role === 'citizen' ? displayTag.trim() || null : displayTag.trim() || getDefaultDisplayTag(role),
          mode,
          password: mode === 'password' ? password : undefined,
          organization: organization.trim() || undefined,
          city: city.trim() || undefined,
          phone: phone.trim() || undefined,
        },
        {
          supabaseUrl,
          publishableKey: supabasePublishableKey,
        }
      );
      onCreated(result.message, result.user);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to add team member.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return createPortal(
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-team-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="modal modal-wide" style={{ maxWidth: 580 }}>
        <div className="modal-header">
          <div>
            <h2 id="add-team-title" className="modal-title">
              Add Team Member
            </h2>
            <p className="modal-subtitle">
              Create a Tester, NGO Partner, Govt Official, or Admin account
              under your Master Admin control.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            disabled={submitting}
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

            <div className="field">
              <label className="field-label" htmlFor="tm-name">
                Full name
              </label>
              <input
                id="tm-name"
                className="input"
                type="text"
                required
                minLength={2}
                maxLength={120}
                placeholder="e.g. Ramesh Kumar"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            {/* Visual Identity Tag Picker */}
            <div className="field">
              <span className="field-label">
                <span>Identity Tag &amp; Role</span>
                <span className="field-hint">Shown beside their name when signed in</span>
              </span>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                {ROLES.map((r) => {
                  const selected = role === r.value;
                  const shortName =
                    r.value === 'citizen'
                      ? 'Normal'
                      : r.value === 'govt_official'
                        ? 'Government'
                        : r.value === 'master_admin'
                          ? 'Admin'
                          : r.shortLabel;
                  return (
                    <button
                      key={r.value}
                      type="button"
                      onClick={() => {
                        setRole(r.value);
                        setDisplayTag(getDefaultDisplayTag(r.value) ?? '');
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '7px 12px',
                        borderRadius: 'var(--radius-xs)',
                        border: selected
                          ? `2px solid ${r.color}`
                          : `1px solid ${r.border}`,
                        background: r.bg,
                        color: r.color,
                        fontWeight: selected ? 700 : 600,
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                        boxShadow: selected
                          ? `0 0 0 2px ${r.bg}`
                          : 'none',
                      }}
                    >
                      <span
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          background: r.color,
                        }}
                      />
                      {shortName}
                    </button>
                  );
                })}
              </div>

              <div className="field-row" style={{ marginTop: 6, alignItems: 'end' }}>
                <div className="field">
                  <label className="field-label" htmlFor="tm-tag">
                    Tag label text
                    <span className="field-hint">Optional · {displayTag.length}/24</span>
                  </label>
                  <input
                    id="tm-tag"
                    className="input"
                    type="text"
                    maxLength={24}
                    placeholder={
                      role === 'citizen'
                        ? 'Leave blank for normal user'
                        : `e.g. ${getDefaultDisplayTag(role)} or BBMP`
                    }
                    value={displayTag}
                    onChange={(e) => setDisplayTag(e.target.value)}
                  />
                </div>

                {/* Live badge preview */}
                <div
                  style={{
                    padding: '9px 12px',
                    borderRadius: 'var(--radius-xs)',
                    border: '1px dashed var(--border-strong)',
                    background: '#FAF6EE',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    minHeight: 42,
                  }}
                >
                  <span
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: '50%',
                      background: 'var(--ink)',
                      color: '#fffdf9',
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {(fullName || 'U').charAt(0).toUpperCase()}
                  </span>
                  <span
                    style={{
                      fontSize: '0.84rem',
                      fontWeight: 600,
                      color: 'var(--ink)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {fullName || 'Member Name'}
                  </span>
                  {displayTag.trim() && (
                    <span
                      className="badge badge-mono"
                      style={{
                        background: ROLE_MAP[role].bg,
                        color: ROLE_MAP[role].color,
                        borderColor: ROLE_MAP[role].border,
                        fontSize: '0.64rem',
                        padding: '2px 7px',
                      }}
                    >
                      {displayTag.trim().toUpperCase()}
                    </span>
                  )}
                </div>
              </div>
              <span className="field-hint">
                {ROLE_MAP[role].description}
              </span>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="tm-email">
                Email address
              </label>
              <input
                id="tm-email"
                className="input"
                type="email"
                required
                placeholder="name@organization.org"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="field">
              <span className="field-label">Account setup method</span>
              <div className="status-pills" style={{ width: '100%' }}>
                <button
                  type="button"
                  className={`status-pill-btn ${mode === 'password' ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => setMode('password')}
                >
                  <KeyRound size={13} /> Temporary Password
                </button>
                <button
                  type="button"
                  className={`status-pill-btn ${mode === 'invite' ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => setMode('invite')}
                >
                  <Mail size={13} /> Send Email Invite
                </button>
              </div>
            </div>

            {mode === 'password' ? (
              <div className="field">
                <label className="field-label" htmlFor="tm-pass">
                  Temporary password
                  <span className="field-hint">Instant login (min 8 chars)</span>
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    id="tm-pass"
                    className="input"
                    type="text"
                    required
                    minLength={8}
                    style={{ fontFamily: 'var(--font-mono)' }}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    title="Generate new password"
                    onClick={() => setPassword(generateTempPassword())}
                  >
                    <RefreshCw size={13} /> Generate
                  </button>
                </div>
                <span className="field-hint">
                  Share this password securely with them — they can sign in right
                  away without waiting for an invite email.
                </span>
              </div>
            ) : (
              <div className="alert alert-success" style={{ fontSize: '0.82rem' }}>
                <Mail size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  Supabase will email a sign-in link to this address so they can
                  set their own password.
                </span>
              </div>
            )}

            <div className="field-row">
              <div className="field">
                <label className="field-label" htmlFor="tm-org">
                  Organization / Dept
                  <span className="field-hint">Optional</span>
                </label>
                <input
                  id="tm-org"
                  className="input"
                  type="text"
                  maxLength={120}
                  placeholder="BBMP, GreenEarth NGO…"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="tm-city">
                  City / Ward
                  <span className="field-hint">Optional</span>
                </label>
                <input
                  id="tm-city"
                  className="input"
                  type="text"
                  maxLength={100}
                  placeholder="Indiranagar, Bengaluru"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="tm-phone">
                Phone number
                <span className="field-hint">Optional · Private</span>
              </label>
              <input
                id="tm-phone"
                className="input"
                type="tel"
                maxLength={30}
                placeholder="+91 98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? (
                <Loader2 size={15} className="spin" />
              ) : (
                <UserPlus size={15} />
              )}
              {submitting
                ? 'Creating…'
                : mode === 'invite'
                  ? 'Send Invite'
                  : 'Create Account'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
