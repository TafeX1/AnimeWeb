'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { useApp } from '@/components/AppProviders';

export default function AuthPage() {
  const router = useRouter();
  const { lang, setAppLang, t } = useApp();
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [preferredLang, setPreferredLang] = useState(lang);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccessMsg('');

    if (mode === 'signin') {
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInErr) {
        setError(signInErr.message);
        setSubmitting(false);
        return;
      }

      router.push('/');
      return;
    }

    const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '');
    if (cleanUsername.length < 3) {
      setError(
        lang === 'ar'
          ? 'اسم المستخدم يجب أن يكون 3 أحرف إنجليزية على الأقل.'
          : 'Username must be at least 3 alphanumeric characters.'
      );
      setSubmitting(false);
      return;
    }

    const { data, error: signUpErr } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          username: cleanUsername,
          display_name: displayName.trim() || cleanUsername,
          preferred_lang: preferredLang,
        },
      },
    });

    if (signUpErr) {
      setError(signUpErr.message);
      setSubmitting(false);
      return;
    }

    setAppLang(preferredLang);

    if (data?.session) {
      router.push('/');
    } else {
      setSuccessMsg(
        lang === 'ar'
          ? 'تم إنشاء الحساب! افحص بريدك الإلكتروني لتأكيد الحساب إذا كان التفعيل مفعلاً.'
          : 'Account created! Check your email to confirm your account if email confirmation is enabled.'
      );
    }

    setSubmitting(false);
  };

  return (
    <div style={{ maxWidth: '28rem', marginInline: 'auto' }}>
      <section className="surface-card stack-md">
        <div className="tabs-bar">
          <button
            type="button"
            className={`tab-btn ${mode === 'signin' ? 'is-active' : ''}`}
            onClick={() => {
              setMode('signin');
              setError('');
              setSuccessMsg('');
            }}
          >
            {t('authTitleSignIn')}
          </button>
          <button
            type="button"
            className={`tab-btn ${mode === 'signup' ? 'is-active' : ''}`}
            onClick={() => {
              setMode('signup');
              setError('');
              setSuccessMsg('');
            }}
          >
            {t('authTitleSignUp')}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="stack-md">
          {mode === 'signup' && (
            <>
              <div className="field-group">
                <label className="field-label" htmlFor="auth-username">
                  {t('usernameLabel')}
                </label>
                <input
                  id="auth-username"
                  type="text"
                  className="field-input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="otaku_hero"
                  required
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="auth-display-name">
                  {t('displayNameLabel')}
                </label>
                <input
                  id="auth-display-name"
                  type="text"
                  className="field-input"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="auth-lang">
                  {t('preferredLangLabel')}
                </label>
                <select
                  id="auth-lang"
                  className="field-select"
                  value={preferredLang}
                  onChange={(e) => setPreferredLang(e.target.value)}
                >
                  <option value="en">English (LTR)</option>
                  <option value="ar">العربية (RTL)</option>
                </select>
              </div>
            </>
          )}

          <div className="field-group">
            <label className="field-label" htmlFor="auth-email">
              {t('emailLabel')}
            </label>
            <input
              id="auth-email"
              type="email"
              className="field-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="auth-password">
              {t('passwordLabel')}
            </label>
            <input
              id="auth-password"
              type="password"
              className="field-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={6}
              required
            />
          </div>

          {error && <div className="alert-box alert-danger">{error}</div>}
          {successMsg && <div className="alert-box alert-success">{successMsg}</div>}

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting
              ? t('saving')
              : mode === 'signin'
                ? t('authTitleSignIn')
                : t('authTitleSignUp')}
          </button>
        </form>
      </section>
    </div>
  );
}
