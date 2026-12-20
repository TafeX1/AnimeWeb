'use client';

import { memo, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useApp } from './AppProviders';
import HeroSpotlight from './HeroSpotlight';

function StatusBadge({ status, t }) {
  if (status === 'airing') {
    return <span className="badge badge-airing">{t('statusAiring')}</span>;
  }
  if (status === 'upcoming') {
    return <span className="badge badge-upcoming">{t('statusUpcoming')}</span>;
  }
  return <span className="badge badge-finished">{t('statusFinished')}</span>;
}

const AnimeCard = memo(function AnimeCard({ anime, episodesLabel, unknownEps, t }) {
  return (
    <Link href={`/anime/${anime.id}`} prefetch className="poster-lockup">
      {anime.poster_url && (
        <img
          src={anime.poster_url}
          alt={anime.title_en}
          className="poster-lockup__img"
          loading="lazy"
        />
      )}
      <div className="poster-lockup__scrim" />
      <div className="poster-lockup__cap">
        <div className="row-wrap">
          <StatusBadge status={anime.status} t={t} />
        </div>
        <h2 className="poster-lockup__title">{anime.title_en}</h2>
        <div className="poster-lockup__meta">
          <span>
            {anime.total_episodes ?? unknownEps} {episodesLabel}
          </span>
          {anime.score && (
            <span style={{ color: 'var(--accent-amber)', fontWeight: 700 }}>
              ★ {anime.score}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
});

const ANILIST_FALLBACK_QUERY = `
  query ($page: Int, $perPage: Int, $sort: [MediaSort], $search: String, $status: MediaStatus) {
    Page(page: $page, perPage: $perPage) {
      pageInfo { currentPage hasNextPage }
      media(type: ANIME, isAdult: false, sort: $sort, search: $search, status: $status) {
        id
        idMal
        title { english romaji }
        description(asHtml: false)
        bannerImage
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
    synopsis: raw?.description ? String(raw.description).replace(/<[^>]+>/g, '') : null,
    poster_url: raw?.coverImage?.extraLarge || raw?.coverImage?.large || null,
    banner_image: raw?.bannerImage || raw?.coverImage?.extraLarge || raw?.coverImage?.large || null,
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
    synopsis: raw?.synopsis || null,
    poster_url:
      raw?.images?.webp?.large_image_url ||
      raw?.images?.jpg?.large_image_url ||
      raw?.images?.jpg?.image_url ||
      null,
    banner_image:
      raw?.images?.webp?.large_image_url ||
      raw?.images?.jpg?.large_image_url ||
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

async function fetchAniListFallback(activeTab, initialQuery, page = 1) {
  const variables = initialQuery
    ? { page, perPage: 24, search: initialQuery, sort: ['SEARCH_MATCH'] }
    : activeTab === 'top'
      ? { page, perPage: 24, sort: ['SCORE_DESC'] }
      : { page, perPage: 24, sort: ['POPULARITY_DESC'], status: 'RELEASING' };

  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: ANILIST_FALLBACK_QUERY, variables }),
  });
  if (!res.ok) throw new Error(`AniList HTTP ${res.status}`);
  const json = await res.json();
  const pageData = json?.data?.Page;
  return {
    items: (pageData?.media ?? []).filter((m) => m?.idMal).map(mapAniListCard),
    hasNextPage: Boolean(pageData?.pageInfo?.hasNextPage),
  };
}

async function fetchJikanFallback(activeTab, initialQuery, page = 1) {
  const endpoint = initialQuery
    ? `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(initialQuery)}&page=${page}&limit=24&sfw=true`
    : activeTab === 'top'
      ? `https://api.jikan.moe/v4/top/anime?page=${page}&limit=24`
      : `https://api.jikan.moe/v4/seasons/now?page=${page}&limit=24`;

  const res = await fetch(endpoint);
  if (!res.ok) throw new Error(`Jikan HTTP ${res.status}`);
  const json = await res.json();
  return {
    items: (json?.data ?? []).map(mapJikanCard),
    hasNextPage: Boolean(json?.pagination?.has_next_page),
  };
}

function mergeUniqueAnime(prevItems, incomingItems) {
  const seen = new Set(prevItems.map((item) => item.id));
  const uniqueAdditions = incomingItems.filter((item) => item?.id && !seen.has(item.id));
  return [...prevItems, ...uniqueAdditions];
}

export default function AnimeCatalogClient({
  items,
  hasNextPage: initialHasNextPage = false,
  spotlightItems = [],
  activeTab,
  initialQuery,
  fetchError,
}) {
  const { t } = useApp();
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery || '');
  const [clientItems, setClientItems] = useState(items);
  const [spotlight, setSpotlight] = useState(spotlightItems);
  const [hasNextPage, setHasNextPage] = useState(initialHasNextPage);
  const [page, setPage] = useState(1);
  const [clientError, setClientError] = useState(fetchError);
  const [loadingFallback, setLoadingFallback] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setClientItems(items);
    setSpotlight(spotlightItems);
    setHasNextPage(initialHasNextPage);
    setPage(1);
    setClientError(fetchError);
  }, [items, spotlightItems, initialHasNextPage, fetchError, activeTab, initialQuery]);

  useEffect(() => {
    if (!fetchError && items.length > 0) return;

    let cancelled = false;
    setLoadingFallback(true);

    (async () => {
      let result = { items: [], hasNextPage: false };
      try {
        result = await fetchAniListFallback(activeTab, initialQuery, 1);
      } catch {
        // try Jikan as a last resort
      }
      if (result.items.length === 0) {
        try {
          result = await fetchJikanFallback(activeTab, initialQuery, 1);
        } catch {
          result = { items: [], hasNextPage: false };
        }
      }
      if (cancelled) return;
      if (result.items.length > 0) {
        setClientItems(result.items);
        setHasNextPage(result.hasNextPage);
        if (!initialQuery && spotlightItems.length === 0) {
          setSpotlight(result.items.slice(0, 6));
        }
        setClientError('');
      }
    })().finally(() => {
      if (!cancelled) setLoadingFallback(false);
    });

    return () => {
      cancelled = true;
    };
  }, [activeTab, fetchError, initialQuery, items.length, spotlightItems.length]);

  const handleLoadMore = useCallback(async () => {
    if (loadingMore || !hasNextPage) return;

    const nextPage = page + 1;
    setLoadingMore(true);

    try {
      const params = new URLSearchParams({
        tab: activeTab,
        page: String(nextPage),
        limit: '24',
      });
      if (initialQuery) params.set('q', initialQuery);

      let result = null;
      try {
        const res = await fetch(`/api/catalog?${params.toString()}`);
        if (res.ok) {
          result = await res.json();
        }
      } catch {
        result = null;
      }

      if (!result?.items?.length) {
        try {
          result = await fetchAniListFallback(activeTab, initialQuery, nextPage);
        } catch {
          result = await fetchJikanFallback(activeTab, initialQuery, nextPage).catch(() => ({
            items: [],
            hasNextPage: false,
          }));
        }
      }

      if (!isMountedRef.current) return;

      if (result?.items?.length > 0) {
        setClientItems((prev) => mergeUniqueAnime(prev, result.items));
        setPage(nextPage);
        setHasNextPage(Boolean(result.hasNextPage));
      } else {
        setHasNextPage(false);
      }
    } finally {
      if (isMountedRef.current) setLoadingMore(false);
    }
  }, [activeTab, hasNextPage, initialQuery, loadingMore, page]);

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

  const episodesLabel = t('episodesLabel');
  const unknownEps = t('unknownEps');
  const carouselRef = useRef(null);

  const scrollCarousel = (direction) => {
    const el = carouselRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * 520, behavior: 'smooth' });
  };

  return (
    <div className="stack-lg">
      {!initialQuery && spotlight.length > 0 && <HeroSpotlight slides={spotlight} />}

      {!initialQuery && clientItems.length > 6 && (
        <section className="row-section">
          <div className="row-between">
            <h2 className="row-section-title">
              {activeTab === 'top' ? t('tabTop') : t('tabSeasonal')}
            </h2>
            <div className="row-wrap">
              <button
                type="button"
                className="circle-icon-btn"
                onClick={() => scrollCarousel(-1)}
                aria-label={t('spotlightPrev')}
              >
                <span className="dir-flip">‹</span>
              </button>
              <button
                type="button"
                className="circle-icon-btn"
                onClick={() => scrollCarousel(1)}
                aria-label={t('spotlightNext')}
              >
                <span className="dir-flip">›</span>
              </button>
            </div>
          </div>

          <div ref={carouselRef} className="carousel-track">
            {clientItems.slice(0, 12).map((anime) => (
              <AnimeCard
                key={`row-${anime.id}`}
                anime={anime}
                episodesLabel={episodesLabel}
                unknownEps={unknownEps}
                t={t}
              />
            ))}
          </div>
        </section>
      )}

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
          <button type="submit" className="btn btn-pill-white">
            {t('searchBtn')}
          </button>
          {initialQuery && (
            <button
              type="button"
              className="btn btn-pill-outline"
              onClick={() => handleTabChange('seasonal')}
            >
              {t('clearSearch')}
            </button>
          )}
        </form>

        <div>
          <div className="prof-tablist" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'seasonal' && !initialQuery}
              className={`prof-tab-pill ${activeTab === 'seasonal' && !initialQuery ? 'is-active' : ''}`}
              onClick={() => handleTabChange('seasonal')}
            >
              {t('tabSeasonal')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'top' && !initialQuery}
              className={`prof-tab-pill ${activeTab === 'top' && !initialQuery ? 'is-active' : ''}`}
              onClick={() => handleTabChange('top')}
            >
              {t('tabTop')}
            </button>
            {initialQuery && (
              <span className="prof-tab-pill is-active">
                {t('tabSearch')}: &ldquo;{initialQuery}&rdquo;
              </span>
            )}
          </div>
        </div>
      </section>

      {clientError && !loadingFallback && (
        <div className="alert-box alert-danger">{clientError}</div>
      )}

      {loadingFallback ? (
        <div className="anime-grid">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div key={idx} className="skeleton-card">
              <div className="skeleton-box skeleton-poster" />
              <div className="skeleton-box skeleton-line" />
              <div className="skeleton-box skeleton-line-short" />
            </div>
          ))}
        </div>
      ) : clientItems.length === 0 ? (
        <div className="surface-card">
          <p className="muted-text" style={{ margin: 0 }}>{t('noResults')}</p>
        </div>
      ) : (
        <>
          <section className="anime-grid">
            {clientItems.map((anime) => (
              <AnimeCard
                key={anime.id}
                anime={anime}
                episodesLabel={episodesLabel}
                unknownEps={unknownEps}
                t={t}
              />
            ))}
          </section>

          <div className="catalog-load-more">
            <span className="muted-text">
              {t('showingCount')}: {clientItems.length}
            </span>
            {hasNextPage && (
              <button
                type="button"
                className="btn btn-pill-outline"
                onClick={handleLoadMore}
                disabled={loadingMore}
              >
                {loadingMore ? t('loadingMore') : t('loadMore')}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
