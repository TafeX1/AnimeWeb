'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase/client';
import { useApp } from './AppProviders';

export default function NotificationBell() {
  const { user, lang, t } = useApp();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef(null);
  const isMountedRef = useRef(true);

  const loadNotifications = useCallback(async () => {
    if (!user?.id) {
      if (isMountedRef.current) setItems([]);
      return;
    }

    setLoading(true);
    const { data, error } = await supabase
      .from('notifications')
      .select('id, type, anime_id, episode_number, is_read, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(20);

    if (!error && isMountedRef.current) {
      setItems(data ?? []);
    }
    if (isMountedRef.current) setLoading(false);
  }, [user?.id]);

  useEffect(() => {
    isMountedRef.current = true;
    loadNotifications();

    if (!user?.id) return () => { isMountedRef.current = false; };

    const channel = supabase
      .channel(`notifications:${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          loadNotifications();
        }
      )
      .subscribe();

    return () => {
      isMountedRef.current = false;
      supabase.removeChannel(channel);
    };
  }, [loadNotifications, user?.id]);

  useEffect(() => {
    const onDocClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  if (!user) return null;

  const unreadCount = items.filter((n) => !n.is_read).length;

  const markOneRead = async (notifId) => {
    setItems((prev) => prev.map((n) => (n.id === notifId ? { ...n, is_read: true } : n)));
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notifId)
      .eq('user_id', user.id);
  };

  const markAllRead = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', user.id)
      .eq('is_read', false);
  };

  const formatLabel = (item) => {
    if (item.type === 'new_episode') {
      return lang === 'ar'
        ? `نزلت الحلقة ${item.episode_number ?? ''} للأنمي #${item.anime_id}`
        : `New episode ${item.episode_number ?? ''} aired for Anime #${item.anime_id}`;
    }
    if (item.type === 'comment_reply') {
      return lang === 'ar'
        ? `رد جديد على تعليقك في الأنمي #${item.anime_id}`
        : `New reply to your comment on Anime #${item.anime_id}`;
    }
    return lang === 'ar'
      ? 'تحديث إشرافي جديد على حسابك'
      : 'New moderation update on your account';
  };

  return (
    <div ref={containerRef} className="notif-wrapper">
      <button
        type="button"
        className="btn btn-secondary btn-sm notif-trigger"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={t('notificationsTitle')}
        aria-expanded={open}
      >
        <span>{lang === 'ar' ? 'الإشعارات' : 'Alerts'}</span>
        {unreadCount > 0 && <span className="notif-badge">{unreadCount}</span>}
      </button>

      {open && (
        <div className="notif-dropdown" role="region" aria-label={t('notificationsTitle')}>
          <div className="row-between notif-header">
            <strong>{t('notificationsTitle')}</strong>
            {unreadCount > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={markAllRead}>
                {t('markAllRead')}
              </button>
            )}
          </div>

          {loading && items.length === 0 ? (
            <p className="muted-text">{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</p>
          ) : items.length === 0 ? (
            <p className="muted-text">{t('noNotifications')}</p>
          ) : (
            <ul className="notif-list">
              {items.map((item) => (
                <li
                  key={item.id}
                  className={`notif-item ${item.is_read ? '' : 'is-unread'}`}
                >
                  {item.anime_id ? (
                    <Link
                      href={`/anime/${item.anime_id}`}
                      onClick={() => {
                        markOneRead(item.id);
                        setOpen(false);
                      }}
                    >
                      {formatLabel(item)}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className="btn-ghost notif-plain-btn"
                      onClick={() => markOneRead(item.id)}
                    >
                      {formatLabel(item)}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
