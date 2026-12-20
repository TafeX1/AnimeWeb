import { getSeasonalAnime, getTopAnime, searchAnime } from '@/lib/jikan';
import AnimeCatalogClient from '@/components/AnimeCatalogClient';

export const dynamic = 'force-dynamic';

export default async function HomePage({ searchParams }) {
  const resolved = await searchParams;
  const query = typeof resolved?.q === 'string' ? resolved.q.trim() : '';
  const activeTab = resolved?.tab === 'top' ? 'top' : 'seasonal';

  let items = [];
  let fetchError = '';

  try {
    if (query) {
      items = await searchAnime(query);
    } else if (activeTab === 'top') {
      items = await getTopAnime();
    } else {
      items = await getSeasonalAnime();
    }
  } catch (err) {
    fetchError = err?.message || 'Unable to load anime catalog right now.';
  }

  return (
    <AnimeCatalogClient
      items={items}
      activeTab={activeTab}
      initialQuery={query}
      fetchError={fetchError}
    />
  );
}
