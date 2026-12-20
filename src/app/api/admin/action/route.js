import { NextResponse } from 'next/server';
import { getAuthenticatedUser, getSupabaseAdmin } from '@/lib/supabase/server';

export async function POST(request) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = getSupabaseAdmin();
  if (!admin) {
    return NextResponse.json(
      { error: 'SUPABASE_SERVICE_ROLE_KEY is required for admin moderation actions.' },
      { status: 503 }
    );
  }

  const { data: actorProfile } = await admin
    .from('profiles')
    .select('id, role')
    .eq('id', user.id)
    .single();

  if (!actorProfile || !['mod', 'admin', 'owner'].includes(actorProfile.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const { action } = body ?? {};

    if (action === 'issue_strike') {
      const { targetUserId, reason, snippet = null, banThreshold = 3 } = body;
      if (!targetUserId) {
        return NextResponse.json({ error: 'targetUserId is required' }, { status: 400 });
      }

      const { data: target, error: fetchErr } = await admin
        .from('profiles')
        .select('id, strikes_count, role')
        .eq('id', targetUserId)
        .single();

      if (fetchErr || !target) {
        return NextResponse.json({ error: 'Target profile not found' }, { status: 404 });
      }

      if (target.role === 'owner') {
        return NextResponse.json({ error: 'Cannot strike owner' }, { status: 403 });
      }

      const nextStrikes = (target.strikes_count ?? 0) + 1;
      const shouldBan = nextStrikes >= banThreshold;

      const { error: updateErr } = await admin
        .from('profiles')
        .update({ strikes_count: nextStrikes, is_banned: shouldBan })
        .eq('id', targetUserId);

      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 500 });
      }

      await admin.from('moderation_logs').insert({
        event_type: 'user_strike',
        actor_id: user.id,
        target_user_id: targetUserId,
        snippet,
        reason: reason || `Strike #${nextStrikes}${shouldBan ? ' (Auto-banned)' : ''}`,
      });

      await admin.from('notifications').insert({
        user_id: targetUserId,
        type: 'moderation_update',
      });

      return NextResponse.json({ ok: true, strikes_count: nextStrikes, is_banned: shouldBan });
    }

    if (action === 'assign_role') {
      if (actorProfile.role !== 'owner') {
        return NextResponse.json({ error: 'Only owner can assign roles' }, { status: 403 });
      }

      const { targetUserId, nextRole } = body;
      if (!targetUserId || !['user', 'mod', 'admin'].includes(nextRole)) {
        return NextResponse.json({ error: 'Invalid targetUserId or nextRole' }, { status: 400 });
      }

      const { error: roleErr } = await admin
        .from('profiles')
        .update({ role: nextRole })
        .eq('id', targetUserId);

      if (roleErr) {
        return NextResponse.json({ error: roleErr.message }, { status: 500 });
      }

      await admin.from('moderation_logs').insert({
        event_type: 'mod_assigned',
        actor_id: user.id,
        target_user_id: targetUserId,
        reason: `Role updated to ${nextRole}`,
      });

      return NextResponse.json({ ok: true, role: nextRole });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: err?.message || 'Admin action failed' }, { status: 500 });
  }
}
