'use client';

import { use, useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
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
  const [stats, setStats] = useState({
    watching: 0,
    completed: 0,
    plan_to_watch: 0,
    dropped: 0,
    on_hold: 0,
    totalEpisodes: 0,
  });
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

    const { data: listRows } = await supabase
      .from('user_anime_lists')
      .select('status, watched_episodes')
      .eq('user_id', prof.id);

    if (!isMountedRef.current) return;

    const nextStats = {
      watching: 0,
      completed: 0,
      plan_to_watch: 0,
      dropped: 0,
      on_hold: 0,
      totalEpisodes: 0,
    };

    for (const row of listRows ?? []) {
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
    return <div className="surface-card muted-text">...</div>;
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

    // Functional update preserves concurrent edits to other fields
    setFormState((prev) => ({ ...prev, [fieldKey]: publicUrl }));
    setUploadState((prev) => ({ ...prev, [flagKey]: false }));
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!isOwnProfile) return;

    // Snapshot controlled form values before entering saving state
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

  return (
    <div className="stack-lg">
      {/* Banner & Identity */}
      <section className="surface-card stack-md">
        <div className="profile-banner-wrap">
          {displayBanner && (
            <img
              src={displayBanner}
              alt={`${profileRow.username} banner`}
              className="profile-banner-img"
            />
          )}
        </div>

        <div className="row-between">
          <div className="row-wrap">
            {displayAvatar ? (
              <img
                src={displayAvatar}
                alt={profileRow.username}
                className="avatar-img avatar-lg"
              />
            ) : (
              <div
                className="avatar-img avatar-lg"
                style={{ display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 'var(--text-2xl)' }}
              >
                {profileRow.username.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="stack-sm">
              <h1 style={{ margin: 0, fontSize: 'var(--text-xl)' }}>
                {profileRow.display_name || profileRow.username}
              </h1>
              <div className="row-wrap">
                <span className="muted-text">@{profileRow.username}</span>
                <span className="badge badge-accent">{profileRow.role}</span>
                {profileRow.is_banned && <span className="badge badge-danger">Banned</span>}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="surface-card stack-md">
        <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>{t('profileStats')}</h2>
        <div className="profile-stats-grid">
          <div className="stat-box">
            <span className="stat-value">{stats.watching}</span>
            <span className="stat-label">{t('statusWatching')}</span>
          </div>
          <div className="stat-box">
            <span className="stat-value">{stats.completed}</span>
            <span className="stat-label">{t('statusCompleted')}</span>
          </div>
          <div className="stat-box">
            <span className="stat-value">{stats.plan_to_watch}</span>
            <span className="stat-label">{t('statusPlanToWatch')}</span>
          </div>
          <div className="stat-box">
            <span className="stat-value">{stats.dropped}</span>
            <span className="stat-label">{t('statusDropped')}</span>
          </div>
          <div className="stat-box">
            <span className="stat-value">{stats.totalEpisodes}</span>
            <span className="stat-label">{t('totalWatchedEps')}</span>
          </div>
        </div>
      </section>

      {/* Own Profile Editor (GIF Avatar & Banner + Preserved Fields) */}
      {isOwnProfile && (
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
                className="btn btn-primary btn-sm"
                disabled={uploadState.saving || uploadState.avatarUploading || uploadState.bannerUploading}
              >
                {uploadState.saving ? t('saving') : t('saveProfile')}
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
