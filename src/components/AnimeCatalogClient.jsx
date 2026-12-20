'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useApp } from './AppProviders';

function StatusBadge({ status, t }) {
  if (status === 'airing') {
    return <span className="badge badge-airing">{t('statusAiring')}</span>;
  }
  if (status === 'upcoming') {
    return <span className="badge badge-upcoming">{t('statusUpcoming')}</span>;
  }
  return <span className="badge badge-finished">{t('statusFinished')}</span>;
}

export default function AnimeCatalogClient({ items, activeTab, initialQuery, fetchError }) {
  const { t } = useApp();
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery || '');
  const [clientItems, setClientItems] = useState(items);
  const [clientError, setClientError] = useState(fetchError);
  const [loadingFallback, setLoadingFallback] = useState(false);

  useEffect(() => {
    setClientItems(items);
    setClientError(fetchError);
  }, [items, fetchError]);

  useEffect(() => {
    if (!fetchError && items.length > 0) return;

    let cancelled = false;
    setLoadingFallback(true);

    const endpoint = initialQuery
      ? `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(initialQuery)}&page=1&limit=24&sfw=true`
      : activeTab === 'top'
        ? 'https://api.jikan.moe/v4/top/anime?page=1&limit=24'
        : 'https://api.jikan.moe/v4/seasons/now?page=1&limit=24';

    fetch(endpoint)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json) => {
        if (cancelled) return;
        const mapped = (json?.data ?? []).map((raw) => ({
          id: Number(raw.mal_id),
          title_en: raw?.title_english || raw?.title || 'Untitled Anime',
          poster_url:
            raw?.images?.webp?.large_image_url ||
            raw?.images?.jpg?.large_image_url ||
            raw?.images?.jpg?.image_url ||
            null,
          status: String(raw?.status ?? '').toLowerCase().includes('currently airing')
            ? 'airing'
            : String(raw?.status ?? '').toLowerCase().includes('not yet aired')
              ? 'upcoming'
              : 'finished',
          total_episodes: typeof raw?.episodes === 'number' ? raw.episodes : null,
          age_rating: raw?.rating || null,
        }));
        if (mapped.length > 0) {
          setClientItems(mapped);
          setClientError('');
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingFallback(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, fetchError, initialQuery, items.length]);

  const handleSearch = (e) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      router.push(`/?tab=${activeTab === 'top' ? 'top' : 'seasonal'}`);
      return;
    }
    router.push(`/?q=${encodeURIComponent(trimmed)}`);
  };

  const handleTabChange = (tab) => {
    setQuery('');
    router.push(`/?tab=${tab}`);
  };

  return (
    <div className="stack-lg">
      <section className="surface-card catalog-hero">
        <div>
          <h1 className="catalog-hero-title">{t('heroTitle')}</h1>
          <p className="catalog-hero-sub">{t('heroSubtitle')}</p>
        </div>

        <form onSubmit={handleSearch} className="search-form">
          <input
            type="search"
            className="field-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchPlaceholder')}
          />
          <button type="submit" className="btn btn-primary">
            {t('searchBtn')}
          </button>
          {initialQuery && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => handleTabChange('seasonal')}
            >
              {t('clearSearch')}
            </button>
          )}
        </form>

        <div className="tabs-bar" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'seasonal' && !initialQuery}
            className={`tab-btn ${activeTab === 'seasonal' && !initialQuery ? 'is-active' : ''}`}
            onClick={() => handleTabChange('seasonal')}
          >
            {t('tabSeasonal')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'top' && !initialQuery}
            className={`tab-btn ${activeTab === 'top' && !initialQuery ? 'is-active' : ''}`}
            onClick={() => handleTabChange('top')}
          >
            {t('tabTop')}
          </button>
          {initialQuery && (
            <span className="tab-btn is-active">
              {t('tabSearch')}: &ldquo;{initialQuery}&rdquo;
            </span>
          )}
        </div>
      </section>

      {clientError && !loadingFallback && <div className="alert-box alert-danger">{clientError}</div>}

      {loadingFallback ? (
        <div className="surface-card">
          <p className="muted-text" style={{ margin: 0 }}>Loading anime...</p>
        </div>
      ) : clientItems.length === 0 ? (
        <div className="surface-card">
          <p className="muted-text" style={{ margin: 0 }}>{t('noResults')}</p>
        </div>
      ) : (
        <section className="anime-grid">
          {clientItems.map((anime) => (
            <Link key={anime.id} href={`/anime/${anime.id}`} className="anime-card">
              <div className="anime-card-poster-wrap">
                {anime.poster_url && (
                  <img
                    src={anime.poster_url}
                    alt={anime.title_en}
                    className="anime-card-poster"
                    loading="lazy"
                  />
                )}
              </div>
              <div className="anime-card-body">
                <h2 className="anime-card-title">{anime.title_en}</h2>
                <div className="row-wrap">
                  <StatusBadge status={anime.status} t={t} />
                  {anime.age_rating && (
                    <span className="badge">{anime.age_rating.split(' - ')[0]}</span>
                  )}
                </div>
                <div className="anime-card-meta">
                  <span>
                    {t('episodesLabel')}: {anime.total_episodes ?? t('unknownEps')}
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
