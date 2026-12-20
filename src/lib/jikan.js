/**
 * Jikan API v4 Client & Schema Mapper
 * Maps Jikan responses strictly to `public.anime` and `public.episodes` columns
 * defined in `supabase/schema.sql`.
 */

const JIKAN_BASE_URL = 'https://api.jikan.moe/v4';
const DEFAULT_REVALIDATE_SECONDS = 3600;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
 * Maps a raw Jikan anime object strictly to `public.anime` columns in `supabase/schema.sql`.
 */
export function mapJikanAnimeToSchema(raw) {
  const status = mapJikanStatus(raw?.status);
  const totalEpisodes = typeof raw?.episodes === 'number' ? raw.episodes : null;
  const airedEpisodes =
    status === 'finished' && totalEpisodes !== null
      ? totalEpisodes
      : typeof raw?.aired?.prop?.from?.year === 'number' && status === 'upcoming'
        ? 0
        : 0;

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
    trailer_youtube_id: extractYoutubeId(raw?.trailer),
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

const ANILIST_URL = 'https://graphql.anilist.co';

function mapAniListMediaToSchema(media) {
  const statusMap = {
    RELEASING: 'airing',
    FINISHED: 'finished',
    NOT_YET_RELEASED: 'upcoming',
  };
  const status = statusMap[media?.status] || 'finished';
  const totalEpisodes = typeof media?.episodes === 'number' ? media.episodes : null;

  return {
    id: Number(media.idMal || media.id),
    title_en: media?.title?.english || media?.title?.romaji || 'Untitled Anime',
    title_jp: media?.title?.native || null,
    title_romaji: media?.title?.romaji || null,
    synopsis: media?.description ? String(media.description).replace(/<[^>]+>/g, '') : null,
    poster_url: media?.coverImage?.extraLarge || media?.coverImage?.large || null,
    trailer_youtube_id: media?.trailer?.site === 'youtube' ? media.trailer.id : null,
    status,
    total_episodes: totalEpisodes,
    aired_episodes: status === 'finished' && totalEpisodes ? totalEpisodes : 0,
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
      media(type: ANIME, isAdult: false, sort: $sort, search: $search, status: $status) {
        id
        idMal
        title { english romaji native }
        description(asHtml: false)
        coverImage { extraLarge large }
        trailer { id site }
        status
        episodes
        genres
        isAdult
      }
    }
  }
`;

function mapAniListList(data) {
  return (data?.Page?.media ?? []).filter((m) => m.idMal).map(mapAniListMediaToSchema);
}

export async function getSeasonalAnime(page = 1, limit = 24) {
  // AniList is queried first because Jikan is rate-limited/blocked on many hosts.
  try {
    const data = await fetchAniList(ANILIST_LIST_QUERY, {
      page,
      perPage: limit,
      sort: ['POPULARITY_DESC'],
      status: 'RELEASING',
    });
    const items = mapAniListList(data);
    if (items.length > 0) return items;
  } catch {
    // fall through to Jikan
  }
  const json = await fetchJikan(`/seasons/now?page=${page}&limit=${limit}`);
  return (json?.data ?? []).map(mapJikanAnimeToSchema);
}

export async function getTopAnime(page = 1, limit = 24) {
  try {
    const data = await fetchAniList(ANILIST_LIST_QUERY, {
      page,
      perPage: limit,
      sort: ['SCORE_DESC'],
    });
    const items = mapAniListList(data);
    if (items.length > 0) return items;
  } catch {
    // fall through to Jikan
  }
  const json = await fetchJikan(`/top/anime?page=${page}&limit=${limit}`);
  return (json?.data ?? []).map(mapJikanAnimeToSchema);
}

export async function searchAnime(query, page = 1, limit = 24) {
  const trimmed = String(query ?? '').trim();
  if (!trimmed) return [];
  try {
    const data = await fetchAniList(ANILIST_LIST_QUERY, {
      page,
      perPage: limit,
      search: trimmed,
      sort: ['SEARCH_MATCH'],
    });
    const items = mapAniListList(data);
    if (items.length > 0) return items;
  } catch {
    // fall through to Jikan
  }
  const q = encodeURIComponent(trimmed);
  const json = await fetchJikan(`/anime?q=${q}&page=${page}&limit=${limit}&sfw=true`);
  return (json?.data ?? []).map(mapJikanAnimeToSchema);
}

export async function getAnimeById(id) {
  const malId = Number(id);
  if (!Number.isFinite(malId) || malId <= 0) return null;
  try {
    const data = await fetchAniList(
      `query ($idMal: Int) {
        Media(idMal: $idMal, type: ANIME) {
          id idMal title { english romaji native } description(asHtml: false)
          coverImage { extraLarge large } trailer { id site } status episodes genres isAdult
        }
      }`,
      { idMal: malId }
    );
    if (data?.Media) return mapAniListMediaToSchema(data.Media);
  } catch {
    // fall through to Jikan
  }
  const json = await fetchJikan(`/anime/${malId}/full`);
  return json?.data ? mapJikanAnimeToSchema(json.data) : null;
}

async function fetchAniListEpisodes(malId) {
  const data = await fetchAniList(
    `query ($idMal: Int) {
      Media(idMal: $idMal, type: ANIME) {
        episodes
        streamingEpisodes { title }
      }
    }`,
    { idMal: malId }
  );
  const media = data?.Media;
  const total = typeof media?.episodes === 'number' ? media.episodes : 0;
  const titles = (media?.streamingEpisodes ?? [])
    .map((ep) => ep?.title)
    .filter(Boolean);
  const count = Math.min(Math.max(total, titles.length), 100);
  if (count <= 0) return [];
  return Array.from({ length: count }, (_, index) => ({
    anime_id: malId,
    episode_number: index + 1,
    title: titles[index] || null,
    aired_at: null,
  }));
}

export async function getAnimeEpisodes(id, page = 1) {
  const malId = Number(id);
  if (!Number.isFinite(malId) || malId <= 0) return [];
  try {
    const json = await fetchJikan(`/anime/${malId}/episodes?page=${page}`, { timeout: 2500 });
    const mapped = (json?.data ?? []).map((ep) => mapJikanEpisodeToSchema(malId, ep));
    if (mapped.length > 0) return mapped;
  } catch {
    // fall through to AniList episode fallback
  }
  if (page > 1) return [];
  try {
    return await fetchAniListEpisodes(malId);
  } catch {
    return [];
  }
}
