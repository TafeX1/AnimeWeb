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
        {current.poster_url && (
          <img
            src={current.poster_url}
            alt={current.title_en}
            className="spotlight-poster"
          />
        )}

        <div className="spotlight-info">
          <div className="row-wrap">
            <span className="badge badge-accent">{t('spotlightFeatured')}</span>
            <span
              className={`badge ${
                current.status === 'airing'
                  ? 'badge-airing'
                  : current.status === 'upcoming'
                    ? 'badge-upcoming'
                    : 'badge-finished'
              }`}
            >
              {current.status === 'airing'
                ? t('statusAiring')
                : current.status === 'upcoming'
                  ? t('statusUpcoming')
                  : t('statusFinished')}
            </span>
            <span className="badge">
              {t('episodesLabel')}: {current.total_episodes ?? t('unknownEps')}
            </span>
            {current.age_rating && (
              <span className="badge badge-warning">
                {current.age_rating.split(' - ')[0]}
              </span>
            )}
          </div>

          <h2 className="spotlight-title">{current.title_en}</h2>

          {current.synopsis && (
            <p className="spotlight-synopsis">{current.synopsis}</p>
          )}

          <div className="row-wrap" style={{ paddingBlockStart: 'var(--space-1)' }}>
            <Link href={`/anime/${current.id}`} prefetch className="btn btn-pill-white btn-sm">
              <span>{t('spotlightViewAnime')}</span>
              <span className="dir-flip">→</span>
            </Link>
          </div>
        </div>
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
                aria-label={`${item.title_en}`}
                className={`spotlight-dot ${idx === safeIndex ? 'is-active' : ''}`}
                onClick={() => setActiveIndex(idx)}
              />
            ))}
          </div>

          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={goPrev}
              aria-label={t('spotlightPrev')}
            >
              <span className="dir-flip">←</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={goNext}
              aria-label={t('spotlightNext')}
            >
              <span className="dir-flip">→</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
