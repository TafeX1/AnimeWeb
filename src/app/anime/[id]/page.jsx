import { notFound } from 'next/navigation';
import { getAnimeById, getAnimeEpisodes } from '@/lib/jikan';
import AnimeDetailsClient from '@/components/AnimeDetailsClient';

export default async function AnimeDetailsPage({ params }) {
  const { id } = await params;

  const [anime, episodes] = await Promise.all([
    getAnimeById(id).catch(() => null),
    getAnimeEpisodes(id, 1).catch(() => []),
  ]);

  if (!anime) {
    notFound();
  }

  return <AnimeDetailsClient anime={anime} episodes={episodes} />;
}
