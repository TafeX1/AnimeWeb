'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase/client';
import { checkContent } from '@/lib/moderation';
import { useApp } from './AppProviders';
import SignInGate from './SignInGate';
import ModerationFeedback from './ModerationFeedback';
import ReportModal from './ReportModal';

export default function LiveChatRoom({ animeId, onEnsureSynced }) {
  const { user, profile, authLoading, lang, t } = useApp();
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [blockState, setBlockState] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);
  const [notice, setNotice] = useState('');

  const listRef = useRef(null);
  const isMountedRef = useRef(true);

  const loadMessages = useCallback(async () => {
    if (!user?.id || !animeId) return;

    const { data, error } = await supabase
      .from('live_chat_messages')
      .select('id, anime_id, author_id, body, is_deleted, created_at, profiles:author_id(username, display_name, avatar_url)')
      .eq('anime_id', animeId)
      .eq('is_deleted', false)
      .order('created_at', { ascending: false })
      .limit(50);

    if (!error && isMountedRef.current && data) {
      setMessages(data.slice().reverse());
    }
  }, [animeId, user?.id]);

  useEffect(() => {
    isMountedRef.current = true;
    loadMessages();

    if (!user?.id || !animeId) return () => { isMountedRef.current = false; };

    const channel = supabase
      .channel(`live_chat:${animeId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'live_chat_messages',
          filter: `anime_id=eq.${animeId}`,
        },
        () => {
          loadMessages();
        }
      )
      .subscribe();

    return () => {
      isMountedRef.current = false;
      supabase.removeChannel(channel);
    };
  }, [animeId, loadMessages, user?.id]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  if (authLoading) {
    return <div className="surface-card muted-text">...</div>;
  }

  if (!user) {
    return (
      <section className="surface-card stack-sm">
        <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>{t('liveChatTitle')}</h2>
        <SignInGate messageKey="signInRequiredChat" />
      </section>
    );
  }

  const isStaff = profile && ['mod', 'admin', 'owner'].includes(profile.role);

  const handleSend = async (e) => {
    e.preventDefault();
    if (profile?.is_banned) {
      setNotice(t('bannedNotice'));
      return;
    }

    const check = checkContent(draft, { actorId: user.id, lang });
    if (check.blocked) {
      setBlockState({ result: check, text: draft });
      if (check.moderationLogPayload) {
        await supabase.from('moderation_logs').insert(check.moderationLogPayload);
      }
      return;
    }

    setSending(true);
    setBlockState(null);
    setNotice('');

    await onEnsureSynced?.();

    const { error } = await supabase.from('live_chat_messages').insert({
      anime_id: animeId,
      author_id: user.id,
      body: draft.trim(),
    });

    if (!isMountedRef.current) return;

    if (error) {
      setNotice(error.message);
    } else {
      setDraft('');
      await loadMessages();
    }
    setSending(false);
  };

  const handleDelete = async (msg) => {
    await supabase
      .from('live_chat_messages')
      .update({ is_deleted: true })
      .eq('id', msg.id);

    if (isStaff && msg.author_id !== user.id) {
      await supabase.from('moderation_logs').insert({
        event_type: 'live_msg_removed',
        actor_id: user.id,
        target_user_id: msg.author_id,
        snippet: msg.body.slice(0, 180),
        reason: 'Removed by moderator from live chat',
      });
    }

    await loadMessages();
  };

  return (
    <section className="surface-card live-chat-panel stack-sm">
      <div className="row-between">
        <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>{t('liveChatTitle')}</h2>
        <span className="badge badge-airing">Realtime</span>
      </div>

      {notice && <div className="alert-box alert-info">{notice}</div>}

      <ModerationFeedback
        blockResult={blockState?.result}
        originalText={blockState?.text}
        onClose={() => setBlockState(null)}
      />

      <div ref={listRef} className="live-chat-messages">
        {messages.length === 0 ? (
          <p className="muted-text">
            {lang === 'ar' ? 'لا توجد رسائل بعد في الشات المباشر.' : 'No live messages yet.'}
          </p>
        ) : (
          messages.map((msg) => {
            const name = msg.profiles?.display_name || msg.profiles?.username || 'Member';
            return (
              <div key={msg.id} className="live-chat-msg stack-sm">
                <div className="row-between">
                  <div className="row-wrap">
                    {msg.profiles?.username ? (
                      <Link href={`/profile/${msg.profiles.username}`} style={{ fontWeight: 700, fontSize: 'var(--text-xs)' }}>
                        {name}
                      </Link>
                    ) : (
                      <strong style={{ fontSize: 'var(--text-xs)' }}>{name}</strong>
                    )}
                  </div>
                  <div className="row-wrap">
                    {msg.author_id !== user.id && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          setReportTarget({
                            targetType: 'live_message',
                            targetId: msg.id,
                            reportedUserId: msg.author_id,
                            snippet: msg.body,
                          })
                        }
                      >
                        {t('report')}
                      </button>
                    )}
                    {(msg.author_id === user.id || isStaff) && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => handleDelete(msg)}
                      >
                        {t('delete')}
                      </button>
                    )}
                  </div>
                </div>
                <div style={{ whiteSpace: 'pre-wrap' }}>{msg.body}</div>
              </div>
            );
          })
        )}
      </div>

      <form onSubmit={handleSend} className="row-wrap">
        <input
          type="text"
          className="field-input"
          style={{ flex: '1 1 12rem' }}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t('liveChatPlaceholder')}
          disabled={profile?.is_banned}
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={sending || profile?.is_banned}
        >
          {t('send')}
        </button>
      </form>

      <ReportModal
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onReported={() => setNotice(t('reportSent'))}
      />
    </section>
  );
}
