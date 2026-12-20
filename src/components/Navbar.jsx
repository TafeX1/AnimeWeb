'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useApp } from './AppProviders';
import NotificationBell from './NotificationBell';
import './Navbar.css';

export default function Navbar() {
  const navRef = useRef(null);
  const { user, profile, t, toggleLang, signOut } = useApp();

  useEffect(() => {
    const el = navRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const updateHeight = () => {
      const height = Math.round(el.getBoundingClientRect().height);
      if (height > 0) {
        document.documentElement.style.setProperty('--navbar-h', `${height}px`);
      }
    };

    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);

    return () => observer.disconnect();
  }, []);

  const isStaff = profile && ['mod', 'admin', 'owner'].includes(profile.role);

  return (
    <header ref={navRef} className="navbar-container">
      <nav className="navbar-inner" aria-label="Primary Navigation">
        <Link href="/" className="navbar-brand">
          <span style={{ color: 'var(--accent-cyan)', fontSize: '1.15rem' }} aria-hidden="true">✦</span>
          <span>ANIMEWEB</span>
          <span className="navbar-brand-badge">{t('brandSub')}</span>
        </Link>

        <div className="navbar-actions">
          <Link href="/" className="navbar-link">
            {t('navCatalog')}
          </Link>

          {user && profile?.username && (
            <Link href={`/profile/${profile.username}`} className="navbar-link">
              {t('navProfile')}
            </Link>
          )}

          {isStaff && (
            <Link href="/admin/logs" className="navbar-link">
              {t('navAdmin')}
            </Link>
          )}

          <NotificationBell />

          {user ? (
            <button type="button" className="btn btn-pill-outline btn-sm" onClick={signOut}>
              {t('navSignOut')}
            </button>
          ) : (
            <Link href="/auth" className="btn btn-pill-white btn-sm">
              {t('navSignIn')}
            </Link>
          )}

          <button
            type="button"
            className="btn btn-pill-outline btn-sm"
            onClick={toggleLang}
            aria-label="Toggle language direction"
          >
            {t('langToggle')}
          </button>
        </div>
      </nav>
    </header>
  );
}
