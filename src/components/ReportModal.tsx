import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Camera,
  Crosshair,
  Loader2,
  MapPin,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { supabasePublishableKey, supabaseUrl } from '../lib/config';
import type { IssueCategory } from '../lib/database.types';
import {
  MAX_IMAGE_SIZE_BYTES,
  SubmitIssueError,
  submitVerifiedIssue,
  type SubmitIssueResult,
} from '../lib/issues';
import type { FixMyCityClient } from '../lib/supabase';
import {
  CATEGORIES,
  CATEGORY_MAP,
  DEFAULT_MAP_CENTER,
  formatFileSize,
} from './constants';
import { isPointInsideFocusArea } from '../lib/geocoding';
import { MEERPET_BOUNDARY_GEOJSON } from '../lib/meerpetBoundary';
import { LocationPickerMap } from './IssueMap';
import { LocationSearchBar } from './LocationSearchBar';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

interface ReportModalProps {
  client: FixMyCityClient;
  isSignedIn: boolean;
  onClose: () => void;
  onCreated: (result: SubmitIssueResult) => void;
}

export function ReportModal({
  client,
  isSignedIn,
  onClose,
  onCreated,
}: ReportModalProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<IssueCategory>('pothole');
  const [description, setDescription] = useState('');
  const [address, setAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [latitude, setLatitude] = useState<number>(DEFAULT_MAP_CENTER[0]);
  const [longitude, setLongitude] = useState<number>(DEFAULT_MAP_CENTER[1]);
  const [reportAnonymously, setReportAnonymously] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestedCategory, setSuggestedCategory] =
    useState<IssueCategory | null>(null);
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
    setSuggestedCategory(null);

    if (!ALLOWED_TYPES.has(file.type)) {
      setError(
        'Unsupported image format. Please choose a JPEG, PNG, or WebP file.'
      );
      return;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setError('Image must be 5 MB or smaller.');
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
    setSuggestedCategory(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.');
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(Number(pos.coords.latitude.toFixed(6)));
        setLongitude(Number(pos.coords.longitude.toFixed(6)));
        setLocating(false);
      },
      (geoErr) => {
        setError(`Could not get your location: ${geoErr.message}`);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuggestedCategory(null);

    if (!imageFile) {
      setError(
        'Please upload a clear photo of the civic issue before submitting.'
      );
      return;
    }

    setSubmitting(true);

    try {
      const result = await submitVerifiedIssue(
        client,
        {
          title,
          description,
          category,
          latitude,
          longitude,
          address,
          landmark: landmark || undefined,
          image: imageFile,
          reportAnonymously,
        },
        {
          supabaseUrl,
          publishableKey: supabasePublishableKey,
        }
      );
      onCreated(result);
      onClose();
    } catch (err) {
      if (err instanceof SubmitIssueError) {
        setError(err.message);
        setSuggestedCategory(err.suggestedCategory);
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to submit issue. Please try again.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="modal modal-wide">
        <div className="modal-header">
          <div>
            <h2 id="report-modal-title" className="modal-title">
              Report a civic issue
            </h2>
            <p className="modal-subtitle">
              Attach a real photo of the problem. Gemini AI checks safety and
              relevance before publishing.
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
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <span>{error}</span>
                  {suggestedCategory && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ alignSelf: 'flex-start' }}
                      onClick={() => {
                        setCategory(suggestedCategory);
                        setSuggestedCategory(null);
                        setError(null);
                      }}
                    >
                      Switch category to {CATEGORY_MAP[suggestedCategory].label}
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="field-row">
              <div className="field">
                <label className="field-label" htmlFor="issue-title">
                  Title
                  <span className="field-hint">{title.length}/120</span>
                </label>
                <input
                  id="issue-title"
                  className="input"
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  placeholder="e.g. Deep pothole near bus stop"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="issue-category">
                  Category
                </label>
                <select
                  id="issue-category"
                  className="select"
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value as IssueCategory);
                    setSuggestedCategory(null);
                  }}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="issue-desc">
                Description
                <span className="field-hint">{description.length}/2000</span>
              </label>
              <textarea
                id="issue-desc"
                className="textarea"
                required
                minLength={5}
                maxLength={2000}
                placeholder="Describe what's happening, how severe it is, and any safety risks."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="field">
              <span className="field-label">
                <span>
                  Photo{' '}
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
                  <img src={previewUrl} alt="Selected issue preview" />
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
                  <Upload size={24} color="#B84A27" />
                  <span style={{ fontWeight: 600, fontSize: '0.92rem' }}>
                    Click to upload or drag a photo here
                  </span>
                  <span className="field-hint">
                    Every photo is scanned automatically for safety and issue
                    accuracy.
                  </span>
                  <div style={{ marginTop: 6 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        cameraInputRef.current?.click();
                      }}
                    >
                      <Camera size={13} /> Take photo with camera
                    </button>
                  </div>
                </div>
              )}

              <span
                className="field-hint"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  marginTop: 2,
                }}
              >
                <ShieldCheck size={13} color="#2F5D46" />
                Inappropriate, explicit, duplicate, or unrelated photos are
                automatically rejected.
              </span>
            </div>

            <div className="field-row">
              <div className="field">
                <label className="field-label" htmlFor="issue-address">
                  Address / Street
                </label>
                <input
                  id="issue-address"
                  className="input"
                  type="text"
                  required
                  minLength={3}
                  maxLength={300}
                  placeholder="Meerpet Main Road, Hyderabad"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="issue-landmark">
                  Landmark
                  <span className="field-hint">Optional</span>
                </label>
                <input
                  id="issue-landmark"
                  className="input"
                  type="text"
                  maxLength={200}
                  placeholder="Opposite Metro Pillar 42"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <div className="field-label">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <MapPin size={14} /> Pin exact location
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={useCurrentLocation}
                  disabled={locating}
                >
                  {locating ? (
                    <Loader2 size={13} className="spin" />
                  ) : (
                    <Crosshair size={13} />
                  )}
                  Use my location
                </button>
              </div>
              <LocationSearchBar
                compact
                placeholder="Search street or landmark in Meerpet…"
                onSelect={(result) => {
                  setLatitude(result.latitude);
                  setLongitude(result.longitude);
                  if (!address.trim()) {
                    setAddress(result.shortName);
                  }
                }}
              />
              <LocationPickerMap
                latitude={latitude}
                longitude={longitude}
                onChange={(lat, lng) => {
                  setLatitude(lat);
                  setLongitude(lng);
                }}
              />
              <span className="field-hint">
                Click the map or drag the pin to adjust coordinates.
              </span>
              {!isPointInsideFocusArea(
                latitude,
                longitude,
                MEERPET_BOUNDARY_GEOJSON
              ) && (
                <div
                  className="alert"
                  style={{
                    background: '#FBF3DE',
                    border: '1px solid #E5CFA0',
                    borderLeft: '3px solid #C27D16',
                    color: '#7C4F0A',
                    fontSize: '0.8rem',
                    padding: '8px 11px',
                  }}
                >
                  <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>
                    This pin is outside the Meerpet Municipal boundary. Drag it
                    inside the dashed border if your issue is in Meerpet.
                  </span>
                </div>
              )}
              <div className="field-row" style={{ marginTop: 4 }}>
                <div className="field">
                  <label className="field-label" htmlFor="issue-lat">
                    Latitude
                  </label>
                  <input
                    id="issue-lat"
                    className="input"
                    type="number"
                    step="0.000001"
                    min={-90}
                    max={90}
                    required
                    value={latitude}
                    onChange={(e) => setLatitude(Number(e.target.value))}
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="issue-lng">
                    Longitude
                  </label>
                  <input
                    id="issue-lng"
                    className="input"
                    type="number"
                    step="0.000001"
                    min={-180}
                    max={180}
                    required
                    value={longitude}
                    onChange={(e) => setLongitude(Number(e.target.value))}
                  />
                </div>
              </div>
            </div>

            {isSignedIn && (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={reportAnonymously}
                  onChange={(e) => setReportAnonymously(e.target.checked)}
                />
                <span>
                  Submit anonymously (don&apos;t link this report to my account)
                </span>
              </label>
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
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting && <Loader2 size={15} className="spin" />}
              {submitting ? 'Scanning photo & submitting…' : 'Submit Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
