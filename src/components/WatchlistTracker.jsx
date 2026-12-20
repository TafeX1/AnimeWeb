'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useApp } from './AppProviders';
import SignInGate from './SignInGate';

const STATUS_OPTIONS = [
  { value: 'watching', labelKey: 'statusWatching' },
  { value: 'completed', labelKey: 'statusCompleted' },
  { value: 'plan_to_watch', labelKey: 'statusPlanToWatch' },
  { value: 'dropped', labelKey: 'statusDropped' },
  { value: 'on_hold', labelKey: 'statusOnHold' },
];

export default function WatchlistTracker({ anime, onEnsureSynced }) {
  const { user, authLoading, t } = useApp();
  const [form, setForm] = useState({
    status: 'watching',
    watched_episodes: 0,
    score: '',
    notify_new_episodes: true,
  });
  const [loadingEntry, setLoadingEntry] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const isMountedRef = useRef(true);

  const loadEntry = useCallback(async () => {
    if (!user?.id || !anime?.id) return;
    setLoadingEntry(true);

    const { data, error: fetchErr } = await supabase
      .from('user_anime_lists')
      .select('status, watched_episodes, score, notify_new_episodes')
      .eq('user_id', user.id)
      .eq('anime_id', anime.id)
      .maybeSingle();

    if (!isMountedRef.current) return;

    if (!fetchErr && data) {
      setForm({
        status: data.status ?? 'watching',
        watched_episodes: data.watched_episodes ?? 0,
        score: data.score ?? '',
        notify_new_episodes: data.notify_new_episodes ?? true,
      });
    }
    setLoadingEntry(false);
  }, [anime?.id, user?.id]);

  useEffect(() => {
    isMountedRef.current = true;
    loadEntry();
    return () => {
      isMountedRef.current = false;
    };
  }, [loadEntry]);

  if (authLoading) {
    return <div className="surface-card muted-text">...</div>;
  }

  if (!user) {
    return (
      <section className="surface-card stack-sm">
        <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>{t('watchlistTitle')}</h2>
        <SignInGate messageKey="signInRequiredList" />
      </section>
    );
  }

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setFeedback('');

    await onEnsureSynced?.();

    const parsedScore = form.score === '' ? null : Math.min(10, Math.max(1, Number(form.score)));
    const parsedWatched = Math.max(0, Number(form.watched_episodes) || 0);

    const { error: upsertErr } = await supabase.from('user_anime_lists').upsert(
      {
        user_id: user.id,
        anime_id: anime.id,
        status: form.status,
        watched_episodes: parsedWatched,
        score: parsedScore,
        notify_new_episodes: Boolean(form.notify_new_episodes),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,anime_id' }
    );

    if (!isMountedRef.current) return;

    if (upsertErr) {
      setError(upsertErr.message);
    } else {
      setFeedback(t('saved'));
    }
    setSaving(false);
  };

  return (
    <section className="surface-card stack-md">
      <div className="row-between">
        <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>{t('watchlistTitle')}</h2>
        {loadingEntry && <span className="muted-text">...</span>}
      </div>

      <form onSubmit={handleSave} className="stack-md">
        <div className="row-wrap">
          <div className="field-group" style={{ flex: '1 1 11rem' }}>
            <label className="field-label" htmlFor="watchlist-status">
              {t('watchlistTitle')}
            </label>
            <select
              id="watchlist-status"
              className="field-select"
              value={form.status}
              onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value }))}
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {t(opt.labelKey)}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group" style={{ flex: '1 1 9rem' }}>
            <label className="field-label" htmlFor="watchlist-episodes">
              {t('watchedEpisodes')}
            </label>
            <input
              id="watchlist-episodes"
              type="number"
              min={0}
              max={anime.total_episodes ?? 9999}
              className="field-input"
              value={form.watched_episodes}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, watched_episodes: e.target.value }))
              }
            />
          </div>

          <div className="field-group" style={{ flex: '1 1 7rem' }}>
            <label className="field-label" htmlFor="watchlist-score">
              {t('scoreLabel')}
            </label>
            <input
              id="watchlist-score"
              type="number"
              min={1}
              max={10}
              className="field-input"
              value={form.score}
              onChange={(e) => setForm((prev) => ({ ...prev, score: e.target.value }))}
              placeholder="-"
            />
          </div>
        </div>

        <label className="row-wrap" style={{ cursor: 'pointer', fontSize: 'var(--text-sm)' }}>
          <input
            type="checkbox"
            checked={form.notify_new_episodes}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, notify_new_episodes: e.target.checked }))
            }
          />
          <span>{t('notifyEpisodes')}</span>
        </label>

        {error && <div className="alert-box alert-danger">{error}</div>}
        {feedback && <div className="alert-box alert-success">{feedback}</div>}

        <div className="row-wrap">
          <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
            {saving ? t('saving') : t('saveProgress')}
          </button>
        </div>
      </form>
    </section>
  );
}
