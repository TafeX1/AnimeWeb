import { notFound } from 'next/navigation';
import { getAnimeDetailsWithEpisodes } from '@/lib/jikan';
import AnimeDetailsClient from '@/components/AnimeDetailsClient';

export default async function AnimeDetailsPage({ params }) {
  const { id } = await params;

  const { anime, episodes } = await getAnimeDetailsWithEpisodes(id).catch(() => ({
    anime: null,
    episodes: [],
  }));

  if (!anime) {
    notFound();
  }

  return <AnimeDetailsClient anime={anime} episodes={episodes} />;
}
