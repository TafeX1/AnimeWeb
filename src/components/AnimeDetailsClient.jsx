'use client';

import { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import { useApp } from './AppProviders';
import WatchlistTracker from './WatchlistTracker';
import CommentsThread from './CommentsThread';
import LiveChatRoom from './LiveChatRoom';

export default function AnimeDetailsClient({ anime, episodes }) {
  const { lang, t } = useApp();
  const [activeTab, setActiveTab] = useState('episodes');
  const [selectedEpisode, setSelectedEpisode] = useState(null);
  const [isMuted, setIsMuted] = useState(true);
  const iframeRef = useRef(null);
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

  const toggleMute = () => {
    const iframe = iframeRef.current;
    if (iframe?.contentWindow) {
      const command = isMuted ? 'unMute' : 'mute';
      iframe.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: command, args: [] }),
        '*'
      );
      if (isMuted) {
        iframe.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
          '*'
        );
      }
    }
    setIsMuted((prev) => !prev);
  };

  const statusLabel =
    anime.status === 'airing'
      ? t('statusAiring')
      : anime.status === 'upcoming'
        ? t('statusUpcoming')
        : t('statusFinished');

  const encodedYt = anime.trailer_youtube_id ? encodeURIComponent(anime.trailer_youtube_id) : null;
  const trailerEmbedUrl = encodedYt
    ? `https://www.youtube.com/embed/${encodedYt}?autoplay=1&mute=1&playsinline=1&rel=0&controls=0&loop=1&playlist=${encodedYt}&enablejsapi=1`
    : null;

  const backdropImage = anime.banner_image || anime.poster_url;

  return (
    <div className="stack-lg">
      {/* 1. Full-Bleed Cinematic Hero (anipm.pk style - backdrop trailer or key art fading into #000) */}
      <section className="anime-hero">
        {backdropImage && (
          <img
            src={backdropImage}
            alt={anime.title_en}
            className="anime-hero__media"
          />
        )}

        {trailerEmbedUrl && (
          <iframe
            ref={iframeRef}
            className="anime-hero__video"
            src={trailerEmbedUrl}
            title={`${anime.title_en} — ${t('trailerTitle')}`}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
          />
        )}

        <div className="anime-hero__scrim" />

        <div className="anime-hero__top">
          <Link href="/" className="circle-icon-btn" aria-label={t('backToCatalog')}>
            <span className="dir-flip">←</span>
          </Link>

          {trailerEmbedUrl && (
            <button
              type="button"
              className="btn btn-pill-outline btn-sm"
              onClick={toggleMute}
            >
              {isMuted ? `🔇 ${t('trailerUnmute')}` : `🔊 ${t('trailerMute')}`}
            </button>
          )}
        </div>

        <div className="anime-hero__bottom">
          <div className="anime-hero__info">
            <div className="row-wrap">
              {anime.score && (
                <span className="frosted-pill is-score">★ {anime.score}</span>
              )}
              {anime.year && <span className="frosted-pill">{anime.year}</span>}
              <span className="frosted-pill">
                {anime.total_episodes ?? t('unknownEps')} {t('episodesLabel')}
              </span>
              <span className="frosted-pill">{statusLabel}</span>
              {anime.age_rating && (
                <span className="frosted-pill">{anime.age_rating.split(' - ')[0]}</span>
              )}
              {anime.broadcast_day && (
                <span className="frosted-pill">{anime.broadcast_day}</span>
              )}
            </div>

            <h1 className="anime-hero__title">{anime.title_en}</h1>

            {(anime.title_romaji || anime.title_jp) && (
              <p className="muted-text" style={{ margin: 0 }}>
                {[anime.title_romaji, anime.title_jp].filter(Boolean).join(' • ')}
              </p>
            )}

            {anime.synopsis && (
              <p className="spotlight-synopsis">{anime.synopsis}</p>
            )}

            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-pill-white"
                onClick={() => setActiveTab('episodes')}
              >
                <span>▶</span>
                <span>{t('episodesSection')}</span>
              </button>
              <button
                type="button"
                className="btn btn-pill-outline"
                onClick={() => setActiveTab('details')}
              >
                <span>+</span>
                <span>{t('watchlistTitle')}</span>
              </button>
              <a
                href={`https://myanimelist.net/anime/${anime.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-pill-outline btn-sm"
              >
                MAL
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Full-Width Underline Tab Bar */}
      <div className="underline-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'episodes'}
          className={`underline-tab ${activeTab === 'episodes' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('episodes')}
        >
          <span>{t('episodesSection')}</span>
          <span className="badge">{episodes.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'comments'}
          className={`underline-tab ${activeTab === 'comments' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('comments')}
        >
          <span>{t('commentsTitle')}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'chat'}
          className={`underline-tab ${activeTab === 'chat' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('chat')}
        >
          <span>{t('liveChatTitle')}</span>
          <span className="badge badge-airing">Live</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'details'}
          className={`underline-tab ${activeTab === 'details' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('details')}
        >
          <span>{lang === 'ar' ? 'التفاصيل والقائمة' : 'Details & Watchlist'}</span>
        </button>
      </div>

      {/* 3. Tab Panels */}
      {activeTab === 'episodes' && (
        <div className="stack-lg">
          <section className="surface-card stack-md">
            <div className="row-between">
              <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>{t('episodesSection')}</h2>
              <button
                type="button"
                className={`btn btn-sm ${selectedEpisode === null ? 'btn-pill-white' : 'btn-pill-outline'}`}
                onClick={() => setSelectedEpisode(null)}
              >
                {t('generalThread')}
              </button>
            </div>

            {episodes.length === 0 ? (
              <p className="muted-text" style={{ margin: 0 }}>{t('noEpisodesYet')}</p>
            ) : (
              <div className="ep-cards-grid">
                {episodes.map((ep) => {
                  const isSelected = selectedEpisode === ep.episode_number;
                  return (
                    <button
                      key={ep.episode_number}
                      type="button"
                      className={`ep-card ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => setSelectedEpisode(ep.episode_number)}
                    >
                      <div className="ep-card__thumb">
                        <span className="ep-card__num-pill">
                          EP {ep.episode_number}
                        </span>
                        <span>{String(ep.episode_number).padStart(2, '0')}</span>
                      </div>
                      <div className="stack-sm" style={{ justifyContent: 'center' }}>
                        <strong style={{ fontSize: 'var(--text-sm)', color: 'var(--text-primary)' }}>
                          {t('episodeLabel')} {ep.episode_number}
                        </strong>
                        <span className="muted-text" style={{ fontSize: 'var(--text-xs)' }}>
                          {ep.title || (lang === 'ar' ? 'اضغط لفتح نقاش الحلقة' : 'Click to open episode discussion')}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <CommentsThread
            animeId={anime.id}
            episodeNumber={selectedEpisode}
            onEnsureSynced={ensureSynced}
          />
        </div>
      )}

      {activeTab === 'comments' && (
        <CommentsThread
          animeId={anime.id}
          episodeNumber={selectedEpisode}
          onEnsureSynced={ensureSynced}
        />
      )}

      {activeTab === 'chat' && (
        <LiveChatRoom animeId={anime.id} onEnsureSynced={ensureSynced} />
      )}

      {activeTab === 'details' && (
        <div className="stack-lg">
          <WatchlistTracker anime={anime} onEnsureSynced={ensureSynced} />

          <section className="surface-card stack-md">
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
          </section>
        </div>
      )}
    </div>
  );
}
