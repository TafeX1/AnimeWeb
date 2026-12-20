'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useApp } from './AppProviders';

export default function HeroSpotlight({ slides = [] }) {
  const { t } = useApp();
  const featured = slides.slice(0, 6);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (featured.length <= 1 || paused) return undefined;

    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % featured.length);
    }, 5500);

    return () => clearInterval(timer);
  }, [featured.length, paused]);

  if (featured.length === 0) return null;

  const safeIndex = activeIndex % featured.length;
  const current = featured[safeIndex];
  const backdropSrc = current.banner_image || current.poster_url;

  const goPrev = () => {
    setActiveIndex((prev) => (prev - 1 + featured.length) % featured.length);
  };

  const goNext = () => {
    setActiveIndex((prev) => (prev + 1) % featured.length);
  };

  return (
    <section
      className="spotlight-shell"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      aria-roledescription="carousel"
      aria-label={t('spotlightFeatured')}
    >
      {backdropSrc && (
        <img
          key={current.id}
          src={backdropSrc}
          alt={current.title_en}
          className="spotlight-backdrop"
        />
      )}
      <div className="spotlight-scrim" />

      <div className="spotlight-content">
        <div className="spotlight-info">
          <div className="row-wrap">
            {current.score && (
              <span className="frosted-pill is-score">★ {current.score}</span>
            )}
            {current.year && <span className="frosted-pill">{current.year}</span>}
            <span className="frosted-pill">
              {current.total_episodes ?? t('unknownEps')} {t('episodesLabel')}
            </span>
            <span className="frosted-pill">
              {current.status === 'airing'
                ? t('statusAiring')
                : current.status === 'upcoming'
                  ? t('statusUpcoming')
                  : t('statusFinished')}
            </span>
            {(current.content_warnings ?? []).slice(0, 3).map((tag) => (
              <span key={tag} className="frosted-pill">
                {tag}
              </span>
            ))}
          </div>

          <h2 className="spotlight-title">{current.title_en}</h2>

          {current.synopsis && (
            <p className="spotlight-synopsis">{current.synopsis}</p>
          )}

          <div className="row-wrap" style={{ paddingBlockStart: 'var(--space-1)' }}>
            <Link href={`/anime/${current.id}`} prefetch className="btn btn-pill-white">
              <span>▶</span>
              <span>{t('spotlightViewAnime')}</span>
            </Link>
          </div>
        </div>

        {featured.length > 1 && (
          <div className="row-wrap">
            <button
              type="button"
              className="circle-icon-btn"
              onClick={goPrev}
              aria-label={t('spotlightPrev')}
            >
              <span className="dir-flip">‹</span>
            </button>
            <button
              type="button"
              className="circle-icon-btn"
              onClick={goNext}
              aria-label={t('spotlightNext')}
            >
              <span className="dir-flip">›</span>
            </button>
          </div>
        )}
      </div>

      {featured.length > 1 && (
        <div className="spotlight-controls">
          <div className="spotlight-dots" role="tablist" aria-label={t('spotlightFeatured')}>
            {featured.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={idx === safeIndex}
                aria-label={item.title_en}
                className={`spotlight-dot ${idx === safeIndex ? 'is-active' : ''}`}
                onClick={() => setActiveIndex(idx)}
              />
            ))}
          </div>
          <span className="muted-text" style={{ fontSize: 'var(--text-xs)' }}>
            {t('spotlightFeatured')}
          </span>
        </div>
      )}
    </section>
  );
}
