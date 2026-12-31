import { useState } from 'react';
import {
  ArrowUp,
  CheckCircle2,
  EyeOff,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { IssueCategory } from '../lib/database.types';
import { BrandMark } from './BrandMark';

type FooterNavTarget = 'feed' | 'map' | 'solved' | 'leaderboards';
type InfoKey = 'how' | 'privacy' | 'moderation';

interface FooterProps {
  onNavigate: (tab: FooterNavTarget) => void;
  onFilterCategory: (category: IssueCategory) => void;
  onOpenReport: () => void;
}

const TOP_CATEGORIES: Array<{ value: IssueCategory; label: string }> = [
  { value: 'pothole', label: 'Potholes' },
  { value: 'garbage', label: 'Garbage & Waste' },
  { value: 'streetlight', label: 'Streetlights' },
  { value: 'water_leak', label: 'Water Leaks' },
  { value: 'drainage', label: 'Drainage' },
  { value: 'road_damage', label: 'Road Damage' },
];

const INFO_CONTENT: Record<
  InfoKey,
  { title: string; subtitle: string; points: string[] }
> = {
  how: {
    title: 'How FixMyCity Works',
    subtitle: 'From street-level report to verified repair.',
    points: [
      'Spot a problem, pin the exact map location, and attach a mandatory clear photograph.',
      'Gemini AI automatically scans the photo and description for safety, accuracy, and category match.',
      'Verified reports go live on the Public Ledger and Street Map. Borderline photos wait in a private staff review queue.',
      'Anyone — signed in or anonymous — can fix a small issue and upload an after-photo via "I Solved This". Once verified, it moves to Solved History.',
    ],
  },
  privacy: {
    title: 'Privacy & Anonymous Reporting',
    subtitle: 'Built to protect citizens while keeping civic repairs open.',
    points: [
      'You can report and solve civic issues without creating an account. Signed-in users also have a "Submit anonymously" option.',
      'Phone numbers and email addresses are never stored on public issue records or shown on public leaderboards.',
      'Leaderboards only display your chosen name, city/group, and score — and you can opt out anytime in your Profile.',
      'Quarantined or unverified photos stay inside private storage buckets visible only to authorized reviewers.',
    ],
  },
  moderation: {
    title: 'Moderation Guidelines',
    subtitle: 'Keeping the public ledger safe, truthful, and useful.',
    points: [
      'Every report and solution requires a genuine, real-world photograph of the civic issue.',
      'Explicit, violent, abusive, spam, blank, selfie, or duplicate photos are automatically rejected before reaching the feed.',
      'Reports intentionally labeled under the wrong category are declined with a suggestion to pick the right category.',
      'Authorized Testers, NGOs, and Govt Officials can tag accuracy and review quarantined submissions; only Master Admin can permanently remove records.',
    ],
  },
};

export function Footer({
  onNavigate,
  onFilterCategory,
  onOpenReport,
}: FooterProps) {
  const [infoOpen, setInfoOpen] = useState<InfoKey | null>(null);

  const navigateAndScroll = (tab: FooterNavTarget) => {
    onNavigate(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      <footer className="app-footer">
        <div className="footer-grid">
          {/* Column 1: Brand & Mission */}
          <div className="footer-col footer-col-brand">
            <div className="footer-brand">
              <BrandMark size={30} />
              <span>FixMyCity</span>
            </div>
            <p className="footer-mission">
              An open neighborhood ledger for reporting, verifying, and
              resolving public infrastructure and sanitation issues together.
            </p>
            <div className="footer-status-badge">
              <ShieldCheck size={14} />
              <span>AI-Verified Public Ledger</span>
            </div>
          </div>

          {/* Column 2: Navigate */}
          <div className="footer-col">
            <h3 className="footer-heading">Navigate</h3>
            <ul className="footer-list">
              <li>
                <button
                  type="button"
                  className="footer-link"
                  onClick={() => navigateAndScroll('feed')}
                >
                  Public Ledger
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="footer-link"
                  onClick={() => navigateAndScroll('map')}
                >
                  Street Map
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="footer-link"
                  onClick={() => navigateAndScroll('solved')}
                >
                  Solved History
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="footer-link"
                  onClick={() => navigateAndScroll('leaderboards')}
                >
                  Leaderboards
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="footer-link footer-link-accent"
                  onClick={onOpenReport}
                >
                  + File a Report
                </button>
              </li>
            </ul>
          </div>

          {/* Column 3: Categories & Guidelines */}
          <div className="footer-col">
            <h3 className="footer-heading">Categories &amp; Info</h3>
            <div className="footer-subgrid">
              <ul className="footer-list">
                {TOP_CATEGORIES.map((cat) => (
                  <li key={cat.value}>
                    <button
                      type="button"
                      className="footer-link"
                      onClick={() => onFilterCategory(cat.value)}
                    >
                      {cat.label}
                    </button>
                  </li>
                ))}
              </ul>
              <ul className="footer-list">
                <li>
                  <button
                    type="button"
                    className="footer-link"
                    onClick={() => setInfoOpen('how')}
                  >
                    How It Works
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="footer-link"
                    onClick={() => setInfoOpen('privacy')}
                  >
                    <EyeOff size={12} /> Privacy &amp; Anon
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="footer-link"
                    onClick={() => setInfoOpen('moderation')}
                  >
                    <ShieldCheck size={12} /> Moderation
                  </button>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="footer-bottom">
          <div className="footer-bottom-inner">
            <span className="footer-meta">© 2027 FixMyCity</span>
            <span className="footer-meta">
              Powered by React, Supabase, Leaflet &amp; Gemini AI
            </span>
            <button
              type="button"
              className="footer-back-top"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            >
              Back to top <ArrowUp size={13} />
            </button>
          </div>
        </div>
      </footer>

      {/* Lightweight Info Modal for Guidelines / Privacy / How It Works */}
      {infoOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="footer-info-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInfoOpen(null);
          }}
        >
          <div className="modal" style={{ maxWidth: 520 }}>
            <div className="modal-header">
              <div>
                <h2 id="footer-info-title" className="modal-title">
                  {INFO_CONTENT[infoOpen].title}
                </h2>
                <p className="modal-subtitle">
                  {INFO_CONTENT[infoOpen].subtitle}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setInfoOpen(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ gap: 12 }}>
              {INFO_CONTENT[infoOpen].points.map((point, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    fontSize: '0.9rem',
                    color: 'var(--ink-secondary)',
                    lineHeight: 1.55,
                  }}
                >
                  <CheckCircle2
                    size={16}
                    color="#2F5D46"
                    style={{ flexShrink: 0, marginTop: 3 }}
                  />
                  <span>{point}</span>
                </div>
              ))}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setInfoOpen(null)}
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
