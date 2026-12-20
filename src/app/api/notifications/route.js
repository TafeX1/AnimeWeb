import { NextResponse } from 'next/server';
import { getAuthenticatedUser, getSupabaseAdmin } from '@/lib/supabase/server';

const ALLOWED_TYPES = new Set(['new_episode', 'comment_reply', 'moderation_update']);

export async function POST(request) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = getSupabaseAdmin();
  if (!admin) {
    return NextResponse.json({ created: false, reason: 'Service role missing' }, { status: 200 });
  }

  try {
    const body = await request.json();
    const { user_id, type, anime_id = null, episode_number = null } = body ?? {};

    if (!user_id || !ALLOWED_TYPES.has(type)) {
      return NextResponse.json({ error: 'Invalid notification payload' }, { status: 400 });
    }

    // Avoid self-notification on comment replies
    if (type === 'comment_reply' && user_id === user.id) {
      return NextResponse.json({ created: false, skipped: 'self_reply' });
    }

    // Only mods/admins/owner can emit moderation_update notifications for other users
    if (type === 'moderation_update') {
      const { data: actorProfile } = await admin
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single();

      if (!actorProfile || !['mod', 'admin', 'owner'].includes(actorProfile.role)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    const { error } = await admin.from('notifications').insert({
      user_id,
      type,
      anime_id: anime_id ? Number(anime_id) : null,
      episode_number: episode_number !== null && episode_number !== undefined ? Number(episode_number) : null,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ created: true });
  } catch (err) {
    return NextResponse.json({ error: err?.message || 'Failed to create notification' }, { status: 500 });
  }
}
