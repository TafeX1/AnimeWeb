'use client';

import { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import { useApp } from './AppProviders';
import TrailerPlayer from './TrailerPlayer';
import WatchlistTracker from './WatchlistTracker';
import CommentsThread from './CommentsThread';
import LiveChatRoom from './LiveChatRoom';

export default function AnimeDetailsClient({ anime, episodes }) {
  const { t } = useApp();
  const [selectedEpisode, setSelectedEpisode] = useState(null);
  const syncedRef = useRef(false);

  const ensureSynced = useCallback(async () => {
    if (syncedRef.current || !anime?.id) return;
    syncedRef.current = true;
    try {
      await fetch(`/api/anime/${anime.id}/sync`, { method: 'POST' });
    } catch {
      syncedRef.current = false;
    }
  }, [anime?.id]);

  const statusBadgeClass =
    anime.status === 'airing'
      ? 'badge-airing'
      : anime.status === 'upcoming'
        ? 'badge-upcoming'
        : 'badge-finished';

  const statusLabel =
    anime.status === 'airing'
      ? t('statusAiring')
      : anime.status === 'upcoming'
        ? t('statusUpcoming')
        : t('statusFinished');

  return (
    <div className="stack-lg">
      <div>
        <Link href="/" className="btn btn-secondary btn-sm">
          <span className="dir-flip">←</span>
          <span>{t('backToCatalog')}</span>
        </Link>
      </div>

      {/* Full-Width Top Cinematic Trailer Banner (Scrolls away naturally; hidden if no trailer) */}
      <TrailerPlayer youtubeId={anime.trailer_youtube_id} title={anime.title_en} />

      {/* Header: Poster + Title + Metadata */}
      <section className="surface-card details-header-grid">
        <div>
          {anime.poster_url && (
            <img
              src={anime.poster_url}
              alt={anime.title_en}
              className="details-poster"
            />
          )}
        </div>

        <div className="stack-md">
          <div className="details-title-row">
            <div className="details-title-block">
              <h1 className="details-title">{anime.title_en}</h1>
              {(anime.title_romaji || anime.title_jp) && (
                <p className="details-subtitle">
                  {[anime.title_romaji, anime.title_jp].filter(Boolean).join(' • ')}
                </p>
              )}
            </div>
          </div>

          <div className="row-wrap">
            <span className={`badge ${statusBadgeClass}`}>{statusLabel}</span>
            <span className="badge">
              {t('episodesLabel')}: {anime.total_episodes ?? t('unknownEps')}
            </span>
            {anime.broadcast_day && (
              <span className="badge badge-accent">
                {t('broadcastDay')}: {anime.broadcast_day}
              </span>
            )}
            {anime.age_rating && (
              <span className="badge badge-warning">
                {t('ageRating')}: {anime.age_rating}
              </span>
            )}
          </div>

          <div className="stack-sm">
            <strong style={{ fontSize: 'var(--text-sm)' }}>{t('contentWarnings')}</strong>
            <div className="row-wrap">
              {anime.content_warnings?.length > 0 ? (
                anime.content_warnings.map((warn) => (
                  <span key={warn} className="badge badge-danger">
                    {warn}
                  </span>
                ))
              ) : (
                <span className="muted-text">{t('noWarnings')}</span>
              )}
            </div>
          </div>

          <div className="stack-sm">
            <strong style={{ fontSize: 'var(--text-sm)' }}>{t('synopsis')}</strong>
            <p className="muted-text" style={{ margin: 0, whiteSpace: 'pre-line' }}>
              {anime.synopsis || t('noSynopsis')}
            </p>
          </div>
        </div>
      </section>

      {/* Watchlist Tracker */}
      <WatchlistTracker anime={anime} onEnsureSynced={ensureSynced} />

      {/* Episode Discussion Selector (Discussion only - No video streaming) */}
      <section className="surface-card stack-md">
        <div className="row-between">
          <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>{t('episodesSection')}</h2>
          <button
            type="button"
            className={`episode-pill ${selectedEpisode === null ? 'is-selected' : ''}`}
            onClick={() => setSelectedEpisode(null)}
          >
            {t('generalThread')}
          </button>
        </div>

        {episodes.length === 0 ? (
          <p className="muted-text" style={{ margin: 0 }}>{t('noEpisodesYet')}</p>
        ) : (
          <div className="episodes-grid">
            {episodes.map((ep) => (
              <button
                key={ep.episode_number}
                type="button"
                className={`episode-pill ${
                  selectedEpisode === ep.episode_number ? 'is-selected' : ''
                }`}
                onClick={() => setSelectedEpisode(ep.episode_number)}
                title={ep.title || `${t('episodeLabel')} ${ep.episode_number}`}
              >
                {t('episodeLabel')} {ep.episode_number}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Two Distinct Chat Systems: Threaded Comments + Per-Anime Live Chat */}
      <div className="details-columns">
        <CommentsThread
          animeId={anime.id}
          episodeNumber={selectedEpisode}
          onEnsureSynced={ensureSynced}
        />
        <LiveChatRoom animeId={anime.id} onEnsureSynced={ensureSynced} />
      </div>
    </div>
  );
}
