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

const ANILIST_FALLBACK_QUERY = `
  query ($page: Int, $perPage: Int, $sort: [MediaSort], $search: String, $status: MediaStatus) {
    Page(page: $page, perPage: $perPage) {
      media(type: ANIME, isAdult: false, sort: $sort, search: $search, status: $status) {
        id
        idMal
        title { english romaji }
        coverImage { extraLarge large }
        status
        episodes
        genres
        isAdult
      }
    }
  }
`;

function mapAniListCard(raw) {
  const statusMap = { RELEASING: 'airing', FINISHED: 'finished', NOT_YET_RELEASED: 'upcoming' };
  return {
    id: Number(raw?.idMal),
    title_en: raw?.title?.english || raw?.title?.romaji || 'Untitled Anime',
    poster_url: raw?.coverImage?.extraLarge || raw?.coverImage?.large || null,
    status: statusMap[raw?.status] || 'finished',
    total_episodes: typeof raw?.episodes === 'number' ? raw.episodes : null,
    age_rating: raw?.isAdult ? 'R-18+' : null,
  };
}

function mapJikanCard(raw) {
  const status = String(raw?.status ?? '').toLowerCase();
  return {
    id: Number(raw?.mal_id),
    title_en: raw?.title_english || raw?.title || 'Untitled Anime',
    poster_url:
      raw?.images?.webp?.large_image_url ||
      raw?.images?.jpg?.large_image_url ||
      raw?.images?.jpg?.image_url ||
      null,
    status: status.includes('currently airing')
      ? 'airing'
      : status.includes('not yet aired')
        ? 'upcoming'
        : 'finished',
    total_episodes: typeof raw?.episodes === 'number' ? raw.episodes : null,
    age_rating: raw?.rating || null,
  };
}

async function fetchAniListFallback(activeTab, initialQuery) {
  const variables = initialQuery
    ? { page: 1, perPage: 24, search: initialQuery, sort: ['SEARCH_MATCH'] }
    : activeTab === 'top'
      ? { page: 1, perPage: 24, sort: ['SCORE_DESC'] }
      : { page: 1, perPage: 24, sort: ['POPULARITY_DESC'], status: 'RELEASING' };

  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: ANILIST_FALLBACK_QUERY, variables }),
  });
  if (!res.ok) throw new Error(`AniList HTTP ${res.status}`);
  const json = await res.json();
  return (json?.data?.Page?.media ?? [])
    .filter((m) => m?.idMal)
    .map(mapAniListCard);
}

async function fetchJikanFallback(activeTab, initialQuery) {
  const endpoint = initialQuery
    ? `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(initialQuery)}&page=1&limit=24&sfw=true`
    : activeTab === 'top'
      ? 'https://api.jikan.moe/v4/top/anime?page=1&limit=24'
      : 'https://api.jikan.moe/v4/seasons/now?page=1&limit=24';

  const res = await fetch(endpoint);
  if (!res.ok) throw new Error(`Jikan HTTP ${res.status}`);
  const json = await res.json();
  return (json?.data ?? []).map(mapJikanCard);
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

    (async () => {
      let mapped = [];
      try {
        mapped = await fetchAniListFallback(activeTab, initialQuery);
      } catch {
        // try Jikan as a last resort
      }
      if (mapped.length === 0) {
        try {
          mapped = await fetchJikanFallback(activeTab, initialQuery);
        } catch {
          mapped = [];
        }
      }
      if (cancelled) return;
      if (mapped.length > 0) {
        setClientItems(mapped);
        setClientError('');
      }
    })().finally(() => {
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
