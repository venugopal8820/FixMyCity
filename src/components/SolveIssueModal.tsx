import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { submitCommunitySolution } from '../lib/community';
import { supabasePublishableKey, supabaseUrl } from '../lib/config';
import type { IssueRow } from '../lib/database.types';
import { MAX_IMAGE_SIZE_BYTES, SubmitIssueError } from '../lib/issues';
import type { FixMyCityClient } from '../lib/supabase';
import { formatFileSize } from './constants';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

interface SolveIssueModalProps {
  client: FixMyCityClient;
  issue: IssueRow;
  isSignedIn: boolean;
  onClose: () => void;
  onSubmitted: (message: string) => void;
}

export function SolveIssueModal({
  client,
  issue,
  isSignedIn,
  onClose,
  onSubmitted,
}: SolveIssueModalProps) {
  const [note, setNote] = useState('');
  const [solveAnonymously, setSolveAnonymously] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function handleSelectFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!ALLOWED_TYPES.has(file.type)) {
      setError('Please upload a JPEG, PNG, or WebP photograph.');
      return;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setError('Proof photo must be 5 MB or smaller.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  function clearImage() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setImageFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!imageFile) {
      setError('Please upload a fresh after-photo proving the problem is fixed.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitCommunitySolution(
        client,
        {
          issueId: issue.id,
          image: imageFile,
          note,
          solveAnonymously,
        },
        {
          supabaseUrl,
          publishableKey: supabasePublishableKey,
        }
      );
      onSubmitted(result.message);
      onClose();
    } catch (err) {
      setError(
        err instanceof SubmitIssueError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Failed to submit proof photo.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="solve-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="modal" style={{ maxWidth: 580 }}>
        <div className="modal-header">
          <div>
            <h2 id="solve-modal-title" className="modal-title">
              Submit Resolution Proof
            </h2>
            <p className="modal-subtitle">
              Fixed <strong>{issue.title}</strong>? Upload an after-photo — no
              special account required!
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

            {issue.image_url && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: 10,
                  background: 'var(--surface-tint)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-xs)',
                }}
              >
                <img
                  src={issue.image_url}
                  alt="Original issue before fix"
                  style={{
                    width: 72,
                    height: 54,
                    objectFit: 'cover',
                    borderRadius: 4,
                    border: '1px solid var(--border-strong)',
                  }}
                />
                <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                  <strong>Original (Before) photo</strong>
                  <div style={{ color: 'var(--ink-muted)', marginTop: 2 }}>
                    Take your after-photo from a similar angle so reviewers can
                    verify the fix easily.
                  </div>
                </div>
              </div>
            )}

            <div className="field">
              <span className="field-label">
                <span>
                  After-Photo Proof{' '}
                  <span style={{ color: 'var(--accent)', fontWeight: 700 }}>
                    *
                  </span>
                </span>
                <span className="field-hint">
                  Required · JPEG, PNG, WebP · max 5 MB
                </span>
              </span>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(e) => handleSelectFile(e.target.files?.[0])}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                hidden
                onChange={(e) => handleSelectFile(e.target.files?.[0])}
              />

              {previewUrl && imageFile ? (
                <div className="upload-preview">
                  <img src={previewUrl} alt="After-photo preview" />
                  <div className="upload-preview-bar">
                    <span>
                      {imageFile.name} · {formatFileSize(imageFile.size)}
                    </span>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={clearImage}
                      disabled={submitting}
                    >
                      <Trash2 size={13} /> Remove
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className="dropzone"
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleSelectFile(e.dataTransfer.files?.[0]);
                  }}
                >
                  <Upload size={22} color="#2F5D46" />
                  <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                    Upload or drag the after-photo here
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginTop: 4 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      cameraInputRef.current?.click();
                    }}
                  >
                    <Camera size={13} /> Take photo with camera
                  </button>
                </div>
              )}

              <span
                className="field-hint"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <ShieldCheck size={13} color="#2F5D46" />
                Gemini AI compares your proof against the original issue before
                sending it to a Tester or Admin for final verification.
              </span>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="solve-note">
                What did you fix?
                <span className="field-hint">Optional · {note.length}/1000</span>
              </label>
              <textarea
                id="solve-note"
                className="textarea"
                style={{ minHeight: 74 }}
                maxLength={1000}
                placeholder="e.g. Cleared the overflowing garbage bags and swept the footpath."
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>

            {isSignedIn ? (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={solveAnonymously}
                  onChange={(e) => setSolveAnonymously(e.target.checked)}
                />
                <span>
                  Solve anonymously (don&apos;t credit my profile or show me on
                  the leaderboard)
                </span>
              </label>
            ) : (
              <div className="alert alert-success" style={{ fontSize: '0.82rem' }}>
                <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  Submitting as an anonymous volunteer. Sign in next time if you
                  want to earn points on the Top Solvers leaderboard!
                </span>
              </div>
            )}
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
              {submitting && <Loader2 size={15} className="spin" />}
              {submitting ? 'Scanning proof…' : 'Submit Proof'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
