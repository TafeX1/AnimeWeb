import { getCatalogPage } from '@/lib/jikan';
import AnimeCatalogClient from '@/components/AnimeCatalogClient';

export const dynamic = 'force-dynamic';

export default async function HomePage({ searchParams }) {
  const resolved = await searchParams;
  const query = typeof resolved?.q === 'string' ? resolved.q.trim() : '';
  const activeTab = resolved?.tab === 'top' ? 'top' : 'seasonal';

  let catalog = { items: [], hasNextPage: false, currentPage: 1 };
  let spotlightItems = [];
  let fetchError = '';

  try {
    if (query) {
      catalog = await getCatalogPage({ query, page: 1, limit: 24 });
    } else if (activeTab === 'top') {
      const [topRes, seasonalRes] = await Promise.all([
        getCatalogPage({ tab: 'top', page: 1, limit: 24 }),
        getCatalogPage({ tab: 'seasonal', page: 1, limit: 6 }).catch(() => ({ items: [] })),
      ]);
      catalog = topRes;
      spotlightItems = seasonalRes.items.slice(0, 6);
    } else {
      catalog = await getCatalogPage({ tab: 'seasonal', page: 1, limit: 24 });
      spotlightItems = catalog.items.slice(0, 6);
    }
  } catch (err) {
    fetchError = err?.message || 'Unable to load anime catalog right now.';
  }

  return (
    <AnimeCatalogClient
      items={catalog.items}
      hasNextPage={catalog.hasNextPage}
      spotlightItems={spotlightItems}
      activeTab={activeTab}
      initialQuery={query}
      fetchError={fetchError}
    />
  );
}
