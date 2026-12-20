'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase/client';
import { checkContent } from '@/lib/moderation';
import { useApp } from './AppProviders';
import SignInGate from './SignInGate';
import ModerationFeedback from './ModerationFeedback';
import ReportModal from './ReportModal';

export default function CommentsThread({ animeId, episodeNumber = null, onEnsureSynced }) {
  const { user, session, profile, authLoading, lang, t } = useApp();
  const [comments, setComments] = useState([]);
  const [votesMap, setVotesMap] = useState({});
  const [revealedSpoilers, setRevealedSpoilers] = useState({});
  const [loading, setLoading] = useState(false);

  const [body, setBody] = useState('');
  const [hasSpoiler, setHasSpoiler] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [replyBody, setReplyBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [blockState, setBlockState] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);
  const [notice, setNotice] = useState('');

  const isMountedRef = useRef(true);

  const loadComments = useCallback(async () => {
    if (!user?.id || !animeId) return;
    setLoading(true);

    let query = supabase
      .from('comments')
      .select(
        'id, anime_id, episode_number, author_id, parent_id, body, has_spoiler, moderation_status, created_at, profiles:author_id(username, display_name, avatar_url, role)'
      )
      .eq('anime_id', animeId)
      .order('created_at', { ascending: false });

    if (episodeNumber === null) {
      query = query.is('episode_number', null);
    } else {
      query = query.eq('episode_number', episodeNumber);
    }

    const { data, error } = await query;
    if (!isMountedRef.current) return;

    if (!error && data) {
      setComments(data);
      const ids = data.map((c) => c.id);
      if (ids.length > 0) {
        const { data: votes } = await supabase
          .from('comment_votes')
          .select('comment_id, user_id, value')
          .in('comment_id', ids);

        if (isMountedRef.current && votes) {
          const nextMap = {};
          for (const v of votes) {
            if (!nextMap[v.comment_id]) {
              nextMap[v.comment_id] = { score: 0, myVote: 0 };
            }
            nextMap[v.comment_id].score += v.value;
            if (v.user_id === user.id) {
              nextMap[v.comment_id].myVote = v.value;
            }
          }
          setVotesMap(nextMap);
        }
      } else {
        setVotesMap({});
      }
    }

    setLoading(false);
  }, [animeId, episodeNumber, user?.id]);

  useEffect(() => {
    isMountedRef.current = true;
    loadComments();
    return () => {
      isMountedRef.current = false;
    };
  }, [loadComments]);

  if (authLoading) {
    return <div className="surface-card muted-text">...</div>;
  }

  if (!user) {
    return (
      <section className="surface-card stack-sm">
        <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>{t('commentsTitle')}</h2>
        <SignInGate messageKey="signInRequiredComments" />
      </section>
    );
  }

  const isStaff = profile && ['mod', 'admin', 'owner'].includes(profile.role);

  const submitComment = async ({ text, parentComment = null, spoiler = false, onSuccess }) => {
    if (profile?.is_banned) {
      setNotice(t('bannedNotice'));
      return;
    }

    const check = checkContent(text, { actorId: user.id, lang });
    if (check.blocked) {
      setBlockState({ result: check, text });
      if (check.moderationLogPayload) {
        await supabase.from('moderation_logs').insert(check.moderationLogPayload);
      }
      return;
    }

    setSubmitting(true);
    setBlockState(null);
    setNotice('');

    await onEnsureSynced?.();

    const { error } = await supabase.from('comments').insert({
      anime_id: animeId,
      episode_number: episodeNumber,
      author_id: user.id,
      parent_id: parentComment?.id ?? null,
      body: text.trim(),
      has_spoiler: Boolean(spoiler),
    });

    if (!isMountedRef.current) return;

    if (error) {
      setNotice(error.message);
      setSubmitting(false);
      return;
    }

    // Notify parent comment author if replying to someone else
    if (parentComment?.author_id && parentComment.author_id !== user.id && session?.access_token) {
      fetch('/api/notifications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          user_id: parentComment.author_id,
          type: 'comment_reply',
          anime_id: animeId,
          episode_number: episodeNumber,
        }),
      }).catch(() => {});
    }

    onSuccess?.();
    await loadComments();
    if (isMountedRef.current) setSubmitting(false);
  };

  const handleVote = async (commentId, value) => {
    const currentVote = votesMap[commentId]?.myVote ?? 0;

    if (currentVote === value) {
      await supabase
        .from('comment_votes')
        .delete()
        .eq('user_id', user.id)
        .eq('comment_id', commentId);
    } else {
      await supabase.from('comment_votes').upsert(
        {
          user_id: user.id,
          comment_id: commentId,
          value,
        },
        { onConflict: 'user_id,comment_id' }
      );
    }

    await loadComments();
  };

  const handleDelete = async (comment) => {
    if (comment.author_id === user.id) {
      await supabase.from('comments').delete().eq('id', comment.id);
    } else if (isStaff) {
      await supabase
        .from('comments')
        .update({ moderation_status: 'removed' })
        .eq('id', comment.id);

      await supabase.from('moderation_logs').insert({
        event_type: 'comment_removed',
        actor_id: user.id,
        target_user_id: comment.author_id,
        snippet: comment.body.slice(0, 180),
        reason: 'Removed by moderator from thread',
      });
    }
    await loadComments();
  };

  const rootComments = comments.filter((c) => !c.parent_id);
  const repliesByParent = comments.reduce((acc, item) => {
    if (item.parent_id) {
      if (!acc[item.parent_id]) acc[item.parent_id] = [];
      acc[item.parent_id].push(item);
    }
    return acc;
  }, {});

  const renderComment = (comment, depth = 0) => {
    const voteInfo = votesMap[comment.id] ?? { score: 0, myVote: 0 };
    const isRevealed = Boolean(revealedSpoilers[comment.id]);
    const isBlurred = comment.has_spoiler && !isRevealed;
    const authorName = comment.profiles?.display_name || comment.profiles?.username || 'Member';
    const childReplies = (repliesByParent[comment.id] ?? []).slice().reverse();

    return (
      <div key={comment.id} className="stack-sm">
        <article className="comment-item">
          <div className="row-between">
            <div className="row-wrap">
              {comment.profiles?.avatar_url && (
                <img
                  src={comment.profiles.avatar_url}
                  alt={authorName}
                  className="avatar-img avatar-sm"
                />
              )}
              {comment.profiles?.username ? (
                <Link href={`/profile/${comment.profiles.username}`} style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                  {authorName}
                </Link>
              ) : (
                <strong style={{ fontSize: 'var(--text-sm)' }}>{authorName}</strong>
              )}
              {comment.has_spoiler && <span className="badge badge-warning">Spoiler</span>}
              {comment.moderation_status !== 'approved' && (
                <span className="badge badge-danger">{comment.moderation_status}</span>
              )}
            </div>
            <span className="muted-text" style={{ fontSize: 'var(--text-xs)' }}>
              {new Date(comment.created_at).toLocaleString()}
            </span>
          </div>

          {comment.has_spoiler && (
            <div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  setRevealedSpoilers((prev) => ({
                    ...prev,
                    [comment.id]: !prev[comment.id],
                  }))
                }
              >
                {isRevealed ? t('hideSpoiler') : t('revealSpoiler')}
              </button>
            </div>
          )}

          <p className={`comment-body ${isBlurred ? 'spoiler-blur' : ''}`}>
            {comment.body}
          </p>

          <div className="row-wrap">
            <button
              type="button"
              className={`btn btn-sm ${voteInfo.myVote === 1 ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => handleVote(comment.id, 1)}
            >
              ▲
            </button>
            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 700 }}>{voteInfo.score}</span>
            <button
              type="button"
              className={`btn btn-sm ${voteInfo.myVote === -1 ? 'btn-danger' : 'btn-ghost'}`}
              onClick={() => handleVote(comment.id, -1)}
            >
              ▼
            </button>

            {depth < 2 && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setReplyTo(comment);
                  setReplyBody('');
                }}
              >
                {t('reply')}
              </button>
            )}

            {comment.author_id !== user.id && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  setReportTarget({
                    targetType: 'comment',
                    targetId: comment.id,
                    reportedUserId: comment.author_id,
                    snippet: comment.body,
                  })
                }
              >
                {t('report')}
              </button>
            )}

            {(comment.author_id === user.id || isStaff) && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => handleDelete(comment)}
              >
                {t('delete')}
              </button>
            )}
          </div>

          {replyTo?.id === comment.id && (
            <form
              className="stack-sm"
              onSubmit={(e) => {
                e.preventDefault();
                submitComment({
                  text: replyBody,
                  parentComment: comment,
                  spoiler: false,
                  onSuccess: () => {
                    setReplyBody('');
                    setReplyTo(null);
                  },
                });
              }}
            >
              <textarea
                className="field-textarea"
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                placeholder={t('replyPlaceholder')}
                required
              />
              <div className="row-wrap">
                <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
                  {t('reply')}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setReplyTo(null)}
                >
                  {t('cancel')}
                </button>
              </div>
            </form>
          )}
        </article>

        {childReplies.length > 0 && (
          <div className="comment-replies">
            {childReplies.map((child) => renderComment(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="surface-card stack-md">
      <div className="row-between">
        <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>
          {t('commentsTitle')} —{' '}
          {episodeNumber === null ? t('generalThread') : `${t('episodeLabel')} ${episodeNumber}`}
        </h2>
        <span className="badge">{comments.length}</span>
      </div>

      {profile?.is_banned && <div className="alert-box alert-danger">{t('bannedNotice')}</div>}
      {notice && <div className="alert-box alert-info">{notice}</div>}

      <ModerationFeedback
        blockResult={blockState?.result}
        originalText={blockState?.text}
        onClose={() => setBlockState(null)}
      />

      <form
        className="stack-sm"
        onSubmit={(e) => {
          e.preventDefault();
          submitComment({
            text: body,
            spoiler: hasSpoiler,
            onSuccess: () => {
              setBody('');
              setHasSpoiler(false);
            },
          });
        }}
      >
        <textarea
          className="field-textarea"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={t('commentPlaceholder')}
          disabled={profile?.is_banned}
        />

        <div className="row-between">
          <label className="row-wrap" style={{ cursor: 'pointer', fontSize: 'var(--text-sm)' }}>
            <input
              type="checkbox"
              checked={hasSpoiler}
              onChange={(e) => setHasSpoiler(e.target.checked)}
            />
            <span>{t('markSpoiler')}</span>
          </label>

          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={submitting || profile?.is_banned}
          >
            {submitting ? t('saving') : t('postComment')}
          </button>
        </div>
      </form>

      {loading && comments.length === 0 ? (
        <p className="muted-text">...</p>
      ) : rootComments.length === 0 ? (
        <p className="muted-text">
          {lang === 'ar' ? 'لا توجد تعليقات بعد. كن أول من يبدأ النقاش!' : 'No comments yet. Start the discussion!'}
        </p>
      ) : (
        <div className="stack-md">{rootComments.map((c) => renderComment(c, 0))}</div>
      )}

      <ReportModal
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onReported={() => setNotice(t('reportSent'))}
      />
    </section>
  );
}
