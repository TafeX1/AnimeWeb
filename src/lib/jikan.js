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

/**
 * Fetches from Jikan v4 with Next.js caching and polite 429 rate-limit retry.
 */
async function fetchJikan(endpoint, { revalidate = DEFAULT_REVALIDATE_SECONDS, retries = 2 } = {}) {
  const url = `${JIKAN_BASE_URL}${endpoint}`;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      next: { revalidate },
    });

    if (res.status === 429 && attempt < retries) {
      const retryAfter = Number(res.headers.get('retry-after')) || 1;
      await delay(Math.min(retryAfter * 1000, 3000));
      continue;
    }

    if (!res.ok) {
      throw new Error(`Jikan API error (${res.status}) for ${endpoint}`);
    }

    return res.json();
  }

  throw new Error(`Jikan API rate-limit exceeded for ${endpoint}`);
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

export async function getSeasonalAnime(page = 1, limit = 24) {
  const json = await fetchJikan(`/seasons/now?page=${page}&limit=${limit}`);
  return (json?.data ?? []).map(mapJikanAnimeToSchema);
}

export async function getTopAnime(page = 1, limit = 24) {
  const json = await fetchJikan(`/top/anime?page=${page}&limit=${limit}`);
  return (json?.data ?? []).map(mapJikanAnimeToSchema);
}

export async function searchAnime(query, page = 1, limit = 24) {
  const q = encodeURIComponent(String(query ?? '').trim());
  if (!q) return [];
  const json = await fetchJikan(`/anime?q=${q}&page=${page}&limit=${limit}&sfw=true`);
  return (json?.data ?? []).map(mapJikanAnimeToSchema);
}

export async function getAnimeById(id) {
  const malId = Number(id);
  if (!Number.isFinite(malId) || malId <= 0) return null;
  const json = await fetchJikan(`/anime/${malId}/full`);
  return json?.data ? mapJikanAnimeToSchema(json.data) : null;
}

export async function getAnimeEpisodes(id, page = 1) {
  const malId = Number(id);
  if (!Number.isFinite(malId) || malId <= 0) return [];
  const json = await fetchJikan(`/anime/${malId}/episodes?page=${page}`);
  return (json?.data ?? []).map((ep) => mapJikanEpisodeToSchema(malId, ep));
}
