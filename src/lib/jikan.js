/**
 * Anime Metadata Client (AniList GraphQL Primary + Jikan API v4 Fallback)
 * Maps responses strictly to `public.anime` and `public.episodes` columns
 * defined in `supabase/schema.sql`.
 */

import { unstable_cache } from 'next/cache';

const JIKAN_BASE_URL = 'https://api.jikan.moe/v4';
const ANILIST_URL = 'https://graphql.anilist.co';
const DEFAULT_REVALIDATE_SECONDS = 3600;

function withCache(fn, keyParts, revalidate = DEFAULT_REVALIDATE_SECONDS) {
  try {
    return unstable_cache(fn, keyParts, { revalidate });
  } catch {
    return fn;
  }
}

async function fetchJikan(endpoint, { revalidate = DEFAULT_REVALIDATE_SECONDS, timeout = 3500 } = {}) {
  const url = `${JIKAN_BASE_URL}${endpoint}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'AnimeWeb-Community/1.0 (+https://animeweb-sandy.vercel.app)',
    },
    signal: AbortSignal.timeout(timeout),
    next: { revalidate },
  });

  if (res.status === 429) {
    throw new Error('Jikan rate limit (429)');
  }
  if (!res.ok) {
    throw new Error(`Jikan API error (${res.status}) for ${endpoint}`);
  }

  return res.json();
}

function mapJikanStatus(rawStatus) {
  const normalized = String(rawStatus ?? '').toLowerCase();
  if (normalized.includes('currently airing') || normalized === 'airing') {
    return 'airing';
  }
  if (normalized.includes('not yet aired') || normalized === 'upcoming') {
    return 'upcoming';
  }
  return 'finished';
}

function extractYoutubeId(trailer) {
  if (!trailer) return null;
  if (trailer.youtube_id) return trailer.youtube_id;

  const candidateUrl = trailer.embed_url || trailer.url || '';
  const match = candidateUrl.match(/(?:embed\/|v=|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  return match ? match[1] : null;
}

function extractContentWarnings(raw) {
  const warnings = new Set();

  const rating = String(raw?.rating ?? '').toLowerCase();
  if (rating.includes('r+') || rating.includes('mild nudity')) {
    warnings.add('Mild Nudity');
  }
  if (rating.includes('r - 17+') || rating.includes('violence')) {
    warnings.add('Violence');
  }

  const allTags = [
    ...(raw?.genres ?? []),
    ...(raw?.explicit_genres ?? []),
    ...(raw?.themes ?? []),
  ];

  const trackedLabels = new Map([
    ['ecchi', 'Ecchi'],
    ['erotica', 'Erotica'],
    ['gore', 'Gore'],
    ['horror', 'Horror'],
    ['psychological', 'Psychological'],
    ['romance', 'Romance'],
    ['drama', 'Drama'],
    ['action', 'Action'],
    ['supernatural', 'Supernatural'],
  ]);

  for (const tag of allTags) {
    const key = String(tag?.name ?? '').toLowerCase();
    if (trackedLabels.has(key)) {
      warnings.add(trackedLabels.get(key));
    }
  }

  return Array.from(warnings);
}

/**
 * Strips UI-only properties (like `banner_image`) so payloads match `public.anime`
 * columns in `supabase/schema.sql` 1:1.
 */
export function toAnimeSchemaRow(anime) {
  return {
    id: Number(anime.id),
    title_en: anime.title_en,
    title_jp: anime.title_jp ?? null,
    title_romaji: anime.title_romaji ?? null,
    synopsis: anime.synopsis ?? null,
    poster_url: anime.poster_url ?? null,
    trailer_youtube_id: anime.trailer_youtube_id ?? null,
    status: anime.status ?? 'finished',
    total_episodes: anime.total_episodes ?? null,
    aired_episodes: Number(anime.aired_episodes ?? 0),
    broadcast_day: anime.broadcast_day ?? null,
    age_rating: anime.age_rating ?? null,
    content_warnings: Array.isArray(anime.content_warnings) ? anime.content_warnings : [],
    last_synced_at: anime.last_synced_at ?? new Date().toISOString(),
  };
}

/**
 * Maps a raw Jikan anime object to `public.anime` columns (+ optional UI-only `banner_image`).
 */
export function mapJikanAnimeToSchema(raw) {
  const status = mapJikanStatus(raw?.status);
  const totalEpisodes = typeof raw?.episodes === 'number' ? raw.episodes : null;
  const airedEpisodes = status === 'finished' && totalEpisodes !== null ? totalEpisodes : 0;

  return {
    id: Number(raw.mal_id),
    title_en: raw?.title_english || raw?.title || 'Untitled Anime',
    title_jp: raw?.title_japanese || null,
    title_romaji: raw?.title || null,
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
    trailer_youtube_id: extractYoutubeId(raw?.trailer),
    score: typeof raw?.score === 'number' ? Number(raw.score.toFixed(1)) : null,
    year: raw?.year ?? raw?.aired?.prop?.from?.year ?? null,
    status,
    total_episodes: totalEpisodes,
    aired_episodes: airedEpisodes,
    broadcast_day: raw?.broadcast?.day || null,
    age_rating: raw?.rating || null,
    content_warnings: extractContentWarnings(raw),
    last_synced_at: new Date().toISOString(),
  };
}

/**
 * Maps a raw Jikan episode item strictly to `public.episodes` columns.
 */
export function mapJikanEpisodeToSchema(animeId, rawEp) {
  return {
    anime_id: Number(animeId),
    episode_number: Number(rawEp.mal_id),
    title: rawEp?.title || rawEp?.title_romanji || rawEp?.title_japanese || null,
    aired_at: rawEp?.aired || null,
  };
}

function mapAniListMediaToSchema(media) {
  const statusMap = {
    RELEASING: 'airing',
    FINISHED: 'finished',
    NOT_YET_RELEASED: 'upcoming',
  };
  const status = statusMap[media?.status] || 'finished';
  const totalEpisodes = typeof media?.episodes === 'number' ? media.episodes : null;
  const nextEpisodeNum = media?.nextAiringEpisode?.episode;
  const airedEpisodes =
    status === 'finished' && totalEpisodes
      ? totalEpisodes
      : typeof nextEpisodeNum === 'number' && nextEpisodeNum > 1
        ? nextEpisodeNum - 1
        : 0;

  return {
    id: Number(media.idMal || media.id),
    title_en: media?.title?.english || media?.title?.romaji || 'Untitled Anime',
    title_jp: media?.title?.native || null,
    title_romaji: media?.title?.romaji || null,
    synopsis: media?.description ? String(media.description).replace(/<[^>]+>/g, '') : null,
    poster_url: media?.coverImage?.extraLarge || media?.coverImage?.large || null,
    banner_image:
      media?.bannerImage || media?.coverImage?.extraLarge || media?.coverImage?.large || null,
    trailer_youtube_id: media?.trailer?.site === 'youtube' ? media.trailer.id : null,
    score: typeof media?.averageScore === 'number' ? Number((media.averageScore / 10).toFixed(1)) : null,
    year: media?.seasonYear ?? null,
    status,
    total_episodes: totalEpisodes,
    aired_episodes: airedEpisodes,
    broadcast_day: null,
    age_rating: media?.isAdult ? 'R-18+' : 'PG-13',
    content_warnings: (media?.genres ?? []).slice(0, 5),
    last_synced_at: new Date().toISOString(),
  };
}

async function fetchAniList(query, variables) {
  let res;
  try {
    res = await fetch(ANILIST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(5000),
      next: { revalidate: DEFAULT_REVALIDATE_SECONDS },
    });
  } catch (err) {
    const detail = err?.cause?.code || err?.cause?.message || err?.message || 'network error';
    throw new Error(`AniList request failed: ${detail}`);
  }
  if (!res.ok) throw new Error(`AniList fallback error (${res.status})`);
  const json = await res.json();
  return json?.data;
}

const ANILIST_LIST_QUERY = `
  query ($page: Int, $perPage: Int, $sort: [MediaSort], $search: String, $status: MediaStatus) {
    Page(page: $page, perPage: $perPage) {
      pageInfo {
        currentPage
        hasNextPage
      }
      media(type: ANIME, isAdult: false, sort: $sort, search: $search, status: $status) {
        id
        idMal
        title { english romaji native }
        description(asHtml: false)
        bannerImage
        coverImage { extraLarge large }
        trailer { id site }
        status
        episodes
        averageScore
        seasonYear
        nextAiringEpisode { episode }
        genres
        isAdult
      }
    }
  }
`;

function mapAniListPage(data, fallbackPage) {
  const pageInfo = data?.Page?.pageInfo;
  const items = (data?.Page?.media ?? [])
    .filter((m) => m.idMal)
    .map(mapAniListMediaToSchema);

  return {
    items,
    hasNextPage: Boolean(pageInfo?.hasNextPage),
    currentPage: Number(pageInfo?.currentPage ?? fallbackPage),
  };
}

function buildEpisodesFromAniListMedia(malId, media) {
  const total = typeof media?.episodes === 'number' ? media.episodes : 0;
  const airedSoFar =
    typeof media?.nextAiringEpisode?.episode === 'number' && media.nextAiringEpisode.episode > 1
      ? media.nextAiringEpisode.episode - 1
      : total;
  const titles = (media?.streamingEpisodes ?? [])
    .map((ep) => ep?.title)
    .filter(Boolean);
  const count = Math.min(Math.max(airedSoFar, titles.length), 100);
  if (count <= 0) return [];
  return Array.from({ length: count }, (_, index) => ({
    anime_id: malId,
    episode_number: index + 1,
    title: titles[index] || null,
    aired_at: null,
  }));
}

async function fetchCatalogPageUncached({ tab = 'seasonal', query = '', page = 1, limit = 24 }) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 24));
  const trimmed = String(query ?? '').trim();

  if (trimmed) {
    try {
      const data = await fetchAniList(ANILIST_LIST_QUERY, {
        page: safePage,
        perPage: safeLimit,
        search: trimmed,
        sort: ['SEARCH_MATCH'],
      });
      const result = mapAniListPage(data, safePage);
      if (result.items.length > 0 || safePage > 1) return result;
    } catch {
      // fall through to Jikan
    }
    const q = encodeURIComponent(trimmed);
    const json = await fetchJikan(`/anime?q=${q}&page=${safePage}&limit=${safeLimit}&sfw=true`);
    return {
      items: (json?.data ?? []).map(mapJikanAnimeToSchema),
      hasNextPage: Boolean(json?.pagination?.has_next_page),
      currentPage: safePage,
    };
  }

  if (tab === 'top') {
    try {
      const data = await fetchAniList(ANILIST_LIST_QUERY, {
        page: safePage,
        perPage: safeLimit,
        sort: ['SCORE_DESC'],
      });
      const result = mapAniListPage(data, safePage);
      if (result.items.length > 0) return result;
    } catch {
      // fall through to Jikan
    }
    const json = await fetchJikan(`/top/anime?page=${safePage}&limit=${safeLimit}`);
    return {
      items: (json?.data ?? []).map(mapJikanAnimeToSchema),
      hasNextPage: Boolean(json?.pagination?.has_next_page),
      currentPage: safePage,
    };
  }

  try {
    const data = await fetchAniList(ANILIST_LIST_QUERY, {
      page: safePage,
      perPage: safeLimit,
      sort: ['POPULARITY_DESC'],
      status: 'RELEASING',
    });
    const result = mapAniListPage(data, safePage);
    if (result.items.length > 0) return result;
  } catch {
    // fall through to Jikan
  }
  const json = await fetchJikan(`/seasons/now?page=${safePage}&limit=${safeLimit}`);
  return {
    items: (json?.data ?? []).map(mapJikanAnimeToSchema),
    hasNextPage: Boolean(json?.pagination?.has_next_page),
    currentPage: safePage,
  };
}

export async function getCatalogPage({ tab = 'seasonal', query = '', page = 1, limit = 24 } = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const trimmed = String(query ?? '').trim();
  const normalizedTab = tab === 'top' ? 'top' : 'seasonal';

  const cachedFetcher = withCache(
    () => fetchCatalogPageUncached({ tab: normalizedTab, query: trimmed, page: safePage, limit }),
    ['catalog-page', normalizedTab, trimmed || '_none_', String(safePage), String(limit)],
    DEFAULT_REVALIDATE_SECONDS
  );

  return cachedFetcher();
}

export async function getSeasonalAnime(page = 1, limit = 24) {
  const res = await getCatalogPage({ tab: 'seasonal', page, limit });
  return res.items;
}

export async function getTopAnime(page = 1, limit = 24) {
  const res = await getCatalogPage({ tab: 'top', page, limit });
  return res.items;
}

export async function searchAnime(query, page = 1, limit = 24) {
  const trimmed = String(query ?? '').trim();
  if (!trimmed) return [];
  const res = await getCatalogPage({ query: trimmed, page, limit });
  return res.items;
}

async function fetchAnimeDetailsWithEpisodesUncached(malId) {
  try {
    const data = await fetchAniList(
      `query ($idMal: Int) {
        Media(idMal: $idMal, type: ANIME) {
          id
          idMal
          title { english romaji native }
          description(asHtml: false)
          bannerImage
          coverImage { extraLarge large }
          trailer { id site }
          status
          episodes
          averageScore
          seasonYear
          nextAiringEpisode { episode }
          streamingEpisodes { title }
          genres
          isAdult
        }
      }`,
      { idMal: malId }
    );
    if (data?.Media) {
      return {
        anime: mapAniListMediaToSchema(data.Media),
        episodes: buildEpisodesFromAniListMedia(malId, data.Media),
      };
    }
  } catch {
    // fall through to Jikan
  }

  const [animeJson, epJson] = await Promise.all([
    fetchJikan(`/anime/${malId}/full`).catch(() => null),
    fetchJikan(`/anime/${malId}/episodes?page=1`, { timeout: 3000 }).catch(() => null),
  ]);

  if (!animeJson?.data) return { anime: null, episodes: [] };

  return {
    anime: mapJikanAnimeToSchema(animeJson.data),
    episodes: (epJson?.data ?? []).map((ep) => mapJikanEpisodeToSchema(malId, ep)),
  };
}

/**
 * Fetches full anime details AND episodes in a single cached roundtrip for fast page transitions.
 */
export async function getAnimeDetailsWithEpisodes(id) {
  const malId = Number(id);
  if (!Number.isFinite(malId) || malId <= 0) return { anime: null, episodes: [] };

  const cachedFetcher = withCache(
    () => fetchAnimeDetailsWithEpisodesUncached(malId),
    ['anime-details-full', String(malId)],
    DEFAULT_REVALIDATE_SECONDS
  );

  return cachedFetcher();
}

export async function getAnimeById(id) {
  const { anime } = await getAnimeDetailsWithEpisodes(id);
  return anime;
}

export async function getAnimeEpisodes(id, page = 1) {
  const malId = Number(id);
  if (!Number.isFinite(malId) || malId <= 0) return [];
  if (page === 1) {
    const { episodes } = await getAnimeDetailsWithEpisodes(malId);
    return episodes;
  }
  try {
    const json = await fetchJikan(`/anime/${malId}/episodes?page=${page}`, { timeout: 3000 });
    return (json?.data ?? []).map((ep) => mapJikanEpisodeToSchema(malId, ep));
  } catch {
    return [];
  }
}
