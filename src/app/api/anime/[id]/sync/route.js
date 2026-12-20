import { NextResponse } from 'next/server';
import { getAnimeById, getAnimeEpisodes } from '@/lib/jikan';
import { getSupabaseAdmin } from '@/lib/supabase/server';

export async function POST(_request, context) {
  const { id } = await context.params;
  const malId = Number(id);

  if (!Number.isFinite(malId) || malId <= 0) {
    return NextResponse.json({ error: 'Invalid anime ID' }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  if (!admin) {
    return NextResponse.json(
      { synced: false, reason: 'SUPABASE_SERVICE_ROLE_KEY is not configured' },
      { status: 200 }
    );
  }

  try {
    const [anime, episodes] = await Promise.all([
      getAnimeById(malId),
      getAnimeEpisodes(malId, 1),
    ]);

    if (!anime) {
      return NextResponse.json({ error: 'Anime not found on Jikan' }, { status: 404 });
    }

    const airedCount =
      anime.status === 'finished' && anime.total_episodes
        ? anime.total_episodes
        : episodes.length;

    const animePayload = {
      ...anime,
      aired_episodes: Math.max(anime.aired_episodes || 0, airedCount),
    };

    const { error: animeError } = await admin
      .from('anime')
      .upsert(animePayload, { onConflict: 'id' });

    if (animeError) {
      return NextResponse.json({ error: animeError.message }, { status: 500 });
    }

    if (episodes.length > 0) {
      const { error: epError } = await admin
        .from('episodes')
        .upsert(episodes, { onConflict: 'anime_id,episode_number' });

      if (epError) {
        return NextResponse.json({ error: epError.message }, { status: 500 });
      }
    }

    return NextResponse.json({ synced: true, anime: animePayload, episodesCount: episodes.length });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Failed to sync anime metadata' },
      { status: 500 }
    );
  }
}
