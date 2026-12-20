'use client';

import { use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase/client';
import { calculateLevelProgress, computeProfileBadges } from '@/lib/achievements';
import { useApp } from '@/components/AppProviders';
import SignInGate from '@/components/SignInGate';

const ALLOWED_IMAGE_TYPES = new Set([
  'image/gif',
  'image/webp',
  'image/png',
  'image/jpeg',
]);
const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
const BANNER_MAX_BYTES = 5 * 1024 * 1024;

export default function ProfilePage({ params }) {
  const { username } = use(params);
  const { user, authLoading, lang, t, setAppLang, refreshProfile } = useApp();

  const [profileRow, setProfileRow] = useState(null);
  const [libraryItems, setLibraryItems] = useState([]);
  const [userComments, setUserComments] = useState([]);
  const [stats, setStats] = useState({
    watching: 0,
    completed: 0,
    plan_to_watch: 0,
    dropped: 0,
    on_hold: 0,
    inLibrary: 0,
    totalEpisodes: 0,
  });
  const [activeTab, setActiveTab] = useState('library');
  const [showAllBadges, setShowAllBadges] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [loading, setLoading] = useState(true);

  const [formState, setFormState] = useState({
    display_name: '',
    preferred_lang: 'en',
    avatar_url: '',
    banner_url: '',
  });
  const [uploadState, setUploadState] = useState({
    avatarUploading: false,
    bannerUploading: false,
    saving: false,
    error: '',
    success: '',
  });

  const isMountedRef = useRef(true);
  const avatarReqRef = useRef(0);
  const bannerReqRef = useRef(0);

  const loadProfileAndStats = useCallback(async () => {
    if (!user?.id || !username) {
      if (isMountedRef.current) setLoading(false);
      return;
    }

    setLoading(true);
    const { data: prof } = await supabase
      .from('profiles')
      .select('id, username, display_name, avatar_url, banner_url, role, strikes_count, is_banned, preferred_lang, created_at')
      .eq('username', decodeURIComponent(username))
      .maybeSingle();

    if (!isMountedRef.current) return;

    if (!prof) {
      setProfileRow(null);
      setLoading(false);
      return;
    }

    setProfileRow(prof);
    setFormState({
      display_name: prof.display_name ?? '',
      preferred_lang: prof.preferred_lang ?? 'en',
      avatar_url: prof.avatar_url ?? '',
      banner_url: prof.banner_url ?? '',
    });

    const [listRes, commentsRes] = await Promise.all([
      supabase
        .from('user_anime_lists')
        .select('anime_id, status, watched_episodes, score, updated_at, anime:anime_id(id, title_en, poster_url, status, total_episodes)')
        .eq('user_id', prof.id)
        .order('updated_at', { ascending: false }),
      supabase
        .from('comments')
        .select('id, anime_id, episode_number, body, has_spoiler, created_at, anime:anime_id(id, title_en)')
        .eq('author_id', prof.id)
        .eq('moderation_status', 'approved')
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    if (!isMountedRef.current) return;

    const listRows = listRes.data ?? [];
    setLibraryItems(listRows);
    setUserComments(commentsRes.data ?? []);

    const nextStats = {
      watching: 0,
      completed: 0,
      plan_to_watch: 0,
      dropped: 0,
      on_hold: 0,
      inLibrary: listRows.length,
      totalEpisodes: 0,
    };

    for (const row of listRows) {
      if (row.status in nextStats) {
        nextStats[row.status] += 1;
      }
      nextStats.totalEpisodes += Number(row.watched_episodes) || 0;
    }

    setStats(nextStats);
    setLoading(false);
  }, [user?.id, username]);

  useEffect(() => {
    isMountedRef.current = true;
    loadProfileAndStats();
    return () => {
      isMountedRef.current = false;
    };
  }, [loadProfileAndStats]);

  if (authLoading || loading) {
    return (
      <div className="stack-lg" aria-busy="true">
        <div className="skeleton-box" style={{ height: '20rem', borderRadius: 'var(--radius-xl)' }} />
        <div className="skeleton-box" style={{ height: '9rem', borderRadius: 'var(--radius-xl)' }} />
      </div>
    );
  }

  if (!user) {
    return (
      <section className="surface-card">
        <SignInGate messageKey="signInRequiredProfile" />
      </section>
    );
  }

  if (!profileRow) {
    return (
      <section className="surface-card">
        <p className="muted-text" style={{ margin: 0 }}>
          {lang === 'ar' ? 'لم يتم العثور على هذا المستخدم.' : 'Profile not found.'}
        </p>
      </section>
    );
  }

  const isOwnProfile = user.id === profileRow.id;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => {
        if (isMountedRef.current) setCopiedLink(false);
      }, 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleMediaUpload = async (file, bucket) => {
    if (!file || !isOwnProfile) return;

    const maxBytes = bucket === 'avatars' ? AVATAR_MAX_BYTES : BANNER_MAX_BYTES;
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setUploadState((prev) => ({
        ...prev,
        error:
          lang === 'ar'
            ? 'نوع الملف غير مدعوم. المسموح: GIF, WebP, PNG, JPEG.'
            : 'Unsupported file type. Allowed: GIF, WebP, PNG, JPEG.',
        success: '',
      }));
      return;
    }

    if (file.size > maxBytes) {
      setUploadState((prev) => ({
        ...prev,
        error:
          lang === 'ar'
            ? `حجم الملف أكبر من الحد المسموح (${bucket === 'avatars' ? '2MB' : '5MB'}).`
            : `File exceeds size limit (${bucket === 'avatars' ? '2MB' : '5MB'}).`,
        success: '',
      }));
      return;
    }

    const reqRef = bucket === 'avatars' ? avatarReqRef : bannerReqRef;
    const reqId = reqRef.current + 1;
    reqRef.current = reqId;

    const flagKey = bucket === 'avatars' ? 'avatarUploading' : 'bannerUploading';
    setUploadState((prev) => ({ ...prev, [flagKey]: true, error: '', success: '' }));

    const ext = (file.name.split('.').pop() || 'gif').toLowerCase().replace(/[^a-z0-9]/g, '');
    const filePath = `${user.id}/${Date.now()}-${bucket}.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from(bucket)
      .upload(filePath, file, { upsert: true, contentType: file.type });

    if (!isMountedRef.current || reqRef.current !== reqId) return;

    if (uploadErr) {
      setUploadState((prev) => ({ ...prev, [flagKey]: false, error: uploadErr.message }));
      return;
    }

    const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(filePath);
    const publicUrl = urlData?.publicUrl ?? '';
    const fieldKey = bucket === 'avatars' ? 'avatar_url' : 'banner_url';

    // Functional state update prevents overwriting concurrent edits
    setFormState((prev) => ({ ...prev, [fieldKey]: publicUrl }));
    setUploadState((prev) => ({ ...prev, [flagKey]: false }));
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!isOwnProfile) return;

    const payload = {
      display_name: formState.display_name.trim(),
      preferred_lang: formState.preferred_lang === 'ar' ? 'ar' : 'en',
      avatar_url: formState.avatar_url.trim() || null,
      banner_url: formState.banner_url.trim() || null,
    };

    setUploadState((prev) => ({ ...prev, saving: true, error: '', success: '' }));

    const { error: updateErr } = await supabase
      .from('profiles')
      .update(payload)
      .eq('id', user.id);

    if (!isMountedRef.current) return;

    if (updateErr) {
      setUploadState((prev) => ({ ...prev, saving: false, error: updateErr.message }));
      return;
    }

    setAppLang(payload.preferred_lang);
    setProfileRow((prev) => (prev ? { ...prev, ...payload } : prev));
    await refreshProfile();

    if (isMountedRef.current) {
      setUploadState((prev) => ({ ...prev, saving: false, success: t('saved') }));
    }
  };

  const displayBanner = formState.banner_url || profileRow.banner_url;
  const displayAvatar = formState.avatar_url || profileRow.avatar_url;
  const joinedDate = new Date(profileRow.created_at).toLocaleDateString(
    lang === 'ar' ? 'ar-EG' : 'en-US',
    { month: 'long', year: 'numeric' }
  );

  const levelInfo = calculateLevelProgress({
    totalEpisodes: stats.totalEpisodes,
    completed: stats.completed,
    commentsCount: userComments.length,
  });

  const allBadges = computeProfileBadges({
    inLibrary: stats.inLibrary,
    completed: stats.completed,
    totalEpisodes: stats.totalEpisodes,
    commentsCount: userComments.length,
    level: levelInfo.level,
    hasCustomMedia: Boolean(displayAvatar || displayBanner),
  });

  const earnedCount = allBadges.filter((b) => b.earned).length;
  const visibleBadges = showAllBadges ? allBadges : allBadges.slice(0, 6);

  const dialRadius = 52;
  const dialCircumference = 2 * Math.PI * dialRadius;
  const dialDashOffset = dialCircumference * (1 - levelInfo.percent / 100);

  const breakdownSegments = [
    { key: 'watching', count: stats.watching, color: '#38bdf8', label: t('statusWatching') },
    { key: 'plan_to_watch', count: stats.plan_to_watch, color: '#c084fc', label: t('statusPlanToWatch') },
    { key: 'completed', count: stats.completed, color: '#34d399', label: t('statusCompleted') },
    { key: 'on_hold', count: stats.on_hold, color: '#fbbf24', label: t('statusOnHold') },
    { key: 'dropped', count: stats.dropped, color: '#f87171', label: t('statusDropped') },
  ].filter((seg) => seg.count > 0);

  return (
    <div className="stack-lg">
      {/* 1. Full-Bleed Atmospheric Profile Hero */}
      <header className="prof-hero">
        {displayBanner ? (
          <img
            src={displayBanner}
            alt={`${profileRow.username} banner`}
            className="prof-hero__art"
          />
        ) : (
          <div className="prof-hero__fallback-art" />
        )}
        <div className="prof-hero__shade" />

        <div className="prof-hero__body">
          <div className="prof-avatar-ring">
            {displayAvatar ? (
              <img
                src={displayAvatar}
                alt={profileRow.username}
                className="prof-hero__avatar"
              />
            ) : (
              <div
                className="prof-hero__avatar"
                style={{ display: 'grid', placeItems: 'center', fontWeight: 900, fontSize: '2.5rem' }}
              >
                {profileRow.username.slice(0, 1).toUpperCase()}
              </div>
            )}
          </div>

          <div className="prof-hero__words">
            <h1 className="prof-display-name">
              {profileRow.display_name || profileRow.username}
            </h1>

            <div className="prof-facts">
              <span>@{profileRow.username}</span>
              <span>•</span>
              <span>{t('joinedLabel')} {joinedDate}</span>
              <span className="badge badge-accent">{profileRow.role}</span>
              {profileRow.is_banned && <span className="badge badge-danger">Banned</span>}
            </div>

            <div className="prof-hero__actions">
              <button
                type="button"
                className="btn btn-pill-white btn-sm"
                onClick={handleCopyLink}
              >
                {copiedLink ? t('linkCopied') : t('copyLink')}
              </button>
              {isOwnProfile && (
                <button
                  type="button"
                  className="btn btn-pill-outline btn-sm"
                  onClick={() => setActiveTab('edit')}
                >
                  {t('editProfile')}
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* 2. Overview Strip: Level XP Dial + 6-Stat Grid + Library Breakdown Bar */}
      <section className="prof-over">
        <div className="prof-level-wrap">
          <div className="prof-level-dial">
            <svg viewBox="0 0 120 120" width="120" height="120" aria-label={`Level ${levelInfo.level}`}>
              <circle
                cx="60"
                cy="60"
                r={dialRadius}
                fill="none"
                stroke="rgba(255,255,255,0.1)"
                strokeWidth="7"
              />
              <circle
                cx="60"
                cy="60"
                r={dialRadius}
                fill="none"
                stroke="var(--accent-secondary)"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={dialCircumference}
                strokeDashoffset={dialDashOffset}
                transform="rotate(-90 60 60)"
              />
            </svg>
            <div className="prof-level-center">
              <span className="prof-level-num">{levelInfo.level}</span>
              <span className="prof-level-eyebrow">{t('levelLabel')}</span>
            </div>
          </div>

          <div className="stack-sm">
            <strong style={{ fontSize: 'var(--text-sm)' }}>
              {levelInfo.xpIntoLevel} / {levelInfo.xpNeeded} XP
            </strong>
            <span className="muted-text" style={{ fontSize: 'var(--text-xs)' }}>
              {t('nextLevel')}: Lv {levelInfo.level + 1}
            </span>
          </div>
        </div>

        <div className="prof-stats-grid">
          <div className="prof-stat-cell">
            <span className="prof-stat-value">{stats.totalEpisodes}</span>
            <span className="prof-stat-label">{t('totalWatchedEps')}</span>
          </div>
          <button
            type="button"
            className="prof-stat-cell is-interactive"
            onClick={() => setActiveTab('library')}
          >
            <span className="prof-stat-value">{stats.inLibrary}</span>
            <span className="prof-stat-label">{t('inLibrary')}</span>
          </button>
          <div className="prof-stat-cell">
            <span className="prof-stat-value">{stats.completed}</span>
            <span className="prof-stat-label">{t('completedCount')}</span>
          </div>
          <div className="prof-stat-cell">
            <span className="prof-stat-value">{stats.watching}</span>
            <span className="prof-stat-label">{t('statusWatching')}</span>
          </div>
          <div className="prof-stat-cell">
            <span className="prof-stat-value">{stats.plan_to_watch}</span>
            <span className="prof-stat-label">{t('statusPlanToWatch')}</span>
          </div>
          <button
            type="button"
            className="prof-stat-cell is-interactive"
            onClick={() => setActiveTab('comments')}
          >
            <span className="prof-stat-value">{userComments.length}</span>
            <span className="prof-stat-label">{t('commentsCountLabel')}</span>
          </button>
        </div>

        <div className="prof-mix">
          <div className="row-between">
            <span className="prof-stat-label">{t('libraryBreakdown')}</span>
            <span className="muted-text" style={{ fontSize: 'var(--text-xs)' }}>
              {stats.inLibrary}
            </span>
          </div>

          <div className="prof-mix-bar">
            {breakdownSegments.length > 0 ? (
              breakdownSegments.map((seg) => (
                <div
                  key={seg.key}
                  className="prof-mix-seg"
                  style={{ flexGrow: seg.count, backgroundColor: seg.color }}
                  title={`${seg.label}: ${seg.count}`}
                />
              ))
            ) : (
              <div className="prof-mix-seg" style={{ flexGrow: 1, backgroundColor: 'rgba(255,255,255,0.08)' }} />
            )}
          </div>

          <div className="prof-mix-legend">
            {breakdownSegments.map((seg) => (
              <span key={seg.key}>
                <span className="prof-mix-dot" style={{ backgroundColor: seg.color }} />
                {seg.label} {seg.count}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Achievements / Badges Showcase */}
      <section className="surface-card stack-md">
        <div className="row-between">
          <div className="row-wrap">
            <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>{t('badgesTitle')}</h2>
            <span className="muted-text">
              {earnedCount} / {allBadges.length}
            </span>
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowAllBadges((prev) => !prev)}
          >
            {showAllBadges ? t('showFewerBadges') : `${t('showAllBadges')} (${allBadges.length})`}
          </button>
        </div>

        <div className="prof-badges-grid">
          {visibleBadges.map((badge) => {
            const r = 36;
            const c = 2 * Math.PI * r;
            const offset = c * (1 - badge.progress / 100);
            return (
              <div key={badge.id} className="prof-badge-card">
                <div
                  className={`prof-medal ${
                    badge.earned ? `is-earned tier-${badge.tier}` : 'is-locked'
                  }`}
                >
                  {!badge.earned && (
                    <svg className="prof-medal-arc" viewBox="0 0 80 80" width="80" height="80">
                      <circle
                        cx="40"
                        cy="40"
                        r={r}
                        fill="none"
                        stroke="rgba(255,255,255,0.1)"
                        strokeWidth="3"
                      />
                      <circle
                        cx="40"
                        cy="40"
                        r={r}
                        fill="none"
                        stroke="var(--accent-sky)"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeDasharray={c}
                        strokeDashoffset={offset}
                        transform="rotate(-90 40 40)"
                      />
                    </svg>
                  )}
                  <span>{badge.icon}</span>
                </div>

                <div className="prof-badge-title">
                  {lang === 'ar' ? badge.titleAr : badge.titleEn}
                </div>
                <div className="prof-badge-desc">
                  {lang === 'ar' ? badge.descAr : badge.descEn}
                </div>
                {!badge.earned && (
                  <span className="muted-text" style={{ fontSize: 'var(--text-xs)' }}>
                    {badge.current} / {badge.target}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Segmented Capsule Tabs: Library | Comments | Edit Profile */}
      <div className="stack-md">
        <div>
          <div className="prof-tablist" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'library'}
              className={`prof-tab-pill ${activeTab === 'library' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('library')}
            >
              <span>{t('tabLibrary')}</span>
              <span className="muted-text">{libraryItems.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'comments'}
              className={`prof-tab-pill ${activeTab === 'comments' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('comments')}
            >
              <span>{t('tabComments')}</span>
              <span className="muted-text">{userComments.length}</span>
            </button>
            {isOwnProfile && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'edit'}
                className={`prof-tab-pill ${activeTab === 'edit' ? 'is-active' : ''}`}
                onClick={() => setActiveTab('edit')}
              >
                <span>{t('tabEditProfile')}</span>
              </button>
            )}
          </div>
        </div>

        {activeTab === 'library' && (
          <section className="surface-card">
            {libraryItems.length === 0 ? (
              <p className="muted-text" style={{ margin: 0 }}>{t('noLibraryItems')}</p>
            ) : (
              <div className="library-poster-grid">
                {libraryItems.map((entry) => {
                  const title = entry.anime?.title_en || `Anime #${entry.anime_id}`;
                  return (
                    <Link
                      key={entry.anime_id}
                      href={`/anime/${entry.anime_id}`}
                      className="poster-lockup"
                    >
                      {entry.anime?.poster_url && (
                        <img
                          src={entry.anime.poster_url}
                          alt={title}
                          className="poster-lockup__img"
                          loading="lazy"
                        />
                      )}
                      <div className="poster-lockup__scrim" />
                      <div className="poster-lockup__cap">
                        <h3 className="poster-lockup__title">{title}</h3>
                        <div className="poster-lockup__meta">
                          <span>
                            {entry.watched_episodes}
                            {entry.anime?.total_episodes ? `/${entry.anime.total_episodes}` : ''} ep
                          </span>
                          {entry.score && (
                            <span style={{ color: 'var(--accent-amber)' }}>★ {entry.score}</span>
                          )}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {activeTab === 'comments' && (
          <section className="surface-card stack-md">
            {userComments.length === 0 ? (
              <p className="muted-text" style={{ margin: 0 }}>{t('noUserComments')}</p>
            ) : (
              userComments.map((c) => (
                <article key={c.id} className="comment-item">
                  <div className="row-between">
                    <Link
                      href={`/anime/${c.anime_id}`}
                      style={{ fontWeight: 700, fontSize: 'var(--text-sm)', color: 'var(--accent-cyan)' }}
                    >
                      {c.anime?.title_en || `Anime #${c.anime_id}`}
                      {c.episode_number ? ` • ${t('episodeLabel')} ${c.episode_number}` : ''}
                    </Link>
                    <span className="muted-text" style={{ fontSize: 'var(--text-xs)' }}>
                      {new Date(c.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className={`comment-body ${c.has_spoiler ? 'spoiler-blur' : ''}`}>
                    {c.body}
                  </p>
                </article>
              ))
            )}
          </section>
        )}

        {activeTab === 'edit' && isOwnProfile && (
          <section className="surface-card stack-md">
            <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>{t('editProfile')}</h2>

            <form onSubmit={handleSaveProfile} className="stack-md">
              <div className="row-wrap">
                <div className="field-group" style={{ flex: '1 1 14rem' }}>
                  <label className="field-label" htmlFor="profile-display-name">
                    {t('displayNameLabel')}
                  </label>
                  <input
                    id="profile-display-name"
                    type="text"
                    autoComplete="off"
                    readOnly={uploadState.saving}
                    className="field-input"
                    value={formState.display_name}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, display_name: e.target.value }))
                    }
                  />
                </div>

                <div className="field-group" style={{ flex: '1 1 12rem' }}>
                  <label className="field-label" htmlFor="profile-lang">
                    {t('preferredLangLabel')}
                  </label>
                  <select
                    id="profile-lang"
                    className="field-select"
                    value={formState.preferred_lang}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, preferred_lang: e.target.value }))
                    }
                  >
                    <option value="en">English (LTR)</option>
                    <option value="ar">العربية (RTL)</option>
                  </select>
                </div>
              </div>

              <div className="row-wrap">
                <div className="field-group" style={{ flex: '1 1 14rem' }}>
                  <label className="field-label" htmlFor="profile-avatar-upload">
                    {t('avatarLabel')}
                  </label>
                  <input
                    id="profile-avatar-upload"
                    type="file"
                    accept="image/gif,image/webp,image/png,image/jpeg"
                    className="field-input"
                    disabled={uploadState.avatarUploading}
                    onChange={(e) => handleMediaUpload(e.target.files?.[0], 'avatars')}
                  />
                </div>

                <div className="field-group" style={{ flex: '1 1 14rem' }}>
                  <label className="field-label" htmlFor="profile-banner-upload">
                    {t('bannerLabel')}
                  </label>
                  <input
                    id="profile-banner-upload"
                    type="file"
                    accept="image/gif,image/webp,image/png,image/jpeg"
                    className="field-input"
                    disabled={uploadState.bannerUploading}
                    onChange={(e) => handleMediaUpload(e.target.files?.[0], 'banners')}
                  />
                </div>
              </div>

              {uploadState.error && <div className="alert-box alert-danger">{uploadState.error}</div>}
              {uploadState.success && <div className="alert-box alert-success">{uploadState.success}</div>}

              <div className="row-wrap">
                <button
                  type="submit"
                  className="btn btn-pill-white btn-sm"
                  disabled={uploadState.saving || uploadState.avatarUploading || uploadState.bannerUploading}
                >
                  {uploadState.saving ? t('saving') : t('saveProfile')}
                </button>
              </div>
            </form>
          </section>
        )}
      </div>
    </div>
  );
}
