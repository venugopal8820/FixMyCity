import { useEffect, useState } from 'react';
import { Award, HeartHandshake, MapPin, Megaphone, Trophy } from 'lucide-react';
import {
  getReporterLeaderboard,
  getSolverLeaderboard,
} from '../lib/community';
import type { LeaderboardEntry } from '../lib/database.types';
import type { FixMyCityClient } from '../lib/supabase';
import { getBadgeTier } from './constants';

interface LeaderboardsViewProps {
  client: FixMyCityClient;
  currentUserId?: string;
}

export function LeaderboardsView({
  client,
  currentUserId,
}: LeaderboardsViewProps) {
  const [board, setBoard] = useState<'reporters' | 'solvers'>('solvers');
  const [reporters, setReporters] = useState<LeaderboardEntry[]>([]);
  const [solvers, setSolvers] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [rep, sol] = await Promise.all([
          getReporterLeaderboard(client, 30),
          getSolverLeaderboard(client, 30),
        ]);
        if (!cancelled) {
          setReporters(rep);
          setSolvers(sol);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Unable to load leaderboards.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [client]);

  const rows = board === 'solvers' ? solvers : reporters;
  const label = board === 'solvers' ? 'Solved' : 'Reported';

  return (
    <div className="panel-card">
      <div className="panel-header">
        <div>
          <h2
            className="panel-title"
            style={{ display: 'flex', alignItems: 'center', gap: 8 }}
          >
            <Trophy size={19} color="#C27D16" /> Civic Community Leaderboards
          </h2>
          <p className="modal-subtitle">
            Recognizing citizens who report verified issues and volunteers who
            step up to solve them. Phone &amp; email are never shown.
          </p>
        </div>

        <div className="status-pills" role="group" aria-label="Leaderboard type">
          <button
            type="button"
            className={`status-pill-btn ${board === 'solvers' ? 'active' : ''}`}
            onClick={() => setBoard('solvers')}
          >
            <HeartHandshake size={14} color="#2F5D46" />
            Top Solvers ({solvers.length})
          </button>
          <button
            type="button"
            className={`status-pill-btn ${board === 'reporters' ? 'active' : ''}`}
            onClick={() => setBoard('reporters')}
          >
            <Megaphone size={14} color="#B84A27" />
            Top Reporters ({reporters.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" style={{ margin: 20 }}>
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-muted)' }}>
          Loading community rankings…
        </div>
      ) : rows.length === 0 ? (
        <div style={{ padding: 48, textAlign: 'center' }}>
          <Award size={30} color="#C4B7A1" style={{ marginBottom: 8 }} />
          <h3 className="empty-title" style={{ marginTop: 4 }}>
            {board === 'solvers'
              ? 'Be the first citizen solver!'
              : 'No ranked reporters yet'}
          </h3>
          <p className="empty-desc" style={{ maxWidth: 440, margin: '6px auto 0' }}>
            {board === 'solvers'
              ? 'Open any active issue and click "I Solved This" with an after-photo. Once a Tester or Admin verifies it, you earn +1 point here.'
              : 'Sign in, file a verified civic issue report with a photo, and climb to the top of the leaderboard.'}
          </p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 70 }}>Rank</th>
                <th>Citizen</th>
                <th>Location / Group</th>
                <th>Badge</th>
                <th style={{ textAlign: 'right' }}>{label}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const isMe = currentUserId === row.user_id;
                const rankBg =
                  row.rank === 1
                    ? '#FCF5E4'
                    : row.rank === 2
                      ? '#F0EBE2'
                      : row.rank === 3
                        ? '#FBF0E9'
                        : 'transparent';
                const rankColor =
                  row.rank === 1
                    ? '#8C580B'
                    : row.rank === 2
                      ? '#514B42'
                      : row.rank === 3
                        ? '#9A3412'
                        : 'var(--ink-muted)';
                const tier = getBadgeTier(
                  row.score,
                  board === 'solvers' ? 'solver' : 'reporter'
                );

                return (
                  <tr
                    key={row.user_id}
                    style={{
                      background: isMe ? 'rgba(184, 74, 39, 0.05)' : undefined,
                    }}
                  >
                    <td>
                      <span
                        style={{
                          display: 'inline-grid',
                          placeItems: 'center',
                          width: 30,
                          height: 30,
                          borderRadius: '50%',
                          background: rankBg,
                          color: rankColor,
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 700,
                          fontSize: '0.8rem',
                          border:
                            row.rank <= 3
                              ? `1px solid ${rankColor}44`
                              : '1px solid var(--border)',
                        }}
                      >
                        #{row.rank}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        {row.avatar_url ? (
                          <img
                            src={row.avatar_url}
                            alt={row.display_name}
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: '50%',
                              objectFit: 'cover',
                              border: '1px solid var(--border-strong)',
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: '50%',
                              background:
                                board === 'solvers' ? '#2F5D46' : '#B84A27',
                              color: '#fffdf9',
                              display: 'grid',
                              placeItems: 'center',
                              fontWeight: 700,
                              fontSize: '0.88rem',
                            }}
                          >
                            {row.display_name.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div style={{ fontWeight: 600 }}>
                            {row.display_name}{' '}
                            {isMe && (
                              <span
                                className="badge badge-mono"
                                style={{
                                  background: '#FBECE6',
                                  color: '#9C3B1C',
                                  borderColor: '#E9C2B3',
                                  marginLeft: 4,
                                }}
                              >
                                You
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td style={{ color: 'var(--ink-secondary)', fontSize: '0.82rem' }}>
                      {row.city ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <MapPin size={12} color="#B84A27" />
                          {row.city}
                        </span>
                      ) : (
                        <span style={{ color: 'var(--ink-muted)' }}>—</span>
                      )}
                      {row.organization && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                          {row.organization}
                        </div>
                      )}
                    </td>
                    <td>
                      <span
                        className="badge"
                        style={{
                          background: board === 'solvers' ? '#EAF2ED' : '#FBF0E9',
                          color: board === 'solvers' ? '#28523D' : '#9A3412',
                          borderColor: board === 'solvers' ? '#BDD4C6' : '#E9CBB8',
                        }}
                      >
                        <Award size={12} /> {tier}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <span
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: '1.25rem',
                          fontWeight: 700,
                          color: board === 'solvers' ? '#2F5D46' : '#B84A27',
                        }}
                      >
                        {row.score}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
