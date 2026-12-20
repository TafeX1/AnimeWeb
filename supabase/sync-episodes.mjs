/**
 * Weekly / Scheduled Episode Sync Script (GitHub Actions Cron Ready)
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node supabase/sync-episodes.mjs
 *
 * Checks all `airing` rows in `public.anime`, fetches latest episode data from Jikan v4,
 * updates `public.anime.aired_episodes` + upserts `public.episodes`, and creates
 * `new_episode` rows in `public.notifications` for users with `notify_new_episodes = true`.
 */

import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const JIKAN_BASE = 'https://api.jikan.moe/v4';

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Missing SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) or SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchJikanJson(path) {
  const res = await fetch(`${JIKAN_BASE}${path}`, {
    headers: { Accept: 'application/json' },
  });
  if (res.status === 429) {
    await sleep(2500);
    const retry = await fetch(`${JIKAN_BASE}${path}`, {
      headers: { Accept: 'application/json' },
    });
    if (!retry.ok) throw new Error(`Jikan error ${retry.status} on ${path}`);
    return retry.json();
  }
  if (!res.ok) throw new Error(`Jikan error ${res.status} on ${path}`);
  return res.json();
}

async function syncAiringAnime() {
  const { data: airingList, error } = await supabase
    .from('anime')
    .select('id, title_en, aired_episodes, total_episodes, status')
    .eq('status', 'airing');

  if (error) {
    throw new Error(`Failed to load airing anime: ${error.message}`);
  }

  console.log(`Found ${airingList?.length ?? 0} airing anime to check.`);

  for (const anime of airingList ?? []) {
    try {
      await sleep(1100); // Respect Jikan rate limits
      const detailsJson = await fetchJikanJson(`/anime/${anime.id}`);
      await sleep(1100);
      const episodesJson = await fetchJikanJson(`/anime/${anime.id}/episodes?page=1`);

      const rawAnime = detailsJson?.data;
      const rawEpisodes = episodesJson?.data ?? [];

      const mappedEpisodes = rawEpisodes.map((ep) => ({
        anime_id: anime.id,
        episode_number: Number(ep.mal_id),
        title: ep.title || ep.title_romanji || ep.title_japanese || null,
        aired_at: ep.aired || null,
      }));

      if (mappedEpisodes.length > 0) {
        const { error: epErr } = await supabase
          .from('episodes')
          .upsert(mappedEpisodes, { onConflict: 'anime_id,episode_number' });
        if (epErr) {
          console.error(`Episode upsert error for anime ${anime.id}:`, epErr.message);
        }
      }

      const highestEpisode = mappedEpisodes.reduce(
        (max, ep) => Math.max(max, ep.episode_number),
        anime.aired_episodes ?? 0
      );

      const rawStatus = String(rawAnime?.status ?? '').toLowerCase();
      const nextStatus = rawStatus.includes('finished') ? 'finished' : 'airing';

      await supabase
        .from('anime')
        .update({
          aired_episodes: highestEpisode,
          total_episodes: rawAnime?.episodes ?? anime.total_episodes,
          status: nextStatus,
          last_synced_at: new Date().toISOString(),
        })
        .eq('id', anime.id);

      if (highestEpisode > (anime.aired_episodes ?? 0)) {
        const { data: subscribers } = await supabase
          .from('user_anime_lists')
          .select('user_id')
          .eq('anime_id', anime.id)
          .eq('notify_new_episodes', true);

        const notifications = (subscribers ?? []).map((sub) => ({
          user_id: sub.user_id,
          type: 'new_episode',
          anime_id: anime.id,
          episode_number: highestEpisode,
        }));

        if (notifications.length > 0) {
          const { error: notifErr } = await supabase.from('notifications').insert(notifications);
          if (notifErr) {
            console.error(`Notification insert error for anime ${anime.id}:`, notifErr.message);
          } else {
            console.log(
              `Sent ${notifications.length} new_episode notifications for ${anime.title_en} (Ep ${highestEpisode}).`
            );
          }
        }
      }
    } catch (err) {
      console.error(`Error syncing anime ${anime.id}:`, err.message);
    }
  }

  console.log('Episode sync completed.');
}

syncAiringAnime().catch((err) => {
  console.error(err);
  process.exit(1);
});
