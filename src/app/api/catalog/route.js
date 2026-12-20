import { NextResponse } from 'next/server';
import { getCatalogPage } from '@/lib/jikan';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const tab = searchParams.get('tab') === 'top' ? 'top' : 'seasonal';
  const query = (searchParams.get('q') || '').trim();
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const limit = Math.min(50, Math.max(1, Number(searchParams.get('limit')) || 24));

  try {
    const result = await getCatalogPage({ tab, query, page, limit });
    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Failed to fetch catalog page', items: [], hasNextPage: false },
      { status: 500 }
    );
  }
}
